const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const LOCKSCREEN_ACTION = 'com.aryasbirthday.LOCKSCREEN_TRACK_ACTION';

function patchAudioControlsServiceKotlin(src) {
  let out = src;

  if (!out.includes('androidx.media3.common.ForwardingPlayer')) {
    out = out.replace(
      'import androidx.media3.common.Player',
      'import androidx.media3.common.ForwardingPlayer\nimport androidx.media3.common.Player',
    );
  }

  if (!out.includes('dispatchTrackTransport')) {
    out = out.replace(
      '  private fun buildContentIntent(): PendingIntent? {',
      `  private fun dispatchTrackTransport(cmd: String) {
    try {
      val intent = Intent(BROADCAST_LOCKSCREEN_TRANSPORT).apply {
        setPackage(packageName)
        putExtra("command", cmd)
      }
      sendBroadcast(intent)
    } catch (_: Exception) {
    }
  }

  private fun buildContentIntent(): PendingIntent? {`,
    );
  }

  if (!out.includes('ACTION_STOP_TRACK =')) {
    if (out.includes('const val ACTION_PREVIOUS_TRACK =')) {
      out = out.replace(
        '    const val ACTION_PREVIOUS_TRACK = "expo.modules.audio.action.PREVIOUS_TRACK"',
        `    const val ACTION_PREVIOUS_TRACK = "expo.modules.audio.action.PREVIOUS_TRACK"
    const val ACTION_STOP_TRACK = "expo.modules.audio.action.STOP_TRACK"`,
      );
    } else {
      out = out.replace(
        `    const val ACTION_SEEK_FORWARD = "expo.modules.audio.action.SEEK_FORWARD"
    const val ACTION_SEEK_BACKWARD = "expo.modules.audio.action.SEEK_REWIND"`,
        `    const val ACTION_SEEK_FORWARD = "expo.modules.audio.action.SEEK_FORWARD"
    const val ACTION_SEEK_BACKWARD = "expo.modules.audio.action.SEEK_REWIND"
    const val ACTION_NEXT_TRACK = "expo.modules.audio.action.NEXT_TRACK"
    const val ACTION_PREVIOUS_TRACK = "expo.modules.audio.action.PREVIOUS_TRACK"
    const val ACTION_STOP_TRACK = "expo.modules.audio.action.STOP_TRACK"`,
      );
    }
  }

  if (!out.includes('BROADCAST_LOCKSCREEN_TRANSPORT =')) {
    if (out.includes('const val ACTION_STOP_TRACK =')) {
      out = out.replace(
        '    const val ACTION_STOP_TRACK = "expo.modules.audio.action.STOP_TRACK"',
        `    const val ACTION_STOP_TRACK = "expo.modules.audio.action.STOP_TRACK"
    const val BROADCAST_LOCKSCREEN_TRANSPORT = "${LOCKSCREEN_ACTION}"`,
      );
    }
  }

  // Expo Audio SDK 58+ natively has nextTrack()/previousTrack()/supportsNextTrack()/supportsPreviousTrack()
  // and resolveSessionPlayer(). Wire them + ACTION_STOP_TRACK so single AudioPlayer playlists
  // emit Next/Previous/Stop events to JS, advertise an End button on lock-screen & notification,
  // and completely tear down the MediaSession & notification when stopped.
  if (out.includes('private fun resolveSessionPlayer(')) {
    if (!out.includes('ACTION_STOP_TRACK -> stopPlaybackSession()')) {
      out = out.replace(
        `  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    ensureForegroundNotification()`,
        `  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP_TRACK) {
      stopPlaybackSession()
      return START_NOT_STICKY
    }
    ensureForegroundNotification()`,
      );
      out = out.replace(
        `        ACTION_NEXT_TRACK -> nextTrack()
        ACTION_PREVIOUS_TRACK -> previousTrack()`,
        `        ACTION_NEXT_TRACK -> nextTrack()
        ACTION_PREVIOUS_TRACK -> previousTrack()
        ACTION_STOP_TRACK -> stopPlaybackSession()`,
      );
    }

    if (!out.includes('.setDeleteIntent(buildActionPendingIntent(ACTION_STOP_TRACK))')) {
      out = out.replace(
        '      .setAutoCancel(false)',
        `      .setAutoCancel(false)
      .setDeleteIntent(buildActionPendingIntent(ACTION_STOP_TRACK))`,
      );
    }

    if (!out.includes('buildActionPendingIntent(ACTION_STOP_TRACK)\n        )\n      )\n\n      style.setShowActionsInCompactView')) {
      out = out.replace(
        '      style.setShowActionsInCompactView(*compactViewIndices.toIntArray())',
        `      builder.addAction(
        NotificationCompat.Action(
          androidx.media3.session.R.drawable.media3_icon_stop,
          "End",
          buildActionPendingIntent(ACTION_STOP_TRACK)
        )
      )

      style.setShowActionsInCompactView(*compactViewIndices.toIntArray())`,
      );
    }

    if (!out.includes('SessionCommand(ACTION_STOP_TRACK, Bundle.EMPTY)')) {
      out = out.replace(
        '    session.setCustomLayout(mediaButtons)',
        `    mediaButtons.add(
      CommandButton.Builder(CommandButton.ICON_STOP)
        .setDisplayName("End")
        .setEnabled(true)
        .setSessionCommand(SessionCommand(ACTION_STOP_TRACK, Bundle.EMPTY))
        .setSlots(
          CommandButton.SLOT_FORWARD_SECONDARY,
          CommandButton.SLOT_BACK_SECONDARY,
          CommandButton.SLOT_OVERFLOW
        )
        .build()
    )

    session.setCustomLayout(mediaButtons)`,
      );
    } else {
      out = out.replace(
        '.setSlots(CommandButton.SLOT_FORWARD_SECONDARY, CommandButton.SLOT_OVERFLOW)',
        `.setSlots(
          CommandButton.SLOT_FORWARD_SECONDARY,
          CommandButton.SLOT_BACK_SECONDARY,
          CommandButton.SLOT_OVERFLOW
        )`,
      );
    }

    if (!out.includes('override fun onTaskRemoved(')) {
      out = out.replace(
        `  override fun onUpdateNotification(session: MediaSession, startInForegroundRequired: Boolean) {
    postOrStartForegroundNotification(startInForegroundRequired)
  }`,
        `  override fun onUpdateNotification(session: MediaSession, startInForegroundRequired: Boolean) {
    if (currentPlayable == null || mediaSession == null) {
      try {
        stopForeground(STOP_FOREGROUND_REMOVE)
      } catch (_: Exception) {
      }
      return
    }
    postOrStartForegroundNotification(startInForegroundRequired)
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    if (currentPlayable?.player?.isPlaying != true) {
      stopPlaybackSession()
    }
    super.onTaskRemoved(rootIntent)
  }`,
      );
    }

    out = out.replace(
      `  private fun clearSessionInternal() {
    val playable = currentPlayable
    playable?.isActiveForLockScreen = false
    removePlayerListener()
    currentMetadata = null
    mediaSession?.release()
    mediaSession = null
    sessionMetadataPlayer = null
    clearArtwork()
    playable?.assignBasicMediaSession()
    currentPlayable = null
    stopForeground(STOP_FOREGROUND_REMOVE)
  }`,
      `  private fun clearSessionInternal() {
    val playable = currentPlayable
    val staleNotificationId = playable?.hashCode() ?: CHANNEL_ID.hashCode()
    playable?.isActiveForLockScreen = false
    removePlayerListener()
    currentMetadata = null
    currentOptions = null
    playable?.metadata = null
    mediaSession?.let { session ->
      try {
        removeSession(session)
      } catch (_: Exception) {
      }
      try {
        session.release()
      } catch (_: Exception) {
      }
    }
    mediaSession = null
    sessionMetadataPlayer = null
    clearArtwork()
    currentPlayable = null
    try {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } catch (_: Exception) {
    }
    try {
      val notificationManager =
        getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      notificationManager.cancel(staleNotificationId)
      notificationManager.cancel(CHANNEL_ID.hashCode())
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        notificationManager.activeNotifications
          ?.filter { it.notification?.channelId == CHANNEL_ID }
          ?.forEach { notificationManager.cancel(it.tag, it.id) }
      }
    } catch (_: Exception) {
    }
    try {
      stopSelf()
    } catch (_: Exception) {
    }
  }`,
    );

    if (!out.includes('fun stopPlaybackSession()')) {
      out = out.replace(
        `  fun nextTrack() {
    currentPlayable?.takeIf { it.supportsNextTrack }?.nextTrack()
  }

  fun previousTrack() {
    currentPlayable?.takeIf { it.supportsPreviousTrack }?.previousTrack()
  }

  fun supportsNextTrack(): Boolean {
    return currentPlayable?.supportsNextTrack == true
  }

  fun supportsPreviousTrack(): Boolean {
    return currentPlayable?.supportsPreviousTrack == true
  }`,
        `  fun nextTrack() {
    dispatchTrackTransport("next")
  }

  fun previousTrack() {
    dispatchTrackTransport("previous")
  }

  fun stopPlaybackSession() {
    val playable = currentPlayable
    try {
      playable?.player?.let { player ->
        player.playWhenReady = false
        player.pause()
        player.stop()
        player.clearMediaItems()
      }
    } catch (_: Exception) {
    }
    dispatchTrackTransport("stop")
    clearSessionInternal()
  }

  fun supportsNextTrack(): Boolean {
    return currentOptions?.showNextTrack == true || currentOptions?.showSeekForward == true
  }

  fun supportsPreviousTrack(): Boolean {
    return currentOptions?.showPreviousTrack == true || currentOptions?.showSeekBackward == true
  }`,
      );
      if (!out.includes('fun stopPlaybackSession()')) {
        out = out.replace(
          `  fun previousTrack() {
    dispatchTrackTransport("previous")
  }`,
          `  fun previousTrack() {
    dispatchTrackTransport("previous")
  }

  fun stopPlaybackSession() {
    val playable = currentPlayable
    try {
      playable?.player?.let { player ->
        player.playWhenReady = false
        player.pause()
        player.stop()
        player.clearMediaItems()
      }
    } catch (_: Exception) {
    }
    dispatchTrackTransport("stop")
    clearSessionInternal()
  }`,
        );
      }
    }

    out = out.replace(
      'if (currentOptions?.showPreviousTrack == true && currentPlayable?.supportsPreviousTrack == true)',
      'if (supportsPreviousTrack())',
    );
    out = out.replace(
      'if (currentOptions?.showNextTrack == true && currentPlayable?.supportsNextTrack == true)',
      'if (supportsNextTrack())',
    );
    out = out.replace(
      'if (currentOptions?.showPreviousTrack == true && playable?.supportsPreviousTrack == true)',
      'if (supportsPreviousTrack())',
    );
    out = out.replace(
      'if (currentOptions?.showNextTrack == true && playable?.supportsNextTrack == true)',
      'if (supportsNextTrack())',
    );

    if (!out.includes('override fun seekToNext() { dispatchTrackTransport("next") }')) {
      out = out.replace(
        `      override fun getAvailableCommands(): Player.Commands {
        val commands = super.getAvailableCommands().buildUpon()
        if (isLive) {
          commands.remove(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
        }
        return commands.build()
      }`,
        `      override fun getAvailableCommands(): Player.Commands {
        val commands = super.getAvailableCommands().buildUpon()
          .add(Player.COMMAND_SEEK_TO_PREVIOUS)
          .add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
          .add(Player.COMMAND_SEEK_TO_NEXT)
          .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
          .add(Player.COMMAND_STOP)
        if (isLive) {
          commands.remove(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
        }
        return commands.build()
      }

      override fun isCommandAvailable(command: Int): Boolean {
        return when (command) {
          Player.COMMAND_SEEK_TO_PREVIOUS,
          Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM,
          Player.COMMAND_SEEK_TO_NEXT,
          Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM,
          Player.COMMAND_STOP -> true
          else -> super.isCommandAvailable(command)
        }
      }

      override fun hasPreviousMediaItem(): Boolean = true
      override fun hasNextMediaItem(): Boolean = true
      override fun seekToPrevious() { dispatchTrackTransport("previous") }
      override fun seekToPreviousMediaItem() { dispatchTrackTransport("previous") }
      override fun seekToNext() { dispatchTrackTransport("next") }
      override fun seekToNextMediaItem() { dispatchTrackTransport("next") }
      override fun stop() { stopPlaybackSession() }`,
      );
    } else if (!out.includes('override fun stop() { stopPlaybackSession() }')) {
      out = out.replace(
        '          .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)',
        `          .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
          .add(Player.COMMAND_STOP)`,
      );
      out = out.replace(
        '          Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM -> true',
        `          Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM,
          Player.COMMAND_STOP -> true`,
      );
      out = out.replace(
        '      override fun seekToNextMediaItem() { dispatchTrackTransport("next") }',
        `      override fun seekToNextMediaItem() { dispatchTrackTransport("next") }
      override fun stop() { stopPlaybackSession() }`,
      );
    }

    return out;
  }

  // Legacy Expo Audio SDK 54 fallback
  if (!out.includes('ACTION_NEXT_TRACK ->')) {
    out = out.replace(
      `      ACTION_SEEK_BACKWARD -> withPlayerOnAppThread { player ->
        player.seekTo(player.currentPosition - SEEK_INTERVAL_MS)
      }`,
      `      ACTION_SEEK_BACKWARD -> withPlayerOnAppThread { player ->
        player.seekTo(player.currentPosition - SEEK_INTERVAL_MS)
      }

      ACTION_PREVIOUS_TRACK -> dispatchTrackTransport("previous")

      ACTION_NEXT_TRACK -> dispatchTrackTransport("next")`,
    );
  }

  // Upgrade lock-screen custom layout Previous / Next buttons so they skip tracks instead of ±10s seek
  if (out.includes('SessionCommand(ACTION_SEEK_BACKWARD, Bundle.EMPTY)')) {
    out = out.replace(
      `    // Add seek backward button if enabled
    if (currentOptions?.showSeekBackward == true) {
      customLayout.add(
        CommandButton.Builder(CommandButton.ICON_SKIP_BACK)
          .setDisplayName("Seek Backward")
          .setEnabled(true)
          .setSessionCommand(SessionCommand(ACTION_SEEK_BACKWARD, Bundle.EMPTY))
          .build()
      )
    }`,
      `    // Expose Previous Track button on lock screen / notification
    if (currentOptions?.showSeekBackward == true) {
      customLayout.add(
        CommandButton.Builder(CommandButton.ICON_PREVIOUS)
          .setDisplayName("Previous")
          .setEnabled(true)
          .setSessionCommand(SessionCommand(ACTION_PREVIOUS_TRACK, Bundle.EMPTY))
          .build()
      )
    }`,
    );
  }

  if (out.includes('SessionCommand(ACTION_SEEK_FORWARD, Bundle.EMPTY)')) {
    out = out.replace(
      `    // Add seek forward button if enabled
    if (currentOptions?.showSeekForward == true) {
      customLayout.add(
        CommandButton.Builder(CommandButton.ICON_SKIP_FORWARD)
          .setDisplayName("Seek Forward")
          .setEnabled(true)
          .setSessionCommand(SessionCommand(ACTION_SEEK_FORWARD, Bundle.EMPTY))
          .build()
      )
    }`,
      `    // Expose Next Track button on lock screen / notification
    if (currentOptions?.showSeekForward == true) {
      customLayout.add(
        CommandButton.Builder(CommandButton.ICON_NEXT)
          .setDisplayName("Next")
          .setEnabled(true)
          .setSessionCommand(SessionCommand(ACTION_NEXT_TRACK, Bundle.EMPTY))
          .build()
      )
    }`,
    );
  }

  // Wrap player.ref in ForwardingPlayer so Android 13+ Media Controls & Bluetooth Next/Prev call our dispatcher
  if (!out.includes('val sessionPlayer = object : ForwardingPlayer(player.ref)')) {
    out = out.replace(
      `      val session = MediaSession.Builder(this, player.ref)
        .setCallback(AudioMediaSessionCallback())
        .build()`,
      `      val sessionPlayer = object : ForwardingPlayer(player.ref) {
        override fun getAvailableCommands(): Player.Commands {
          return super.getAvailableCommands().buildUpon()
            .add(Player.COMMAND_SEEK_TO_PREVIOUS)
            .add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
            .add(Player.COMMAND_SEEK_TO_NEXT)
            .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
            .build()
        }

        override fun isCommandAvailable(command: Int): Boolean {
          return when (command) {
            Player.COMMAND_SEEK_TO_PREVIOUS,
            Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM,
            Player.COMMAND_SEEK_TO_NEXT,
            Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM -> true
            else -> super.isCommandAvailable(command)
          }
        }

        override fun hasPreviousMediaItem(): Boolean = true
        override fun hasNextMediaItem(): Boolean = true
        override fun seekToPrevious() { dispatchTrackTransport("previous") }
        override fun seekToPreviousMediaItem() { dispatchTrackTransport("previous") }
        override fun seekToNext() { dispatchTrackTransport("next") }
        override fun seekToNextMediaItem() { dispatchTrackTransport("next") }
      }

      val session = MediaSession.Builder(this, sessionPlayer)
        .setCallback(AudioMediaSessionCallback())
        .build()`,
    );
  }

  return out;
}

function patchMediaSessionCallbackKotlin(src) {
  let out = src;

  if (out.includes('.remove(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)')) {
    out = out.replace(
      `            // Remove track navigation commands
            .remove(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
            .remove(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
            .remove(Player.COMMAND_SEEK_TO_PREVIOUS)
            .remove(Player.COMMAND_SEEK_TO_NEXT)`,
      `            // Enable track navigation commands for Next / Previous track buttons
            .add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
            .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
            .add(Player.COMMAND_SEEK_TO_PREVIOUS)
            .add(Player.COMMAND_SEEK_TO_NEXT)`,
    );
  }

  if (!out.includes('ACTION_PREVIOUS_TRACK')) {
    out = out.replace(
      `            .add(SessionCommand(AudioControlsService.ACTION_SEEK_BACKWARD, Bundle.EMPTY))
            .add(SessionCommand(AudioControlsService.ACTION_SEEK_FORWARD, Bundle.EMPTY))`,
      `            .add(SessionCommand(AudioControlsService.ACTION_SEEK_BACKWARD, Bundle.EMPTY))
            .add(SessionCommand(AudioControlsService.ACTION_SEEK_FORWARD, Bundle.EMPTY))
            .add(SessionCommand(AudioControlsService.ACTION_PREVIOUS_TRACK, Bundle.EMPTY))
            .add(SessionCommand(AudioControlsService.ACTION_NEXT_TRACK, Bundle.EMPTY))`,
    );

    out = out.replace(
      `      AudioControlsService.ACTION_SEEK_BACKWARD -> {
        session.player.seekTo(session.player.currentPosition - AudioControlsService.SEEK_INTERVAL_MS)
      }`,
      `      AudioControlsService.ACTION_SEEK_BACKWARD -> {
        session.player.seekTo(session.player.currentPosition - AudioControlsService.SEEK_INTERVAL_MS)
      }
      AudioControlsService.ACTION_NEXT_TRACK -> {
        session.player.seekToNextMediaItem()
      }
      AudioControlsService.ACTION_PREVIOUS_TRACK -> {
        session.player.seekToPreviousMediaItem()
      }`,
    );
  }

  // Ensure both SDK 58+ and legacy MediaSessionCallback expose Stop/End command cleanly
  if (!out.includes('Player.COMMAND_STOP')) {
    out = out.replace(
      '        .add(Player.COMMAND_SEEK_BACK)',
      `        .add(Player.COMMAND_SEEK_BACK)
        .add(Player.COMMAND_STOP)`,
    );
  }
  if (!out.includes('AudioControlsService.ACTION_STOP_TRACK')) {
    out = out.replace(
      `        .add(SessionCommand(AudioControlsService.ACTION_SEEK_BACKWARD, Bundle.EMPTY))
        .add(SessionCommand(AudioControlsService.ACTION_SEEK_FORWARD, Bundle.EMPTY))`,
      `        .add(SessionCommand(AudioControlsService.ACTION_SEEK_BACKWARD, Bundle.EMPTY))
        .add(SessionCommand(AudioControlsService.ACTION_SEEK_FORWARD, Bundle.EMPTY))
        .add(SessionCommand(AudioControlsService.ACTION_STOP_TRACK, Bundle.EMPTY))`,
    );
    out = out.replace(
      `      AudioControlsService.ACTION_PREVIOUS_TRACK -> {
        service.previousTrack()
        Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }`,
      `      AudioControlsService.ACTION_PREVIOUS_TRACK -> {
        service.previousTrack()
        Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
      AudioControlsService.ACTION_STOP_TRACK -> {
        service.stopPlaybackSession()
        Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }`,
    );
  }

  return out;
}

function findExpoAudioAndroidDir(projectRoot) {
  try {
    const pkgPath = require.resolve('expo-audio/package.json', {
      paths: [projectRoot, path.resolve(projectRoot, '../..')],
    });
    return path.join(path.dirname(pkgPath), 'android', 'src', 'main', 'java', 'expo', 'modules', 'audio', 'service');
  } catch {
    return null;
  }
}

const withLockscreenControls = (config) =>
  withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const serviceDir = findExpoAudioAndroidDir(modConfig.modRequest.projectRoot);
      if (serviceDir && fs.existsSync(serviceDir)) {
        const serviceKt = path.join(serviceDir, 'AudioControlsService.kt');
        const callbackKt = path.join(serviceDir, 'AudioMediaSessionCallback.kt');
        if (fs.existsSync(serviceKt)) {
          const orig = fs.readFileSync(serviceKt, 'utf8');
          const patched = patchAudioControlsServiceKotlin(orig);
          if (patched !== orig) fs.writeFileSync(serviceKt, patched, 'utf8');
        }
        if (fs.existsSync(callbackKt)) {
          const orig = fs.readFileSync(callbackKt, 'utf8');
          const patched = patchMediaSessionCallbackKotlin(orig);
          if (patched !== orig) fs.writeFileSync(callbackKt, patched, 'utf8');
        }
      }
      return modConfig;
    },
  ]);

module.exports = withLockscreenControls;
module.exports.patchAudioControlsServiceKotlin = patchAudioControlsServiceKotlin;
module.exports.patchMediaSessionCallbackKotlin = patchMediaSessionCallbackKotlin;
