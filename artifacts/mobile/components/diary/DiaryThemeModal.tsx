import React, { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  BUILT_IN_DIARY_THEMES,
  getAllDiaryThemes,
  type DiaryFontScale,
  type DiaryPaperStyle,
  type DiaryThemeDef,
  type DiaryThemePreferences,
} from '@/services/diary/diaryThemes';

interface DiaryThemeModalProps {
  visible: boolean;
  prefs: DiaryThemePreferences;
  activeEntryId?: string | null;
  onClose: () => void;
  onSavePrefs: (next: DiaryThemePreferences) => void;
}

const PAPER_STYLES: DiaryPaperStyle[] = ['plain', 'lined', 'dotted', 'grid'];
const FONT_SCALES: DiaryFontScale[] = ['compact', 'normal', 'large'];
const CUSTOM_BG_PRESETS: Array<[string, string]> = [
  ['#1E1B4B', '#09071A'],
  ['#3B0764', '#160422'],
  ['#064E3B', '#021B15'],
  ['#FFF7ED', '#FFEDD5'],
  ['#F0F9FF', '#E0F2FE'],
];

export function DiaryThemeModal({
  visible,
  prefs,
  activeEntryId,
  onClose,
  onSavePrefs,
}: DiaryThemeModalProps) {
  const [selectedId, setSelectedId] = useState(prefs.globalThemeId);
  const [customName, setCustomName] = useState('');
  const [customPaper, setCustomPaper] = useState<DiaryPaperStyle>('lined');
  const [customFont, setCustomFont] = useState<DiaryFontScale>('normal');
  const [customBgIdx, setCustomBgIdx] = useState(0);

  const allThemes = getAllDiaryThemes(prefs);
  const previewTheme: DiaryThemeDef =
    allThemes.find((t) => t.id === selectedId) ?? BUILT_IN_DIARY_THEMES[0];

  const handleApplyGlobal = () => {
    onSavePrefs({ ...prefs, globalThemeId: previewTheme.id });
    onClose();
  };

  const handleCreateCustom = () => {
    const bg = CUSTOM_BG_PRESETS[customBgIdx];
    const isLight = bg[0].startsWith('#F') || bg[0].startsWith('#E');
    const created: DiaryThemeDef = {
      id: `custom-${Date.now().toString(36)}`,
      name: customName.trim() || `My Theme ${prefs.customThemes.length + 1}`,
      category: 'custom',
      backgroundColors: bg,
      cardSurface: isLight ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.08)',
      textColor: isLight ? '#1E293B' : '#FFF8ED',
      accentColor: isLight ? '#BE185D' : '#F4C97A',
      paperStyle: customPaper,
      fontScale: customFont,
    };
    setCustomName('');
    setSelectedId(created.id);
    onSavePrefs({
      ...prefs,
      globalThemeId: created.id,
      customThemes: [...prefs.customThemes, created],
    });
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Diary Themes</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#FFF8ED" />
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: 480 }} contentContainerStyle={{ gap: 12 }}>
            {/* Live Preview */}
            <LinearGradient colors={previewTheme.backgroundColors} style={styles.previewCard}>
              <Text style={[styles.previewTitle, { color: previewTheme.accentColor }]}>
                {previewTheme.name} • {previewTheme.paperStyle.toUpperCase()}
              </Text>
              <Text
                style={{
                  color: previewTheme.textColor,
                  fontSize:
                    previewTheme.fontScale === 'large'
                      ? 16
                      : previewTheme.fontScale === 'compact'
                        ? 12.5
                        : 14,
                  lineHeight: 20,
                }}
              >
                &ldquo;A quiet page saved just for us — changing themes never alters your writing.&rdquo;
              </Text>
            </LinearGradient>

            {/* Built-in & Saved */}
            <Text style={styles.label}>Select Theme</Text>
            <View style={styles.chipRow}>
              {allThemes.map((t) => {
                const active = t.id === selectedId;
                return (
                  <TouchableOpacity
                    key={t.id}
                    onPress={() => setSelectedId(t.id)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <View style={[styles.swatchDot, { backgroundColor: t.backgroundColors[0] }]} />
                    <Text style={[styles.chipTxt, active && { color: '#FDE68A' }]}>{t.name}</Text>
                    {t.category === 'custom' ? (
                      <TouchableOpacity
                        onPress={() => {
                          const remaining = prefs.customThemes.filter((c) => c.id !== t.id);
                          const nextGlobal =
                            prefs.globalThemeId === t.id ? BUILT_IN_DIARY_THEMES[0].id : prefs.globalThemeId;
                          if (selectedId === t.id) setSelectedId(BUILT_IN_DIARY_THEMES[0].id);
                          onSavePrefs({ ...prefs, globalThemeId: nextGlobal, customThemes: remaining });
                        }}
                        accessibilityLabel={`Delete custom theme ${t.name}`}
                      >
                        <Ionicons name="trash-outline" size={13} color="#FCA5A5" />
                      </TouchableOpacity>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity onPress={handleApplyGlobal} style={styles.applyBtn}>
              <Text style={styles.applyTxt}>Apply Theme to Diary</Text>
            </TouchableOpacity>
            {activeEntryId ? (
              <TouchableOpacity
                onPress={() => {
                  onSavePrefs({
                    ...prefs,
                    perEntryThemeIds: {
                      ...prefs.perEntryThemeIds,
                      [activeEntryId]: previewTheme.id,
                    },
                  });
                  onClose();
                }}
                style={styles.saveCustomBtn}
              >
                <Text style={styles.saveCustomTxt}>Apply Only to Open Entry</Text>
              </TouchableOpacity>
            ) : null}

            {/* Custom Builder */}
            <View style={styles.divider} />
            <Text style={styles.label}>Create Custom Theme</Text>
            <TextInput
              value={customName}
              onChangeText={setCustomName}
              placeholder="Theme name (e.g. Rainy Night)"
              placeholderTextColor="rgba(255,255,255,0.4)"
              style={styles.input}
            />
            <View style={styles.chipRow}>
              {CUSTOM_BG_PRESETS.map((bg, idx) => (
                <TouchableOpacity
                  key={idx}
                  onPress={() => setCustomBgIdx(idx)}
                  style={[styles.bgSwatch, customBgIdx === idx && styles.bgSwatchActive]}
                >
                  <LinearGradient colors={bg} style={{ flex: 1, borderRadius: 8 }} />
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.chipRow}>
              {PAPER_STYLES.map((ps) => (
                <TouchableOpacity
                  key={ps}
                  onPress={() => setCustomPaper(ps)}
                  style={[styles.chip, customPaper === ps && styles.chipActive]}
                >
                  <Text style={styles.chipTxt}>{ps}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.chipRow}>
              {FONT_SCALES.map((fs) => (
                <TouchableOpacity
                  key={fs}
                  onPress={() => setCustomFont(fs)}
                  style={[styles.chip, customFont === fs && styles.chipActive]}
                >
                  <Text style={styles.chipTxt}>{fs} text</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity onPress={handleCreateCustom} style={styles.saveCustomBtn}>
              <Ionicons name="color-palette" size={16} color="#FDE68A" />
              <Text style={styles.saveCustomTxt}>Save & Apply Custom Theme</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(8,2,16,0.85)', justifyContent: 'center', padding: 16 },
  sheet: {
    backgroundColor: '#19072C',
    borderRadius: 22,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(244,201,122,0.32)',
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: '#FFF8ED', fontSize: 18, fontWeight: '800' },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewCard: {
    padding: 14,
    borderRadius: 14,
    gap: 5,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  previewTitle: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  label: { color: '#D8CAE6', fontSize: 11.5, fontWeight: '800', textTransform: 'uppercase' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  chipActive: { borderColor: '#F4C97A', backgroundColor: 'rgba(244,201,122,0.16)' },
  swatchDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' },
  chipTxt: { color: '#FFF8ED', fontSize: 12, fontWeight: '700' },
  applyBtn: {
    paddingVertical: 11,
    borderRadius: 999,
    backgroundColor: '#F4C97A',
    alignItems: 'center',
  },
  applyTxt: { color: '#0A0614', fontSize: 13.5, fontWeight: '900' },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.1)', marginVertical: 4 },
  input: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    color: '#FFF8ED',
    fontSize: 13,
  },
  bgSwatch: { width: 42, height: 30, borderRadius: 10, padding: 2, borderWidth: 1, borderColor: 'transparent' },
  bgSwatchActive: { borderColor: '#F4C97A' },
  saveCustomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(244,201,122,0.45)',
    backgroundColor: 'rgba(244,201,122,0.12)',
  },
  saveCustomTxt: { color: '#FDE68A', fontSize: 13, fontWeight: '800' },
});
