const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  withStringsXml,
} = require('expo/config-plugins');

const DISGUISE_MANIFEST_PRESETS = [
  {
    id: 'default',
    aliasSuffix: '.MainActivityDefault',
    labelRef: '@string/app_name',
    iconRef: '@mipmap/ic_launcher',
    roundIconRef: '@mipmap/ic_launcher',
    defaultEnabled: true,
  },
  {
    id: 'simtool',
    aliasSuffix: '.MainActivitySimTool',
    stringKey: 'app_disguise_simtool',
    stringValue: 'SimTool',
    labelRef: '@string/app_disguise_simtool',
    mipmapName: 'ic_disguise_simtool',
    iconRef: '@mipmap/ic_disguise_simtool',
    roundIconRef: '@mipmap/ic_disguise_simtool',
    defaultEnabled: false,
  },
  {
    id: 'weather',
    aliasSuffix: '.MainActivityWeather',
    stringKey: 'app_disguise_weather',
    stringValue: 'Weather',
    labelRef: '@string/app_disguise_weather',
    mipmapName: 'ic_disguise_weather',
    iconRef: '@mipmap/ic_disguise_weather',
    roundIconRef: '@mipmap/ic_disguise_weather',
    defaultEnabled: false,
  },
  {
    id: 'calculator',
    aliasSuffix: '.MainActivityCalculator',
    stringKey: 'app_disguise_calculator',
    stringValue: 'Calculator',
    labelRef: '@string/app_disguise_calculator',
    mipmapName: 'ic_disguise_calculator',
    iconRef: '@mipmap/ic_disguise_calculator',
    roundIconRef: '@mipmap/ic_disguise_calculator',
    defaultEnabled: false,
  },
  {
    id: 'notes',
    aliasSuffix: '.MainActivityNotes',
    stringKey: 'app_disguise_notes',
    stringValue: 'Notes',
    labelRef: '@string/app_disguise_notes',
    mipmapName: 'ic_disguise_notes',
    iconRef: '@mipmap/ic_disguise_notes',
    roundIconRef: '@mipmap/ic_disguise_notes',
    defaultEnabled: false,
  },
  {
    id: 'calendar',
    aliasSuffix: '.MainActivityCalendar',
    stringKey: 'app_disguise_calendar',
    stringValue: 'Calendar',
    labelRef: '@string/app_disguise_calendar',
    mipmapName: 'ic_disguise_calendar',
    iconRef: '@mipmap/ic_disguise_calendar',
    roundIconRef: '@mipmap/ic_disguise_calendar',
    defaultEnabled: false,
  },
  {
    id: 'clock',
    aliasSuffix: '.MainActivityClock',
    stringKey: 'app_disguise_clock',
    stringValue: 'Clock',
    labelRef: '@string/app_disguise_clock',
    mipmapName: 'ic_disguise_clock',
    iconRef: '@mipmap/ic_disguise_clock',
    roundIconRef: '@mipmap/ic_disguise_clock',
    defaultEnabled: false,
  },
  {
    id: 'files',
    aliasSuffix: '.MainActivityFiles',
    stringKey: 'app_disguise_files',
    stringValue: 'Files',
    labelRef: '@string/app_disguise_files',
    mipmapName: 'ic_disguise_files',
    iconRef: '@mipmap/ic_disguise_files',
    roundIconRef: '@mipmap/ic_disguise_files',
    defaultEnabled: false,
  },
  {
    id: 'settings',
    aliasSuffix: '.MainActivitySettings',
    stringKey: 'app_disguise_settings',
    stringValue: 'Settings',
    labelRef: '@string/app_disguise_settings',
    mipmapName: 'ic_disguise_settings',
    iconRef: '@mipmap/ic_disguise_settings',
    roundIconRef: '@mipmap/ic_disguise_settings',
    defaultEnabled: false,
  },
  {
    id: 'compass',
    aliasSuffix: '.MainActivityCompass',
    stringKey: 'app_disguise_compass',
    stringValue: 'Compass',
    labelRef: '@string/app_disguise_compass',
    mipmapName: 'ic_disguise_compass',
    iconRef: '@mipmap/ic_disguise_compass',
    roundIconRef: '@mipmap/ic_disguise_compass',
    defaultEnabled: false,
  },
  {
    id: 'recorder',
    aliasSuffix: '.MainActivityRecorder',
    stringKey: 'app_disguise_recorder',
    stringValue: 'Recorder',
    labelRef: '@string/app_disguise_recorder',
    mipmapName: 'ic_disguise_recorder',
    iconRef: '@mipmap/ic_disguise_recorder',
    roundIconRef: '@mipmap/ic_disguise_recorder',
    defaultEnabled: false,
  },
  {
    id: 'scanner',
    aliasSuffix: '.MainActivityScanner',
    stringKey: 'app_disguise_scanner',
    stringValue: 'Scanner',
    labelRef: '@string/app_disguise_scanner',
    mipmapName: 'ic_disguise_scanner',
    iconRef: '@mipmap/ic_disguise_scanner',
    roundIconRef: '@mipmap/ic_disguise_scanner',
    defaultEnabled: false,
  },
  {
    id: 'updater',
    aliasSuffix: '.MainActivityUpdater',
    stringKey: 'app_disguise_updater',
    stringValue: 'System Update',
    labelRef: '@string/app_disguise_updater',
    mipmapName: 'ic_disguise_updater',
    iconRef: '@mipmap/ic_disguise_updater',
    roundIconRef: '@mipmap/ic_disguise_updater',
    defaultEnabled: false,
  },
];

function isLauncherIntentFilter(intentFilter) {
  const actions = Array.isArray(intentFilter?.action) ? intentFilter.action : [];
  const categories = Array.isArray(intentFilter?.category) ? intentFilter.category : [];
  const hasMain = actions.some((a) => a?.$?.['android:name'] === 'android.intent.action.MAIN');
  const hasLauncher = categories.some(
    (c) => c?.$?.['android:name'] === 'android.intent.category.LAUNCHER',
  );
  return hasMain && hasLauncher;
}

/**
 * Configures AndroidManifest.xml with one activity-alias per disguise preset so the
 * launcher icon and app name can be switched cleanly at runtime without duplicate icons.
 */
function applyDisguiseManifest(manifest) {
  const application = manifest?.manifest?.application?.[0];
  if (!application) return manifest;

  const activities = Array.isArray(application.activity) ? application.activity : [];
  const mainActivity = activities.find((act) => {
    const name = act?.$?.['android:name'];
    return name === '.MainActivity' || (typeof name === 'string' && name.endsWith('.MainActivity'));
  });

  if (mainActivity) {
    const mainName = mainActivity.$['android:name'];
    mainActivity.$['android:exported'] = 'true';
    if (Array.isArray(mainActivity['intent-filter'])) {
      mainActivity['intent-filter'] = mainActivity['intent-filter'].filter(
        (filter) => !isLauncherIntentFilter(filter),
      );
    }

    const defaultAppIcon = application.$?.['android:icon'] || '@mipmap/ic_launcher';
    const defaultAppRoundIcon = application.$?.['android:roundIcon'] || defaultAppIcon;

    const managedNames = new Set(DISGUISE_MANIFEST_PRESETS.map((p) => p.aliasSuffix));
    const existingAliases = Array.isArray(application['activity-alias'])
      ? application['activity-alias'].filter((alias) => !managedNames.has(alias?.$?.['android:name']))
      : [];

    const generatedAliases = DISGUISE_MANIFEST_PRESETS.map((preset) => {
      const resolvedIcon = preset.id === 'default' ? defaultAppIcon : preset.iconRef;
      const resolvedRoundIcon =
        preset.id === 'default' ? defaultAppRoundIcon : preset.roundIconRef;
      return {
        $: {
          'android:name': preset.aliasSuffix,
          'android:enabled': preset.defaultEnabled ? 'true' : 'false',
          'android:exported': 'true',
          'android:icon': resolvedIcon,
          'android:roundIcon': resolvedRoundIcon,
          'android:label': preset.labelRef,
          'android:targetActivity': mainName,
        },
        'intent-filter': [
          {
            action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
            category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
          },
        ],
      };
    });

    application['activity-alias'] = [...existingAliases, ...generatedAliases];
  }

  return manifest;
}

function roundedRectPath(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  return [
    `M ${x + rr} ${y}`,
    `L ${x + w - rr} ${y}`,
    `Q ${x + w} ${y} ${x + w} ${y + rr}`,
    `L ${x + w} ${y + h - rr}`,
    `Q ${x + w} ${y + h} ${x + w - rr} ${y + h}`,
    `L ${x + rr} ${y + h}`,
    `Q ${x} ${y + h} ${x} ${y + h - rr}`,
    `L ${x} ${y + rr}`,
    `Q ${x} ${y} ${x + rr} ${y}`,
    'Z',
  ].join(' ');
}

function circlePath(cx, cy, r) {
  const k = Number((r * 0.55228475).toFixed(3));
  return [
    `M ${cx} ${cy - r}`,
    `C ${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy}`,
    `C ${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r}`,
    `C ${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy}`,
    `C ${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r}`,
    'Z',
  ].join(' ');
}

function buildAdaptiveXml(fgName, bgName) {
  return `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@drawable/${bgName}" />
  <foreground android:drawable="@drawable/${fgName}" />
</adaptive-icon>
`;
}

function buildVectorXml(paths) {
  const body = paths
    .map((item) => {
      const attrs = [
        item.fillColor ? `android:fillColor="${item.fillColor}"` : null,
        item.strokeColor ? `android:strokeColor="${item.strokeColor}"` : null,
        item.strokeWidth ? `android:strokeWidth="${item.strokeWidth}"` : null,
        item.strokeLineCap ? `android:strokeLineCap="${item.strokeLineCap}"` : null,
        `android:pathData="${item.d}"`,
      ]
        .filter(Boolean)
        .join('\n    ');
      return `  <path\n    ${attrs} />`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="108dp"
  android:height="108dp"
  android:viewportWidth="108"
  android:viewportHeight="108">
${body}
</vector>
`;
}

// All foreground paths stay comfortably within 32..76 on the 108dp adaptive icon grid
// so circular, squircle, and rounded-square OEM launchers never clip edges.
const DISGUISE_ICON_SPECS = {
  ic_disguise_simtool: {
    bgColor: '#0D9488',
    paths: [
      {
        fillColor: '#F8FAFC',
        d: 'M 38 31 L 58 31 L 70 43 L 70 75 Q 70 77 68 77 L 40 77 Q 38 77 38 75 Z',
      },
      { fillColor: '#F59E0B', d: roundedRectPath(43, 47, 22, 20, 3) },
      { strokeColor: '#78350F', strokeWidth: '1.6', strokeLineCap: 'round', d: 'M 43 53.5 L 65 53.5' },
      { strokeColor: '#78350F', strokeWidth: '1.6', strokeLineCap: 'round', d: 'M 43 60.5 L 65 60.5' },
      { strokeColor: '#78350F', strokeWidth: '1.6', strokeLineCap: 'round', d: 'M 50.2 47 L 50.2 67' },
      { strokeColor: '#78350F', strokeWidth: '1.6', strokeLineCap: 'round', d: 'M 57.8 47 L 57.8 67' },
      { fillColor: '#FEF3C7', d: roundedRectPath(51.2, 54.5, 5.6, 5, 1) },
    ],
  },
  ic_disguise_calculator: {
    bgColor: '#1E2430',
    paths: [
      { fillColor: '#2B3344', d: roundedRectPath(34, 31, 40, 46, 7) },
      { fillColor: '#94A3B8', d: roundedRectPath(38, 35, 32, 9, 2.5) },
      { fillColor: '#E2E8F0', d: roundedRectPath(38, 48, 7, 6, 2) },
      { fillColor: '#E2E8F0', d: roundedRectPath(48, 48, 7, 6, 2) },
      { fillColor: '#FF9F0A', d: roundedRectPath(58, 48, 12, 6, 2) },
      { fillColor: '#E2E8F0', d: roundedRectPath(38, 57, 7, 6, 2) },
      { fillColor: '#E2E8F0', d: roundedRectPath(48, 57, 7, 6, 2) },
      { fillColor: '#E2E8F0', d: roundedRectPath(38, 66, 17, 6, 2) },
      { fillColor: '#FF9F0A', d: roundedRectPath(58, 57, 12, 15, 2.5) },
    ],
  },
  ic_disguise_notes: {
    bgColor: '#FFF8E7',
    paths: [
      { fillColor: '#FFFFFF', d: roundedRectPath(34, 31, 40, 46, 6) },
      { fillColor: '#F59E0B', d: roundedRectPath(34, 31, 40, 11, 5) },
      { fillColor: '#CBD5E1', d: roundedRectPath(39, 48, 30, 3, 1.5) },
      { fillColor: '#CBD5E1', d: roundedRectPath(39, 55, 25, 3, 1.5) },
      { fillColor: '#CBD5E1', d: roundedRectPath(39, 62, 27, 3, 1.5) },
      { fillColor: '#F59E0B', d: roundedRectPath(39, 69, 18, 3, 1.5) },
    ],
  },
  ic_disguise_calendar: {
    bgColor: '#EEF2F6',
    paths: [
      { fillColor: '#FFFFFF', d: roundedRectPath(33, 33, 42, 42, 7) },
      { fillColor: '#DC2626', d: roundedRectPath(33, 33, 42, 12, 6) },
      { fillColor: '#F8FAFC', d: circlePath(42, 39, 2.0) },
      { fillColor: '#F8FAFC', d: circlePath(66, 39, 2.0) },
      { fillColor: '#334155', d: roundedRectPath(39, 50, 8, 7, 2) },
      { fillColor: '#334155', d: roundedRectPath(50, 50, 8, 7, 2) },
      { fillColor: '#DC2626', d: roundedRectPath(61, 50, 8, 7, 2) },
      { fillColor: '#334155', d: roundedRectPath(39, 61, 8, 7, 2) },
      { fillColor: '#334155', d: roundedRectPath(50, 61, 8, 7, 2) },
      { fillColor: '#94A3B8', d: roundedRectPath(61, 61, 8, 7, 2) },
    ],
  },
  ic_disguise_weather: {
    bgColor: '#2563EB',
    paths: [
      { fillColor: '#FACC15', d: circlePath(61, 44, 10) },
      { fillColor: '#FFFFFF', d: circlePath(46, 53, 10.5) },
      { fillColor: '#FFFFFF', d: circlePath(58, 55, 8.8) },
      { fillColor: '#FFFFFF', d: circlePath(38, 57, 7.5) },
      { fillColor: '#FFFFFF', d: roundedRectPath(37, 54, 30, 11.5, 5.7) },
    ],
  },
  ic_disguise_clock: {
    bgColor: '#1E1B4B',
    paths: [
      { fillColor: '#F8FAFC', d: circlePath(54, 54, 21) },
      { strokeColor: '#1E293B', strokeWidth: '3.2', strokeLineCap: 'round', d: 'M 54 54 L 45 46' },
      { strokeColor: '#1E293B', strokeWidth: '2.6', strokeLineCap: 'round', d: 'M 54 54 L 64 44' },
      { strokeColor: '#F43F5E', strokeWidth: '1.6', strokeLineCap: 'round', d: 'M 54 54 L 61 65' },
      { fillColor: '#F43F5E', d: circlePath(54, 54, 2.5) },
    ],
  },
  ic_disguise_files: {
    bgColor: '#1E293B',
    paths: [
      {
        fillColor: '#D97706',
        d: 'M 33 37 Q 33 34 36 34 L 48 34 L 52 39 L 72 39 Q 75 39 75 42 L 75 68 Q 75 72 71 72 L 37 72 Q 33 72 33 68 Z',
      },
      { fillColor: '#FBBF24', d: roundedRectPath(33, 42, 42, 30, 5) },
      { fillColor: '#FEF3C7', d: roundedRectPath(40, 49, 28, 3, 1.5) },
    ],
  },
  ic_disguise_settings: {
    bgColor: '#334155',
    paths: [
      { fillColor: '#E2E8F0', d: circlePath(54, 54, 18) },
      { fillColor: '#E2E8F0', d: roundedRectPath(50, 31, 8, 46, 2.5) },
      { fillColor: '#E2E8F0', d: roundedRectPath(31, 50, 46, 8, 2.5) },
      { fillColor: '#334155', d: circlePath(54, 54, 8.5) },
    ],
  },
  ic_disguise_compass: {
    bgColor: '#18181B',
    paths: [
      { fillColor: '#27272A', d: circlePath(54, 54, 22) },
      { fillColor: '#F4F4F5', d: circlePath(54, 54, 19) },
      { fillColor: '#EF4444', d: 'M 54 38 L 59 54 L 49 54 Z' },
      { fillColor: '#3F3F46', d: 'M 54 70 L 59 54 L 49 54 Z' },
      { fillColor: '#FFFFFF', d: circlePath(54, 54, 2.5) },
    ],
  },
  ic_disguise_recorder: {
    bgColor: '#0F172A',
    paths: [
      { fillColor: '#FFFFFF', d: circlePath(54, 54, 21) },
      { fillColor: '#EF4444', d: roundedRectPath(48.5, 41, 11, 17, 5.5) },
      { strokeColor: '#1E293B', strokeWidth: '2.6', strokeLineCap: 'round', d: 'M 43 54 A 11 11 0 0 0 65 54' },
      { strokeColor: '#1E293B', strokeWidth: '2.6', strokeLineCap: 'round', d: 'M 54 65 L 54 70' },
      { strokeColor: '#1E293B', strokeWidth: '2.6', strokeLineCap: 'round', d: 'M 48 70 L 60 70' },
    ],
  },
  ic_disguise_scanner: {
    bgColor: '#1E3A8A',
    paths: [
      { fillColor: '#F8FAFC', d: roundedRectPath(36, 36, 36, 36, 6) },
      { fillColor: '#1E3A8A', d: roundedRectPath(40, 40, 28, 28, 3) },
      { fillColor: '#38BDF8', d: roundedRectPath(36, 52.5, 36, 3, 1.5) },
      { fillColor: '#F8FAFC', d: roundedRectPath(44, 44, 8, 7, 1.5) },
      { fillColor: '#F8FAFC', d: roundedRectPath(56, 44, 8, 7, 1.5) },
      { fillColor: '#F8FAFC', d: roundedRectPath(44, 57, 8, 7, 1.5) },
    ],
  },
  ic_disguise_updater: {
    bgColor: '#0369A1',
    paths: [
      { fillColor: '#FFFFFF', d: circlePath(54, 54, 20) },
      { fillColor: '#0284C7', d: circlePath(54, 54, 15) },
      { fillColor: '#FFFFFF', d: roundedRectPath(51.5, 43, 5, 16, 2) },
      { fillColor: '#FFFFFF', d: 'M 54 67 L 45 56 L 63 56 Z' },
    ],
  },
};

// Minimal pure-Node PNG encoder for fallback mipmap icons (used on API 24-25 & TaskDescription)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([len, name, data, crcBuf]);
}

function parseHexRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function drawRoundedIconPngBuffer(mipmapName, size = 192) {
  const spec = DISGUISE_ICON_SPECS[mipmapName];
  const bg = parseHexRgb(spec.bgColor);
  const accentPath =
    spec.paths.find((p) => p.fillColor && p.fillColor !== '#FFFFFF' && p.fillColor !== '#F8FAFC') ||
    spec.paths[0];
  const fg = parseHexRgb(accentPath.fillColor || '#FFFFFF');

  const raw = Buffer.alloc(size * (1 + size * 4));
  const half = size / 2;
  const maxR = size * 0.44;
  const innerR = size * 0.22;

  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x += 1) {
      const dx = Math.abs(x + 0.5 - half);
      const dy = Math.abs(y + 0.5 - half);
      const dist = Math.hypot(dx, dy);
      const pxOffset = rowStart + 1 + x * 4;
      const insideBadge = Math.max(dx, dy) <= maxR && (dx <= maxR - size * 0.1 || dy <= maxR - size * 0.1 || Math.hypot(dx - (maxR - size * 0.1), dy - (maxR - size * 0.1)) <= size * 0.1);
      if (!insideBadge) {
        raw[pxOffset] = 0;
        raw[pxOffset + 1] = 0;
        raw[pxOffset + 2] = 0;
        raw[pxOffset + 3] = 0;
      } else if (dist <= innerR) {
        raw[pxOffset] = fg[0];
        raw[pxOffset + 1] = fg[1];
        raw[pxOffset + 2] = fg[2];
        raw[pxOffset + 3] = 255;
      } else {
        raw[pxOffset] = bg[0];
        raw[pxOffset + 1] = bg[1];
        raw[pxOffset + 2] = bg[2];
        raw[pxOffset + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function writeDisguiseIconResources(androidRoot) {
  const resDir = path.join(androidRoot, 'app', 'src', 'main', 'res');
  const drawableDir = path.join(resDir, 'drawable');
  const anydpiDir = path.join(resDir, 'mipmap-anydpi-v26');
  const densityDirs = [
    { dir: path.join(resDir, 'mipmap-mdpi'), size: 48 },
    { dir: path.join(resDir, 'mipmap-hdpi'), size: 72 },
    { dir: path.join(resDir, 'mipmap-xhdpi'), size: 96 },
    { dir: path.join(resDir, 'mipmap-xxhdpi'), size: 144 },
    { dir: path.join(resDir, 'mipmap-xxxhdpi'), size: 192 },
  ];

  fs.mkdirSync(drawableDir, { recursive: true });
  fs.mkdirSync(anydpiDir, { recursive: true });
  for (const d of densityDirs) {
    fs.mkdirSync(d.dir, { recursive: true });
  }

  for (const [mipmapName, spec] of Object.entries(DISGUISE_ICON_SPECS)) {
    const bgName = `${mipmapName}_bg`;
    const fgName = `${mipmapName}_fg`;

    fs.writeFileSync(path.join(anydpiDir, `${mipmapName}.xml`), buildAdaptiveXml(fgName, bgName));
    fs.writeFileSync(
      path.join(drawableDir, `${bgName}.xml`),
      buildVectorXml([{ fillColor: spec.bgColor, d: 'M 0 0 L 108 0 L 108 108 L 0 108 Z' }]),
    );
    fs.writeFileSync(path.join(drawableDir, `${fgName}.xml`), buildVectorXml(spec.paths));
    for (const d of densityDirs) {
      fs.writeFileSync(
        path.join(d.dir, `${mipmapName}.png`),
        drawRoundedIconPngBuffer(mipmapName, d.size),
      );
    }
  }
}

function withAppDisguise(config) {
  config = withStringsXml(config, (modConfig) => {
    const stringItems = DISGUISE_MANIFEST_PRESETS.filter((p) => p.stringKey).map((p) => ({
      $: { name: p.stringKey, translatable: 'false' },
      _: p.stringValue,
    }));
    modConfig.modResults = AndroidConfig.Strings.setStringItem(stringItems, modConfig.modResults);
    return modConfig;
  });

  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      writeDisguiseIconResources(modConfig.modRequest.platformProjectRoot);
      return modConfig;
    },
  ]);

  config = withAndroidManifest(config, (modConfig) => {
    modConfig.modResults = applyDisguiseManifest(modConfig.modResults);
    return modConfig;
  });

  return config;
}

module.exports = withAppDisguise;
module.exports.DISGUISE_MANIFEST_PRESETS = DISGUISE_MANIFEST_PRESETS;
module.exports.DISGUISE_ICON_SPECS = DISGUISE_ICON_SPECS;
module.exports.applyDisguiseManifest = applyDisguiseManifest;
module.exports.writeDisguiseIconResources = writeDisguiseIconResources;
