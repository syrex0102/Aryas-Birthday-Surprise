export interface ActiveCallSessionClaim {
  callId: string;
  vaultId: string;
  deviceId: string;
  callType: 'voice' | 'video';
  status: 'ringing' | 'connecting' | 'connected';
  activatedAtMs: number;
}

export interface BackgroundTransitionInput {
  unlocked: boolean;
  provisioningVisible: boolean;
  pairingVisible: boolean;
  externalActivity: 'picker' | 'share' | 'permission' | null;
  activeCall: ActiveCallSessionClaim | null;
}

export interface BackgroundTransitionDecision {
  preserveUnlockInMemory: boolean;
  shouldClearPrivateContent: boolean;
  shouldLockVault: boolean;
  restorePairingOnActive: boolean;
}

/**
 * Pure security decision for AppState backgrounding/permission transitions:
 * - Normally clears private content & locks if unauthenticated flows are active.
 * - During an authenticated active voice/video call (or verified runtime camera/mic
 *   permission prompt for that unlocked call), preserves the active in-memory session
 *   so ongoing calls are not interrupted by repeated fingerprint prompts.
 * - Never disables biometric lock when no legitimate call is active.
 */
export function evaluateBackgroundTransition(
  input: BackgroundTransitionInput,
): BackgroundTransitionDecision {
  const sharingFromPairing = input.externalActivity === 'share' && input.pairingVisible;
  const hasVerifiedActiveCall =
    input.unlocked &&
    input.activeCall !== null &&
    (input.activeCall.status === 'ringing' ||
      input.activeCall.status === 'connecting' ||
      input.activeCall.status === 'connected');

  if (hasVerifiedActiveCall) {
    return {
      preserveUnlockInMemory: true,
      shouldClearPrivateContent: false,
      shouldLockVault: false,
      restorePairingOnActive: sharingFromPairing,
    };
  }

  if (
    input.unlocked &&
    (input.externalActivity === 'permission' ||
      input.externalActivity === 'picker' ||
      (input.externalActivity === 'share' && !input.pairingVisible))
  ) {
    return {
      preserveUnlockInMemory: true,
      shouldClearPrivateContent: false,
      shouldLockVault: false,
      restorePairingOnActive: false,
    };
  }

  if (input.externalActivity === 'picker' && !input.unlocked && input.provisioningVisible) {
    return {
      preserveUnlockInMemory: false,
      shouldClearPrivateContent: false,
      shouldLockVault: false,
      restorePairingOnActive: false,
    };
  }

  const canResumeAfterQuickReturn =
    input.unlocked &&
    !input.provisioningVisible &&
    (!input.pairingVisible || sharingFromPairing);

  if (canResumeAfterQuickReturn) {
    // Ordinary temporary app switching (e.g. Android Home / Recents within the
    // configured biometric inactivity timeout) must preserve the unlocked UI and
    // navigation tree in memory so tabs/stack routes, drafts, scroll positions,
    // and canvas state are never unmounted or reset to Home. Timeout expiration
    // and cold restarts still enforce full lock + 7-tap + fingerprint auth.
    return {
      preserveUnlockInMemory: true,
      shouldClearPrivateContent: false,
      shouldLockVault: false,
      restorePairingOnActive: sharingFromPairing,
    };
  }

  return {
    preserveUnlockInMemory: false,
    shouldClearPrivateContent: false,
    shouldLockVault: true,
    restorePairingOnActive: false,
  };
}

/**
 * Determines whether the 30-minute inactivity timer should lock the vault now
 * or defer until an active call concludes.
 */
export function shouldLockOnInactivityTick(activeCall: ActiveCallSessionClaim | null): boolean {
  if (!activeCall) return true;
  return !(
    activeCall.status === 'ringing' ||
    activeCall.status === 'connecting' ||
    activeCall.status === 'connected'
  );
}

/**
 * Determines whether ending/rejecting/disconnecting a call must immediately lock
 * protected content (e.g., app was backgrounded during the call and call ended offline/background).
 */
export function shouldLockImmediatelyWhenCallEnds(appState: string): boolean {
  return appState !== 'active';
}
