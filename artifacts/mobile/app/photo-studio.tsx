import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { pickSafCinemaDestinationFolder } from '@/services/transfer/aryaMediaBridge';
import { registerSharedMediaAsset } from '@/services/media/sharedMediaManager';
import {
  buildStudioExportFileName,
  clampStudioZoom,
  COLLAGE_LAYOUTS,
  computeCollageSlotRects,
  COUPLE_TEMPLATES,
  FRAME_STYLES,
  nextRotationQuarterTurn,
  PHOTO_FILTERS,
  STUDIO_BACKGROUNDS,
  type BackgroundThemeId,
  type CollageLayoutId,
  type FrameStyleId,
  type PhotoFilterId,
  type StudioPhotoSlot,
} from '@/services/studio/photoStudioModel';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

function PhotoStudioContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const { width: winW } = useWindowDimensions();
  const { galleryItems } = usePrivateContent();

  const [layoutId, setLayoutId] = useState<CollageLayoutId>('duo-side');
  const [filterId, setFilterId] = useState<PhotoFilterId>('rose-bloom');
  const [frameId, setFrameId] = useState<FrameStyleId>('gold-foil');
  const [backgroundId, setBackgroundId] = useState<BackgroundThemeId>('midnight');
  const [captionText, setCaptionText] = useState('Us Two · Forever');
  const [slots, setSlots] = useState<Array<StudioPhotoSlot | null>>([null, null, null, null]);
  const [activeSlotIdx, setActiveSlotIdx] = useState(0);
  const [galleryPickerOpen, setGalleryPickerOpen] = useState(false);

  const [targetFolderUri, setTargetFolderUri] = useState<string | null>(null);
  const [targetFolderLabel, setTargetFolderLabel] = useState('App Private Studio Folder');
  const [exporting, setExporting] = useState(false);
  const [exportProgressMsg, setExportProgressMsg] = useState<string | null>(null);
  const [lastExportResult, setLastExportResult] = useState<{
    uri: string;
    fileName: string;
    savedLocation: string;
  } | null>(null);

  const activeLayout = useMemo(
    () => COLLAGE_LAYOUTS.find((l) => l.id === layoutId) ?? COLLAGE_LAYOUTS[0],
    [layoutId],
  );
  const activeFilter = useMemo(
    () => PHOTO_FILTERS.find((f) => f.id === filterId) ?? PHOTO_FILTERS[0],
    [filterId],
  );
  const activeFrame = useMemo(
    () => FRAME_STYLES.find((f) => f.id === frameId) ?? FRAME_STYLES[0],
    [frameId],
  );
  const activeBackground = useMemo(
    () => STUDIO_BACKGROUNDS.find((b) => b.id === backgroundId) ?? STUDIO_BACKGROUNDS[0],
    [backgroundId],
  );

  const previewW = Math.min(360, Math.max(260, winW - 32));
  const previewH = layoutId === 'quad-memories' || layoutId === 'duo-side' ? previewW : Math.round(previewW * 1.18);
  const footerReserve = captionText.trim() ? 34 : 0;
  const slotRects = useMemo(
    () => computeCollageSlotRects(layoutId, previewW, previewH - footerReserve, 14, 8),
    [footerReserve, layoutId, previewH, previewW],
  );

  const applyTemplate = (tplId: string) => {
    const tpl = COUPLE_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    setLayoutId(tpl.layoutId);
    setFilterId(tpl.filterId);
    setFrameId(tpl.frameId);
    setBackgroundId(tpl.backgroundId);
    setCaptionText(tpl.captionHint);
    triggerGentleHaptic('light');
  };

  const assignSlotUri = (slotIdx: number, uri: string, sourceLabel: string) => {
    setSlots((prev) => {
      const next = [...prev];
      next[slotIdx] = {
        uri,
        sourceLabel,
        rotationDeg: 0,
        cropAspect: 'original',
        zoom: 1,
      };
      return next;
    });
  };

  const handlePickDevicePhoto = async (slotIdx: number) => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Photo Permission Needed', 'Allow photo library access to edit or collage a photo.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.95,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      assignSlotUri(slotIdx, asset.uri, asset.fileName ?? 'Selected Photo');
    } catch {
      Alert.alert('Unable to Pick Photo', 'Could not open system photo selector.');
    }
  };

  const handleSelectFolderDestination = async () => {
    try {
      const picked = await pickSafCinemaDestinationFolder();
      if (picked.granted && picked.treeUri) {
        setTargetFolderUri(picked.treeUri);
        setTargetFolderLabel(picked.label || 'Selected Phone Folder');
      }
    } catch {
      Alert.alert('Folder Selection Failed', 'Could not grant folder permission via Android Storage Access.');
    }
  };

  const handleRotateActive = () => {
    const cur = slots[activeSlotIdx];
    if (!cur) return;
    setSlots((prev) => {
      const next = [...prev];
      next[activeSlotIdx] = {
        ...cur,
        rotationDeg: nextRotationQuarterTurn(cur.rotationDeg),
      };
      return next;
    });
  };

  const handleCycleZoomActive = () => {
    const cur = slots[activeSlotIdx];
    if (!cur) return;
    const steps = [1, 1.25, 1.55, 1.9];
    const nextIdx = (steps.findIndex((z) => Math.abs(z - cur.zoom) < 0.08) + 1) % steps.length;
    setSlots((prev) => {
      const next = [...prev];
      next[activeSlotIdx] = {
        ...cur,
        zoom: clampStudioZoom(steps[nextIdx]),
      };
      return next;
    });
  };

  const handleResetEdits = () => {
    setLayoutId('duo-side');
    setFilterId('original');
    setFrameId('minimal');
    setBackgroundId('midnight');
    setCaptionText('');
    setSlots([null, null, null, null]);
    setLastExportResult(null);
  };

  const handleExportNonDestructive = async () => {
    const populated = slotRects.map((r) => slots[r.index]);
    if (populated.every((s) => !s)) {
      Alert.alert('Choose a Photo', 'Tap any frame box above to pick a photo first.');
      return;
    }
    setExporting(true);
    setExportProgressMsg('Rendering non-destructive export with bounded memory…');
    try {
      const fileName = buildStudioExportFileName(captionText || activeLayout.label);
      const composed = await AaruAudioSystem.composePhotoStudioImage({
        slots: populated.map((s) => ({
          uri: s?.uri ?? '',
          rotationDeg: s?.rotationDeg ?? 0,
          zoom: s?.zoom ?? 1,
        })),
        layoutId,
        backgroundHex: activeBackground.hex,
        frameColorHex: activeFrame.borderColor.startsWith('#FFFFFF24') ? '#E2E8F0' : activeFrame.borderColor,
        frameWidth: activeFrame.borderWidth,
        cornerRadius: activeFrame.innerRadius,
        colorMatrix: activeFilter.colorMatrix,
        captionText: captionText.trim(),
        captionColorHex: activeBackground.inkHex,
        outputFileName: fileName,
        targetTreeUri: targetFolderUri,
      });
      if (!composed?.ok) {
        throw new Error('Photo Studio native composer is only available in the Android native build.');
      }
      await registerSharedMediaAsset({
        kind: 'photo',
        title: captionText.trim() || `Photo Studio · ${activeLayout.label}`,
        fileName: composed.fileName,
        mimeType: 'image/jpeg',
        byteSize: composed.byteSize,
        sha256: '',
        deviceId: 'local-studio',
        localUri: composed.uri,
        folderUri: targetFolderUri,
        storageMode: targetFolderUri ? 'user_saf_folder' : 'app_private_vault',
      }).catch(() => undefined);

      setLastExportResult({
        uri: composed.uri,
        fileName: composed.fileName,
        savedLocation: composed.savedLocation,
      });
      triggerGentleHaptic('success');
      Alert.alert(
        'Exported Safely',
        `Saved a separate edited file "${composed.fileName}" to ${composed.savedLocation}. Your original photos remain untouched.`,
      );
    } catch (e) {
      Alert.alert('Export Info', e instanceof Error ? e.message : 'Unable to export photo.');
    } finally {
      setExporting(false);
      setExportProgressMsg(null);
    }
  };

  const bg: readonly [string, string, string] = theme.isLight
    ? [theme.backdropColors[0], theme.backdropColors[1], theme.backdropColors[2]]
    : ['#140525', '#270A3E', '#090212'];

  const activeSlot = slots[activeSlotIdx];

  return (
    <LinearGradient colors={bg} style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 12) + 6, paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never))}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
          >
            <Ionicons name="chevron-back" size={21} color={theme.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.eyebrow, { color: theme.accentPrimary }]}>FILTERS, COLLAGES &amp; FRAMES</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Couple Photo Studio</Text>
          </View>
          <TouchableOpacity
            onPress={handleResetEdits}
            style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
            accessibilityLabel="Reset studio canvas"
          >
            <Ionicons name="refresh" size={18} color={theme.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Live Studio Stage */}
        <View
          style={[
            styles.canvasCard,
            {
              width: previewW,
              height: previewH,
              backgroundColor: activeBackground.hex,
              borderColor: theme.borderStrong,
            },
          ]}
        >
          {slotRects.map((rect) => {
            const slot = slots[rect.index];
            const isSelected = activeSlotIdx === rect.index;
            return (
              <TouchableOpacity
                key={rect.index}
                activeOpacity={0.86}
                onPress={() => {
                  setActiveSlotIdx(rect.index);
                  if (!slot) void handlePickDevicePhoto(rect.index);
                }}
                style={{
                  position: 'absolute',
                  left: rect.x,
                  top: rect.y,
                  width: rect.width,
                  height: rect.height,
                  borderRadius: activeFrame.innerRadius,
                  borderWidth: isSelected ? Math.max(2, activeFrame.borderWidth) : activeFrame.borderWidth,
                  borderColor: isSelected ? '#FF4B9E' : activeFrame.borderColor,
                  overflow: 'hidden',
                  backgroundColor: 'rgba(255,255,255,0.06)',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {slot ? (
                  <>
                    <Image
                      source={{ uri: slot.uri }}
                      style={{
                        width: '100%',
                        height: '100%',
                        transform: [{ rotate: `${slot.rotationDeg}deg` }, { scale: slot.zoom }],
                      }}
                      contentFit="cover"
                    />
                    {activeFilter.overlayOpacity > 0 ? (
                      <View
                        pointerEvents="none"
                        style={[
                          StyleSheet.absoluteFill,
                          { backgroundColor: activeFilter.overlayColor, opacity: activeFilter.overlayOpacity },
                        ]}
                      />
                    ) : null}
                  </>
                ) : (
                  <View style={{ alignItems: 'center', gap: 4, padding: 8 }}>
                    <Ionicons name="add-circle-outline" size={24} color={activeBackground.inkHex} />
                    <Text style={{ color: activeBackground.inkHex, fontSize: 11, fontWeight: '700', opacity: 0.78 }}>
                      Tap to Add Photo
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
          {captionText.trim() ? (
            <Text
              numberOfLines={1}
              style={{
                position: 'absolute',
                bottom: 10,
                left: 14,
                right: 14,
                textAlign: 'center',
                color: activeBackground.inkHex,
                fontFamily: SERIF,
                fontSize: 15,
                fontWeight: '800',
              }}
            >
              {captionText}
            </Text>
          ) : null}
        </View>

        {/* Active Slot Actions */}
        <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
          <Text style={[styles.lbl, { color: theme.goldAccent }]}>SLOT {activeSlotIdx + 1} TOOLS</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <TouchableOpacity
              onPress={() => void handlePickDevicePhoto(activeSlotIdx)}
              style={[styles.chip, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
            >
              <Ionicons name="image-outline" size={14} color={theme.accentPrimary} />
              <Text style={{ color: theme.accentChipText, fontSize: 12, fontWeight: '800' }}>Phone Photo</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setGalleryPickerOpen(true)}
              style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}
            >
              <Ionicons name="albums-outline" size={14} color={theme.textPrimary} />
              <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '800' }}>Note</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={!activeSlot}
              onPress={handleRotateActive}
              style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle, opacity: activeSlot ? 1 : 0.45 }]}
            >
              <Ionicons name="refresh-outline" size={14} color={theme.textPrimary} />
              <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '800' }}>
                Rotate {activeSlot ? `(${activeSlot.rotationDeg}°)` : ''}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={!activeSlot}
              onPress={handleCycleZoomActive}
              style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle, opacity: activeSlot ? 1 : 0.45 }]}
            >
              <Ionicons name="crop-outline" size={14} color={theme.textPrimary} />
              <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '800' }}>
                Crop Zoom {activeSlot ? `${activeSlot.zoom}x` : ''}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Quick Couple Templates */}
        <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
          <Text style={[styles.lbl, { color: theme.goldAccent }]}>COUPLE TEMPLATES</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {COUPLE_TEMPLATES.map((tpl) => (
              <TouchableOpacity
                key={tpl.id}
                onPress={() => applyTemplate(tpl.id)}
                style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}
              >
                <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '700' }}>{tpl.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={[styles.lbl, { color: theme.goldAccent, marginTop: 4 }]}>COLLAGE LAYOUT</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {COLLAGE_LAYOUTS.map((l) => {
              const on = l.id === layoutId;
              return (
                <TouchableOpacity
                  key={l.id}
                  onPress={() => setLayoutId(l.id)}
                  style={[
                    styles.chip,
                    { backgroundColor: on ? theme.accentSoftBg : theme.surfaceInput, borderColor: on ? theme.accentPrimary : theme.borderSubtle },
                  ]}
                >
                  <Text style={{ color: on ? theme.accentChipText : theme.textPrimary, fontSize: 12, fontWeight: '800' }}>
                    {l.label} ({l.slotCount})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Text style={[styles.lbl, { color: theme.goldAccent, marginTop: 4 }]}>FILTER MOOD</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {PHOTO_FILTERS.map((f) => {
              const on = f.id === filterId;
              return (
                <TouchableOpacity
                  key={f.id}
                  onPress={() => setFilterId(f.id)}
                  style={[
                    styles.chip,
                    { backgroundColor: on ? theme.accentSoftBg : theme.surfaceInput, borderColor: on ? theme.accentPrimary : theme.borderSubtle },
                  ]}
                >
                  <Text style={{ color: on ? theme.accentChipText : theme.textPrimary, fontSize: 12, fontWeight: '800' }}>
                    {f.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Text style={[styles.lbl, { color: theme.goldAccent, marginTop: 4 }]}>FRAME &amp; BACKGROUND</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {FRAME_STYLES.map((fr) => {
              const on = fr.id === frameId;
              return (
                <TouchableOpacity
                  key={fr.id}
                  onPress={() => setFrameId(fr.id)}
                  style={[
                    styles.chip,
                    { backgroundColor: on ? theme.accentSoftBg : theme.surfaceInput, borderColor: on ? theme.accentPrimary : theme.borderSubtle },
                  ]}
                >
                  <Text style={{ color: on ? theme.accentChipText : theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
                    {fr.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {STUDIO_BACKGROUNDS.map((bgOpt) => {
              const on = bgOpt.id === backgroundId;
              return (
                <TouchableOpacity
                  key={bgOpt.id}
                  onPress={() => setBackgroundId(bgOpt.id)}
                  style={[
                    styles.chip,
                    { backgroundColor: on ? theme.accentSoftBg : theme.surfaceInput, borderColor: on ? theme.accentPrimary : theme.borderSubtle },
                  ]}
                >
                  <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: bgOpt.hex, borderWidth: 1, borderColor: '#FFFFFF55' }} />
                  <Text style={{ color: on ? theme.accentChipText : theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
                    {bgOpt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <TextInput
            value={captionText}
            onChangeText={setCaptionText}
            placeholder="Optional collage caption (never alters originals)…"
            placeholderTextColor={theme.placeholderText}
            maxLength={70}
            style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
          />
        </View>

        {/* Non-Destructive Export Bar */}
        <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderStrong }]}>
          <Text style={[styles.lbl, { color: theme.goldAccent }]}>NON-DESTRUCTIVE EXPORT DESTINATION</Text>
          <Text style={{ color: theme.textSecondary, fontSize: 12, lineHeight: 17 }}>
            Destination: <Text style={{ color: theme.textPrimary, fontWeight: '800' }}>{targetFolderLabel}</Text>. Original photos are never overwritten.
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity
              onPress={() => void handleSelectFolderDestination()}
              style={[styles.btn, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle, borderWidth: 1, flex: 1 }]}
            >
              <Ionicons name="folder-open-outline" size={16} color={theme.textPrimary} />
              <Text style={{ color: theme.textPrimary, fontSize: 12.5, fontWeight: '800' }}>Pick Folder</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={exporting}
              onPress={() => void handleExportNonDestructive()}
              style={[styles.btn, { backgroundColor: theme.accentGradient[0], flex: 1.4, opacity: exporting ? 0.65 : 1 }]}
            >
              {exporting ? (
                <ActivityIndicator size="small" color={theme.textOnAccent} />
              ) : (
                <Ionicons name="download-outline" size={17} color={theme.textOnAccent} />
              )}
              <Text style={{ color: theme.textOnAccent, fontSize: 13, fontWeight: '900' }}>
                {exporting ? 'Exporting…' : 'Export Copy'}
              </Text>
            </TouchableOpacity>
          </View>
          {exportProgressMsg ? (
            <Text style={{ color: theme.accentChipText, fontSize: 11.5 }}>{exportProgressMsg}</Text>
          ) : null}
          {lastExportResult ? (
            <View style={{ padding: 10, borderRadius: 12, backgroundColor: theme.accentSoftBg }}>
              <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '800' }}>
                Saved: {lastExportResult.fileName}
              </Text>
              <Text style={{ color: theme.textSecondary, fontSize: 11 }}>
                Location: {lastExportResult.savedLocation}
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Informational Modal guiding private Gallery protection */}
      <Modal visible={galleryPickerOpen} transparent animationType="fade" onRequestClose={() => setGalleryPickerOpen(false)}>
        <View style={[styles.modalBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View style={[styles.modalCard, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <Text style={[styles.title, { color: theme.textPrimary, fontSize: 19 }]}>Privacy &amp; Originals</Text>
            <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 19 }}>
              You have {galleryItems.length} encrypted items in your Gallery archive. For maximum quality and privacy, Couple Photo Studio works on copies picked directly via Android&apos;s photo picker and always exports new files without modifying original photographs.
            </Text>
            <TouchableOpacity
              onPress={() => {
                setGalleryPickerOpen(false);
                void handlePickDevicePhoto(activeSlotIdx);
              }}
              style={[styles.btn, { backgroundColor: theme.accentGradient[0], width: '100%' }]}
            >
              <Text style={{ color: theme.textOnAccent, fontWeight: '800' }}>Select Phone Photo Now</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setGalleryPickerOpen(false)}>
              <Text style={{ color: theme.textMuted, fontWeight: '700', marginTop: 4 }}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

export default function PhotoStudioScreen() {
  return (
    <PrivateContentGate sectionLabel="Couple Photo Studio">
      <PhotoStudioContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 23, fontWeight: '900', fontFamily: SERIF },
  canvasCard: { alignSelf: 'center', borderRadius: 20, borderWidth: 1.5, position: 'relative', overflow: 'hidden' },
  card: { padding: 14, borderRadius: 18, borderWidth: 1, gap: 9 },
  lbl: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1.1 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, height: 33, borderRadius: 11, borderWidth: 1 },
  input: { height: 42, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, fontSize: 13.5 },
  btn: { height: 42, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  modalBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 360, borderRadius: 22, padding: 20, borderWidth: 1.5, gap: 12, alignItems: 'center' },
});
