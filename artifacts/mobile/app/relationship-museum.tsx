import React, { useEffect, useMemo, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import { useLettersExperience } from '@/context/LettersExperienceContext';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { useTwoPersonFeatures } from '@/hooks/useTwoPersonFeatures';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { loadLocalFlowerGifts } from '@/services/flowers/flowerBouquetStore';
import {
  buildRelationshipMuseumHalls,
  isLowMemoryMuseumFallbackRecommended,
  type MuseumExhibitRef,
} from '@/services/features/expansionFeaturesModel';
import { MuseumSectionLogo } from '@/components/features/MuseumSectionLogos';
import PillSegmentedTabs from '@/components/ui/PillSegmentedTabs';
import { getSanctuaryPillPalette, useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const KEEPSAKES_KEY = 'arya_private_keepsakes_v1';

function RelationshipMuseumContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);
  const { tier } = useAdaptivePerformance();
  const reduceMotion = useReducedMotion();

  const { loveLetters, shayariList, galleryItems } = usePrivateContent();
  const { openedLetterIds, openedShayariIds, receiptsByKey } = useLettersExperience();
  const { tracks } = useMusicPlayer();
  const { milestones, scrapbooks, constellationStars } = useTwoPersonFeatures();

  const lowRamFallback = isLowMemoryMuseumFallbackRecommended(tier) || reduceMotion;
  const [mode, setMode] = useState<'hall25d' | 'list'>(lowRamFallback ? 'list' : 'hall25d');
  const [savedBouquetsCount, setSavedBouquetsCount] = useState(0);
  const [voiceCount, setVoiceCount] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([
      loadLocalFlowerGifts().catch(() => []),
      AsyncStorage.getItem(KEEPSAKES_KEY).catch(() => null),
    ]).then(([bouquets, rawKeepsakes]) => {
      if (!active) return;
      setSavedBouquetsCount(bouquets.length);
      if (rawKeepsakes) {
        try {
          const parsed = JSON.parse(rawKeepsakes);
          if (Array.isArray(parsed)) {
            setVoiceCount(parsed.filter((k) => k?.kind === 'voice').length);
          }
        } catch {
          setVoiceCount(0);
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const { lettersRead, shayariRead } = useMemo(() => {
    const lReadFallback = openedLetterIds.length;
    const sReadFallback = openedShayariIds.length;
    const exactLettersRead = Object.values(receiptsByKey).filter(
      (r) => r.contentType === 'letter' && Boolean(r.readAt),
    ).length;
    const exactShayariRead = Object.values(receiptsByKey).filter(
      (r) => r.contentType === 'shayari' && Boolean(r.readAt),
    ).length;
    return {
      lettersRead: exactLettersRead || lReadFallback,
      shayariRead: exactShayariRead || sReadFallback,
    };
  }, [openedLetterIds.length, openedShayariIds.length, receiptsByKey]);

  const halls = useMemo(
    () =>
      buildRelationshipMuseumHalls({
        lettersCount: loveLetters.length || 1550,
        lettersReadCount: lettersRead,
        shayariCount: shayariList.length || 1550,
        shayariReadCount: shayariRead,
        galleryPhotos: galleryItems.slice(0, 6),
        milestones,
        scrapbooks,
        stars: constellationStars,
        tracksCount: tracks.length,
        savedBouquetsCount,
        voiceCount,
      }),
    [
      constellationStars,
      galleryItems,
      loveLetters.length,
      lettersRead,
      milestones,
      savedBouquetsCount,
      scrapbooks,
      shayariList.length,
      shayariRead,
      tracks.length,
      voiceCount,
    ],
  );

  const openExhibit = (ex: MuseumExhibitRef) => {
    router.push(ex.route as never);
  };

  const bg: readonly [string, string, string] = theme.isLight
    ? [theme.backdropColors[0], theme.backdropColors[1], theme.backdropColors[2]]
    : ['#100422', '#260B3B', '#06010D'];

  return (
    <LinearGradient colors={bg} style={styles.root}>
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(insets.top, 14) + 6,
            borderBottomColor: theme.divider,
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never))}
          style={[styles.iconBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={21} color={theme.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.eyebrow, { color: theme.goldAccent }]}>CURATED PRIVATE ARCHIVE</Text>
          <Text style={[styles.title, { color: theme.textPrimary }]}>Relationship Museum</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: 12, paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <PillSegmentedTabs
          value={mode}
          onChange={setMode}
          palette={pillPalette}
          height={40}
          accessibilityLabel="Museum display mode"
          items={[
            { id: 'hall25d', label: '2.5D Gallery Walk' },
            { id: 'list', label: 'Lightweight Archive' },
          ]}
        />

        {lowRamFallback && mode === 'hall25d' ? (
          <View style={[styles.noteBar, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
            <Text style={{ color: theme.accentChipText, fontSize: 11.5 }}>
              Adaptive RAM mode active: rendering lightweight hall frames with zero duplicate media files.
            </Text>
          </View>
        ) : null}

        {halls.map((hall) => (
          <View
            key={hall.id}
            style={[
              styles.hallCard,
              {
                backgroundColor: theme.surfaceCard,
                borderColor: hall.accentHex,
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <MuseumSectionLogo
                hallId={hall.id}
                accentColor={hall.accentHex}
                size={26}
                badgeMode
              />
              <View style={{ flex: 1 }}>
                <Text style={{ color: hall.accentHex, fontSize: 10, fontWeight: '900', letterSpacing: 1.1 }}>
                  {hall.wingLabel}
                </Text>
                <Text style={[styles.hallTitle, { color: theme.textPrimary }]}>{hall.title}</Text>
              </View>
              <TouchableOpacity
                onPress={() => router.push(hall.route as never)}
                style={[styles.enterBtn, { backgroundColor: `${hall.accentHex}24`, borderColor: hall.accentHex }]}
              >
                <Text style={{ color: hall.accentHex, fontSize: 11.5, fontWeight: '800' }}>Enter</Text>
              </TouchableOpacity>
            </View>
            <Text style={{ color: theme.textSecondary, fontSize: 12.5, lineHeight: 18 }}>{hall.description}</Text>

            {mode === 'hall25d' ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 12, paddingTop: 4 }}
              >
                {hall.exhibits.map((ex, idx) => (
                  <TouchableOpacity
                    key={ex.id}
                    activeOpacity={0.86}
                    onPress={() => openExhibit(ex)}
                    style={[
                      styles.frame25d,
                      {
                        backgroundColor: theme.isLight ? '#FFFFFF' : '#19082E',
                        borderColor: ex.accentColor,
                        transform: [{ perspective: 700 }, { rotateY: idx % 2 === 0 ? '-4deg' : '4deg' }],
                      },
                    ]}
                  >
                    {ex.assetId ? (
                      <PrivateVaultImage assetId={ex.assetId} style={styles.frameThumb} />
                    ) : (
                      <View
                        style={[
                          styles.framePlaque,
                          {
                            backgroundColor: `${ex.accentColor}1A`,
                            borderColor: `${ex.accentColor}38`,
                          },
                        ]}
                      >
                        <MuseumSectionLogo
                          hallId={hall.id}
                          exhibitId={ex.id}
                          accentColor={ex.accentColor}
                          size={42}
                        />
                      </View>
                    )}
                    <Text numberOfLines={2} style={[styles.exhibitTitle, { color: theme.textPrimary }]}>
                      {ex.title}
                    </Text>
                    <Text numberOfLines={2} style={{ color: theme.textSecondary, fontSize: 11.5, lineHeight: 16 }}>
                      {ex.subtitle}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : (
              <View style={{ gap: 6, marginTop: 4 }}>
                {hall.exhibits.map((ex) => (
                  <TouchableOpacity
                    key={ex.id}
                    onPress={() => openExhibit(ex)}
                    style={[styles.listRow, { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle }]}
                  >
                    <MuseumSectionLogo
                      hallId={hall.id}
                      exhibitId={ex.id}
                      accentColor={ex.accentColor}
                      size={22}
                      badgeMode
                    />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ color: theme.textPrimary, fontSize: 13.5, fontWeight: '800' }}>
                        {ex.title}
                      </Text>
                      <Text numberOfLines={1} style={{ color: theme.textSecondary, fontSize: 11.5 }}>
                        {ex.subtitle}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        ))}
      </ScrollView>
    </LinearGradient>
  );
}

export default function RelationshipMuseumScreen() {
  return (
    <PrivateContentGate sectionLabel="Relationship Museum">
      <RelationshipMuseumContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 22, fontWeight: '900', fontFamily: SERIF },
  noteBar: { padding: 10, borderRadius: 12, borderWidth: 1 },
  hallCard: { padding: 15, borderRadius: 20, borderWidth: 1, gap: 8 },
  hallTitle: { fontSize: 17, fontWeight: '900', fontFamily: SERIF },
  enterBtn: { paddingHorizontal: 11, height: 28, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  frame25d: { width: 176, padding: 12, borderRadius: 16, borderWidth: 1.2, gap: 7 },
  frameThumb: { width: '100%', height: 84, borderRadius: 10 },
  framePlaque: { width: '100%', height: 68, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  exhibitTitle: { fontSize: 13.5, fontWeight: '800', lineHeight: 17 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, borderRadius: 12, borderWidth: 1 },
});
