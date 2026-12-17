// Pure call-ringtone model. No React Native imports so node tests can use it.

export interface BuiltInRingtone {
  id: string;
  name: string;
  subtitle: string;
  /** Android res/raw resource name used by the native incoming-call ring. */
  nativeRawName: string;
  /** Key in the bundled JS asset map used by the preview/fallback player. */
  assetKey: string;
}

export const BUILT_IN_RINGTONES: BuiltInRingtone[] = [
  {
    id: 'gentle-chime',
    name: 'Gentle Chime',
    subtitle: 'Soft romantic bells',
    nativeRawName: 'ringtone_gentle_chime',
    assetKey: 'gentleChime',
  },
  {
    id: 'classic-bell',
    name: 'Classic Telephone',
    subtitle: 'Warm double bell',
    nativeRawName: 'aryas_ringtone_classic_bell',
    assetKey: 'classicBell',
  },
  {
    id: 'soft-romantic',
    name: 'Soft Romantic',
    subtitle: 'Slow warm melody',
    nativeRawName: 'aryas_ringtone_soft_romantic',
    assetKey: 'softRomantic',
  },
  {
    id: 'digital-tone',
    name: 'Digital Tone',
    subtitle: 'Modern electronic pulses',
    nativeRawName: 'aryas_ringtone_digital_tone',
    assetKey: 'digitalTone',
  },
  {
    id: 'elegant-bell',
    name: 'Elegant Bell',
    subtitle: 'Bright glass bell',
    nativeRawName: 'aryas_ringtone_elegant_bell',
    assetKey: 'elegantBell',
  },
  {
    id: 'minimal-pulse',
    name: 'Minimal Ring',
    subtitle: 'Clean soft pulses',
    nativeRawName: 'aryas_ringtone_minimal_pulse',
    assetKey: 'minimalPulse',
  },
];

export const DEFAULT_RINGTONE_ID = 'gentle-chime';

export interface CustomRingtone {
  id: string;
  name: string;
  fileName: string;
  /** App-private file URI of the imported audio copy. */
  uri: string;
  mimeType: string;
  sizeBytes: number;
  addedAt: string;
}

export interface CallRingtonePrefs {
  selectedRingtoneId: string;
  vibrationEnabled: boolean;
  customRingtones: CustomRingtone[];
}

export const DEFAULT_CALL_RINGTONE_PREFS: CallRingtonePrefs = {
  selectedRingtoneId: DEFAULT_RINGTONE_ID,
  vibrationEnabled: true,
  customRingtones: [],
};

export const SUPPORTED_RINGTONE_EXTENSIONS = ['mp3', 'm4a', 'aac', 'wav', 'ogg'] as const;
export const MAX_CUSTOM_RINGTONE_BYTES = 15 * 1024 * 1024;

export function isSupportedRingtoneFileName(fileName: string): boolean {
  const clean = fileName.trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  if (dot < 0) return false;
  const ext = clean.slice(dot + 1);
  return (SUPPORTED_RINGTONE_EXTENSIONS as readonly string[]).includes(ext);
}

export function validateCustomRingtoneFile(params: {
  fileName: string;
  sizeBytes: number;
}): { ok: true } | { ok: false; error: string } {
  if (!isSupportedRingtoneFileName(params.fileName)) {
    return {
      ok: false,
      error: `Unsupported file type. Choose ${SUPPORTED_RINGTONE_EXTENSIONS.join(', ').toUpperCase()}.`,
    };
  }
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return { ok: false, error: 'The selected audio file is empty or unreadable.' };
  }
  if (params.sizeBytes > MAX_CUSTOM_RINGTONE_BYTES) {
    return { ok: false, error: 'The ringtone is too large. Choose a file under 15 MB.' };
  }
  return { ok: true };
}

function sanitizeCustomRingtone(raw: unknown): CustomRingtone | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (
    typeof rec.id !== 'string' ||
    typeof rec.name !== 'string' ||
    typeof rec.uri !== 'string' ||
    !rec.id ||
    !rec.uri
  ) {
    return null;
  }
  const name = rec.name.trim() || 'Custom ringtone';
  return {
    id: rec.id,
    name,
    fileName: typeof rec.fileName === 'string' ? rec.fileName : name,
    uri: rec.uri,
    mimeType: typeof rec.mimeType === 'string' ? rec.mimeType : 'audio/*',
    sizeBytes: typeof rec.sizeBytes === 'number' && Number.isFinite(rec.sizeBytes) ? rec.sizeBytes : 0,
    addedAt: typeof rec.addedAt === 'string' ? rec.addedAt : new Date(0).toISOString(),
  };
}

/** Repair stored prefs: bad ids fall back to a built-in tone, custom rows are validated. */
export function normalizeCallRingtonePrefs(raw: unknown): CallRingtonePrefs {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const customRingtones = Array.isArray(rec.customRingtones)
    ? rec.customRingtones.map(sanitizeCustomRingtone).filter((x): x is CustomRingtone => x !== null)
    : [];
  const builtInIds = new Set(BUILT_IN_RINGTONES.map((r) => r.id));
  const requested =
    typeof rec.selectedRingtoneId === 'string' ? rec.selectedRingtoneId.trim() : '';
  const selectionValid =
    builtInIds.has(requested) || customRingtones.some((r) => r.id === requested);
  return {
    selectedRingtoneId: selectionValid ? requested : DEFAULT_RINGTONE_ID,
    vibrationEnabled: rec.vibrationEnabled !== false,
    customRingtones,
  };
}

export interface RingtoneDisplayInfo {
  id: string;
  name: string;
  subtitle: string;
  kind: 'builtin' | 'custom';
}

export function getRingtoneDisplayInfo(
  prefs: CallRingtonePrefs,
  id: string = prefs.selectedRingtoneId,
): RingtoneDisplayInfo {
  const builtIn = BUILT_IN_RINGTONES.find((r) => r.id === id);
  if (builtIn) {
    return { id: builtIn.id, name: builtIn.name, subtitle: builtIn.subtitle, kind: 'builtin' };
  }
  const custom = prefs.customRingtones.find((r) => r.id === id);
  if (custom) {
    return { id: custom.id, name: custom.name, subtitle: 'Custom ringtone', kind: 'custom' };
  }
  const fallback = BUILT_IN_RINGTONES[0];
  return {
    id: fallback.id,
    name: fallback.name,
    subtitle: fallback.subtitle,
    kind: 'builtin',
  };
}

export type RingtoneTarget =
  | { kind: 'builtin'; id: string; nativeRawName: string; assetKey: string }
  | { kind: 'custom'; id: string; uri: string };

/** Resolve the selected ringtone to a playable target for native and JS ringers. */
export function resolveRingtoneTarget(
  prefs: CallRingtonePrefs,
  id: string = prefs.selectedRingtoneId,
): RingtoneTarget {
  const builtIn = BUILT_IN_RINGTONES.find((r) => r.id === id);
  if (builtIn) {
    return {
      kind: 'builtin',
      id: builtIn.id,
      nativeRawName: builtIn.nativeRawName,
      assetKey: builtIn.assetKey,
    };
  }
  const custom = prefs.customRingtones.find((r) => r.id === id);
  if (custom) {
    return { kind: 'custom', id: custom.id, uri: custom.uri };
  }
  const fallback = BUILT_IN_RINGTONES[0];
  return {
    kind: 'builtin',
    id: fallback.id,
    nativeRawName: fallback.nativeRawName,
    assetKey: fallback.assetKey,
  };
}

/** Rename a custom tone. Bad or empty names keep the old name. */
export function renameCustomRingtonePrefs(
  prefs: CallRingtonePrefs,
  customId: string,
  newName: string,
): CallRingtonePrefs {
  const clean = newName.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!clean) return prefs;
  return {
    ...prefs,
    customRingtones: prefs.customRingtones.map((r) =>
      r.id === customId ? { ...r, name: clean } : r,
    ),
  };
}

/** Remove a custom tone and repair selection when the removed tone was selected. */
export function removeCustomRingtonePrefs(
  prefs: CallRingtonePrefs,
  customId: string,
): CallRingtonePrefs {
  const customRingtones = prefs.customRingtones.filter((r) => r.id !== customId);
  return {
    ...prefs,
    customRingtones,
    selectedRingtoneId:
      prefs.selectedRingtoneId === customId ? DEFAULT_RINGTONE_ID : prefs.selectedRingtoneId,
  };
}
