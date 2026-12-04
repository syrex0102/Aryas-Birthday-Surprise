type BackgroundMusicControls = {
  isPlaying: () => boolean;
  pause: () => void;
  resume: () => void;
};

let backgroundControls: BackgroundMusicControls | null = null;
let resumeBackgroundAfterForegroundAudio = false;
const activeForegroundTokens = new Set<symbol>();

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
 * Pauses active background music while a short celebration cue plays and returns
 * a cleanup callback that resumes background playback if appropriate.
 */
export function beginForegroundAudio(): () => void {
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
