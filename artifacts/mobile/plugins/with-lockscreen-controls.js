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

  if (!out.includes('ACTION_NEXT_TRACK =')) {
    out = out.replace(
      `    const val ACTION_SEEK_FORWARD = "expo.modules.audio.action.SEEK_FORWARD"
    const val ACTION_SEEK_BACKWARD = "expo.modules.audio.action.SEEK_REWIND"`,
      `    const val ACTION_SEEK_FORWARD = "expo.modules.audio.action.SEEK_FORWARD"
    const val ACTION_SEEK_BACKWARD = "expo.modules.audio.action.SEEK_REWIND"
    const val ACTION_NEXT_TRACK = "expo.modules.audio.action.NEXT_TRACK"
    const val ACTION_PREVIOUS_TRACK = "expo.modules.audio.action.PREVIOUS_TRACK"
    const val BROADCAST_LOCKSCREEN_TRANSPORT = "${LOCKSCREEN_ACTION}"`,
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
