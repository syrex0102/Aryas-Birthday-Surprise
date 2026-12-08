import type { PairingInvitation, VaultDevice } from './VaultSyncService';

export const BOOTSTRAP_PREFIX = 'arya-vault-bootstrap:v2:';
export const PAIRING_PREFIX = 'arya-vault-pair:v1:';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FINGERPRINT_REGEX = /^[A-F0-9]{20}$/;
const BOOTSTRAP_REGEX = /^arya-vault-bootstrap:v2:([0-9a-f-]{36}):([A-Za-z0-9+/=]{43,44})$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function isValidFingerprint(value: unknown): value is string {
  return typeof value === 'string' && FINGERPRINT_REGEX.test(value.trim());
}

export function parseBootstrapCode(data: string): { vaultId: string; contentKeyBase64: string } | null {
  const trimmed = data.trim();
  const match = BOOTSTRAP_REGEX.exec(trimmed);
  if (!match) return null;
  const [, vaultId, contentKeyBase64] = match;
  if (!isValidUuid(vaultId)) return null;
  return { vaultId: vaultId.trim(), contentKeyBase64 };
}

export function hasValidPairingInvitationShape(value: unknown): value is PairingInvitation {
  if (!value || typeof value !== 'object') return false;
  const invitation = value as Partial<PairingInvitation>;
  return (
    invitation.version === 1 &&
    isValidUuid(invitation.vaultId) &&
    isValidUuid(invitation.invitationId) &&
    isValidUuid(invitation.primaryDeviceId) &&
    typeof invitation.token === 'string' &&
    invitation.token.trim().length >= 16 &&
    typeof invitation.primarySigningPublicKeyset === 'string' &&
    invitation.primarySigningPublicKeyset.trim().length > 0 &&
    isValidFingerprint(invitation.primaryFingerprint) &&
    typeof invitation.expiresAt === 'string' &&
    Number.isFinite(Date.parse(invitation.expiresAt))
  );
}

export function parsePairingCode(data: string, nowMs: number = Date.now()): PairingInvitation {
  const trimmed = data.trim();
  if (!trimmed.startsWith(PAIRING_PREFIX)) {
    throw new Error('This QR code is not a private-vault pairing invitation.');
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(decodeURIComponent(trimmed.slice(PAIRING_PREFIX.length)));
  } catch {
    throw new Error('The pairing invitation is malformed.');
  }
  if (!hasValidPairingInvitationShape(decoded)) {
    throw new Error('The pairing invitation is malformed.');
  }
  if (Date.parse(decoded.expiresAt) <= nowMs) {
    throw new Error('This pairing invitation has expired. Request a new invitation on the primary device.');
  }
  return decoded;
}

export type ParsedQrPayload =
  | { kind: 'bootstrap'; data: string; vaultId: string; contentKeyBase64: string }
  | { kind: 'pairing'; data: string; invitation: PairingInvitation };

export function parseProvisioningOrPairingCode(
  rawData: string,
  nowMs: number = Date.now(),
): ParsedQrPayload {
  const trimmed = rawData.trim();
  const bootstrapMatch = parseBootstrapCode(trimmed);
  if (bootstrapMatch) {
    return {
      kind: 'bootstrap',
      data: trimmed,
      vaultId: bootstrapMatch.vaultId,
      contentKeyBase64: bootstrapMatch.contentKeyBase64,
    };
  }
  if (trimmed.startsWith(PAIRING_PREFIX)) {
    return {
      kind: 'pairing',
      data: trimmed,
      invitation: parsePairingCode(trimmed, nowMs),
    };
  }
  throw new Error('This QR code is not a valid private-vault setup or pairing invitation.');
}

export function extractQrDataFromScanResults(
  results: ReadonlyArray<{ type?: unknown; data?: unknown; raw?: unknown }>,
): string | null {
  for (const code of results) {
    if (!code || typeof code !== 'object') continue;
    const rawType = code.type;
    const candidate =
      typeof code.data === 'string' && code.data.trim().length > 0
        ? code.data
        : typeof code.raw === 'string' && code.raw.trim().length > 0
          ? code.raw
          : null;
    if (!candidate) continue;
    const isQrType =
      rawType === 'qr' ||
      rawType === 256 ||
      rawType === '256' ||
      rawType === 'org.iso.QRCode' ||
      (typeof rawType === 'string' && rawType.toLowerCase().includes('qr'));
    const trimmed = candidate.trim();
    if (isQrType || trimmed.startsWith(BOOTSTRAP_PREFIX) || trimmed.startsWith(PAIRING_PREFIX)) {
      return candidate;
    }
  }
  return null;
}

export const MAX_VAULT_DEVICES = 5;
export const MAX_PAIRED_DEVICES = MAX_VAULT_DEVICES - 1;

export function hasReachedDeviceLimit(devices: ReadonlyArray<Pick<VaultDevice, 'deviceId' | 'active'>>): boolean {
  return devices.length >= MAX_PAIRED_DEVICES;
}

export function formatPrivateVaultError(error: unknown, fallback: string): string {
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code ?? '')
    : '';
  const rawMessage = error instanceof Error
    ? error.message
    : typeof error === 'object' && error !== null && 'message' in error && typeof (error as { message?: unknown }).message === 'string'
      ? (error as { message: string }).message
      : '';

  switch (code) {
    case 'USER_CANCELLED':
      return 'Fingerprint confirmation was cancelled. Try again when ready.';
    case 'BIOMETRIC_ENROLLMENT_CHANGED':
      return 'Biometric enrollment changed. Set up this phone again with the saved bootstrap code or an authorized device invitation.';
    case 'BIOMETRIC_TIMEOUT':
      return 'Fingerprint confirmation timed out. Please try again.';
    case 'BIOMETRIC_LOCKOUT':
      return 'Too many failed fingerprint attempts. Wait a moment and try again.';
    case 'BIOMETRIC_LOCKOUT_PERMANENT':
      return 'Biometric unlock is locked. Unlock your phone with your screen lock, then try again.';
    case 'BIOMETRIC_NOT_ENROLLED':
      return 'Enroll a strong fingerprint in Android Settings before continuing.';
    case 'BIOMETRIC_UNAVAILABLE':
      return 'Strong biometric hardware is currently unavailable on this device.';
    case 'BIOMETRIC_SECURITY_UPDATE_REQUIRED':
      return 'A device security update is required before fingerprint protection can be used.';
    case 'VAULT_AUTH_IN_PROGRESS':
      return 'Biometric verification is already in progress. Complete or cancel the prompt first.';
    case 'VAULT_ALREADY_PROVISIONED':
      return 'This device is already registered. Close this screen and tap Arya seven times to unlock.';
    case 'VAULT_KEY_AUTH_FAILED':
      return 'Android Keystore did not authorize the fingerprint-protected key. Please try confirming your fingerprint again.';
    case 'VAULT_KEY_UNAVAILABLE':
      return 'The hardware security key for this device could not be accessed. Restart the app and try again.';
    case 'VAULT_PAIRING_IDENTITY_MISSING':
      return 'No pending pairing identity exists on this device. Scan a new pairing invitation to start again.';
    case 'VAULT_PAIRING_INTERRUPTED':
      return 'Fingerprint verification was interrupted before saving this device. Tap Finish pairing to try again.';
    default:
      break;
  }

  const normalized = rawMessage.toLowerCase();
  if (normalized.includes('paired_device_limit_reached')) {
    return 'Five devices are already linked to this vault. Revoke an existing device before adding another phone.';
  }
  if (normalized.includes('paired_device_not_found')) {
    return 'This paired device is missing or was already revoked.';
  }
  if (normalized.includes('primary_device_not_authorized')) {
    return 'Only the primary device can authorize or revoke paired devices.';
  }
  if (normalized.includes('approved_pairing_request_not_found')) {
    return 'This pairing request is no longer approved or was revoked.';
  }
  if (normalized.includes('device_revoked')) {
    return 'Access for this shared device was revoked by the primary phone.';
  }
  if (normalized.includes('device_already_registered')) {
    return 'This device is already registered to a vault.';
  }
  if (normalized.includes('invitation_invalid_expired_or_used')) {
    return 'This pairing invitation is invalid, has expired, or has already been used.';
  }
  if (normalized.includes('pairing_request_invalid_expired_or_resolved')) {
    return 'This pairing request has expired or was already resolved.';
  }
  if (
    normalized.includes('keystoreoperation') ||
    normalized.includes('operation.rs') ||
    normalized.includes('keystoreexception') ||
    normalized.includes('key user not authenticated') ||
    normalized.includes('androidkeystore')
  ) {
    return 'Android Keystore could not authorize the fingerprint-protected key. Please try again.';
  }

  return rawMessage.trim().length > 0 ? rawMessage : fallback;
}
