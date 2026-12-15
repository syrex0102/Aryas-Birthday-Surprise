type BackgroundMusicControls = {
  isPlaying: () => boolean;
  pause: () => void;
  resume: () => void;
};

let backgroundControls: BackgroundMusicControls | null = null;
let foregroundStopper: (() => void) | null = null;
let activeForegroundPause: (() => void) | null = null;
let resumeBackgroundAfterForegroundAudio = false;
const activeForegroundTokens = new Set<symbol>();

/**
 * Registers the active foreground cue stopper (such as CakeAnimation piano) so starting
 * any music track stops the foreground cue cleanly with zero overlapping audio.
 */
export function registerForegroundAudioStopper(stop: () => void): () => void {
  foregroundStopper = stop;
  return () => {
    if (foregroundStopper === stop) {
      foregroundStopper = null;
    }
  };
}

/** Stops any playing foreground cue and cancels automatic background resume. */
export function stopForegroundAudio(): void {
  resumeBackgroundAfterForegroundAudio = false;
  activeForegroundTokens.clear();
  try {
    activeForegroundPause?.();
  } catch {
    // Ignore pause cleanup errors
  }
  activeForegroundPause = null;
  foregroundStopper?.();
}

/**
 * Pauses any active foreground voice/video player and background music before
 * capturing voice audio or switching exclusive playback surfaces.
 */
export function pauseActiveForegroundAudio(): void {
  if (backgroundControls?.isPlaying()) {
    try {
      backgroundControls.pause();
    } catch {
      // Ignore background pause errors
    }
  }
  stopForegroundAudio();
}

/**
 * Registers the persistent background song player so foreground celebration cues
 * can temporarily yield audio focus without clashing or leaving the UI out of sync.
 */
export function registerBackgroundMusic(controls: BackgroundMusicControls): () => void {
  backgroundControls = controls;
  return () => {
    if (backgroundControls === controls) {
      backgroundControls = null;
    }
  };
}

/** Clears any pending automatic resume after a manual user action or background transition. */
export function clearPendingBackgroundResume(): void {
  resumeBackgroundAfterForegroundAudio = false;
}

/**
 * Pauses active background music while a short celebration cue or foreground media plays.
 * Optionally accepts an `onPause` handler so subsequent foreground audio/recording cues
 * can yield playback cleanly.
 */
export function beginForegroundAudio(onPause?: () => void): () => void {
  if (onPause) {
    if (activeForegroundPause && activeForegroundPause !== onPause) {
      try {
        activeForegroundPause();
      } catch {
        // Ignore prior foreground pause errors
      }
    }
    activeForegroundPause = onPause;
    if (backgroundControls?.isPlaying()) {
      resumeBackgroundAfterForegroundAudio = false;
      try {
        backgroundControls.pause();
      } catch {
        // Ignore background pause errors
      }
    }
    return () => {
      if (activeForegroundPause === onPause) {
        activeForegroundPause = null;
      }
    };
  }

  const token = Symbol('foreground-audio');
  activeForegroundTokens.add(token);

  if (backgroundControls?.isPlaying()) {
    resumeBackgroundAfterForegroundAudio = true;
    backgroundControls.pause();
  }

  return () => {
    if (!activeForegroundTokens.delete(token)) return;
    if (activeForegroundTokens.size === 0 && resumeBackgroundAfterForegroundAudio) {
      resumeBackgroundAfterForegroundAudio = false;
      backgroundControls?.resume();
    }
  };
}
