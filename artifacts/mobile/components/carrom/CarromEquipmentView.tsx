import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  CARROM_POCKETS,
  CARROM_POWERS,
  CARROM_PUCKS,
  CARROM_STRIKERS,
  CARROM_TRAILS,
  RARITY_META,
  getNextPowerMilestone,
  getStrikerStats,
  type CarromEquipmentState,
  type EquipmentTab,
} from '@/services/carrom/carromEquipment';
import {
  PocketPreviewSvg,
  PowerRingSvg,
  PuckClusterSvg,
  SegmentedStatBar,
  StrikerDiscSvg,
  TrailPreviewSvg,
} from '@/components/carrom/CarromArtwork';

const TABS: Array<{ id: EquipmentTab; label: string }> = [
  { id: 'strikers', label: 'Strikers' },
  { id: 'powers', label: 'Powers' },
  { id: 'pucks', label: 'Pucks' },
  { id: 'trails', label: 'Trails' },
  { id: 'pockets', label: 'Pockets' },
];

const RARITY_ORDER: Record<string, number> = {
  legendary: 0,
  epic: 1,
  rare: 2,
  standard: 3,
};

interface CarromEquipmentViewProps {
  equipment: CarromEquipmentState;
  onEquipStriker: (id: string) => void;
  onUpgradeStriker: (id: string) => void;
  onEquipPower: (id: string) => void;
  onUnlockPowerFree: (id: string) => void;
  onEquipPuck: (id: string) => void;
  onEquipTrail: (id: string) => void;
  onEquipPocket: (id: string) => void;
}

export function CarromEquipmentView({
  equipment,
  onEquipStriker,
  onUpgradeStriker,
  onEquipPower,
  onUnlockPowerFree,
  onEquipPuck,
  onEquipTrail,
  onEquipPocket,
}: CarromEquipmentViewProps) {
  const [activeTab, setActiveTab] = useState<EquipmentTab>('strikers');
  const [sortBy, setSortBy] = useState<'rarity' | 'level'>('rarity');
  const [infoTip, setInfoTip] = useState(false);

  const milestone = useMemo(
    () => getNextPowerMilestone(equipment.collectionPower),
    [equipment.collectionPower],
  );
  const progressRatio = Math.min(1, equipment.collectionPower / Math.max(milestone.target, 1));

  const equippedStriker = useMemo(
    () => CARROM_STRIKERS.find((s) => s.id === equipment.equippedStrikerId) ?? CARROM_STRIKERS[0],
    [equipment.equippedStrikerId],
  );
  const equippedPower = useMemo(
    () => CARROM_POWERS.find((p) => p.id === equipment.equippedPowerId) ?? null,
    [equipment.equippedPowerId],
  );
  const equippedTrail = useMemo(
    () => CARROM_TRAILS.find((t) => t.id === equipment.equippedTrailId) ?? CARROM_TRAILS[0],
    [equipment.equippedTrailId],
  );
  const equippedPocket = useMemo(
    () => CARROM_POCKETS.find((p) => p.id === equipment.equippedPocketId) ?? CARROM_POCKETS[0],
    [equipment.equippedPocketId],
  );

  const sortedStrikers = useMemo(() => {
    const copy = [...CARROM_STRIKERS];
    if (sortBy === 'level') {
      copy.sort((a, b) => (equipment.strikerLevels[b.id] ?? 1) - (equipment.strikerLevels[a.id] ?? 1));
    } else {
      copy.sort((a, b) => {
        if (a.id === equipment.equippedStrikerId) return -1;
        if (b.id === equipment.equippedStrikerId) return 1;
        return RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity];
      });
    }
    return copy;
  }, [equipment.equippedStrikerId, equipment.strikerLevels, sortBy]);

  const activeStats = getStrikerStats(
    equippedStriker,
    equipment.strikerLevels[equippedStriker.id] ?? 1,
    equippedPower,
  );

  return (
    <View style={styles.root}>
      {/* Collection Power Banner — exact Screenshots 1-7 */}
      <LinearGradient
        colors={['#4E210C', '#2E1105']}
        style={styles.powerBanner}
      >
        <View style={{ flex: 1, gap: 6 }}>
          <View style={styles.powerBannerTop}>
            <Text style={styles.powerHeading}>Collection Power</Text>
          </View>
          <View style={styles.powerBarRow}>
            <Text style={styles.powerSub}>Upgrade to unlock powers!</Text>
            <View style={styles.powerTrackWrap}>
              <View style={styles.powerTrack}>
                <LinearGradient
                  colors={['#FACC15', '#F97316']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[styles.powerFill, { width: `${Math.max(8, progressRatio * 100)}%` }]}
                />
              </View>
              <Text style={styles.powerProgressLabel}>
                {equipment.collectionPower}/{milestone.target}
              </Text>
            </View>
          </View>
        </View>
        <View style={styles.powerLotusBadge}>
          <Text style={styles.powerLotusNum}>{milestone.level}</Text>
        </View>
      </LinearGradient>

      {/* 5 Equipment Sub-Tabs: Strikers | Powers | Pucks | Trails | Pockets */}
      <View style={styles.tabRow}>
        {TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <TouchableOpacity
              key={t.id}
              activeOpacity={0.85}
              onPress={() => setActiveTab(t.id)}
              style={[styles.tabBtn, active && styles.tabBtnActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]} numberOfLines={1}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity onPress={() => setInfoTip((v) => !v)} style={styles.infoBtn}>
          <Text style={styles.infoBtnText}>i</Text>
        </TouchableOpacity>
      </View>

      {infoTip && (
        <View style={styles.infoStrip}>
          <Text style={styles.infoStripText}>
            Collect and upgrade strikers to raise your Collection Power and unlock new powers!
          </Text>
        </View>
      )}

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.gridScroll}
        showsVerticalScrollIndicator={false}
      >
        {/* STRIKERS TAB (Screenshots 1 & 7) */}
        {activeTab === 'strikers' && (
          <>
            <View style={styles.sortRow}>
              <Text style={styles.sortTitle}>
                Sort Strikers by {sortBy === 'rarity' ? 'Rarity' : 'Level'}
              </Text>
              <TouchableOpacity
                onPress={() => setSortBy((s) => (s === 'rarity' ? 'level' : 'rarity'))}
                style={styles.sortBtn}
              >
                <Ionicons name="options" size={18} color="#FFF8ED" />
              </TouchableOpacity>
            </View>

            <View style={styles.grid3}>
              {sortedStrikers.map((s) => {
                const level = equipment.strikerLevels[s.id] ?? 1;
                const isEquipped = equipment.equippedStrikerId === s.id;
                const isMax = level >= s.maxLevel;
                const meta = RARITY_META[s.rarity];
                const stats = getStrikerStats(s, level, isEquipped ? equippedPower : null);
                return (
                  <View key={s.id} style={styles.strikerSlot}>
                    <TouchableOpacity
                      activeOpacity={0.86}
                      onPress={() => onEquipStriker(s.id)}
                      style={[
                        styles.cardOuter,
                        { borderColor: isEquipped ? '#4ADE80' : meta.border },
                        isEquipped && styles.usingBorder,
                      ]}
                    >
                      <LinearGradient colors={meta.cardBg} style={styles.strikerCard}>
                        {isEquipped && (
                          <View style={styles.usingBadge}>
                            <Text style={styles.usingBadgeText}>USING</Text>
                          </View>
                        )}
                        <Text style={styles.cardName} numberOfLines={1}>{s.name}</Text>
                        <Text style={styles.cardRarity}>{meta.label}</Text>

                        <View style={styles.discCenter}>
                          <StrikerDiscSvg id={s.id} size={62} />
                        </View>

                        <View style={styles.statsWrap}>
                          <View style={styles.statLine}>
                            <Text style={styles.statLbl}>Force</Text>
                            <SegmentedStatBar value={stats.force} bonus={stats.powerForceBonus} height={7} />
                          </View>
                          <View style={styles.statLine}>
                            <Text style={styles.statLbl}>Aim</Text>
                            <SegmentedStatBar value={stats.aim} bonus={stats.powerAimBonus} height={7} />
                          </View>
                          <View style={styles.statLine}>
                            <Text style={styles.statLbl}>Time</Text>
                            <SegmentedStatBar value={stats.time} bonus={stats.powerTimeBonus} height={7} />
                          </View>
                        </View>

                        <View style={styles.levelRow}>
                          <View style={styles.levelBadge}>
                            <Text style={styles.levelNum}>{level}</Text>
                          </View>
                          <View style={styles.levelBarBg}>
                            <View
                              style={[
                                styles.levelBarFill,
                                { width: `${Math.min(100, (level / s.maxLevel) * 100)}%` },
                              ]}
                            />
                            <Text style={styles.levelBarText}>
                              {isMax ? 'MAX' : `${level}/${s.maxLevel}`}
                            </Text>
                          </View>
                        </View>
                      </LinearGradient>
                    </TouchableOpacity>

                    {/* Upgrade button directly beneath card (no coin deduction) */}
                    {!isMax ? (
                      <TouchableOpacity
                        activeOpacity={0.82}
                        onPress={() => onUpgradeStriker(s.id)}
                        style={styles.freeUpgradeBtn}
                      >
                        <LinearGradient colors={['#65D938', '#22A11B']} style={styles.freeUpgradeGrad}>
                          <Ionicons name="arrow-up" size={16} color="#FDE047" />
                          <Text style={styles.upgradeTitle}>Upgrade</Text>
                        </LinearGradient>
                        <View style={styles.powerChip}>
                          <Text style={styles.powerChipText}>+{s.powerGainPerUpgrade}</Text>
                        </View>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.maxPill}>
                        <Text style={styles.maxPillText}>MAXED</Text>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </>
        )}

        {/* POWERS TAB (Screenshot 6) */}
        {activeTab === 'powers' && (
          <>
            <View style={styles.previewBanner}>
              <View style={styles.previewLeft}>
                <Text style={styles.previewTitle}>{equippedPower?.name ?? 'No Power'}</Text>
                <View style={styles.previewRingBox}>
                  {equippedPower && <PowerRingSvg power={equippedPower} size={78} />}
                  <View style={styles.previewOverlayDisc}>
                    <StrikerDiscSvg id={equippedStriker.id} size={46} />
                  </View>
                </View>
              </View>
              <View style={styles.previewRight}>
                <Text style={styles.previewHint}>
                  Collect new equipment and upgrade it to unlock powers that improve your striker.
                </Text>
                <View style={{ gap: 5, marginTop: 6 }}>
                  <View style={styles.statLine}>
                    <Text style={[styles.statLbl, { width: 38 }]}>Force</Text>
                    <SegmentedStatBar value={activeStats.force} bonus={activeStats.powerForceBonus} height={10} />
                    <Text style={styles.bonusTxt}>+{activeStats.powerForceBonus}</Text>
                  </View>
                  <View style={styles.statLine}>
                    <Text style={[styles.statLbl, { width: 38 }]}>Aim</Text>
                    <SegmentedStatBar value={activeStats.aim} bonus={activeStats.powerAimBonus} height={10} />
                    <Text style={styles.bonusTxt}>+{activeStats.powerAimBonus}</Text>
                  </View>
                  <View style={styles.statLine}>
                    <Text style={[styles.statLbl, { width: 38 }]}>Time</Text>
                    <SegmentedStatBar value={activeStats.time} bonus={activeStats.powerTimeBonus} height={10} />
                    <Text style={styles.bonusTxt}>+{activeStats.powerTimeBonus}</Text>
                  </View>
                </View>
              </View>
            </View>

            <View style={styles.grid3}>
              {CARROM_POWERS.map((pw) => {
                const isUnlocked =
                  equipment.collectionPower >= pw.requiredPower ||
                  equipment.unlockedPowerIds.includes(pw.id);
                const isEquipped = equipment.equippedPowerId === pw.id;
                const pwStats = getStrikerStats(
                  equippedStriker,
                  equipment.strikerLevels[equippedStriker.id] ?? 1,
                  pw,
                );
                return (
                  <TouchableOpacity
                    key={pw.id}
                    activeOpacity={0.85}
                    onPress={() => (isUnlocked ? onEquipPower(pw.id) : onUnlockPowerFree(pw.id))}
                    style={[
                      styles.squareCard,
                      isEquipped && styles.usingBorder,
                    ]}
                  >
                    {isEquipped && (
                      <View style={styles.usingBadge}>
                        <Text style={styles.usingBadgeText}>USING</Text>
                      </View>
                    )}
                    <Text style={styles.cardName} numberOfLines={1}>{pw.name}</Text>
                    <PowerRingSvg power={pw} size={74} />
                    <View style={styles.statsWrap}>
                      <View style={styles.statLine}>
                        <Text style={styles.statLbl}>Force</Text>
                        <SegmentedStatBar value={pwStats.force} bonus={pw.forceBonus} height={6} />
                      </View>
                      <View style={styles.statLine}>
                        <Text style={styles.statLbl}>Aim</Text>
                        <SegmentedStatBar value={pwStats.aim} bonus={pw.aimBonus} height={6} />
                      </View>
                      <View style={styles.statLine}>
                        <Text style={styles.statLbl}>Time</Text>
                        <SegmentedStatBar value={pwStats.time} bonus={pw.timeBonus} height={6} />
                      </View>
                    </View>
                    {!isUnlocked && (
                      <View style={styles.unlockFreeChip}>
                        <Text style={styles.unlockFreeText}>UNLOCK</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        )}

        {/* PUCKS TAB (Screenshot 5) */}
        {activeTab === 'pucks' && (
          <View style={styles.grid3}>
            {CARROM_PUCKS.map((pk) => {
              const isEquipped = equipment.equippedPuckId === pk.id;
              const meta = RARITY_META[pk.rarity];
              return (
                <TouchableOpacity
                  key={pk.id}
                  activeOpacity={0.86}
                  onPress={() => onEquipPuck(pk.id)}
                  style={[
                    styles.cardOuter,
                    { borderColor: isEquipped ? '#4ADE80' : meta.border },
                    isEquipped && styles.usingBorder,
                  ]}
                >
                  <LinearGradient colors={meta.cardBg} style={styles.puckCard}>
                    {isEquipped && (
                      <View style={styles.usingBadge}>
                        <Text style={styles.usingBadgeText}>USING</Text>
                      </View>
                    )}
                    <Text style={styles.cardName} numberOfLines={1}>{pk.name}</Text>
                    <Text style={styles.cardRarity}>{meta.label}</Text>
                    <PuckClusterSvg puck={pk} size={78} />
                    <Text style={styles.freeLabel}>{isEquipped ? 'EQUIPPED' : 'SELECT'}</Text>
                  </LinearGradient>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* TRAILS TAB (Screenshots 3 & 4) */}
        {activeTab === 'trails' && (
          <>
            <View style={[styles.previewBanner, { alignItems: 'center' }]}>
              <Text style={[styles.previewTitle, { flex: 1, fontSize: 16 }]}>{equippedTrail.name}</Text>
              <StrikerDiscSvg id={equippedStriker.id} size={58} />
            </View>
            <View style={styles.grid3}>
              {CARROM_TRAILS.map((tr) => {
                const isEquipped = equipment.equippedTrailId === tr.id;
                return (
                  <TouchableOpacity
                    key={tr.id}
                    activeOpacity={0.86}
                    onPress={() => onEquipTrail(tr.id)}
                    style={[styles.squareCard, isEquipped && styles.usingBorder]}
                  >
                    {isEquipped && (
                      <View style={styles.usingBadge}>
                        <Text style={styles.usingBadgeText}>USING</Text>
                      </View>
                    )}
                    <Text style={styles.cardName} numberOfLines={1}>{tr.name}</Text>
                    <Text style={styles.cardRarity}>{RARITY_META[tr.rarity].label}</Text>
                    <TrailPreviewSvg trail={tr} size={74} />
                    <Text style={styles.freeLabel}>{isEquipped ? 'ACTIVE' : 'SELECT'}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        )}

        {/* POCKETS TAB (Screenshot 2) */}
        {activeTab === 'pockets' && (
          <>
            <View style={[styles.previewBanner, { alignItems: 'center' }]}>
              <Text style={[styles.previewTitle, { flex: 1, fontSize: 15 }]}>{equippedPocket.name}</Text>
              <PocketPreviewSvg pocket={equippedPocket} size={78} />
            </View>
            <View style={styles.grid3}>
              {CARROM_POCKETS.map((pk) => {
                const isEquipped = equipment.equippedPocketId === pk.id;
                const meta = RARITY_META[pk.rarity];
                return (
                  <TouchableOpacity
                    key={pk.id}
                    activeOpacity={0.86}
                    onPress={() => onEquipPocket(pk.id)}
                    style={[
                      styles.cardOuter,
                      { borderColor: isEquipped ? '#4ADE80' : meta.border },
                      isEquipped && styles.usingBorder,
                    ]}
                  >
                    <LinearGradient colors={meta.cardBg} style={styles.puckCard}>
                      {isEquipped && (
                        <View style={styles.usingBadge}>
                          <Text style={styles.usingBadgeText}>USING</Text>
                        </View>
                      )}
                      <Text style={styles.cardName} numberOfLines={1}>{pk.name}</Text>
                      <Text style={styles.cardRarity}>{meta.label}</Text>
                      <PocketPreviewSvg pocket={pk} size={76} />
                      <Text style={styles.freeLabel}>{isEquipped ? 'ACTIVE' : 'SELECT'}</Text>
                    </LinearGradient>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  powerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 10,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#D97706',
  },
  powerBannerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  powerHeading: { color: '#FDE047', fontSize: 17, fontWeight: '900' },
  powerFreeTag: {
    color: '#052E16',
    backgroundColor: '#4ADE80',
    fontSize: 9.5,
    fontWeight: '900',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  powerBarRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  powerSub: { color: '#FEF3C7', fontSize: 11, fontWeight: '700' },
  powerTrackWrap: { flex: 1, position: 'relative', justifyContent: 'center' },
  powerTrack: {
    height: 16,
    borderRadius: 999,
    backgroundColor: '#1A0B04',
    borderWidth: 1,
    borderColor: '#92400E',
    overflow: 'hidden',
  },
  powerFill: { height: '100%', borderRadius: 999 },
  powerProgressLabel: {
    position: 'absolute',
    alignSelf: 'center',
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
  },
  powerLotusBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#701A75',
    borderWidth: 3,
    borderColor: '#4ADE80',
    alignItems: 'center',
    justifyContent: 'center',
  },
  powerLotusNum: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginHorizontal: 10,
    marginTop: 8,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    backgroundColor: '#3E1C0E',
    alignItems: 'center',
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: '#6E3A1E',
  },
  tabBtnActive: {
    backgroundColor: '#8B4A23',
    borderColor: '#FDBA74',
  },
  tabText: { color: '#EED6B8', fontSize: 11.5, fontWeight: '800' },
  tabTextActive: { color: '#FFFFFF' },
  infoBtn: {
    width: 28,
    height: 30,
    borderRadius: 6,
    backgroundColor: '#0284C7',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#7DD3FC',
  },
  infoBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900', fontStyle: 'italic' },
  infoStrip: {
    marginHorizontal: 10,
    marginTop: 6,
    padding: 9,
    borderRadius: 10,
    backgroundColor: 'rgba(74, 222, 128, 0.16)',
    borderWidth: 1,
    borderColor: '#4ADE80',
  },
  infoStripText: { color: '#DCFCE7', fontSize: 11.5, fontWeight: '700', textAlign: 'center' },
  gridScroll: {
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 96,
    gap: 10,
  },
  sortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#36170A',
  },
  sortTitle: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' },
  sortBtn: {
    width: 34,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#C2591A',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FDBA74',
  },
  grid3: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  strikerSlot: { width: '32.2%', gap: 4 },
  cardOuter: {
    width: '100%',
    borderRadius: 11,
    overflow: 'hidden',
    borderWidth: 2,
  },
  strikerCard: {
    padding: 6,
    paddingTop: 9,
    alignItems: 'center',
    gap: 3,
    minHeight: 162,
  },
  puckCard: {
    padding: 6,
    paddingTop: 10,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    minHeight: 148,
  },
  squareCard: {
    width: '32.2%',
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#8A522E',
    backgroundColor: '#5B2B14',
    padding: 6,
    paddingTop: 9,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 3,
    minHeight: 148,
  },
  usingBorder: { borderColor: '#4ADE80', borderWidth: 2.5 },
  usingBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    backgroundColor: '#4ADE80',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    zIndex: 4,
  },
  usingBadgeText: { color: '#052E16', fontSize: 7.5, fontWeight: '900' },
  cardName: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '900', textAlign: 'center' },
  cardRarity: { color: 'rgba(255,255,255,0.82)', fontSize: 8.5, fontWeight: '800', letterSpacing: 0.4 },
  discCenter: { marginVertical: 4 },
  statsWrap: { width: '100%', gap: 2.5 },
  statLine: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  statLbl: { color: '#FFF7ED', fontSize: 8, fontWeight: '800', width: 25 },
  bonusTxt: { color: '#38BDF8', fontSize: 10.5, fontWeight: '900', width: 20, textAlign: 'right' },
  levelRow: { flexDirection: 'row', alignItems: 'center', width: '100%', marginTop: 4 },
  levelBadge: {
    width: 19,
    height: 19,
    borderRadius: 9.5,
    backgroundColor: '#FACC15',
    borderWidth: 1.5,
    borderColor: '#78350F',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  levelNum: { color: '#451A03', fontSize: 10, fontWeight: '900' },
  levelBarBg: {
    flex: 1,
    height: 13,
    marginLeft: -5,
    borderRadius: 6,
    backgroundColor: '#1E0E06',
    overflow: 'hidden',
    justifyContent: 'center',
  },
  levelBarFill: { height: '100%', backgroundColor: '#FACC15' },
  levelBarText: {
    position: 'absolute',
    alignSelf: 'center',
    color: '#FFFFFF',
    fontSize: 8.5,
    fontWeight: '900',
  },
  freeUpgradeBtn: {
    borderRadius: 9,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#A3E635',
  },
  freeUpgradeGrad: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 5,
  },
  upgradeTitle: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', lineHeight: 12 },
  upgradeFree: { color: '#FEF08A', fontSize: 8.5, fontWeight: '900', lineHeight: 10 },
  powerChip: {
    backgroundColor: '#0284C7',
    alignItems: 'center',
    paddingVertical: 1,
  },
  powerChipText: { color: '#FFFFFF', fontSize: 8.5, fontWeight: '900' },
  maxPill: {
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(250, 204, 21, 0.22)',
    borderWidth: 1,
    borderColor: '#FACC15',
    alignItems: 'center',
  },
  maxPillText: { color: '#FDE047', fontSize: 10, fontWeight: '900' },
  previewBanner: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: '#4A210F',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#9A5A32',
    padding: 12,
  },
  previewLeft: { alignItems: 'center', gap: 2 },
  previewTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  previewRingBox: { width: 78, height: 78, alignItems: 'center', justifyContent: 'center' },
  previewOverlayDisc: { position: 'absolute' },
  previewRight: { flex: 1, justifyContent: 'center' },
  previewHint: { color: '#FDE6C4', fontSize: 11, lineHeight: 15, fontWeight: '600' },
  unlockFreeChip: {
    backgroundColor: '#16A34A',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  unlockFreeText: { color: '#FFFFFF', fontSize: 8, fontWeight: '900' },
  freeLabel: { color: '#DCFCE7', fontSize: 8.5, fontWeight: '800', marginTop: 2 },
});
