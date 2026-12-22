import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { isVaultSyncConfigured } from '@/modules/private-vault/VaultSyncService';
import { CoupleAvatar3D } from '@/components/avatars/CoupleAvatar3D';
import {
  STORY_CHAPTERS,
  STORY_ENDINGS,
  STORY_ID,
  evaluateCooperativeDecision,
  getChapterForScene,
  getSceneById,
  type StoryBackdropId,
  type StoryChoice,
} from '@/services/story/loveStoryEngine';
import {
  advanceStoryProgress,
  fetchStoryState,
  resolveStoryDecision,
  submitStoryDecision,
  type StoryDecisionRow,
} from '@/services/games/gameRoomService';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

const BACKDROP_GRADIENTS: Record<StoryBackdropId, [string, string, string]> = {
  cafe: ['#3E1A32', '#1C0D26', '#0E0518'],
  sunset_pier: ['#9D174D', '#581C87', '#1E0836'],
  blossom_garden: ['#3B0764', '#0F4C4C', '#071E26'],
  starlight_rooftop: ['#1E1B4B', '#31104C', '#060312'],
  rain_window: ['#1E3A5F', '#2E1065', '#0B061C'],
};

export default function LoveStoryScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const universe = useCouplesUniverse();
  const privateSpace = useOptionalPrivateSpace();
  const vaultId = privateSpace?.identity?.vaultId ?? null;
  const deviceId = privateSpace?.identity?.deviceId ?? null;
  const mySlot = privateSpace?.identity?.role === 'paired' ? 'b' : 'a';

  const [sceneId, setSceneId] = useState('ch1-s1');
  const [unlockedChapters, setUnlockedChapters] = useState<string[]>(['ch1']);
  const [unlockedScenes, setUnlockedScenes] = useState<string[]>([]);
  const [affinityScore, setAffinityScore] = useState(0);
  const [decisionsByScene, setDecisionsByScene] = useState<Record<string, StoryDecisionRow>>({});
  const [soloChoiceId, setSoloChoiceId] = useState<string | null>(null);
  const [chapterPickerOpen, setChapterPickerOpen] = useState(false);

  const scene = useMemo(() => getSceneById(sceneId), [sceneId]);
  const chapter = useMemo(() => getChapterForScene(sceneId), [sceneId]);
  const sceneDecision = decisionsByScene[scene.id] ?? null;

  const evalDecision = useMemo(
    () =>
      evaluateCooperativeDecision({
        choiceA: sceneDecision?.choice_a_id ?? null,
        choiceB: sceneDecision?.choice_b_id ?? null,
        alreadyResolvedChoiceId: sceneDecision?.resolved_choice_id ?? null,
        alreadyResolvedRule: sceneDecision?.resolution_rule ?? null,
      }),
    [sceneDecision],
  );

  const { publishActivity } = universe;
  const loadStory = useCallback(async () => {
    if (!vaultId || !deviceId || !isVaultSyncConfigured()) return;
    try {
      const res = await fetchStoryState({ vaultId, deviceId, storyId: STORY_ID });
      if (res.progress) {
        setSceneId(res.progress.current_scene_id);
        setUnlockedChapters(
          Array.isArray(res.progress.unlocked_chapters) ? res.progress.unlocked_chapters : ['ch1'],
        );
        setUnlockedScenes(
          Array.isArray(res.progress.unlocked_scenes) ? res.progress.unlocked_scenes : [],
        );
        setAffinityScore(res.progress.affinity_score ?? 0);
      }
      const map: Record<string, StoryDecisionRow> = {};
      for (const d of res.decisions) map[d.scene_id] = d;
      setDecisionsByScene(map);
    } catch {
      // Non-fatal offline
    }
  }, [deviceId, vaultId]);

  useEffect(() => {
    void loadStory();
    void publishActivity('story', 'Moonlit Promise', STORY_ID);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadStory, publishActivity]);

  useEffect(() => {
    const register = privateSpace?.registerSpaceTableListener;
    if (!register) return;
    return register((table) => {
      if (table === 'story_progress' || table === 'story_decisions') {
        void loadStory();
      }
    });
  }, [loadStory, privateSpace?.registerSpaceTableListener]);

  const persistAndMove = useCallback(
    async (targetSceneId: string, addAffinity = 0, unlockScene?: string) => {
      const targetScene = getSceneById(targetSceneId);
      const nextChapters = Array.from(new Set([...unlockedChapters, targetScene.chapterId]));
      const nextScenes = unlockScene
        ? Array.from(new Set([...unlockedScenes, unlockScene]))
        : unlockedScenes;
      const nextAffinity = affinityScore + addAffinity;

      setSceneId(targetSceneId);
      setUnlockedChapters(nextChapters);
      setUnlockedScenes(nextScenes);
      setAffinityScore(nextAffinity);
      setSoloChoiceId(null);

      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      }
      if (!vaultId || !deviceId || !isVaultSyncConfigured()) return;
      await advanceStoryProgress({
        vaultId,
        deviceId,
        storyId: STORY_ID,
        chapterId: targetScene.chapterId,
        sceneId: targetSceneId,
        unlockedChapters: nextChapters,
        unlockedScenes: nextScenes,
        affinityScore: nextAffinity,
        endingId: targetScene.endingId ?? null,
      }).catch(() => undefined);
    },
    [affinityScore, deviceId, unlockedChapters, unlockedScenes, vaultId],
  );

  const handleSelectChoice = async (choice: StoryChoice) => {
    setSoloChoiceId(choice.id);
    if (!vaultId || !deviceId || !isVaultSyncConfigured()) return;
    try {
      const { decision } = await submitStoryDecision({
        vaultId,
        deviceId,
        storyId: STORY_ID,
        sceneId: scene.id,
        choiceId: choice.id,
      });
      setDecisionsByScene((prev) => ({ ...prev, [scene.id]: decision }));
      if (Platform.OS !== 'web') {
        void Haptics.selectionAsync().catch(() => undefined);
      }
    } catch {
      // Keep local choice selected for preview
    }
  };

  const handleResolveConsensus = async (choice: StoryChoice, rule: 'joint_agreement' | 'compromise') => {
    if (vaultId && deviceId && isVaultSyncConfigured()) {
      await resolveStoryDecision({
        vaultId,
        deviceId,
        storyId: STORY_ID,
        sceneId: scene.id,
        resolvedChoiceId: choice.id,
        resolutionRule: rule,
      }).catch(() => undefined);
    }
    await persistAndMove(choice.nextSceneId, choice.affinityBonus, choice.unlockSceneId);
  };

  const myChoiceId =
    (mySlot === 'a' ? sceneDecision?.choice_a_id : sceneDecision?.choice_b_id) ?? soloChoiceId;
  const partnerChoiceId =
    mySlot === 'a' ? sceneDecision?.choice_b_id : sceneDecision?.choice_a_id;
  const resolvedChoice =
    scene.choices?.find((c) => c.id === evalDecision.resolvedChoiceId) ?? null;

  const ending = scene.endingId ? STORY_ENDINGS[scene.endingId] : null;

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={BACKDROP_GRADIENTS[scene.backdrop]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Top Navigation */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) + 8 }]}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/together' as never))}
          style={styles.iconBtn}
        >
          <Ionicons name="chevron-back" size={22} color="#FFF5FA" />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setChapterPickerOpen((v) => !v)} style={styles.chapterPill}>
          <Text style={styles.chapterEyebrow}>CHAPTER {chapter.number}</Text>
          <Text style={styles.chapterName}>{chapter.title}</Text>
        </TouchableOpacity>
        <View style={styles.affinityBadge}>
          <Ionicons name="heart" size={13} color="#FF6BB5" />
          <Text style={styles.affinityText}>{affinityScore}</Text>
        </View>
      </View>

      {chapterPickerOpen && (
        <View style={styles.pickerCard}>
          {STORY_CHAPTERS.map((ch) => {
            const unlocked = unlockedChapters.includes(ch.id);
            return (
              <TouchableOpacity
                key={ch.id}
                disabled={!unlocked}
                onPress={() => {
                  setChapterPickerOpen(false);
                  void persistAndMove(ch.firstSceneId);
                }}
                style={[styles.pickerRow, !unlocked && { opacity: 0.45 }]}
              >
                <Text style={styles.pickerTitle}>
                  {unlocked ? '✦' : '🔒'}  Ch.{ch.number} · {ch.title}
                </Text>
                <Text style={styles.pickerSub}>{ch.subtitle}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingBottom: Math.max(insets.bottom, 22) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Live Synchronized Couple Scene Stage */}
        <View style={styles.stage}>
          <CoupleAvatar3D
            config={universe.avatars.anup}
            size={122}
            expressionOverride={scene.anupExpression}
            poseOverride={scene.anupPose}
            facing="right"
          />
          <CoupleAvatar3D
            config={universe.avatars.arya}
            size={122}
            expressionOverride={scene.aryaExpression}
            poseOverride={scene.aryaPose}
            facing="left"
          />
        </View>

        {/* Cinematic Dialogue Card */}
        <View style={styles.dialogueCard}>
          <Text style={styles.sceneEyebrow}>{scene.title.toUpperCase()}</Text>
          <Text style={styles.speakerLabel}>
            {scene.speaker === 'narrator'
              ? 'OUR STORY'
              : scene.speaker === 'both'
                ? 'TOGETHER'
                : universe.avatars[scene.speaker].displayName.toUpperCase()}
          </Text>
          <Text style={styles.dialogueText}>{scene.dialogue}</Text>
        </View>

        {/* Ending Banner */}
        {ending && (
          <View style={styles.endingCard}>
            <Text style={styles.endingBadge}>{ending.badge}</Text>
            <Text style={styles.endingTitle}>{ending.title}</Text>
            <Text style={styles.endingDesc}>{ending.description}</Text>
            <TouchableOpacity
              onPress={() => void persistAndMove('ch1-s1')}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>Replay From Chapter 1</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Cooperative Choice Panel */}
        {scene.choices && (
          <View style={styles.choiceSection}>
            <Text style={styles.choiceHeader}>
              {evalDecision.status === 'matched' || evalDecision.status === 'resolved'
                ? '✨ Joint Decision Ready!'
                : evalDecision.status === 'needs_consensus'
                  ? '💞 Different Choices — Decide Together!'
                  : myChoiceId
                    ? '⏳ Waiting for your partner’s choice…'
                    : 'Choose together — neither choice overrides the other'}
            </Text>

            {scene.choices.map((c) => {
              const isMine = myChoiceId === c.id;
              const isPartner = partnerChoiceId === c.id;
              return (
                <TouchableOpacity
                  key={c.id}
                  onPress={() => void handleSelectChoice(c)}
                  activeOpacity={0.86}
                  style={[
                    styles.choiceCard,
                    isMine && styles.choiceCardMine,
                    isPartner && styles.choiceCardPartner,
                  ]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.choiceTitle}>{c.label}</Text>
                    <Text style={styles.choiceSub}>{c.subtitle}</Text>
                  </View>
                  <View style={styles.choiceTags}>
                    {isMine && <Text style={styles.tagYou}>YOU</Text>}
                    {isPartner && <Text style={styles.tagPartner}>PARTNER</Text>}
                  </View>
                </TouchableOpacity>
              );
            })}

            {/* Unanimous or resolved -> Continue */}
            {resolvedChoice && (
              <TouchableOpacity
                onPress={() =>
                  void persistAndMove(
                    resolvedChoice.nextSceneId,
                    resolvedChoice.affinityBonus,
                    resolvedChoice.unlockSceneId,
                  )
                }
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>
                  Continue: {resolvedChoice.label} →
                </Text>
              </TouchableOpacity>
            )}

            {/* Disagreement consensus controls (never silently overrides!) */}
            {evalDecision.status === 'needs_consensus' && (
              <View style={styles.consensusBox}>
                <Text style={styles.consensusText}>
                  You picked different paths! Agree on one together or let destiny choose:
                </Text>
                <View style={styles.consensusRow}>
                  <TouchableOpacity
                    onPress={() => {
                      const picked = scene.choices!.find((c) => c.id === myChoiceId);
                      if (picked) void handleResolveConsensus(picked, 'joint_agreement');
                    }}
                    style={styles.consensusBtn}
                  >
                    <Text style={styles.consensusBtnText}>Agree on Mine</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      const picked = scene.choices!.find((c) => c.id === partnerChoiceId);
                      if (picked) void handleResolveConsensus(picked, 'joint_agreement');
                    }}
                    style={styles.consensusBtn}
                  >
                    <Text style={styles.consensusBtnText}>Agree on Partner’s</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Solo preview option if user wants to explore alone when partner is offline */}
            {!partnerChoiceId && myChoiceId && (
              <TouchableOpacity
                onPress={() => {
                  const picked = scene.choices!.find((c) => c.id === myChoiceId);
                  if (picked) void persistAndMove(picked.nextSceneId, 1, picked.unlockSceneId);
                }}
                style={styles.soloBtn}
              >
                <Text style={styles.soloBtnText}>Continue Solo Preview →</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Linear Continue Button */}
        {!scene.choices && scene.nextSceneId && (
          <TouchableOpacity
            onPress={() => void persistAndMove(scene.nextSceneId!)}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>Next Scene →</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0E0518' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 8 },
  iconBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center', justifyContent: 'center',
  },
  chapterPill: { flex: 1, alignItems: 'center' },
  chapterEyebrow: { color: '#F5D28A', fontSize: 9.5, fontWeight: '900', letterSpacing: 1.8 },
  chapterName: { color: '#FFF5FA', fontSize: 16, fontWeight: '800', fontFamily: SERIF },
  affinityBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999,
    backgroundColor: 'rgba(244,114,182,0.18)', borderWidth: 1, borderColor: 'rgba(244,114,182,0.45)',
  },
  affinityText: { color: '#FFF5FA', fontSize: 12.5, fontWeight: '900' },
  pickerCard: {
    marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: 18, gap: 8,
    backgroundColor: 'rgba(18,4,34,0.92)', borderWidth: 1, borderColor: 'rgba(245,210,138,0.34)',
  },
  pickerRow: { paddingVertical: 6, gap: 2 },
  pickerTitle: { color: '#FFF5FA', fontSize: 13.5, fontWeight: '800' },
  pickerSub: { color: 'rgba(235,205,232,0.72)', fontSize: 11 },
  body: { paddingHorizontal: 16, gap: 14 },
  stage: {
    flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center',
    gap: 10, paddingTop: 14, paddingBottom: 6,
  },
  dialogueCard: {
    padding: 20, borderRadius: 24, gap: 8,
    backgroundColor: 'rgba(14,3,24,0.78)', borderWidth: 1.2, borderColor: 'rgba(244,152,204,0.34)',
  },
  sceneEyebrow: { color: '#F5D28A', fontSize: 10, fontWeight: '900', letterSpacing: 1.8 },
  speakerLabel: { color: '#FF9AD2', fontSize: 11.5, fontWeight: '800', letterSpacing: 1 },
  dialogueText: { color: '#FFF8F5', fontSize: 16.5, lineHeight: 25, fontFamily: SERIF },
  choiceSection: { gap: 10 },
  choiceHeader: { color: '#FDE68A', fontSize: 12, fontWeight: '800', textAlign: 'center' },
  choiceCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    padding: 14, borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1.2, borderColor: 'rgba(255,255,255,0.2)',
  },
  choiceCardMine: { borderColor: '#F472B6', backgroundColor: 'rgba(244,114,182,0.2)' },
  choiceCardPartner: { borderColor: '#FDE047' },
  choiceTitle: { color: '#FFF8F5', fontSize: 14.5, fontWeight: '800' },
  choiceSub: { color: 'rgba(235,205,232,0.8)', fontSize: 12 },
  choiceTags: { gap: 4, alignItems: 'flex-end' },
  tagYou: {
    color: '#180427', backgroundColor: '#F9A8D4',
    fontSize: 9, fontWeight: '900', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999,
  },
  tagPartner: {
    color: '#180427', backgroundColor: '#FDE047',
    fontSize: 9, fontWeight: '900', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999,
  },
  consensusBox: {
    padding: 12, borderRadius: 16, gap: 8,
    backgroundColor: 'rgba(250,204,21,0.14)', borderWidth: 1, borderColor: 'rgba(253,224,71,0.45)',
  },
  consensusText: { color: '#FEF3C7', fontSize: 12, fontWeight: '700', textAlign: 'center' },
  consensusRow: { flexDirection: 'row', gap: 8 },
  consensusBtn: {
    flex: 1, paddingVertical: 9, borderRadius: 12,
    backgroundColor: '#F5D28A', alignItems: 'center',
  },
  consensusBtnText: { color: '#180427', fontSize: 12, fontWeight: '900' },
  primaryBtn: {
    height: 48, borderRadius: 16,
    backgroundColor: '#D92D8A', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,210,238,0.48)',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '900' },
  soloBtn: {
    paddingVertical: 10, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center',
  },
  soloBtnText: { color: '#E2CBE8', fontSize: 12.5, fontWeight: '700' },
  endingCard: {
    padding: 18, borderRadius: 22, gap: 8, alignItems: 'center',
    backgroundColor: 'rgba(245,210,138,0.12)', borderWidth: 1.4, borderColor: 'rgba(245,210,138,0.52)',
  },
  endingBadge: { color: '#FDE047', fontSize: 10, fontWeight: '900', letterSpacing: 2 },
  endingTitle: { color: '#FFF8F5', fontSize: 22, fontWeight: '800', fontFamily: SERIF, textAlign: 'center' },
  endingDesc: { color: 'rgba(255,240,248,0.86)', fontSize: 13.5, lineHeight: 20, textAlign: 'center' },
});
