import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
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
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import PillSegmentedTabs from '@/components/ui/PillSegmentedTabs';
import { useExpansionFeatures } from '@/hooks/useExpansionFeatures';
import {
  isValidMapCoordinate,
  MAP_REGIONS,
  PLACE_QUICK_PRESETS,
  projectMapPinToCanvas,
  type MemoryMapPin,
} from '@/services/features/expansionFeaturesModel';
import { getSanctuaryPillPalette, useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const PIN_TINTS = ['#FF4B9E', '#F5D28A', '#7DD3FC', '#C084FC', '#34D399'] as const;

function MemoryMapContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);
  const { width: winW } = useWindowDimensions();
  const { galleryItems } = usePrivateContent();
  const { loaded, mapPins, upsertMapPin, deleteMapPin } = useExpansionFeatures();

  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [regionId, setRegionId] = useState<'india' | 'world'>('india');
  const [selectedPin, setSelectedPin] = useState<MemoryMapPin | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [placeLabel, setPlaceLabel] = useState('');
  const [dateYmd, setDateYmd] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [latStr, setLatStr] = useState('19.076');
  const [lngStr, setLngStr] = useState('72.8777');
  const [tint, setTint] = useState<string>(PIN_TINTS[0]);
  const [visibility, setVisibility] = useState<'shared' | 'private'>('shared');
  const [photoId, setPhotoId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const mapW = Math.max(280, Math.min(420, winW - 32));
  const mapH = Math.round(mapW * 0.72);
  const activeRegion = useMemo(
    () => MAP_REGIONS.find((r) => r.id === regionId) ?? MAP_REGIONS[0],
    [regionId],
  );

  const sortedPins = useMemo(
    () => [...mapPins].sort((a, b) => b.dateYmd.localeCompare(a.dateYmd)),
    [mapPins],
  );

  const openEditor = (pin?: MemoryMapPin) => {
    setSelectedPin(null);
    if (pin) {
      setEditingId(pin.id);
      setTitle(pin.title);
      setPlaceLabel(pin.placeLabel);
      setDateYmd(pin.dateYmd);
      setNote(pin.note);
      setLatStr(String(pin.latitude));
      setLngStr(String(pin.longitude));
      setTint(pin.tint);
      setVisibility(pin.visibility);
      setPhotoId(pin.photoId ?? null);
    } else {
      setEditingId(null);
      setTitle('');
      setPlaceLabel('');
      setDateYmd(new Date().toISOString().slice(0, 10));
      setNote('');
      setLatStr('19.076');
      setLngStr('72.8777');
      setTint(PIN_TINTS[0]);
      setVisibility('shared');
      setPhotoId(null);
    }
    setModalOpen(true);
  };

  const handleSavePin = async () => {
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!title.trim()) {
      Alert.alert('Title Needed', 'Give this special place memory a title.');
      return;
    }
    if (!isValidMapCoordinate(lat, lng)) {
      Alert.alert('Invalid Coordinates', 'Latitude must be -90..90 and longitude -180..180.');
      return;
    }
    setSaving(true);
    try {
      await upsertMapPin({
        id: editingId ?? undefined,
        title: title.trim(),
        placeLabel: placeLabel.trim() || 'Our Favorite Spot',
        dateYmd: dateYmd.trim() || new Date().toISOString().slice(0, 10),
        note: note.trim(),
        latitude: lat,
        longitude: lng,
        tint,
        photoId,
        visibility,
      });
      triggerGentleHaptic('success');
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const bg: readonly [string, string, string] = theme.isLight
    ? [theme.backdropColors[0], theme.backdropColors[1], theme.backdropColors[2]]
    : ['#120526', '#210A3B', '#070210'];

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
            <Text style={[styles.eyebrow, { color: theme.goldAccent }]}>NO BACKGROUND TRACKING · USER-CREATED PINS</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Memory Map</Text>
          </View>
          <TouchableOpacity onPress={() => openEditor()} style={[styles.addBtn, { backgroundColor: theme.accentGradient[0] }]}>
            <Ionicons name="pin" size={15} color={theme.textOnAccent} />
            <Text style={{ color: theme.textOnAccent, fontSize: 12.5, fontWeight: '900' }}>Pin</Text>
          </TouchableOpacity>
        </View>

        <PillSegmentedTabs
          value={viewMode}
          onChange={setViewMode}
          palette={pillPalette}
          height={40}
          accessibilityLabel="Memory map view toggle"
          items={[
            { id: 'map', label: 'Map View', count: sortedPins.length },
            { id: 'list', label: 'Accessible List' },
          ]}
        />

        <View style={{ flexDirection: 'row', gap: 8 }}>
          {MAP_REGIONS.map((reg) => {
            const on = reg.id === regionId;
            return (
              <TouchableOpacity
                key={reg.id}
                onPress={() => setRegionId(reg.id)}
                style={[
                  styles.chip,
                  { backgroundColor: on ? theme.accentSoftBg : theme.surfaceCard, borderColor: on ? theme.accentPrimary : theme.borderSubtle },
                ]}
              >
                <Text style={{ color: on ? theme.accentChipText : theme.textSecondary, fontSize: 12, fontWeight: '800' }}>
                  {reg.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {viewMode === 'map' ? (
          <View style={[styles.mapCard, { width: mapW, height: mapH, borderColor: theme.borderStrong }]}>
            <Svg width={mapW} height={mapH}>
              <Rect x={0} y={0} width={mapW} height={mapH} fill="#110523" rx={18} />
              {[0.25, 0.5, 0.75].map((pct) => (
                <React.Fragment key={pct}>
                  <Line x1={0} y1={mapH * pct} x2={mapW} y2={mapH * pct} stroke="rgba(255,255,255,0.08)" strokeDasharray="3,4" />
                  <Line x1={mapW * pct} y1={0} x2={mapW * pct} y2={mapH} stroke="rgba(255,255,255,0.08)" strokeDasharray="3,4" />
                </React.Fragment>
              ))}
              <SvgText x={14} y={20} fontSize={10} fill="rgba(245,210,138,0.72)" fontWeight="700">
                {activeRegion.label.toUpperCase()} · OFFLINE PRIVACY PROJECTION
              </SvgText>
              {sortedPins.map((pin) => {
                const pos = projectMapPinToCanvas(pin.latitude, pin.longitude, activeRegion, mapW, mapH, 24);
                return (
                  <React.Fragment key={pin.id}>
                    <Circle cx={pos.x} cy={pos.y} r={11} fill={pin.tint} opacity={0.22} />
                    <Circle cx={pos.x} cy={pos.y} r={5.5} fill={pin.tint} stroke="#FFFFFF" strokeWidth={1.5} />
                  </React.Fragment>
                );
              })}
            </Svg>
            {sortedPins.map((pin) => {
              const pos = projectMapPinToCanvas(pin.latitude, pin.longitude, activeRegion, mapW, mapH, 24);
              return (
                <TouchableOpacity
                  key={`tap-${pin.id}`}
                  onPress={() => setSelectedPin(pin)}
                  accessibilityLabel={`Open pin ${pin.title}`}
                  style={{ position: 'absolute', left: pos.x - 18, top: pos.y - 18, width: 36, height: 36 }}
                />
              );
            })}
          </View>
        ) : null}

        {!loaded ? (
          <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Text style={{ color: theme.textSecondary }}>Loading saved places…</Text>
          </View>
        ) : sortedPins.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <Ionicons name="location-outline" size={30} color={theme.goldAccent} />
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>No Memory Pins Yet</Text>
            <Text style={{ color: theme.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 19 }}>
              Drop explicit pins only for meaningful dates you choose. Background location is never tracked.
            </Text>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {sortedPins.map((pin) => (
              <TouchableOpacity
                key={pin.id}
                onPress={() => setSelectedPin(pin)}
                style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle, flexDirection: 'row', alignItems: 'center', gap: 12 }]}
              >
                <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: pin.tint }} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]} numberOfLines={1}>{pin.title}</Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>
                    {pin.placeLabel} · {pin.dateYmd} ({pin.latitude.toFixed(2)}, {pin.longitude.toFixed(2)})
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Detail Modal */}
      <Modal visible={Boolean(selectedPin)} transparent animationType="fade" onRequestClose={() => setSelectedPin(null)}>
        <View style={[styles.backdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View style={[styles.modalCard, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <Text style={[styles.title, { color: theme.textPrimary, fontSize: 19 }]}>{selectedPin?.title}</Text>
            <Text style={{ color: theme.goldAccent, fontSize: 12, fontWeight: '700' }}>
              {selectedPin?.placeLabel} · {selectedPin?.dateYmd}
            </Text>
            {selectedPin?.note ? (
              <Text style={{ color: theme.textSecondary, fontSize: 14, lineHeight: 20 }}>{selectedPin.note}</Text>
            ) : null}
            {selectedPin?.photoId ? (
              (() => {
                const mem = galleryItems.find((g) => g.id === selectedPin.photoId);
                return mem ? <PrivateVaultImage assetId={mem.assetId} style={{ width: '100%', height: 150, borderRadius: 12 }} /> : null;
              })()
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
              <TouchableOpacity
                onPress={() => {
                  const target = selectedPin;
                  if (!target) return;
                  Alert.alert('Remove Pin?', target.title, [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: () => {
                        setSelectedPin(null);
                        void deleteMapPin(target.id);
                      },
                    },
                  ]);
                }}
                style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.dangerTint }]}
              >
                <Text style={{ color: theme.dangerText, fontWeight: '700' }}>Delete</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => selectedPin && openEditor(selectedPin)}
                style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.accentSoftBg }]}
              >
                <Text style={{ color: theme.accentChipText, fontWeight: '800' }}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setSelectedPin(null)} style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.accentGradient[0] }]}>
                <Text style={{ color: theme.textOnAccent, fontWeight: '800' }}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Compose Pin Modal */}
      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.sheetBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View style={[styles.sheet, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <ScrollView contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
              <Text style={[styles.title, { color: theme.textPrimary, fontSize: 19 }]}>
                {editingId ? 'Edit Memory Pin' : 'Add Place Memory'}
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {PLACE_QUICK_PRESETS.map((p) => (
                  <TouchableOpacity
                    key={p.label}
                    onPress={() => {
                      setPlaceLabel(p.label);
                      setLatStr(String(p.lat));
                      setLngStr(String(p.lng));
                    }}
                    style={[styles.chip, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}
                  >
                    <Text style={{ color: theme.textPrimary, fontSize: 11.5 }}>{p.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Memory title"
                placeholderTextColor={theme.placeholderText}
                style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />
              <TextInput
                value={placeLabel}
                onChangeText={setPlaceLabel}
                placeholder="Place name (e.g. Bandra Seaside)"
                placeholderTextColor={theme.placeholderText}
                style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  value={latStr}
                  onChangeText={setLatStr}
                  placeholder="Lat (-90..90)"
                  keyboardType="numbers-and-punctuation"
                  placeholderTextColor={theme.placeholderText}
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                />
                <TextInput
                  value={lngStr}
                  onChangeText={setLngStr}
                  placeholder="Lng (-180..180)"
                  keyboardType="numbers-and-punctuation"
                  placeholderTextColor={theme.placeholderText}
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                />
              </View>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Why this place means so much…"
                placeholderTextColor={theme.placeholderText}
                multiline
                style={[styles.input, { height: 74, paddingTop: 10, backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity onPress={() => setModalOpen(false)} style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.surfaceInput }]}>
                  <Text style={{ color: theme.textSecondary, fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity disabled={saving} onPress={() => void handleSavePin()} style={[styles.ctaBtn, { flex: 1.5, backgroundColor: theme.accentGradient[0] }]}>
                  <Text style={{ color: theme.textOnAccent, fontWeight: '900' }}>{saving ? 'Saving…' : 'Save Pin'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </LinearGradient>
  );
}

export default function MemoryMapScreen() {
  return (
    <PrivateContentGate sectionLabel="Memory Map">
      <MemoryMapContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  title: { fontSize: 22, fontWeight: '900', fontFamily: SERIF },
  addBtn: { height: 38, paddingHorizontal: 13, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 4 },
  mapCard: { alignSelf: 'center', borderRadius: 18, borderWidth: 1.5, overflow: 'hidden', position: 'relative' },
  card: { padding: 15, borderRadius: 18, borderWidth: 1, gap: 8 },
  cardTitle: { fontSize: 15.5, fontWeight: '800', fontFamily: SERIF },
  emptyBox: { padding: 24, borderRadius: 20, borderWidth: 1, alignItems: 'center', gap: 10 },
  ctaBtn: { height: 42, paddingHorizontal: 16, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 380, borderRadius: 22, padding: 20, borderWidth: 1.5, gap: 12 },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, borderTopWidth: 1.5, maxHeight: '88%' },
  input: { height: 42, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, fontSize: 13.5 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, height: 32, borderRadius: 10, borderWidth: 1 },
});
