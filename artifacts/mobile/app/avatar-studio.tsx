import React, { useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useCouplesUniverse } from '@/context/CouplesUniverseContext';
import { CoupleAvatar3D } from '@/components/avatars/CoupleAvatar3D';
import {
  ACCESSORY_OPTIONS,
  EXPRESSION_OPTIONS,
  EYE_COLORS,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_COLORS,
  OUTFIT_STYLES,
  POSE_OPTIONS,
  SHOE_COLORS,
  SKIN_TONES,
  type AvatarSlot,
  type CoupleAvatarConfig,
} from '@/services/avatars/avatarModel';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
type Category = 'look' | 'hair' | 'outfit' | 'accessories' | 'mood';

export default function AvatarStudioScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const universe = useCouplesUniverse();

  const [editingSlot, setEditingSlot] = useState<AvatarSlot>(universe.mySlot);
  const [category, setCategory] = useState<Category>('outfit');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const draft = universe.avatars[editingSlot];

  const patch = (partial: Partial<CoupleAvatarConfig>) => {
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => undefined);
    }
    const next: CoupleAvatarConfig = { ...draft, ...partial };
    void universe.updateAvatar(editingSlot, next);
  };

  const handleSave = async () => {
    await universe.updateAvatar(editingSlot, draft);
    if (Platform.OS !== 'web') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    }
    setSavedNotice(`${draft.displayName}'s avatar synced across both devices!`);
    setTimeout(() => setSavedNotice(null), 2600);
  };

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#24083C', '#110320', '#07010D']} style={StyleSheet.absoluteFill} />

      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) + 8 }]}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/together' as never))}
          style={styles.iconBtn}
        >
          <Ionicons name="chevron-back" size={22} color="#FFF5FA" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>COUPLE AVATAR STUDIO</Text>
          <Text style={styles.title}>Customize Us</Text>
        </View>
        <TouchableOpacity onPress={() => void handleSave()} style={styles.savePill}>
          <Ionicons name="cloud-done" size={14} color="#180427" />
          <Text style={styles.savePillText}>Sync</Text>
        </TouchableOpacity>
      </View>

      {/* Couple Stage Preview */}
      <View style={styles.stageWrap}>
        <LinearGradient
          colors={['rgba(244,114,182,0.18)', 'rgba(124,58,237,0.14)', 'rgba(15,3,28,0.6)']}
          style={styles.stage}
        >
          <View style={styles.stageCharacters}>
            <TouchableOpacity
              onPress={() => setEditingSlot('anup')}
              style={[styles.charSlot, editingSlot === 'anup' && styles.charSlotActive]}
              activeOpacity={0.9}
            >
              <CoupleAvatar3D config={universe.avatars.anup} size={editingSlot === 'anup' ? 126 : 102} facing="right" />
              <Text style={styles.charName}>{universe.avatars.anup.displayName}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setEditingSlot('arya')}
              style={[styles.charSlot, editingSlot === 'arya' && styles.charSlotActive]}
              activeOpacity={0.9}
            >
              <CoupleAvatar3D config={universe.avatars.arya} size={editingSlot === 'arya' ? 126 : 102} facing="left" />
              <Text style={styles.charName}>{universe.avatars.arya.displayName}</Text>
            </TouchableOpacity>
          </View>
          {savedNotice ? (
            <View style={styles.toast}>
              <Ionicons name="checkmark-circle" size={14} color="#4ADE80" />
              <Text style={styles.toastText}>{savedNotice}</Text>
            </View>
          ) : (
            <Text style={styles.stageHint}>
              Tap either character to customize · Syncs live to Together Mode, Story &amp; World
            </Text>
          )}
        </LinearGradient>
      </View>

      {/* Category Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}>
        {(
          [
            ['look', 'Skin & Face'],
            ['hair', 'Hair'],
            ['outfit', 'Outfit'],
            ['accessories', 'Accessories'],
            ['mood', 'Mood & Pose'],
          ] as const
        ).map(([id, label]) => (
          <TouchableOpacity
            key={id}
            onPress={() => setCategory(id)}
            style={[styles.tabPill, category === id && styles.tabPillActive]}
          >
            <Text style={[styles.tabText, category === id && styles.tabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Options Drawer */}
      <ScrollView
        contentContainerStyle={[styles.optionsBody, { paddingBottom: Math.max(insets.bottom, 20) + 20 }]}
        showsVerticalScrollIndicator={false}
      >
        {category === 'look' && (
          <View style={styles.section}>
            <Text style={styles.label}>SKIN TONE</Text>
            <View style={styles.swatchRow}>
              {SKIN_TONES.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  onPress={() => patch({ skinTone: t.hex })}
                  style={[styles.swatch, { backgroundColor: t.hex }, draft.skinTone === t.hex && styles.swatchActive]}
                />
              ))}
            </View>
            <Text style={styles.label}>EYE COLOR</Text>
            <View style={styles.swatchRow}>
              {EYE_COLORS.map((e) => (
                <TouchableOpacity
                  key={e.id}
                  onPress={() => patch({ eyeColor: e.hex })}
                  style={[styles.swatch, { backgroundColor: e.hex }, draft.eyeColor === e.hex && styles.swatchActive]}
                />
              ))}
            </View>
            <Text style={styles.label}>EYE SHAPE</Text>
            <View style={styles.chipRow}>
              {(['round', 'almond', 'smiling'] as const).map((shape) => (
                <TouchableOpacity
                  key={shape}
                  onPress={() => patch({ eyeShape: shape })}
                  style={[styles.chip, draft.eyeShape === shape && styles.chipActive]}
                >
                  <Text style={styles.chipText}>{shape.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>CHEEK BLUSH</Text>
            <View style={styles.chipRow}>
              {[
                ['Subtle', 0.15],
                ['Soft', 0.45],
                ['Rosy', 0.85],
              ].map(([lbl, val]) => (
                <TouchableOpacity
                  key={lbl as string}
                  onPress={() => patch({ blushIntensity: val as number })}
                  style={[styles.chip, Math.abs(draft.blushIntensity - (val as number)) < 0.12 && styles.chipActive]}
                >
                  <Text style={styles.chipText}>{lbl}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {category === 'hair' && (
          <View style={styles.section}>
            <Text style={styles.label}>HAIRSTYLE</Text>
            <View style={styles.chipRow}>
              {HAIR_STYLES.map((h) => (
                <TouchableOpacity
                  key={h.id}
                  onPress={() => patch({ hairStyle: h.id })}
                  style={[styles.chip, draft.hairStyle === h.id && styles.chipActive]}
                >
                  <Text style={styles.chipText}>{h.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>HAIR COLOR</Text>
            <View style={styles.swatchRow}>
              {HAIR_COLORS.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  onPress={() => patch({ hairColor: c.hex })}
                  style={[styles.swatch, { backgroundColor: c.hex }, draft.hairColor === c.hex && styles.swatchActive]}
                />
              ))}
            </View>
          </View>
        )}

        {category === 'outfit' && (
          <View style={styles.section}>
            <Text style={styles.label}>OUTFIT STYLE</Text>
            <View style={styles.chipRow}>
              {OUTFIT_STYLES.map((o) => (
                <TouchableOpacity
                  key={o.id}
                  onPress={() => patch({ outfitStyle: o.id })}
                  style={[styles.chip, draft.outfitStyle === o.id && styles.chipActive]}
                >
                  <Text style={styles.chipText}>{o.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>COLOR PALETTE</Text>
            <View style={styles.swatchRow}>
              {OUTFIT_COLORS.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  onPress={() => patch({ outfitPrimaryColor: c.primary, outfitAccentColor: c.accent, bottomColor: c.primary })}
                  style={[styles.swatch, { backgroundColor: c.primary, borderColor: c.accent }, draft.outfitPrimaryColor === c.primary && styles.swatchActive]}
                />
              ))}
            </View>
            <Text style={styles.label}>SHOE COLOR</Text>
            <View style={styles.swatchRow}>
              {SHOE_COLORS.map((hex) => (
                <TouchableOpacity
                  key={hex}
                  onPress={() => patch({ shoeColor: hex })}
                  style={[styles.swatch, { backgroundColor: hex }, draft.shoeColor === hex && styles.swatchActive]}
                />
              ))}
            </View>
          </View>
        )}

        {category === 'accessories' && (
          <View style={styles.section}>
            <Text style={styles.label}>ACCESSORIES</Text>
            <View style={styles.chipRow}>
              {ACCESSORY_OPTIONS.map((a) => (
                <TouchableOpacity
                  key={a.id}
                  onPress={() => patch({ accessory: a.id })}
                  style={[styles.chip, draft.accessory === a.id && styles.chipActive]}
                >
                  <Text style={styles.chipText}>{a.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {category === 'mood' && (
          <View style={styles.section}>
            <Text style={styles.label}>EXPRESSION</Text>
            <View style={styles.chipRow}>
              {EXPRESSION_OPTIONS.map((e) => (
                <TouchableOpacity
                  key={e.id}
                  onPress={() => patch({ expression: e.id })}
                  style={[styles.chip, draft.expression === e.id && styles.chipActive]}
                >
                  <Text style={styles.chipText}>{e.emoji} {e.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>POSE</Text>
            <View style={styles.chipRow}>
              {POSE_OPTIONS.map((p) => (
                <TouchableOpacity
                  key={p.id}
                  onPress={() => patch({ pose: p.id })}
                  style={[styles.chip, draft.pose === p.id && styles.chipActive]}
                >
                  <Text style={styles.chipText}>{p.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#07010D' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 10 },
  iconBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.09)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center', justifyContent: 'center',
  },
  eyebrow: { color: '#F5D28A', fontSize: 10, fontWeight: '800', letterSpacing: 1.8 },
  title: { color: '#FFF5FA', fontSize: 26, fontWeight: '800', fontFamily: SERIF },
  savePill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#F5D28A',
  },
  savePillText: { color: '#180427', fontSize: 12.5, fontWeight: '900' },
  stageWrap: { paddingHorizontal: 16, marginBottom: 10 },
  stage: {
    borderRadius: 26, paddingVertical: 14, paddingHorizontal: 12,
    borderWidth: 1, borderColor: 'rgba(244,152,204,0.28)', alignItems: 'center', gap: 8,
  },
  stageCharacters: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 12 },
  charSlot: {
    alignItems: 'center', padding: 6, borderRadius: 20,
    borderWidth: 1.5, borderColor: 'transparent',
  },
  charSlotActive: {
    backgroundColor: 'rgba(244,114,182,0.12)',
    borderColor: 'rgba(245,210,138,0.68)',
  },
  charName: { color: '#FFF5FA', fontSize: 12.5, fontWeight: '800', marginTop: 2 },
  stageHint: { color: 'rgba(235,205,232,0.72)', fontSize: 11, textAlign: 'center' },
  toast: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(16,185,129,0.2)',
  },
  toastText: { color: '#BBF7D0', fontSize: 11.5, fontWeight: '700' },
  tabRow: { paddingHorizontal: 16, gap: 8, paddingVertical: 6 },
  tabPill: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
  },
  tabPillActive: { backgroundColor: '#D92D8A', borderColor: '#F9A8D4' },
  tabText: { color: '#E2CBE8', fontSize: 12, fontWeight: '700' },
  tabTextActive: { color: '#FFFFFF' },
  optionsBody: { paddingHorizontal: 16, paddingTop: 10 },
  section: {
    gap: 11, padding: 16, borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,210,236,0.16)',
  },
  label: { color: '#F5D28A', fontSize: 10, fontWeight: '900', letterSpacing: 1.5, marginTop: 4 },
  swatchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 11 },
  swatch: {
    width: 38, height: 38, borderRadius: 19,
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.24)',
  },
  swatchActive: { borderWidth: 3.5, borderColor: '#FDE047', transform: [{ scale: 1.08 }] },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 13, paddingVertical: 8, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
  },
  chipActive: { backgroundColor: 'rgba(244,114,182,0.3)', borderColor: '#F9A8D4' },
  chipText: { color: '#FFF5FA', fontSize: 12, fontWeight: '700' },
});
