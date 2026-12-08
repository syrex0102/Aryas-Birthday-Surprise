import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import TabScene, { useScreenFocused } from '@/components/TabScene';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { usePrivateSpace } from '@/context/PrivateSpaceContext';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import {
  DIARY_MOODS,
  filterAndGroupDiaryEntries,
  formatIsoDateYmd,
  type DiaryMoodId,
  type LocalDiaryEntry,
} from '@/services/sync/privateSpaceModel';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

function formatHumanDate(ymd: string): { day: string; monthYear: string; weekday: string; full: string } {
  const parsed = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return { day: '--', monthYear: ymd, weekday: '', full: ymd };
  }
  const day = String(parsed.getUTCDate()).padStart(2, '0');
  const monthNames = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const fullMonths = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const m = parsed.getUTCMonth();
  const y = parsed.getUTCFullYear();
  return {
    day,
    monthYear: `${monthNames[m]} ${y}`,
    weekday: weekdays[parsed.getUTCDay()],
    full: `${fullMonths[m]} ${parsed.getUTCDate()}, ${y}`,
  };
}

function shiftIsoDate(ymd: string, deltaDays: number): string {
  const base = Date.parse(`${ymd}T12:00:00Z`);
  const next = new Date((Number.isNaN(base) ? Date.now() : base) + deltaDays * 86400000);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, '0');
  const d = String(next.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMoodMeta(moodId: DiaryMoodId | null) {
  return DIARY_MOODS.find((item) => item.id === moodId) ?? null;
}

function DiaryScreenContent() {
  const insets = useSafeAreaInsets();
  const isFocused = useScreenFocused();
  const { setActiveSection } = useMusicPlayer();
  const {
    diaryEntries,
    diaryDraft,
    connectionState,
    connectionLabel,
    myDisplayName,
    saveDiaryEntry,
    deleteDiaryEntry,
    resolveDiaryConflictKeepBoth,
    setDiaryDraft,
    setMyDisplayName,
    syncNow,
    getAuthorInfo,
  } = usePrivateSpace();

  const [search, setSearch] = useState('');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedMood, setSelectedMood] = useState<DiaryMoodId | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [readerEntryId, setReaderEntryId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [draftDate, setDraftDate] = useState<string>(() => formatIsoDateYmd());
  const [draftMood, setDraftMood] = useState<DiaryMoodId | null>('warm');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [saving, setSaving] = useState(false);

  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [penNameInput, setPenNameInput] = useState(myDisplayName ?? '');

  useEffect(() => {
    if (isFocused) {
      setActiveSection('home');
      void syncNow({ silent: true });
    }
  }, [isFocused, setActiveSection, syncNow]);

  useEffect(() => {
    setPenNameInput(myDisplayName ?? '');
  }, [myDisplayName]);

  const distinctDates = useMemo(() => {
    const seen = new Set<string>();
    for (const entry of diaryEntries) {
      seen.add(entry.entryDate);
    }
    return Array.from(seen).sort((a, b) => b.localeCompare(a)).slice(0, 12);
  }, [diaryEntries]);

  const filteredEntries = useMemo(
    () =>
      filterAndGroupDiaryEntries(diaryEntries, {
        query: search,
        selectedDate,
        selectedMood,
      }),
    [diaryEntries, search, selectedDate, selectedMood],
  );

  const activeReaderEntry = useMemo(
    () => diaryEntries.find((entry) => entry.id === readerEntryId) ?? null,
    [diaryEntries, readerEntryId],
  );

  const openNewComposer = useCallback(() => {
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => undefined);
    }
    if (diaryDraft && !diaryDraft.id && (diaryDraft.title.trim() || diaryDraft.body.trim())) {
      setEditingEntryId(null);
      setDraftDate(diaryDraft.entryDate);
      setDraftMood(diaryDraft.mood);
      setDraftTitle(diaryDraft.title);
      setDraftBody(diaryDraft.body);
    } else {
      setEditingEntryId(null);
      setDraftDate(selectedDate ?? formatIsoDateYmd());
      setDraftMood('warm');
      setDraftTitle('');
      setDraftBody('');
    }
    setComposerOpen(true);
  }, [diaryDraft, selectedDate]);

  const openEditComposer = useCallback((entry: LocalDiaryEntry) => {
    setReaderEntryId(null);
    setEditingEntryId(entry.id);
    setDraftDate(entry.entryDate);
    setDraftMood(entry.mood);
    setDraftTitle(entry.title);
    setDraftBody(entry.body);
    setComposerOpen(true);
  }, []);

  const persistWorkingDraft = useCallback(
    (nextTitle: string, nextBody: string, nextMood: DiaryMoodId | null, nextDate: string) => {
      if (!editingEntryId && (nextTitle.trim() || nextBody.trim())) {
        setDiaryDraft({
          id: null,
          title: nextTitle,
          body: nextBody,
          mood: nextMood,
          entryDate: nextDate,
        });
      }
    },
    [editingEntryId, setDiaryDraft],
  );

  const handleSaveEntry = useCallback(async () => {
    const cleanTitle = draftTitle.trim();
    const cleanBody = draftBody.trim();
    if (!cleanTitle && !cleanBody) {
      Alert.alert('Empty Page', 'Write a title or thought before saving your diary page.');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveDiaryEntry({
        id: editingEntryId ?? undefined,
        title: cleanTitle || 'Untitled Memory',
        body: draftBody,
        mood: draftMood,
        entryDate: draftDate,
      });
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
      setComposerOpen(false);
      setEditingEntryId(null);
      if (saved) {
        setReaderEntryId(saved.id);
      }
    } finally {
      setSaving(false);
    }
  }, [draftBody, draftDate, draftMood, draftTitle, editingEntryId, saveDiaryEntry]);

  const handleConfirmDelete = useCallback(
    (entry: LocalDiaryEntry) => {
      Alert.alert(
        'Remove Diary Page?',
        `Are you sure you want to remove "${entry.title || 'this entry'}"? This syncs across your paired devices.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Remove',
            style: 'destructive',
            onPress: () => {
              setReaderEntryId(null);
              void deleteDiaryEntry(entry.id);
            },
          },
        ],
      );
    },
    [deleteDiaryEntry],
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncNow({ silent: false });
    } finally {
      setRefreshing(false);
    }
  }, [syncNow]);

  const handleSavePenName = useCallback(async () => {
    await setMyDisplayName(penNameInput);
    setNameModalOpen(false);
  }, [penNameInput, setMyDisplayName]);

  const conflictEntriesCount = useMemo(
    () => diaryEntries.filter((entry) => entry.syncStatus === 'conflict').length,
    [diaryEntries],
  );

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Platform.OS === 'web' ? 67 + insets.top : insets.top + 12,
            paddingBottom: insets.bottom + 112,
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor="#F5D28A"
            colors={['#F5D28A', '#FF1493']}
          />
        }
      >
        {/* Editorial Cover Card */}
        <GlassView radius={26} floating tintColor="rgba(58, 12, 68, 0.44)" style={styles.coverCard}>
          <LinearGradient
            colors={['rgba(72, 12, 86, 0.88)', 'rgba(30, 5, 42, 0.94)', 'rgba(14, 2, 22, 0.98)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View pointerEvents="none" style={styles.coverGoldRim} />

          <View style={styles.coverTopRow}>
            <View style={styles.e2eeBadge}>
              <AppIcon
                name={connectionState === 'offline' ? 'wifi-off' : 'shield'}
                size={12}
                color={connectionState === 'synced' ? '#5EEAD4' : '#F5D28A'}
              />
              <Text style={styles.e2eeBadgeText}>{connectionLabel}</Text>
            </View>

            <TouchableOpacity
              onPress={() => setNameModalOpen(true)}
              style={styles.penNameChip}
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel="Set your diary author signature"
            >
              <AppIcon name="feather" size={12} color="#F5D28A" />
              <Text style={styles.penNameChipText}>
                {myDisplayName ? `Signing as ${myDisplayName}` : 'Set Pen Name'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.coverCenter}>
            <View style={styles.crestCircle}>
              <AppIcon name="feather" size={24} color="#F5D28A" />
            </View>
            <Text style={styles.coverTitle}>Our Shared Diary</Text>
            <Text style={styles.coverSubtitle}>
              A private end-to-end encrypted journal for our days, quiet feelings & moments worth keeping.
            </Text>
          </View>

          <View style={styles.coverFooterRow}>
            <TouchableOpacity
              onPress={openNewComposer}
              activeOpacity={0.86}
              style={styles.writePrimaryWrap}
              accessibilityRole="button"
              accessibilityLabel="Write a new diary entry"
            >
              <LinearGradient
                colors={['#FF2D95', '#B920C8']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.writePrimaryBtn}
              >
                <AppIcon name="plus" size={16} color="#FFFFFF" />
                <Text style={styles.writePrimaryText}>
                  {diaryDraft && !diaryDraft.id && (diaryDraft.title || diaryDraft.body)
                    ? 'Resume Draft'
                    : 'Write Diary Page'}
                </Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => void handleRefresh()}
              style={styles.syncCircleBtn}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Refresh and sync shared diary"
            >
              <AppIcon name="refresh-cw" size={16} color="#F5D28A" />
            </TouchableOpacity>
          </View>

          <View style={styles.statsStrip}>
            <Text style={styles.statText}>
              {diaryEntries.length} {diaryEntries.length === 1 ? 'page kept' : 'pages kept'}
            </Text>
            <Text style={styles.statDivider}>•</Text>
            <Text style={styles.statText}>Zero plaintext leaves your device</Text>
          </View>
        </GlassView>

        {conflictEntriesCount > 0 && (
          <View style={styles.conflictNoticeBanner}>
            <AppIcon name="alert-circle" size={16} color="#FBBF24" />
            <Text style={styles.conflictNoticeText}>
              {conflictEntriesCount} diary page edited simultaneously on both phones. Tap to keep both copies safely.
            </Text>
          </View>
        )}

        {/* Search & Date Explorer */}
        <View style={styles.searchBox}>
          <AppIcon name="search" size={16} color="#FF8CCB" />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search diary pages..."
            placeholderTextColor="#9F6B91"
            style={styles.searchInput}
            returnKeyType="search"
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')} hitSlop={10}>
              <AppIcon name="x-circle" size={16} color="#FF8CCB" />
            </TouchableOpacity>
          )}
        </View>

        {/* Calendar Date Chips */}
        {distinctDates.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipsScroller}
            contentContainerStyle={styles.chipsContent}
          >
            <TouchableOpacity
              onPress={() => setSelectedDate(null)}
              style={[styles.dateChip, selectedDate === null && styles.dateChipActive]}
            >
              <AppIcon name="calendar" size={12} color={selectedDate === null ? '#FFFFFF' : '#F5D28A'} />
              <Text style={[styles.dateChipText, selectedDate === null && styles.dateChipTextActive]}>
                All Dates
              </Text>
            </TouchableOpacity>
            {distinctDates.map((ymd) => {
              const meta = formatHumanDate(ymd);
              const active = selectedDate === ymd;
              return (
                <TouchableOpacity
                  key={ymd}
                  onPress={() => setSelectedDate(active ? null : ymd)}
                  style={[styles.dateChip, active && styles.dateChipActive]}
                >
                  <Text style={[styles.dateChipText, active && styles.dateChipTextActive]}>
                    {meta.day} {meta.monthYear.split(' ')[0]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {/* Mood Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipsScroller}
          contentContainerStyle={styles.chipsContent}
        >
          <TouchableOpacity
            onPress={() => setSelectedMood(null)}
            style={[styles.moodChip, selectedMood === null && styles.moodChipActive]}
          >
            <Text style={[styles.moodChipText, selectedMood === null && styles.moodChipTextActive]}>
              All Moods
            </Text>
          </TouchableOpacity>
          {DIARY_MOODS.map((mood) => {
            const active = selectedMood === mood.id;
            return (
              <TouchableOpacity
                key={mood.id}
                onPress={() => setSelectedMood(active ? null : mood.id)}
                style={[
                  styles.moodChip,
                  active && { backgroundColor: `${mood.color}28`, borderColor: mood.color },
                ]}
              >
                <View style={[styles.moodDot, { backgroundColor: mood.color }]} />
                <Text style={[styles.moodChipText, active && { color: '#FFF8FC' }]}>
                  {mood.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Entries Timeline */}
        {filteredEntries.length === 0 ? (
          <GlassView radius={22} tintColor="rgba(42, 8, 54, 0.34)" style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <AppIcon name="feather" size={26} color="#F5D28A" />
            </View>
            <Text style={styles.emptyTitle}>
              {diaryEntries.length === 0 ? 'Your Shared Diary Awaits' : 'No matching diary pages'}
            </Text>
            <Text style={styles.emptySub}>
              {diaryEntries.length === 0
                ? 'Every entry is encrypted on your phone before syncing so only your paired devices can ever read it.'
                : 'Clear your filters or search keyword to see all saved memories.'}
            </Text>
            <TouchableOpacity
              onPress={
                diaryEntries.length === 0
                  ? openNewComposer
                  : () => {
                      setSearch('');
                      setSelectedDate(null);
                      setSelectedMood(null);
                    }
              }
              style={styles.emptyActionBtn}
              activeOpacity={0.85}
            >
              <Text style={styles.emptyActionText}>
                {diaryEntries.length === 0 ? 'Write First Diary Page' : 'Reset Filters'}
              </Text>
            </TouchableOpacity>
          </GlassView>
        ) : (
          <View style={styles.timelineList}>
            {filteredEntries.map((entry) => {
              const dateMeta = formatHumanDate(entry.entryDate);
              const moodMeta = getMoodMeta(entry.mood);
              const author = getAuthorInfo(entry.authorDeviceId, entry.authorRole);
              return (
                <Pressable
                  key={entry.id}
                  onPress={() => setReaderEntryId(entry.id)}
                  style={({ pressed }) => [styles.entryCard, pressed && styles.entryCardPressed]}
                >
                  <LinearGradient
                    colors={
                      author.isMe
                        ? ['rgba(78, 12, 74, 0.72)', 'rgba(28, 6, 38, 0.88)']
                        : ['rgba(56, 18, 92, 0.72)', 'rgba(22, 7, 46, 0.88)']
                    }
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.entryCardInner}
                  >
                    <View style={styles.entryCardTop}>
                      <View style={styles.entryDateRibbon}>
                        <Text style={styles.entryDayNum}>{dateMeta.day}</Text>
                        <View>
                          <Text style={styles.entryMonthText}>{dateMeta.monthYear}</Text>
                          <Text style={styles.entryWeekdayText}>{dateMeta.weekday}</Text>
                        </View>
                      </View>

                      <View style={styles.entryBadgesCol}>
                        <View
                          style={[
                            styles.authorPill,
                            author.isMe ? styles.authorPillSelf : styles.authorPillPartner,
                          ]}
                        >
                          <Text style={styles.authorPillText}>{author.label}</Text>
                        </View>
                        {entry.syncStatus !== 'synced' && (
                          <View
                            style={[
                              styles.syncBadgePill,
                              entry.syncStatus === 'conflict' && styles.syncBadgeConflict,
                            ]}
                          >
                            <Text style={styles.syncBadgeText}>
                              {entry.syncStatus === 'conflict'
                                ? 'Conflict'
                                : entry.syncStatus === 'failed'
                                  ? 'Queued Offline'
                                  : 'Pending Sync'}
                            </Text>
                          </View>
                        )}
                      </View>
                    </View>

                    <Text style={styles.entryTitle} numberOfLines={2}>
                      {entry.title || 'Untitled Memory'}
                    </Text>

                    {entry.body.trim().length > 0 && (
                      <Text style={styles.entryPreview} numberOfLines={3}>
                        {entry.body.trim()}
                      </Text>
                    )}

                    <View style={styles.entryBottomRow}>
                      {moodMeta ? (
                        <View style={[styles.entryMoodTag, { borderColor: `${moodMeta.color}55` }]}>
                          <View style={[styles.moodDot, { backgroundColor: moodMeta.color }]} />
                          <Text style={[styles.entryMoodText, { color: moodMeta.color }]}>
                            {moodMeta.label}
                          </Text>
                        </View>
                      ) : (
                        <View />
                      )}
                      <Text style={styles.entryReadLink}>Open page →</Text>
                    </View>
                  </LinearGradient>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Editorial Entry Reader Modal */}
      {activeReaderEntry && (
        <Modal
          visible
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setReaderEntryId(null)}
        >
          <View style={styles.modalBackdrop}>
            <LinearGradient
              colors={['#2B083D', '#160424', '#0A0113']}
              style={[styles.readerSheet, { paddingBottom: insets.bottom + 20 }]}
            >
              <View style={styles.readerHeader}>
                <View style={styles.readerHeaderLeft}>
                  <Text style={styles.readerDateOverline}>
                    {formatHumanDate(activeReaderEntry.entryDate).full}
                  </Text>
                  <Text style={styles.readerAuthorSub}>
                    Written by {getAuthorInfo(activeReaderEntry.authorDeviceId, activeReaderEntry.authorRole).label}
                  </Text>
                </View>

                <View style={styles.readerHeaderActions}>
                  <TouchableOpacity
                    onPress={() => openEditComposer(activeReaderEntry)}
                    style={styles.readerIconBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Edit diary entry"
                  >
                    <AppIcon name="feather" size={17} color="#F5D28A" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleConfirmDelete(activeReaderEntry)}
                    style={styles.readerIconBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Delete diary entry"
                  >
                    <AppIcon name="trash-2" size={17} color="#FF8CCB" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setReaderEntryId(null)}
                    style={styles.readerIconBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Close diary entry"
                  >
                    <AppIcon name="x" size={18} color="#F5D28A" />
                  </TouchableOpacity>
                </View>
              </View>

              {activeReaderEntry.syncStatus === 'conflict' && (
                <View style={styles.readerConflictBox}>
                  <Text style={styles.readerConflictTitle}>Simultaneous Edit Detected</Text>
                  <Text style={styles.readerConflictSub}>
                    This entry was changed on a paired phone while your device had unsynced edits. Keep both copies so zero words are lost.
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      void resolveDiaryConflictKeepBoth(activeReaderEntry.id);
                      setReaderEntryId(null);
                    }}
                    style={styles.readerConflictBtn}
                  >
                    <Text style={styles.readerConflictBtnText}>Keep Both Entries Safely</Text>
                  </TouchableOpacity>
                </View>
              )}

              <ScrollView style={styles.readerBodyScroll} showsVerticalScrollIndicator>
                {(() => {
                  const moodMeta = getMoodMeta(activeReaderEntry.mood);
                  if (!moodMeta) return null;
                  return (
                    <View style={[styles.readerMoodPill, { borderColor: `${moodMeta.color}55` }]}>
                      <View style={[styles.moodDot, { backgroundColor: moodMeta.color }]} />
                      <Text style={[styles.readerMoodText, { color: moodMeta.color }]}>
                        {moodMeta.label}
                      </Text>
                    </View>
                  );
                })()}
                <Text style={styles.readerTitle}>
                  {activeReaderEntry.title || 'Untitled Memory'}
                </Text>
                <Text style={styles.readerBody}>
                  {activeReaderEntry.body}
                </Text>
              </ScrollView>
            </LinearGradient>
          </View>
        </Modal>
      )}

      {/* Composer / Editor Modal */}
      {composerOpen && (
        <Modal
          visible
          transparent
          animationType="slide"
          statusBarTranslucent
          onRequestClose={() => setComposerOpen(false)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.modalBackdrop}
          >
            <LinearGradient
              colors={['#250636', '#13021F', '#0A0012']}
              style={[styles.composerSheet, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]}
            >
              <View style={styles.composerTop}>
                <TouchableOpacity
                  onPress={() => setComposerOpen(false)}
                  style={styles.readerIconBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Close composer"
                >
                  <AppIcon name="x" size={18} color="#F5D28A" />
                </TouchableOpacity>
                <Text style={styles.composerHeading}>
                  {editingEntryId ? 'Edit Diary Page' : 'New Diary Page'}
                </Text>
                <TouchableOpacity
                  onPress={() => void handleSaveEntry()}
                  disabled={saving}
                  style={styles.savePageBtn}
                  activeOpacity={0.85}
                >
                  <AppIcon name="lock" size={13} color="#FFFFFF" />
                  <Text style={styles.savePageBtnText}>
                    {saving ? 'Saving…' : 'Save'}
                  </Text>
                </TouchableOpacity>
              </View>

              <ScrollView
                style={styles.composerScroll}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {/* Date Picker Row */}
                <View style={styles.dateStepperRow}>
                  <TouchableOpacity
                    onPress={() => {
                      const nextDate = shiftIsoDate(draftDate, -1);
                      setDraftDate(nextDate);
                      persistWorkingDraft(draftTitle, draftBody, draftMood, nextDate);
                    }}
                    style={styles.stepDayBtn}
                    accessibilityLabel="Previous day"
                  >
                    <AppIcon name="chevron-left" size={16} color="#F5D28A" />
                  </TouchableOpacity>

                  <View style={styles.stepDateCenter}>
                    <AppIcon name="calendar" size={14} color="#F5D28A" />
                    <Text style={styles.stepDateLabel}>{formatHumanDate(draftDate).full}</Text>
                  </View>

                  <TouchableOpacity
                    onPress={() => {
                      const nextDate = shiftIsoDate(draftDate, 1);
                      setDraftDate(nextDate);
                      persistWorkingDraft(draftTitle, draftBody, draftMood, nextDate);
                    }}
                    style={styles.stepDayBtn}
                    accessibilityLabel="Next day"
                  >
                    <AppIcon name="chevron-right" size={16} color="#F5D28A" />
                  </TouchableOpacity>
                </View>

                {/* Mood Tags */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.composerMoodScroll}
                  contentContainerStyle={styles.chipsContent}
                >
                  {DIARY_MOODS.map((mood) => {
                    const active = draftMood === mood.id;
                    return (
                      <TouchableOpacity
                        key={mood.id}
                        onPress={() => {
                          const next = active ? null : mood.id;
                          setDraftMood(next);
                          persistWorkingDraft(draftTitle, draftBody, next, draftDate);
                        }}
                        style={[
                          styles.moodChip,
                          active && { backgroundColor: `${mood.color}28`, borderColor: mood.color },
                        ]}
                      >
                        <View style={[styles.moodDot, { backgroundColor: mood.color }]} />
                        <Text style={[styles.moodChipText, active && { color: '#FFFFFF' }]}>
                          {mood.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <TextInput
                  value={draftTitle}
                  onChangeText={(text) => {
                    setDraftTitle(text);
                    persistWorkingDraft(text, draftBody, draftMood, draftDate);
                  }}
                  placeholder="Give today's page a gentle title…"
                  placeholderTextColor="#956288"
                  style={styles.composerTitleInput}
                  maxLength={140}
                />

                <TextInput
                  value={draftBody}
                  onChangeText={(text) => {
                    setDraftBody(text);
                    persistWorkingDraft(draftTitle, text, draftMood, draftDate);
                  }}
                  placeholder="Write freely here… Your words stay encrypted end-to-end between our paired phones."
                  placeholderTextColor="#8B5A7F"
                  multiline
                  textAlignVertical="top"
                  style={styles.composerBodyInput}
                />
              </ScrollView>
            </LinearGradient>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Encrypted Pen Name Signature Modal */}
      {nameModalOpen && (
        <Modal
          visible
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setNameModalOpen(false)}
        >
          <View style={styles.nameModalOverlay}>
            <LinearGradient colors={['#29073C', '#14031F']} style={styles.nameModalCard}>
              <Text style={styles.nameModalTitle}>Your Diary & Chat Pen Name</Text>
              <Text style={styles.nameModalSub}>
                Saved encrypted with your vault key so paired devices see who wrote each entry.
              </Text>
              <TextInput
                value={penNameInput}
                onChangeText={setPenNameInput}
                placeholder="Enter name (e.g., Arya or Anup)"
                placeholderTextColor="#8E5F83"
                style={styles.nameModalInput}
                maxLength={32}
                autoFocus
              />
              <View style={styles.nameModalActions}>
                <TouchableOpacity
                  onPress={() => setNameModalOpen(false)}
                  style={styles.nameCancelBtn}
                >
                  <Text style={styles.nameCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => void handleSavePenName()}
                  style={styles.nameSaveBtn}
                >
                  <Text style={styles.nameSaveText}>Save Encrypted</Text>
                </TouchableOpacity>
              </View>
            </LinearGradient>
          </View>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0D0018',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
    gap: 14,
  },
  coverCard: {
    borderRadius: 26,
    overflow: 'hidden',
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.32)',
    gap: 14,
  },
  coverGoldRim: {
    position: 'absolute',
    top: 0,
    left: 28,
    right: 28,
    height: 1.5,
    backgroundColor: 'rgba(245, 210, 138, 0.6)',
  },
  coverTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  e2eeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(94, 234, 212, 0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(94, 234, 212, 0.35)',
  },
  e2eeBadgeText: {
    color: '#EAFBF7',
    fontSize: 11,
    fontWeight: '700',
  },
  penNameChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(245, 210, 138, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.35)',
  },
  penNameChipText: {
    color: '#F5D28A',
    fontSize: 11,
    fontWeight: '700',
  },
  coverCenter: {
    alignItems: 'center',
    gap: 6,
  },
  crestCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 210, 138, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.38)',
  },
  coverTitle: {
    color: '#FFF6FA',
    fontSize: 25,
    fontWeight: '800',
    fontFamily: SERIF,
    letterSpacing: 0.5,
  },
  coverSubtitle: {
    color: '#D8B1CD',
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
  coverFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  writePrimaryWrap: {
    flex: 1,
  },
  writePrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 18,
  },
  writePrimaryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  syncCircleBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.32)',
  },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  statText: {
    color: '#CBA2BF',
    fontSize: 11,
    fontWeight: '600',
  },
  statDivider: {
    color: '#7A4E70',
    fontSize: 11,
  },
  conflictNoticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.45)',
  },
  conflictNoticeText: {
    flex: 1,
    color: '#FEF3C7',
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 20, 147, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255, 105, 180, 0.25)',
  },
  searchInput: {
    flex: 1,
    color: '#FFEBF5',
    fontSize: 14,
    paddingVertical: 11,
    paddingHorizontal: 10,
  },
  chipsScroller: {
    maxHeight: 40,
  },
  chipsContent: {
    gap: 8,
    alignItems: 'center',
  },
  dateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.28)',
  },
  dateChipActive: {
    backgroundColor: '#FF1493',
    borderColor: '#FF1493',
  },
  dateChipText: {
    color: '#EBD3E4',
    fontSize: 12,
    fontWeight: '700',
  },
  dateChipTextActive: {
    color: '#FFFFFF',
  },
  moodChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  moodChipActive: {
    backgroundColor: 'rgba(245, 210, 138, 0.18)',
    borderColor: '#F5D28A',
  },
  moodChipText: {
    color: '#C99EBC',
    fontSize: 12,
    fontWeight: '700',
  },
  moodChipTextActive: {
    color: '#F5D28A',
  },
  moodDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  timelineList: {
    gap: 12,
  },
  entryCard: {
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.24)',
  },
  entryCardPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.985 }],
  },
  entryCardInner: {
    padding: 16,
    gap: 10,
  },
  entryCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  entryDateRibbon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  entryDayNum: {
    color: '#F5D28A',
    fontSize: 24,
    fontWeight: '800',
    fontFamily: SERIF,
  },
  entryMonthText: {
    color: '#FFEBF5',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  entryWeekdayText: {
    color: '#BA8CAE',
    fontSize: 11,
    fontWeight: '600',
  },
  entryBadgesCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  authorPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  authorPillSelf: {
    backgroundColor: 'rgba(255, 20, 147, 0.18)',
    borderColor: 'rgba(255, 140, 203, 0.45)',
  },
  authorPillPartner: {
    backgroundColor: 'rgba(245, 210, 138, 0.16)',
    borderColor: 'rgba(245, 210, 138, 0.48)',
  },
  authorPillText: {
    color: '#FFF4FA',
    fontSize: 11,
    fontWeight: '700',
  },
  syncBadgePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  syncBadgeConflict: {
    backgroundColor: 'rgba(251, 191, 36, 0.25)',
  },
  syncBadgeText: {
    color: '#FDE68A',
    fontSize: 10,
    fontWeight: '700',
  },
  entryTitle: {
    color: '#FFF6FA',
    fontSize: 18,
    fontWeight: '800',
    fontFamily: SERIF,
    lineHeight: 24,
  },
  entryPreview: {
    color: '#E5C3DA',
    fontSize: 13.5,
    lineHeight: 20,
  },
  entryBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  entryMoodTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(0, 0, 0, 0.22)',
  },
  entryMoodText: {
    fontSize: 11,
    fontWeight: '700',
  },
  entryReadLink: {
    color: '#FF8CCB',
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    padding: 28,
    alignItems: 'center',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.28)',
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 210, 138, 0.12)',
  },
  emptyTitle: {
    color: '#F5D28A',
    fontSize: 18,
    fontWeight: '800',
    fontFamily: SERIF,
  },
  emptySub: {
    color: '#D5B0CB',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  emptyActionBtn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    backgroundColor: '#FF1493',
  },
  emptyActionText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 0, 14, 0.88)',
    justifyContent: 'flex-end',
  },
  readerSheet: {
    maxHeight: '90%',
    minHeight: '62%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 18,
    paddingHorizontal: 22,
    borderTopWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.36)',
  },
  readerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(245, 210, 138, 0.24)',
  },
  readerHeaderLeft: {
    flex: 1,
  },
  readerDateOverline: {
    color: '#F5D28A',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  readerAuthorSub: {
    color: '#D8B1CD',
    fontSize: 12,
    marginTop: 3,
  },
  readerHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  readerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.32)',
  },
  readerConflictBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.45)',
    gap: 6,
  },
  readerConflictTitle: {
    color: '#FDE68A',
    fontSize: 13,
    fontWeight: '800',
  },
  readerConflictSub: {
    color: '#FEF3C7',
    fontSize: 12,
    lineHeight: 17,
  },
  readerConflictBtn: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#F59E0B',
  },
  readerConflictBtnText: {
    color: '#1F0C00',
    fontSize: 12,
    fontWeight: '800',
  },
  readerBodyScroll: {
    marginTop: 16,
  },
  readerMoodPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
  },
  readerMoodText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  readerTitle: {
    color: '#FFF6FA',
    fontSize: 22,
    fontWeight: '800',
    fontFamily: SERIF,
    lineHeight: 29,
    marginBottom: 14,
  },
  readerBody: {
    color: '#FCEEF5',
    fontSize: 15.5,
    lineHeight: 26,
    paddingBottom: 24,
  },
  composerSheet: {
    height: '88%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 18,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.36)',
  },
  composerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(245, 210, 138, 0.22)',
  },
  composerHeading: {
    color: '#FFF6FA',
    fontSize: 16,
    fontWeight: '800',
    fontFamily: SERIF,
  },
  savePageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#FF1493',
  },
  savePageBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  composerScroll: {
    flex: 1,
    marginTop: 14,
  },
  dateStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 210, 138, 0.24)',
    marginBottom: 12,
  },
  stepDayBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 210, 138, 0.12)',
  },
  stepDateCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  stepDateLabel: {
    color: '#FFEBF5',
    fontSize: 13,
    fontWeight: '700',
  },
  composerMoodScroll: {
    maxHeight: 40,
    marginBottom: 14,
  },
  composerTitleInput: {
    color: '#FFF6FA',
    fontSize: 20,
    fontWeight: '800',
    fontFamily: SERIF,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(245, 210, 138, 0.25)',
    marginBottom: 12,
  },
  composerBodyInput: {
    minHeight: 260,
    color: '#FCEEF5',
    fontSize: 15.5,
    lineHeight: 25,
    paddingVertical: 8,
  },
  nameModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 0, 14, 0.85)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  nameModalCard: {
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.36)',
    gap: 10,
  },
  nameModalTitle: {
    color: '#FFF6FA',
    fontSize: 17,
    fontWeight: '800',
    fontFamily: SERIF,
  },
  nameModalSub: {
    color: '#D5B0CB',
    fontSize: 12.5,
    lineHeight: 18,
  },
  nameModalInput: {
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.3)',
    color: '#FFFFFF',
    fontSize: 14.5,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  nameModalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 6,
  },
  nameCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  nameCancelText: {
    color: '#CFA1BE',
    fontSize: 13,
    fontWeight: '700',
  },
  nameSaveBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#FF1493',
  },
  nameSaveText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});

export default function DiaryScreen() {
  return (
    <TabScene>
      <PrivateContentGate>
        <DiaryScreenContent />
      </PrivateContentGate>
    </TabScene>
  );
}
