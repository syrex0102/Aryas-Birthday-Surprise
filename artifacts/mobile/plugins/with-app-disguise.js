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

const DISGUISE_ICON_SPECS = {
  ic_disguise_simtool: {
    bgColor: '#0F766E',
    paths: [
      // Notched Android SIM Toolkit card silhouette centered in safe zone
      {
        fillColor: '#F8FAFC',
        d: 'M 35 28 L 59 28 L 73 42 L 73 79 Q 73 82 70 82 L 38 82 Q 35 82 35 79 Z',
      },
      // Golden SIM microchip plate
      { fillColor: '#F59E0B', d: roundedRectPath(41, 47, 26, 23, 3.5) },
      // Microchip etched contact grooves
      { strokeColor: '#78350F', strokeWidth: '1.8', strokeLineCap: 'round', d: 'M 41 54.5 L 67 54.5' },
      { strokeColor: '#78350F', strokeWidth: '1.8', strokeLineCap: 'round', d: 'M 41 62.5 L 67 62.5' },
      { strokeColor: '#78350F', strokeWidth: '1.8', strokeLineCap: 'round', d: 'M 49.5 47 L 49.5 70' },
      { strokeColor: '#78350F', strokeWidth: '1.8', strokeLineCap: 'round', d: 'M 58.5 47 L 58.5 70' },
      { fillColor: '#FEF3C7', d: roundedRectPath(50.5, 55.5, 7, 6, 1.2) },
    ],
  },
  ic_disguise_calculator: {
    bgColor: '#1E2430',
    paths: [
      { fillColor: '#2B3344', d: roundedRectPath(31, 28, 46, 52, 8) },
      { fillColor: '#94A3B8', d: roundedRectPath(36, 33, 36, 10, 3) },
      { fillColor: '#E2E8F0', d: roundedRectPath(36, 48, 8, 7, 2.5) },
      { fillColor: '#E2E8F0', d: roundedRectPath(47, 48, 8, 7, 2.5) },
      { fillColor: '#FF9F0A', d: roundedRectPath(59, 48, 13, 7, 2.5) },
      { fillColor: '#E2E8F0', d: roundedRectPath(36, 58, 8, 7, 2.5) },
      { fillColor: '#E2E8F0', d: roundedRectPath(47, 58, 8, 7, 2.5) },
      { fillColor: '#E2E8F0', d: roundedRectPath(36, 68, 19, 7, 2.5) },
      { fillColor: '#FF9F0A', d: roundedRectPath(59, 58, 13, 17, 3) },
    ],
  },
  ic_disguise_notes: {
    bgColor: '#FFF8E7',
    paths: [
      { fillColor: '#FFFFFF', d: roundedRectPath(31, 28, 46, 52, 7) },
      { fillColor: '#F59E0B', d: roundedRectPath(31, 28, 46, 13, 6) },
      { fillColor: '#CBD5E1', d: roundedRectPath(37, 47, 34, 3.5, 1.7) },
      { fillColor: '#CBD5E1', d: roundedRectPath(37, 55, 28, 3.5, 1.7) },
      { fillColor: '#CBD5E1', d: roundedRectPath(37, 63, 31, 3.5, 1.7) },
      { fillColor: '#F59E0B', d: roundedRectPath(37, 71, 20, 3.5, 1.7) },
    ],
  },
  ic_disguise_calendar: {
    bgColor: '#EEF2F6',
    paths: [
      { fillColor: '#FFFFFF', d: roundedRectPath(30, 30, 48, 48, 8) },
      { fillColor: '#DC2626', d: roundedRectPath(30, 30, 48, 14, 7) },
      { fillColor: '#F8FAFC', d: circlePath(41, 37, 2.2) },
      { fillColor: '#F8FAFC', d: circlePath(67, 37, 2.2) },
      { fillColor: '#334155', d: roundedRectPath(37, 50, 9, 8, 2.5) },
      { fillColor: '#334155', d: roundedRectPath(49.5, 50, 9, 8, 2.5) },
      { fillColor: '#DC2626', d: roundedRectPath(62, 50, 9, 8, 2.5) },
      { fillColor: '#334155', d: roundedRectPath(37, 62, 9, 8, 2.5) },
      { fillColor: '#334155', d: roundedRectPath(49.5, 62, 9, 8, 2.5) },
      { fillColor: '#94A3B8', d: roundedRectPath(62, 62, 9, 8, 2.5) },
    ],
  },
  ic_disguise_weather: {
    bgColor: '#2563EB',
    paths: [
      { fillColor: '#FACC15', d: circlePath(62, 43, 11.5) },
      { fillColor: '#FFFFFF', d: circlePath(45, 53, 12) },
      { fillColor: '#FFFFFF', d: circlePath(59, 55, 10) },
      { fillColor: '#FFFFFF', d: circlePath(36, 58, 8.5) },
      { fillColor: '#FFFFFF', d: roundedRectPath(35, 54, 34, 13, 6.5) },
    ],
  },
  ic_disguise_clock: {
    bgColor: '#1E1B4B',
    paths: [
      { fillColor: '#F8FAFC', d: circlePath(54, 54, 24) },
      { strokeColor: '#1E293B', strokeWidth: '3.6', strokeLineCap: 'round', d: 'M 54 54 L 44 45' },
      { strokeColor: '#1E293B', strokeWidth: '3.0', strokeLineCap: 'round', d: 'M 54 54 L 66 43' },
      { strokeColor: '#F43F5E', strokeWidth: '1.8', strokeLineCap: 'round', d: 'M 54 54 L 62 67' },
      { fillColor: '#F43F5E', d: circlePath(54, 54, 2.8) },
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
  const xxxhdpiDir = path.join(resDir, 'mipmap-xxxhdpi');

  fs.mkdirSync(drawableDir, { recursive: true });
  fs.mkdirSync(anydpiDir, { recursive: true });
  fs.mkdirSync(xxxhdpiDir, { recursive: true });

  for (const [mipmapName, spec] of Object.entries(DISGUISE_ICON_SPECS)) {
    const bgName = `${mipmapName}_bg`;
    const fgName = `${mipmapName}_fg`;

    fs.writeFileSync(path.join(anydpiDir, `${mipmapName}.xml`), buildAdaptiveXml(fgName, bgName));
    fs.writeFileSync(
      path.join(drawableDir, `${bgName}.xml`),
      buildVectorXml([{ fillColor: spec.bgColor, d: 'M 0 0 L 108 0 L 108 108 L 0 108 Z' }]),
    );
    fs.writeFileSync(path.join(drawableDir, `${fgName}.xml`), buildVectorXml(spec.paths));
    fs.writeFileSync(
      path.join(xxxhdpiDir, `${mipmapName}.png`),
      drawRoundedIconPngBuffer(mipmapName, 192),
    );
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
