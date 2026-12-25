import React, { useMemo, useState } from 'react';
import {
  Modal,
  PanResponder,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  CANVAS_BACKGROUNDS,
  CANVAS_PRESETS,
  PAINT_COLORS,
  STUDIO_BRUSH_DEFINITIONS,
  type BrushStyle,
  type CanvasPresetId,
  type CustomColorPalette,
  type CustomStickerCollection,
  type PaintDocumentData,
  type StudioBrushSettings,
  type StudioGradientSpec,
  type StudioGuideSettings,
  type StudioReferenceImage,
  type StudioTemplateId,
  type SymmetryMode,
} from './studioTypes';
import {
  clampCanvasDimension,
  hexToRgb,
  hsvToHex,
  isValidHexColor,
  rgbToHex,
  rgbToHsv,
} from './studioEngine';
import { PaintCanvasSvg } from './PaintCanvasSvg';

// =========================================================================
// 1. LAYERS ENGINE MODAL
// =========================================================================

export function StudioLayersModal({
  visible,
  doc,
  onClose,
  onSelectLayer,
  onAddLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onRenameLayer,
  onReorderLayer,
  onUpdateLayerFlags,
  onMergeDown,
}: {
  visible: boolean;
  doc: PaintDocumentData;
  onClose: () => void;
  onSelectLayer: (id: string) => void;
  onAddLayer: () => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onRenameLayer: (id: string, name: string) => void;
  onReorderLayer: (fromIdx: number, toIdx: number) => void;
  onUpdateLayerFlags: (id: string, patch: { visible?: boolean; locked?: boolean; opacity?: number }) => void;
  onMergeDown: (id: string) => void;
}) {
  const layers = doc.layers ?? [];
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  if (!visible) return null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.sheet}>
          <View style={s.header}>
            <Text style={s.title}>Layers ({layers.length})</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity onPress={onAddLayer} style={s.accentBtn}>
                <Ionicons name="add" size={16} color="#FFFFFF" />
                <Text style={s.accentBtnTxt}>New Layer</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={onClose} style={s.closeBtn}>
                <Ionicons name="close" size={18} color="#FFF4FA" />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
            {[...layers].reverse().map((lay, revIdx) => {
              const actualIdx = layers.length - 1 - revIdx;
              const active = lay.id === doc.activeLayerId;
              const count =
                lay.strokes.length +
                lay.shapes.length +
                lay.stickers.length +
                (lay.textItems?.length ?? 0);
              return (
                <View key={lay.id} style={[s.card, active && s.cardActive]}>
                  <View style={s.rowBetween}>
                    <TouchableOpacity
                      onPress={() => onSelectLayer(lay.id)}
                      style={{ flex: 1, gap: 2 }}
                    >
                      {renamingId === lay.id ? (
                        <View style={s.row}>
                          <TextInput
                            value={renameText}
                            onChangeText={setRenameText}
                            style={s.miniInput}
                            autoFocus
                          />
                          <TouchableOpacity
                            onPress={() => {
                              onRenameLayer(lay.id, renameText);
                              setRenamingId(null);
                            }}
                            style={s.smallPillActive}
                          >
                            <Text style={s.smallTxt}>Save</Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <Text style={s.cardTitle}>
                          {lay.name} {active ? '●' : ''}
                        </Text>
                      )}
                      <Text style={s.muted}>
                        {count} element{count === 1 ? '' : 's'} · Opacity {Math.round(lay.opacity * 100)}%
                      </Text>
                    </TouchableOpacity>

                    <View style={s.row}>
                      <TouchableOpacity
                        onPress={() => onUpdateLayerFlags(lay.id, { visible: !lay.visible })}
                        style={s.iconSq}
                      >
                        <Ionicons
                          name={lay.visible ? 'eye-outline' : 'eye-off-outline'}
                          size={16}
                          color={lay.visible ? '#5EEAD4' : '#94A3B8'}
                        />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => onUpdateLayerFlags(lay.id, { locked: !lay.locked })}
                        style={s.iconSq}
                      >
                        <Ionicons
                          name={lay.locked ? 'lock-closed' : 'lock-open-outline'}
                          size={15}
                          color={lay.locked ? '#F5D28A' : '#94A3B8'}
                        />
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={s.rowWrap}>
                    {([0.25, 0.5, 0.75, 1] as const).map((op) => (
                      <TouchableOpacity
                        key={op}
                        onPress={() => onUpdateLayerFlags(lay.id, { opacity: op })}
                        style={[s.smallPill, Math.abs(lay.opacity - op) < 0.08 && s.smallPillActive]}
                      >
                        <Text style={s.smallTxt}>{Math.round(op * 100)}%</Text>
                      </TouchableOpacity>
                    ))}
                    <TouchableOpacity
                      onPress={() => {
                        setRenamingId(lay.id);
                        setRenameText(lay.name);
                      }}
                      style={s.smallPill}
                    >
                      <Text style={s.smallTxt}>Rename</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => onDuplicateLayer(lay.id)} style={s.smallPill}>
                      <Text style={s.smallTxt}>Duplicate</Text>
                    </TouchableOpacity>
                    {actualIdx < layers.length - 1 && (
                      <TouchableOpacity
                        onPress={() => onReorderLayer(actualIdx, actualIdx + 1)}
                        style={s.smallPill}
                      >
                        <Text style={s.smallTxt}>Move Up</Text>
                      </TouchableOpacity>
                    )}
                    {actualIdx > 0 && (
                      <>
                        <TouchableOpacity
                          onPress={() => onReorderLayer(actualIdx, actualIdx - 1)}
                          style={s.smallPill}
                        >
                          <Text style={s.smallTxt}>Move Down</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => onMergeDown(lay.id)} style={s.smallPill}>
                          <Text style={s.smallTxt}>Merge Down</Text>
                        </TouchableOpacity>
                      </>
                    )}
                    {layers.length > 1 && (
                      <TouchableOpacity
                        onPress={() => onDeleteLayer(lay.id)}
                        style={[s.smallPill, { borderColor: 'rgba(252,165,165,0.4)' }]}
                      >
                        <Text style={[s.smallTxt, { color: '#FCA5A5' }]}>Delete</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// =========================================================================
// 2. COLOR STUDIO MODAL (Wheel/Spectrum + RGB + HEX + Gradient + Palettes)
// =========================================================================

export function StudioColorModal({
  visible,
  color,
  gradient,
  recentColors,
  favoriteColors,
  palettes,
  onClose,
  onSelectColor,
  onChangeGradient,
  onToggleFavoriteColor,
  onPickEyedropper,
  onSavePalettes,
}: {
  visible: boolean;
  color: string;
  gradient: StudioGradientSpec;
  recentColors: string[];
  favoriteColors: string[];
  palettes: CustomColorPalette[];
  onClose: () => void;
  onSelectColor: (hex: string) => void;
  onChangeGradient: (next: StudioGradientSpec) => void;
  onToggleFavoriteColor: (hex: string) => void;
  onPickEyedropper: () => void;
  onSavePalettes: (next: CustomColorPalette[]) => void;
}) {
  const rgb = hexToRgb(color);
  const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
  const [hexDraft, setHexDraft] = useState(color);
  const [newPaletteName, setNewPaletteName] = useState('');
  const [svBoxW, setSvBoxW] = useState(260);
  const [hueBoxW, setHueBoxW] = useState(260);

  const hueResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          const ratio = Math.min(1, Math.max(0, e.nativeEvent.locationX / Math.max(1, hueBoxW)));
          const next = hsvToHex(ratio * 359, hsv.s, Math.max(0.2, hsv.v));
          setHexDraft(next);
          onSelectColor(next);
        },
        onPanResponderMove: (e) => {
          const ratio = Math.min(1, Math.max(0, e.nativeEvent.locationX / Math.max(1, hueBoxW)));
          const next = hsvToHex(ratio * 359, hsv.s, Math.max(0.2, hsv.v));
          setHexDraft(next);
          onSelectColor(next);
        },
      }),
    [hsv.s, hsv.v, hueBoxW, onSelectColor],
  );

  const svResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          const sRatio = Math.min(1, Math.max(0, e.nativeEvent.locationX / Math.max(1, svBoxW)));
          const vRatio = Math.min(1, Math.max(0, 1 - e.nativeEvent.locationY / 130));
          const next = hsvToHex(hsv.h, sRatio, vRatio);
          setHexDraft(next);
          onSelectColor(next);
        },
        onPanResponderMove: (e) => {
          const sRatio = Math.min(1, Math.max(0, e.nativeEvent.locationX / Math.max(1, svBoxW)));
          const vRatio = Math.min(1, Math.max(0, 1 - e.nativeEvent.locationY / 130));
          const next = hsvToHex(hsv.h, sRatio, vRatio);
          setHexDraft(next);
          onSelectColor(next);
        },
      }),
    [hsv.h, onSelectColor, svBoxW],
  );

  if (!visible) return null;

  const isFav = favoriteColors.includes(color.toUpperCase());

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.sheet}>
          <View style={s.header}>
            <Text style={s.title}>Colour Studio</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                onPress={() => {
                  onClose();
                  onPickEyedropper();
                }}
                style={s.smallPillActive}
              >
                <Ionicons name="eyedrop-outline" size={14} color="#FFF" />
              </TouchableOpacity>
              <TouchableOpacity onPress={onClose} style={s.closeBtn}>
                <Ionicons name="close" size={18} color="#FFF4FA" />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
            {/* Saturation / Brightness Canvas + Active Swatch */}
            <View style={s.rowBetween}>
              <View style={[s.bigSwatch, { backgroundColor: color }]} />
              <View style={{ flex: 1, marginLeft: 10, gap: 6 }}>
                <View style={s.row}>
                  <TextInput
                    value={hexDraft}
                    onChangeText={(txt) => {
                      setHexDraft(txt);
                      const normalized = txt.startsWith('#') ? txt : `#${txt}`;
                      if (isValidHexColor(normalized)) onSelectColor(normalized.toUpperCase());
                    }}
                    placeholder="#FF5AA8"
                    placeholderTextColor="#94A3B8"
                    maxLength={7}
                    style={[s.miniInput, { flex: 1 }]}
                  />
                  <TouchableOpacity
                    onPress={() => onToggleFavoriteColor(color.toUpperCase())}
                    style={s.iconSq}
                  >
                    <Ionicons
                      name={isFav ? 'heart' : 'heart-outline'}
                      size={16}
                      color={isFav ? '#FF5AA8' : '#E2E8F0'}
                    />
                  </TouchableOpacity>
                </View>
                <Text style={s.muted}>RGB({rgb.r}, {rgb.g}, {rgb.b}) · HSV({hsv.h}°, {Math.round(hsv.s * 100)}%, {Math.round(hsv.v * 100)}%)</Text>
              </View>
            </View>

            {/* Touch Saturation-Value Spectrum Field */}
            <View
              onLayout={(e) => setSvBoxW(e.nativeEvent.layout.width)}
              {...svResponder.panHandlers}
              style={s.svField}
            >
              <LinearGradient
                colors={['#FFFFFF', hsvToHex(hsv.h, 1, 1)]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                colors={['transparent', '#000000']}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <View
                pointerEvents="none"
                style={[
                  s.svCursor,
                  { left: `${Math.round(hsv.s * 96)}%`, top: `${Math.round((1 - hsv.v) * 90)}%` },
                ]}
              />
            </View>

            {/* Touch Hue Spectrum Strip */}
            <View
              onLayout={(e) => setHueBoxW(e.nativeEvent.layout.width)}
              {...hueResponder.panHandlers}
              style={s.hueStrip}
            >
              <LinearGradient
                colors={['#FF0000', '#FFFF00', '#00FF00', '#00FFFF', '#0000FF', '#FF00FF', '#FF0000']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </View>

            {/* Fine RGB Channel Stepper Controls */}
            {(['r', 'g', 'b'] as const).map((chan) => {
              const val = rgb[chan];
              return (
                <View key={chan} style={s.rowBetween}>
                  <Text style={s.label}>{chan.toUpperCase()} ({val})</Text>
                  <View style={s.row}>
                    {[-32, -8, 8, 32].map((delta) => (
                      <TouchableOpacity
                        key={delta}
                        onPress={() => {
                          const nr = chan === 'r' ? val + delta : rgb.r;
                          const ng = chan === 'g' ? val + delta : rgb.g;
                          const nb = chan === 'b' ? val + delta : rgb.b;
                          const nextHex = rgbToHex(nr, ng, nb);
                          setHexDraft(nextHex);
                          onSelectColor(nextHex);
                        }}
                        style={s.smallPill}
                      >
                        <Text style={s.smallTxt}>{delta > 0 ? `+${delta}` : delta}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              );
            })}

            {/* Gradient Brush / Stroke Editor */}
            <View style={s.card}>
              <View style={s.rowBetween}>
                <Text style={s.cardTitle}>Gradient Stroke</Text>
                <Switch
                  value={gradient.enabled}
                  onValueChange={(enabled) => onChangeGradient({ ...gradient, enabled })}
                />
              </View>
              {gradient.enabled && (
                <View style={s.rowWrap}>
                  <TouchableOpacity
                    onPress={() => onChangeGradient({ ...gradient, startColor: color })}
                    style={s.smallPill}
                  >
                    <Text style={s.smallTxt}>Set Start ({gradient.startColor})</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => onChangeGradient({ ...gradient, endColor: color })}
                    style={s.smallPill}
                  >
                    <Text style={s.smallTxt}>Set End ({gradient.endColor})</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {/* Quick, Favorite & Custom Palettes */}
            <Text style={s.label}>Studio Swatches</Text>
            <View style={s.rowWrap}>
              {PAINT_COLORS.map((c) => (
                <TouchableOpacity
                  key={c}
                  onPress={() => {
                    setHexDraft(c);
                    onSelectColor(c);
                  }}
                  style={[s.dotSwatch, { backgroundColor: c }, c === color && s.dotSwatchActive]}
                />
              ))}
            </View>

            {recentColors.length > 0 && (
              <>
                <Text style={s.label}>Recent Colours</Text>
                <View style={s.rowWrap}>
                  {recentColors.map((c) => (
                    <TouchableOpacity
                      key={`rec-${c}`}
                      onPress={() => {
                        setHexDraft(c);
                        onSelectColor(c);
                      }}
                      style={[s.dotSwatch, { backgroundColor: c }]}
                    />
                  ))}
                </View>
              </>
            )}

            <Text style={s.label}>Custom Palettes ({palettes.length})</Text>
            <View style={s.row}>
              <TextInput
                value={newPaletteName}
                onChangeText={setNewPaletteName}
                placeholder="New palette name…"
                placeholderTextColor="#94A3B8"
                style={[s.miniInput, { flex: 1 }]}
              />
              <TouchableOpacity
                onPress={() => {
                  const name = newPaletteName.trim() || `Palette ${palettes.length + 1}`;
                  const created: CustomColorPalette = {
                    id: `pal-${Date.now()}`,
                    name,
                    colors: [color, '#F5D28A', '#38BDF8'],
                  };
                  setNewPaletteName('');
                  onSavePalettes([created, ...palettes]);
                }}
                style={s.accentBtn}
              >
                <Text style={s.accentBtnTxt}>Create</Text>
              </TouchableOpacity>
            </View>

            {palettes.map((pal) => (
              <View key={pal.id} style={s.card}>
                <View style={s.rowBetween}>
                  <Text style={s.cardTitle}>{pal.name}</Text>
                  <View style={s.row}>
                    <TouchableOpacity
                      onPress={() =>
                        onSavePalettes(
                          palettes.map((p) =>
                            p.id === pal.id && !p.colors.includes(color)
                              ? { ...p, colors: [color, ...p.colors].slice(0, 12) }
                              : p,
                          ),
                        )
                      }
                      style={s.smallPill}
                    >
                      <Text style={s.smallTxt}>+ Add Current</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => onSavePalettes(palettes.filter((p) => p.id !== pal.id))}
                    >
                      <Ionicons name="trash-outline" size={16} color="#FCA5A5" />
                    </TouchableOpacity>
                  </View>
                </View>
                <View style={s.rowWrap}>
                  {pal.colors.map((pc) => (
                    <TouchableOpacity
                      key={`${pal.id}-${pc}`}
                      onPress={() => {
                        setHexDraft(pc);
                        onSelectColor(pc);
                      }}
                      style={[s.dotSwatch, { backgroundColor: pc }]}
                    />
                  ))}
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// =========================================================================
// 3. BRUSH STUDIO MODAL (11 Brushes + Live Preview + Tunable Parameters)
// =========================================================================

export function StudioBrushModal({
  visible,
  brush,
  settings,
  color,
  onClose,
  onSelectBrush,
  onUpdateSettings,
}: {
  visible: boolean;
  brush: BrushStyle;
  settings: StudioBrushSettings;
  color: string;
  onClose: () => void;
  onSelectBrush: (id: BrushStyle) => void;
  onUpdateSettings: (next: StudioBrushSettings) => void;
}) {
  if (!visible) return null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.sheet}>
          <View style={s.header}>
            <Text style={s.title}>Brush Studio</Text>
            <TouchableOpacity onPress={onClose} style={s.closeBtn}>
              <Ionicons name="close" size={18} color="#FFF4FA" />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
            {/* Live Interactive Brush Preview */}
            <View style={s.brushPreviewBox}>
              <Svg width="100%" height="68" viewBox="0 0 300 68">
                <Path
                  d="M24,44 Q88,12 150,36 T276,28"
                  fill="none"
                  stroke={brush === 'eraser' ? '#64748B' : color}
                  strokeWidth={
                    brush === 'highlighter'
                      ? settings.size * 1.9
                      : brush === 'fineliner' || brush === 'pencil'
                        ? Math.max(1.5, settings.size * 0.72)
                        : settings.size
                  }
                  strokeOpacity={
                    brush === 'highlighter'
                      ? Math.min(0.45, settings.opacity * 0.55)
                      : brush === 'watercolor'
                        ? Math.min(0.65, settings.opacity * 0.7)
                        : settings.opacity
                  }
                  strokeDasharray={brush === 'charcoal' || brush === 'textured' ? '5 3' : undefined}
                  strokeLinecap={brush === 'highlighter' || brush === 'marker' ? 'butt' : 'round'}
                />
              </Svg>
              <Text style={s.muted}>
                {STUDIO_BRUSH_DEFINITIONS.find((b) => b.id === brush)?.label ?? brush} · {settings.size}px ·{' '}
                {Math.round(settings.opacity * 100)}%
              </Text>
            </View>

            {/* 11 Creative Brushes + Eraser Grid */}
            <View style={s.rowWrap}>
              {STUDIO_BRUSH_DEFINITIONS.map((def) => {
                const active = brush === def.id;
                return (
                  <TouchableOpacity
                    key={def.id}
                    onPress={() => {
                      onSelectBrush(def.id);
                      onUpdateSettings({
                        ...settings,
                        size: def.defaultSize,
                        opacity: def.defaultOpacity,
                        smoothing: def.defaultSmoothing,
                        textureIntensity: def.defaultTexture,
                      });
                    }}
                    style={[s.brushTile, active && s.brushTileActive]}
                  >
                    <Text style={[s.cardTitle, active && { color: '#FF5AA8' }]}>{def.label}</Text>
                    <Text style={s.muted} numberOfLines={1}>{def.desc}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Brush Tuning Controls */}
            <View style={s.card}>
              <Text style={s.label}>Size ({settings.size}px)</Text>
              <View style={s.rowWrap}>
                {[2, 4, 8, 14, 22, 34].map((sz) => (
                  <TouchableOpacity
                    key={sz}
                    onPress={() => onUpdateSettings({ ...settings, size: sz })}
                    style={[s.smallPill, settings.size === sz && s.smallPillActive]}
                  >
                    <Text style={s.smallTxt}>{sz}px</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={s.label}>Opacity ({Math.round(settings.opacity * 100)}%)</Text>
              <View style={s.rowWrap}>
                {[0.25, 0.45, 0.7, 0.9, 1].map((op) => (
                  <TouchableOpacity
                    key={op}
                    onPress={() => onUpdateSettings({ ...settings, opacity: op })}
                    style={[s.smallPill, Math.abs(settings.opacity - op) < 0.06 && s.smallPillActive]}
                  >
                    <Text style={s.smallTxt}>{Math.round(op * 100)}%</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={s.label}>Smoothing ({Math.round(settings.smoothing * 100)}%)</Text>
              <View style={s.rowWrap}>
                {[0, 0.35, 0.65, 0.9].map((sm) => (
                  <TouchableOpacity
                    key={sm}
                    onPress={() => onUpdateSettings({ ...settings, smoothing: sm })}
                    style={[s.smallPill, Math.abs(settings.smoothing - sm) < 0.08 && s.smallPillActive]}
                  >
                    <Text style={s.smallTxt}>{Math.round(sm * 100)}%</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={s.label}>Texture Intensity ({Math.round(settings.textureIntensity * 100)}%)</Text>
              <View style={s.rowWrap}>
                {[0, 0.4, 0.75, 1].map((tx) => (
                  <TouchableOpacity
                    key={tx}
                    onPress={() => onUpdateSettings({ ...settings, textureIntensity: tx })}
                    style={[s.smallPill, Math.abs(settings.textureIntensity - tx) < 0.08 && s.smallPillActive]}
                  >
                    <Text style={s.smallTxt}>{Math.round(tx * 100)}%</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={s.rowBetween}>
                <Text style={s.smallTxt}>Pressure &amp; Speed Taper Sensitivity</Text>
                <Switch
                  value={settings.pressureSensitive}
                  onValueChange={(v) => onUpdateSettings({ ...settings, pressureSensitive: v })}
                />
              </View>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// =========================================================================
// 4. GUIDES, CANVAS SIZE & REFERENCE IMAGE MODAL
// =========================================================================

export function StudioGuidesAndCanvasModal({
  visible,
  doc,
  guides,
  reference,
  onClose,
  onUpdateGuides,
  onChangeBackground,
  onResizeCanvas,
  onPickReference,
  onUpdateReference,
}: {
  visible: boolean;
  doc: PaintDocumentData;
  guides: StudioGuideSettings;
  reference: StudioReferenceImage | null;
  onClose: () => void;
  onUpdateGuides: (next: StudioGuideSettings) => void;
  onChangeBackground: (bg: string, transparent: boolean) => void;
  onResizeCanvas: (width: number, height: number, presetId: CanvasPresetId) => void;
  onPickReference: () => void;
  onUpdateReference: (next: StudioReferenceImage | null) => void;
}) {
  const [customW, setCustomW] = useState(String(doc.canvasWidth ?? 900));
  const [customH, setCustomH] = useState(String(doc.canvasHeight ?? 1120));

  if (!visible) return null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.sheet}>
          <View style={s.header}>
            <Text style={s.title}>Guides, Canvas &amp; Reference</Text>
            <TouchableOpacity onPress={onClose} style={s.closeBtn}>
              <Ionicons name="close" size={18} color="#FFF4FA" />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
            <View style={s.card}>
              <Text style={s.cardTitle}>Symmetry Mirror &amp; Snapping</Text>
              <View style={s.rowWrap}>
                {(['none', 'horizontal', 'vertical', 'quad'] as SymmetryMode[]).map((mode) => (
                  <TouchableOpacity
                    key={mode}
                    onPress={() => onUpdateGuides({ ...guides, symmetry: mode })}
                    style={[s.smallPill, guides.symmetry === mode && s.smallPillActive]}
                  >
                    <Text style={s.smallTxt}>{mode.toUpperCase()}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={s.rowBetween}>
                <Text style={s.smallTxt}>Straight-Line / Circle Freehand Snap</Text>
                <Switch
                  value={guides.shapeSnap}
                  onValueChange={(v) => onUpdateGuides({ ...guides, shapeSnap: v })}
                />
              </View>
              <View style={s.rowBetween}>
                <Text style={s.smallTxt}>Ruler Straightedge Assist ({guides.rulerAngleDeg}°)</Text>
                <Switch
                  value={guides.rulerEnabled}
                  onValueChange={(v) => onUpdateGuides({ ...guides, rulerEnabled: v })}
                />
              </View>
              {guides.rulerEnabled && (
                <View style={s.rowWrap}>
                  {[-45, 0, 45, 90].map((deg) => (
                    <TouchableOpacity
                      key={deg}
                      onPress={() => onUpdateGuides({ ...guides, rulerAngleDeg: deg })}
                      style={[s.smallPill, guides.rulerAngleDeg === deg && s.smallPillActive]}
                    >
                      <Text style={s.smallTxt}>{deg}°</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>

            <View style={s.card}>
              <Text style={s.cardTitle}>Grid Guides &amp; Snap</Text>
              <View style={s.rowBetween}>
                <Text style={s.smallTxt}>Show Grid Overlay</Text>
                <Switch
                  value={guides.gridEnabled}
                  onValueChange={(v) => onUpdateGuides({ ...guides, gridEnabled: v })}
                />
              </View>
              <View style={s.rowWrap}>
                {(['dots', 'grid', 'lined'] as const).map((k) => (
                  <TouchableOpacity
                    key={k}
                    onPress={() => onUpdateGuides({ ...guides, gridKind: k, gridEnabled: true })}
                    style={[s.smallPill, guides.gridKind === k && s.smallPillActive]}
                  >
                    <Text style={s.smallTxt}>{k.toUpperCase()}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={s.rowBetween}>
                <Text style={s.smallTxt}>Snap Drawing to Grid</Text>
                <Switch
                  value={guides.snapToGrid}
                  onValueChange={(v) => onUpdateGuides({ ...guides, snapToGrid: v })}
                />
              </View>
            </View>

            <View style={s.card}>
              <Text style={s.cardTitle}>Canvas Background</Text>
              <View style={s.rowWrap}>
                {CANVAS_BACKGROUNDS.map((c) => {
                  const active = (doc.transparentBg && c.bg === 'transparent') || doc.canvasBg === c.bg;
                  return (
                    <TouchableOpacity
                      key={c.id}
                      onPress={() => onChangeBackground(c.bg, c.bg === 'transparent')}
                      style={[s.smallPill, active && s.smallPillActive]}
                    >
                      <Text style={s.smallTxt}>{c.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[s.label, { marginTop: 6 }]}>Canvas Size Presets ({doc.canvasWidth}×{doc.canvasHeight})</Text>
              <View style={s.rowWrap}>
                {CANVAS_PRESETS.map((p) => (
                  <TouchableOpacity
                    key={p.id}
                    onPress={() => {
                      setCustomW(String(p.width));
                      setCustomH(String(p.height));
                      onResizeCanvas(p.width, p.height, p.id);
                    }}
                    style={[s.smallPill, doc.presetId === p.id && s.smallPillActive]}
                  >
                    <Text style={s.smallTxt}>{p.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={s.row}>
                <TextInput
                  value={customW}
                  onChangeText={setCustomW}
                  keyboardType="number-pad"
                  style={[s.miniInput, { flex: 1 }]}
                  placeholder="Width (256-2048)"
                />
                <Text style={s.muted}>×</Text>
                <TextInput
                  value={customH}
                  onChangeText={setCustomH}
                  keyboardType="number-pad"
                  style={[s.miniInput, { flex: 1 }]}
                  placeholder="Height (256-2048)"
                />
                <TouchableOpacity
                  onPress={() =>
                    onResizeCanvas(
                      clampCanvasDimension(Number(customW), 1024),
                      clampCanvasDimension(Number(customH), 1024),
                      'custom',
                    )
                  }
                  style={s.accentBtn}
                >
                  <Text style={s.accentBtnTxt}>Apply</Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={s.card}>
              <Text style={s.cardTitle}>Reference Image Overlay / Side-by-Side</Text>
              <View style={s.rowWrap}>
                <TouchableOpacity onPress={onPickReference} style={s.accentBtn}>
                  <Text style={s.accentBtnTxt}>{reference ? 'Change Reference' : 'Import Reference Photo'}</Text>
                </TouchableOpacity>
                {reference && (
                  <>
                    <TouchableOpacity
                      onPress={() =>
                        onUpdateReference({
                          ...reference,
                          mode: reference.mode === 'overlay' ? 'side-by-side' : 'overlay',
                        })
                      }
                      style={s.smallPill}
                    >
                      <Text style={s.smallTxt}>
                        Mode: {reference.mode === 'overlay' ? 'Overlay' : 'Side-by-Side'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => onUpdateReference({ ...reference, visible: !reference.visible })}
                      style={s.smallPill}
                    >
                      <Text style={s.smallTxt}>{reference.visible ? 'Hide' : 'Show'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => onUpdateReference(null)}
                      style={s.smallPill}
                    >
                      <Text style={[s.smallTxt, { color: '#FCA5A5' }]}>Remove</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// =========================================================================
// 5. TEMPLATES, TIMELAPSE, VERSION HISTORY, CUSTOM STICKERS & EXPORT MODAL
// =========================================================================

export function StudioExtrasModal({
  visible,
  doc,
  stickerCollections,
  onClose,
  onApplyTemplate,
  onOpenTimelapse,
  onRestoreVersion,
  onSaveStickerCollection,
  onStampCustomSticker,
  onConvertActiveLayerToSticker,
  onExportImage,
  onShareWithPartner,
}: {
  visible: boolean;
  doc: PaintDocumentData;
  stickerCollections: CustomStickerCollection[];
  onClose: () => void;
  onApplyTemplate: (tpl: StudioTemplateId) => void;
  onOpenTimelapse: () => void;
  onRestoreVersion: (verId: string) => void;
  onSaveStickerCollection: (next: CustomStickerCollection[]) => void;
  onStampCustomSticker: (item: CustomStickerCollection['items'][number]) => void;
  onConvertActiveLayerToSticker: () => void;
  onExportImage: (mode: 'png' | 'transparent-png' | 'svg') => void;
  onShareWithPartner: () => void;
}) {
  const [newColName, setNewColName] = useState('');

  if (!visible) return null;

  const versions = doc.versions ?? [];

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.sheet}>
          <View style={s.header}>
            <Text style={s.title}>Templates, Stickers &amp; Export</Text>
            <TouchableOpacity onPress={onClose} style={s.closeBtn}>
              <Ionicons name="close" size={18} color="#FFF4FA" />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
            {/* Export & Private Partner Share */}
            <View style={s.card}>
              <Text style={s.cardTitle}>Export Artwork &amp; Private Partner Share</Text>
              <View style={s.rowWrap}>
                <TouchableOpacity onPress={() => onExportImage('png')} style={s.accentBtn}>
                  <Text style={s.accentBtnTxt}>Export PNG</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => onExportImage('transparent-png')} style={s.smallPillActive}>
                  <Text style={s.smallTxt}>Transparent PNG</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => onExportImage('svg')} style={s.smallPill}>
                  <Text style={s.smallTxt}>SVG Vector</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={onShareWithPartner} style={s.smallPillActive}>
                  <Text style={s.smallTxt}>Send Editable to Partner</Text>
                </TouchableOpacity>
              </View>
              <Text style={s.muted}>
                PNG and Transparent PNG export via native Android SVG rasterization; JPEG compression is omitted without native bitmap encoders so lossless alpha stays exact.
              </Text>
            </View>

            {/* Timelapse Replay */}
            <View style={s.card}>
              <View style={s.rowBetween}>
                <View>
                  <Text style={s.cardTitle}>Timelapse Replay</Text>
                  <Text style={s.muted}>
                    {(doc.timelapse ?? []).length} recorded action{(doc.timelapse ?? []).length === 1 ? '' : 's'}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    onClose();
                    onOpenTimelapse();
                  }}
                  style={s.accentBtn}
                >
                  <Text style={s.accentBtnTxt}>Play Timelapse</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Editable Templates */}
            <View style={s.card}>
              <Text style={s.cardTitle}>Editable Vector Templates</Text>
              <View style={s.rowWrap}>
                {(
                  [
                    { id: 'blank', label: 'Blank Sheet' },
                    { id: 'birthday-card', label: 'Birthday Card' },
                    { id: 'greeting-card', label: 'Greeting Card' },
                    { id: 'love-letter', label: 'Love Letter' },
                    { id: 'lined-notebook', label: 'Lined Notebook' },
                    { id: 'minimal-poster', label: 'Poster' },
                  ] as const
                ).map((tpl) => (
                  <TouchableOpacity
                    key={tpl.id}
                    onPress={() => {
                      onApplyTemplate(tpl.id);
                      onClose();
                    }}
                    style={s.smallPill}
                  >
                    <Text style={s.smallTxt}>{tpl.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Custom Sticker Studio */}
            <View style={s.card}>
              <View style={s.rowBetween}>
                <Text style={s.cardTitle}>Custom Sticker Studio</Text>
                <TouchableOpacity onPress={onConvertActiveLayerToSticker} style={s.smallPillActive}>
                  <Text style={s.smallTxt}>+ Layer to Sticker</Text>
                </TouchableOpacity>
              </View>
              <View style={s.row}>
                <TextInput
                  value={newColName}
                  onChangeText={setNewColName}
                  placeholder="New sticker pack name…"
                  placeholderTextColor="#94A3B8"
                  style={[s.miniInput, { flex: 1 }]}
                />
                <TouchableOpacity
                  onPress={() => {
                    const name = newColName.trim() || `Pack ${stickerCollections.length + 1}`;
                    setNewColName('');
                    onSaveStickerCollection([
                      { id: `scol-${Date.now()}`, name, items: [] },
                      ...stickerCollections,
                    ]);
                  }}
                  style={s.smallPill}
                >
                  <Text style={s.smallTxt}>+ Pack</Text>
                </TouchableOpacity>
              </View>

              {stickerCollections.map((col) => (
                <View key={col.id} style={{ gap: 6, marginTop: 4 }}>
                  <Text style={s.muted}>{col.name} ({col.items.length})</Text>
                  <View style={s.rowWrap}>
                    {col.items.map((item) => (
                      <TouchableOpacity
                        key={item.id}
                        onPress={() => {
                          onStampCustomSticker(item);
                          onClose();
                        }}
                        style={s.smallPill}
                      >
                        <Text style={s.smallTxt}>✦ {item.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ))}
            </View>

            {/* Version History */}
            <View style={s.card}>
              <Text style={s.cardTitle}>Version Checkpoints ({versions.length})</Text>
              {versions.length === 0 ? (
                <Text style={s.muted}>Save artwork to create automatic restore checkpoints.</Text>
              ) : (
                versions.map((ver) => (
                  <View key={ver.id} style={[s.rowBetween, { marginTop: 4 }]}>
                    <View style={{ width: 42, height: 52, borderRadius: 8, overflow: 'hidden' }}>
                      <PaintCanvasSvg
                        data={{
                          canvasBg: ver.canvasBg,
                          layers: ver.layers,
                          strokes: [],
                          stickers: [],
                        }}
                        patternIdSuffix={`vh-${ver.id}`}
                      />
                    </View>
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={s.smallTxt}>{ver.label}</Text>
                      <Text style={s.muted}>{ver.layers.length} layer(s)</Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => {
                        onRestoreVersion(ver.id);
                        onClose();
                      }}
                      style={s.smallPillActive}
                    >
                      <Text style={s.smallTxt}>Restore</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(6, 2, 14, 0.86)', justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '84%',
    backgroundColor: '#140524',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 16,
    paddingTop: 18,
    borderTopWidth: 1,
    borderColor: 'rgba(255, 160, 210, 0.28)',
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  title: { color: '#FFF6FA', fontSize: 19, fontWeight: '800' },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  accentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#D62482',
  },
  accentBtnTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  card: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    gap: 8,
  },
  cardActive: { borderColor: '#FF5AA8', backgroundColor: 'rgba(255,90,168,0.12)' },
  cardTitle: { color: '#FFF6FA', fontSize: 13.5, fontWeight: '800' },
  label: { color: '#F5D28A', fontSize: 11.5, fontWeight: '800' },
  muted: { color: '#C9A8C2', fontSize: 11 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  iconSq: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  smallPillActive: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255,90,168,0.28)',
    borderWidth: 1,
    borderColor: '#FF5AA8',
  },
  smallTxt: { color: '#FFF5FA', fontSize: 11.5, fontWeight: '700' },
  miniInput: {
    height: 36,
    borderRadius: 10,
    paddingHorizontal: 10,
    backgroundColor: '#0C0318',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    color: '#FFF',
    fontSize: 12.5,
  },
  bigSwatch: { width: 50, height: 50, borderRadius: 14, borderWidth: 2, borderColor: '#FFF' },
  svField: { width: '100%', height: 130, borderRadius: 14, overflow: 'hidden', position: 'relative' },
  svCursor: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  hueStrip: { width: '100%', height: 22, borderRadius: 11, overflow: 'hidden' },
  dotSwatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.35)' },
  dotSwatchActive: { borderWidth: 2.5, borderColor: '#FFFFFF' },
  brushPreviewBox: {
    backgroundColor: 'rgba(12, 3, 24, 0.85)',
    borderRadius: 16,
    padding: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  brushTile: {
    width: '48.4%',
    padding: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    gap: 2,
  },
  brushTileActive: { borderColor: '#FF5AA8', backgroundColor: 'rgba(255,90,168,0.16)' },
});
