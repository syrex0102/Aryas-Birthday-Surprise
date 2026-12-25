import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import {
  RecordingPresets,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';
import { requestWithPremiumPrompt } from '@/services/permissions/premiumPermissionPrompt';
import { pauseActiveForegroundAudio } from '@/context/AudioCoordinator';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import AppIcon from '@/components/AppIcon';
import TabScene, { useScreenFocused } from '@/components/TabScene';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { usePrivateSpace } from '@/context/PrivateSpaceContext';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { DiaryEntryCard } from '@/components/diary/DiaryEntryCard';
import { DiaryReaderModal } from '@/components/diary/DiaryReaderModal';
import { DiarySketchModal } from '@/components/diary/DiarySketchModal';
import { DiaryStoryBookModal } from '@/components/diary/DiaryStoryBookModal';
import { DiaryThemeModal } from '@/components/diary/DiaryThemeModal';
import { DataBackupModal } from '@/components/backup/DataBackupModal';
import {
  createDefaultDiaryThemePrefs,
  getAllDiaryThemes,
  loadDiaryThemePrefs,
  resolveDiaryTheme,
  saveDiaryThemePrefs,
  type DiaryThemePreferences,
} from '@/services/diary/diaryThemes';
import {
  createDefaultDiaryHabitsState,
  getHabitCompletionStreak,
  loadDiaryHabits,
  saveDiaryHabits,
  toggleHabitForDate,
  type DiaryHabitsState,
} from '@/services/diary/diaryHabits';
import {
  DEFAULT_DIARY_REMINDER,
  loadDiaryReminder,
  toggleDailyDiaryReminder,
  type DiaryReminderSettings,
} from '@/services/diary/diaryReminder';
import {
  DIARY_MOODS,
  estimateReadingMinutes,
  filterAndGroupDiaryEntries,
  formatIsoDateYmd,
  PRIMARY_PERMANENT_DISPLAY_NAME,
  validatePermanentDisplayName,
  type DiaryLocationTag,
  type DiaryMediaAttachmentMeta,
  type DiaryMoodId,
  type DiaryVisibility,
  type DiaryVoiceNoteMeta,
  type LocalDiaryEntry,
} from '@/services/sync/privateSpaceModel';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

const BLANK_TEMPLATES = [
  { id: 'blank', label: 'Blank', body: '' },
  { id: 'gratitude', label: 'Gratitude', body: '**Today I feel grateful for:**\n\n**A quiet moment worth keeping:**\n' },
  { id: 'tonight', label: 'Tonight', body: '**What happened tonight:**\n\n**How I felt:**\n' },
  { id: 'to-us', label: 'To Us', body: '**A note to both of us later:**\n' },
] as const;

function shiftIsoDate(ymd: string, deltaDays: number): string {
  const base = Date.parse(`${ymd}T12:00:00Z`);
  const next = new Date((Number.isNaN(base) ? Date.now() : base) + deltaDays * 86400000);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, '0');
  const d = String(next.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatMonthLabel(ym: string): string {
  const dt = new Date(`${ym}-15T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return ym;
  return dt.toLocaleDateString([], { month: 'short', year: 'numeric' });
}

function DiaryJournalContent() {
  const insets = useSafeAreaInsets();
  const isFocused = useScreenFocused();
  const { runWithExternalActivity } = usePrivateAccess();
  const { backgroundPlaybackEnabled, setActiveSection } = useMusicPlayer();
  const {
    isLoaded,
    identity,
    diaryEntries,
    diaryDraft,
    connectionState,
    myDisplayName,
    myPermanentNameLocked,
    saveDiaryEntry,
    updateDiaryVisibility,
    addDiaryPartnerAddition,
    addDiaryComment,
    restoreDiaryVersion,
    downloadDiaryMediaAttachment,
    deleteDiaryEntry,
    resolveDiaryConflictKeepBoth,
    setDiaryDraft,
    toggleDiaryBookmark,
    markDiaryOpened,
    setMyDisplayName,
    syncNow,
    getAuthorInfo,
  } = usePrivateSpace();

  const [search, setSearch] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [selectedMood, setSelectedMood] = useState<DiaryMoodId | null>(null);
  const [selectedVisibility, setSelectedVisibility] = useState<'all' | DiaryVisibility>('all');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [readerEntryId, setReaderEntryId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [sketchOpen, setSketchOpen] = useState(false);
  const [storyBookOpen, setStoryBookOpen] = useState(false);
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [themePrefs, setThemePrefs] = useState<DiaryThemePreferences>(createDefaultDiaryThemePrefs);
  const [habitsState, setHabitsState] = useState<DiaryHabitsState>(createDefaultDiaryHabitsState);
  const [reminder, setReminder] = useState<DiaryReminderSettings>(DEFAULT_DIARY_REMINDER);
  const [diaryViewMode, setDiaryViewMode] = useState<'entries' | 'calendar' | 'habits' | 'themes'>('entries');
  const [calMonthOffset, setCalMonthOffset] = useState(0);

  useEffect(() => {
    void loadDiaryThemePrefs().then(setThemePrefs);
    void loadDiaryHabits().then(setHabitsState);
    void loadDiaryReminder().then(setReminder);
  }, []);

  const handleToggleReminder = useCallback(async () => {
    try {
      const next = await toggleDailyDiaryReminder(!reminder.enabled, 21, 0);
      setReminder(next);
    } catch (err) {
      Alert.alert('Reminder', err instanceof Error ? err.message : 'Could not update reminder.');
    }
  }, [reminder.enabled]);

  const calendarMeta = useMemo(() => {
    const base = new Date();
    const viewDate = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + calMonthOffset, 1));
    const y = viewDate.getUTCFullYear();
    const m = viewDate.getUTCMonth();
    const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const startWeekday = (viewDate.getUTCDay() + 6) % 7; // Mon=0..Sun=6
    const ym = `${y}-${String(m + 1).padStart(2, '0')}`;
    const label = viewDate.toLocaleDateString([], { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return { ym, label, daysInMonth, startWeekday };
  }, [calMonthOffset]);

  const todayYmd = formatIsoDateYmd();
  const habitStreak = useMemo(
    () => getHabitCompletionStreak(habitsState, todayYmd),
    [habitsState, todayYmd],
  );
  const handleToggleHabit = useCallback((habitId: string) => {
    setHabitsState((prev) => {
      const next = toggleHabitForDate(prev, todayYmd, habitId);
      void saveDiaryHabits(next);
      return next;
    });
  }, [todayYmd]);
  const entryDatesSet = useMemo(
    () => new Set(diaryEntries.map((e) => e.entryDate)),
    [diaryEntries],
  );

  const activeDiaryTheme = useMemo(
    () => resolveDiaryTheme(themePrefs, readerEntryId),
    [readerEntryId, themePrefs],
  );

  const handleSaveThemePrefs = useCallback((next: DiaryThemePreferences) => {
    setThemePrefs(next);
    void saveDiaryThemePrefs(next);
  }, []);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [draftDate, setDraftDate] = useState(() => formatIsoDateYmd());
  const [draftMood, setDraftMood] = useState<DiaryMoodId | null>('warm');
  const [draftVisibility, setDraftVisibility] = useState<DiaryVisibility>('private');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [draftPlace, setDraftPlace] = useState('');
  const [draftVoiceNotes, setDraftVoiceNotes] = useState<DiaryVoiceNoteMeta[]>([]);
  const [draftMedia, setDraftMedia] = useState<DiaryMediaAttachmentMeta[]>([]);
  const [penNameInput, setPenNameInput] = useState(myDisplayName ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameModalVisible, setNameModalVisible] = useState(false);
  const [savingEntry, setSavingEntry] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder);
  const [voicePaused, setVoicePaused] = useState(false);
  const [dictating, setDictating] = useState(false);

  useEffect(() => {
    if (!dictating) return;
    const unsub = AaruAudioSystem.subscribeSpeechDictation({
      onResult: (text, isFinal) => {
        if (isFinal && text.trim()) {
          setDraftBody((prev) => `${prev}${prev.trim() ? ' ' : ''}${text.trim()}`);
          setDictating(false);
        }
      },
      onError: (message) => {
        setDictating(false);
        Alert.alert('Offline Voice Dictation', message);
      },
      onEnd: () => {
        setDictating(false);
      },
    });
    return () => {
      unsub();
    };
  }, [dictating]);

  useEffect(() => {
    if (isFocused) {
      setActiveSection('home');
      void syncNow({ silent: true });
    }
  }, [isFocused, setActiveSection, syncNow]);

  useEffect(() => {
    setPenNameInput(myDisplayName ?? '');
  }, [myDisplayName]);

  const distinctMonths = useMemo(() => {
    const seen = new Set<string>();
    for (const e of diaryEntries) {
      if (e.entryDate.length >= 7) seen.add(e.entryDate.slice(0, 7));
    }
    return Array.from(seen).sort((a, b) => b.localeCompare(a)).slice(0, 10);
  }, [diaryEntries]);

  const recentlyOpened = useMemo(
    () =>
      diaryEntries
        .filter((e) => !e.deletedAt && Boolean(e.lastOpenedAt))
        .sort((a, b) => (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? ''))
        .slice(0, 6),
    [diaryEntries],
  );

  const distinctTags = useMemo(() => {
    const s = new Set<string>();
    for (const e of diaryEntries) {
      for (const tg of e.tags ?? []) s.add(tg);
    }
    return Array.from(s).slice(0, 12);
  }, [diaryEntries]);

  const filteredEntries = useMemo(() => {
    let base = filterAndGroupDiaryEntries(diaryEntries, {
      query: search,
      selectedMonth,
      selectedMood,
    });
    if (bookmarkedOnly) base = base.filter((e) => e.isBookmarked);
    if (selectedVisibility !== 'all') {
      base = base.filter((e) => (e.visibility ?? 'private') === selectedVisibility);
    }
    if (selectedTag) {
      base = base.filter((e) => (e.tags ?? []).includes(selectedTag));
    }
    return base;
  }, [bookmarkedOnly, diaryEntries, search, selectedMood, selectedMonth, selectedTag, selectedVisibility]);

  const activeReaderEntry = useMemo(
    () => diaryEntries.find((e) => e.id === readerEntryId) ?? null,
    [diaryEntries, readerEntryId],
  );

  const bookmarkedCount = useMemo(
    () => diaryEntries.filter((e) => e.isBookmarked).length,
    [diaryEntries],
  );

  useEffect(() => {
    if (!composerOpen && (recState.isRecording || voicePaused)) {
      void recorder
        .stop()
        .catch(() => undefined)
        .finally(() => {
          setVoicePaused(false);
          void setAudioModeAsync({
            allowsRecording: false,
            playsInSilentMode: true,
            shouldPlayInBackground: backgroundPlaybackEnabled,
            interruptionMode: 'doNotMix',
          }).catch(() => undefined);
        });
    }
  }, [backgroundPlaybackEnabled, composerOpen, recState.isRecording, recorder, voicePaused]);

  const pendingOrFailedCount = useMemo(
    () => diaryEntries.filter((e) => e.syncStatus === 'pending' || e.syncStatus === 'failed').length,
    [diaryEntries],
  );
  const firstDiarySyncError = useMemo(
    () =>
      diaryEntries.find((e) => (e.syncStatus === 'pending' || e.syncStatus === 'failed') && e.lastError)
        ?.lastError ?? null,
    [diaryEntries],
  );

  const handleOpenEntry = useCallback(
    (entry: LocalDiaryEntry) => {
      markDiaryOpened(entry.id);
      setReaderEntryId(entry.id);
    },
    [markDiaryOpened],
  );

  const openNewComposer = useCallback(() => {
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => undefined);
    }
    if (diaryDraft && !diaryDraft.id && (diaryDraft.title.trim() || diaryDraft.body.trim())) {
      setEditingEntryId(null);
      setDraftDate(diaryDraft.entryDate);
      setDraftMood(diaryDraft.mood);
      setDraftVisibility('private');
      setDraftTitle(diaryDraft.title);
      setDraftBody(diaryDraft.body);
      setDraftTags([]);
      setDraftPlace('');
      setDraftVoiceNotes([]);
      setDraftMedia([]);
    } else {
      setEditingEntryId(null);
      setDraftDate(formatIsoDateYmd());
      setDraftMood('warm');
      setDraftVisibility('private');
      setDraftTitle('');
      setDraftBody('');
      setDraftTags([]);
      setDraftPlace('');
      setDraftVoiceNotes([]);
      setDraftMedia([]);
    }
    setComposerOpen(true);
  }, [diaryDraft]);

  const openEditComposer = useCallback((entry: LocalDiaryEntry) => {
    setReaderEntryId(null);
    setEditingEntryId(entry.id);
    setDraftDate(entry.entryDate);
    setDraftMood(entry.mood);
    setDraftVisibility(entry.visibility ?? 'private');
    setDraftTitle(entry.title);
    setDraftBody(entry.body);
    setDraftTags(entry.tags ?? []);
    setDraftPlace(entry.locationTag?.label ?? '');
    setDraftVoiceNotes(entry.voiceNotes ?? []);
    setDraftMedia(entry.mediaAttachments ?? []);
    setComposerOpen(true);
  }, []);

  const persistComposerDraft = useCallback(
    (next: { title?: string; body?: string; mood?: DiaryMoodId | null; date?: string }) => {
      if (editingEntryId) return;
      const t = next.title ?? draftTitle;
      const b = next.body ?? draftBody;
      const m = next.mood !== undefined ? next.mood : draftMood;
      const d = next.date ?? draftDate;
      if (!t.trim() && !b.trim()) {
        setDiaryDraft(null);
        return;
      }
      setDiaryDraft({ id: null, title: t, body: b, mood: m, entryDate: d });
    },
    [draftBody, draftDate, draftMood, draftTitle, editingEntryId, setDiaryDraft],
  );

  const handleSaveEntry = useCallback(async () => {
    if (!draftTitle.trim() && !draftBody.trim()) {
      Alert.alert('Empty Page', 'Write a title or thought before saving this page.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draftDate.trim())) {
      Alert.alert('Date Format', 'Use YYYY-MM-DD (for example 2026-12-14).');
      return;
    }
    setSavingEntry(true);
    try {
      const locationTag: DiaryLocationTag | null = draftPlace.trim()
        ? { label: draftPlace.trim() }
        : null;
      await saveDiaryEntry({
        id: editingEntryId ?? undefined,
        title: draftTitle.trim() || 'Untitled Journal Page',
        body: draftBody,
        mood: draftMood,
        entryDate: draftDate.trim(),
        visibility: draftVisibility,
        tags: draftTags,
        voiceNotes: draftVoiceNotes,
        mediaAttachments: draftMedia,
        locationTag,
      });
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
      setComposerOpen(false);
    } finally {
      setSavingEntry(false);
    }
  }, [draftBody, draftDate, draftMedia, draftMood, draftPlace, draftTags, draftTitle, draftVisibility, draftVoiceNotes, editingEntryId, saveDiaryEntry]);

  const handleConfirmDelete = useCallback(
    (entry: LocalDiaryEntry) => {
      Alert.alert(
        'Remove Journal Page?',
        `"${entry.title || 'Untitled Page'}" will be removed for both of you.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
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

  const renderHeader = () => {
    const isLightTheme =
      activeDiaryTheme.category === 'light' || activeDiaryTheme.category === 'pastel';
    const inkPrimary = isLightTheme ? activeDiaryTheme.textColor : '#FFF7ED';
    const inkMuted = isLightTheme ? 'rgba(46,31,17,0.72)' : '#D5B8D2';
    const glassBg = isLightTheme ? 'rgba(92,64,34,0.09)' : 'rgba(255,255,255,0.06)';
    const glassBorder = isLightTheme ? 'rgba(92,64,34,0.22)' : 'rgba(245,210,138,0.22)';
    const allThemes = getAllDiaryThemes(themePrefs);

    return (
      <View style={styles.headerContainer}>
        {/* Clean Aligned Editorial Diary Header */}
        <View style={styles.newTopBar}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.coverOverline, { color: activeDiaryTheme.accentColor }]}>
              ENCRYPTED JOURNAL · {diaryEntries.length} PAGES · {bookmarkedCount} SAVED
            </Text>
            <Text style={[styles.coverTitle, { color: inkPrimary }]}>Our Diary</Text>
          </View>
          <View style={styles.newTopActions}>
            <TouchableOpacity
              onPress={() => setStoryBookOpen(true)}
              style={[styles.newIconBtn, { backgroundColor: glassBg, borderColor: glassBorder }]}
              accessibilityLabel="Open Our Story Book view and encrypted archive"
            >
              <Ionicons name="book-outline" size={17} color={activeDiaryTheme.accentColor} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setBackupModalOpen(true)}
              style={[styles.newIconBtn, { backgroundColor: glassBg, borderColor: glassBorder }]}
              accessibilityLabel="Backup and restore diary themes and data"
            >
              <Ionicons name="cloud-download-outline" size={17} color={activeDiaryTheme.accentColor} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={openNewComposer}
              style={styles.writeCta}
              accessibilityRole="button"
              accessibilityLabel="Write a new diary page"
            >
              <LinearGradient
                colors={['#F5D28A', '#D9A754']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.newWriteInner}
              >
                <Ionicons name="create-outline" size={16} color="#1E092C" />
                <Text style={styles.writeCtaText}>Write</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </View>

        {/* Author + Privacy Sync Status Row */}
        <View style={styles.newStatusRow}>
          <View style={[styles.coverBadge, { backgroundColor: glassBg }]}>
            <Ionicons name="shield-checkmark" size={12} color="#5EEAD4" />
            <Text style={[styles.coverBadgeText, { color: isLightTheme ? '#0F766E' : '#8AF0D8' }]}>
              {connectionState === 'offline' ? 'OFFLINE QUEUE' : 'PRIVATE BY DEFAULT · E2EE'}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => setNameModalVisible(true)}
            style={[styles.penNameChip, { backgroundColor: glassBg, borderColor: glassBorder }]}
          >
            <AppIcon name="feather" size={12} color={activeDiaryTheme.accentColor} />
            <Text style={[styles.penNameText, { color: activeDiaryTheme.accentColor }]}>
              {identity?.role === 'primary'
                ? PRIMARY_PERMANENT_DISPLAY_NAME
                : myDisplayName?.trim() || 'Register Name'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Equal-Width 4-Mode Diary View Switcher */}
        <View style={[styles.newSegRail, { backgroundColor: glassBg, borderColor: glassBorder }]}>
          {(
            [
              { id: 'entries', label: 'Entries' },
              { id: 'calendar', label: 'Calendar' },
              { id: 'habits', label: 'Habits' },
              { id: 'themes', label: 'Themes' },
            ] as const
          ).map((tab) => {
            const active = diaryViewMode === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                onPress={() => setDiaryViewMode(tab.id)}
                style={[
                  styles.newSegTab,
                  active && {
                    backgroundColor: isLightTheme ? activeDiaryTheme.accentColor : 'rgba(245,210,138,0.22)',
                    borderColor: activeDiaryTheme.accentColor,
                    borderWidth: 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.newSegTxt,
                    {
                      color: active ? (isLightTheme ? '#FFFFFF' : '#FFF7ED') : inkMuted,
                      fontWeight: active ? '800' : '700',
                    },
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Unsaved Draft / Offline Banner */}
        {diaryDraft && !diaryDraft.id && (diaryDraft.title.trim() || diaryDraft.body.trim()) ? (
          <TouchableOpacity onPress={openNewComposer} style={styles.draftBanner}>
            <Ionicons name="document-text-outline" size={17} color="#F5D28A" />
            <View style={{ flex: 1 }}>
              <Text style={styles.draftBannerTitle}>Resume Saved Draft</Text>
              <Text numberOfLines={1} style={styles.draftBannerSub}>
                {diaryDraft.title.trim() || diaryDraft.body.trim()}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color="#F5D28A" />
          </TouchableOpacity>
        ) : null}

        {connectionState === 'offline' || pendingOrFailedCount > 0 ? (
          <TouchableOpacity
            onPress={() => void syncNow({ silent: false })}
            style={[styles.draftBanner, { borderColor: 'rgba(253, 230, 138, 0.45)', backgroundColor: 'rgba(253, 230, 138, 0.08)' }]}
          >
            <Ionicons name="cloud-upload-outline" size={17} color="#FDE68A" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.draftBannerTitle, { color: '#FDE68A' }]}>
                {pendingOrFailedCount > 0
                  ? `${pendingOrFailedCount} page${pendingOrFailedCount === 1 ? '' : 's'} waiting to sync · Tap to retry`
                  : 'Offline mode · Tap to reconnect & sync'}
              </Text>
              {firstDiarySyncError ? (
                <Text numberOfLines={2} style={[styles.draftBannerSub, { color: '#FDE68A' }]}>
                  {firstDiarySyncError}
                </Text>
              ) : null}
            </View>
            <Ionicons name="refresh" size={16} color="#FDE68A" />
          </TouchableOpacity>
        ) : null}

        {/* SUB-VIEW 1: CALENDAR */}
        {diaryViewMode === 'calendar' && (
          <View style={[styles.subPanel, { backgroundColor: glassBg, borderColor: glassBorder }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <TouchableOpacity onPress={() => setCalMonthOffset((o) => o - 1)} style={styles.calArrowBtn}>
                <Ionicons name="chevron-back" size={18} color={activeDiaryTheme.accentColor} />
              </TouchableOpacity>
              <Text style={[styles.subPanelTitle, { color: inkPrimary }]}>{calendarMeta.label}</Text>
              <TouchableOpacity onPress={() => setCalMonthOffset((o) => o + 1)} style={styles.calArrowBtn}>
                <Ionicons name="chevron-forward" size={18} color={activeDiaryTheme.accentColor} />
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((wd, i) => (
                <Text key={`wd-${i}`} style={{ width: '14.28%', textAlign: 'center', color: inkMuted, fontSize: 10, fontWeight: '700', marginBottom: 6 }}>
                  {wd}
                </Text>
              ))}
              {Array.from({ length: calendarMeta.startWeekday }).map((_, i) => (
                <View key={`sp-${i}`} style={{ width: '14.28%', height: 34 }} />
              ))}
              {Array.from({ length: calendarMeta.daysInMonth }).map((_, idx) => {
                const dayNum = idx + 1;
                const dYmd = `${calendarMeta.ym}-${String(dayNum).padStart(2, '0')}`;
                const hasEntry = entryDatesSet.has(dYmd);
                return (
                  <TouchableOpacity
                    key={dYmd}
                    onPress={() => {
                      setSelectedMonth(calendarMeta.ym);
                      setDiaryViewMode('entries');
                    }}
                    style={{ width: '14.28%', height: 34, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <View
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 13,
                        backgroundColor: hasEntry ? `${activeDiaryTheme.accentColor}33` : 'transparent',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ color: hasEntry ? inkPrimary : inkMuted, fontSize: 12, fontWeight: hasEntry ? '900' : '500' }}>
                        {dayNum}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* SUB-VIEW 2: HABITS & PERSONAL GOALS */}
        {diaryViewMode === 'habits' && (
          <View style={[styles.subPanel, { backgroundColor: glassBg, borderColor: glassBorder }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View>
                <Text style={[styles.subPanelTitle, { color: inkPrimary }]}>Daily Journaling Habits</Text>
                <Text style={{ color: inkMuted, fontSize: 11.5 }}>
                  {habitStreak > 0 ? `${habitStreak}-day active streak` : 'Check off gentle daily habits'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => void handleToggleReminder()}
                style={[styles.chip, reminder.enabled && styles.chipGoldActive]}
              >
                <Ionicons
                  name={reminder.enabled ? 'notifications' : 'notifications-outline'}
                  size={13}
                  color={reminder.enabled ? '#1F092D' : activeDiaryTheme.accentColor}
                />
                <Text style={[styles.chipText, reminder.enabled && styles.chipGoldTextActive]}>
                  {reminder.enabled ? '9 PM On' : 'Reminder'}
                </Text>
              </TouchableOpacity>
            </View>
            <View style={{ gap: 6 }}>
              {habitsState.habits.map((h) => {
                const done = (habitsState.completedByDate[todayYmd] ?? []).includes(h.id);
                return (
                  <TouchableOpacity
                    key={h.id}
                    onPress={() => handleToggleHabit(h.id)}
                    style={[styles.habitRow, done && { borderColor: activeDiaryTheme.accentColor, backgroundColor: `${activeDiaryTheme.accentColor}22` }]}
                  >
                    <Ionicons
                      name={done ? 'checkbox' : 'square-outline'}
                      size={18}
                      color={done ? activeDiaryTheme.accentColor : inkMuted}
                    />
                    <Text style={{ color: inkPrimary, fontSize: 13.5, fontWeight: '700', flex: 1 }}>{h.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TextInput
              value={habitsState.personalGoal}
              onChangeText={(txt) => {
                setHabitsState((prev) => {
                  const next = { ...prev, personalGoal: txt.slice(0, 140), updatedAt: new Date().toISOString() };
                  void saveDiaryHabits(next);
                  return next;
                });
              }}
              placeholder="Write your personal journaling goal…"
              placeholderTextColor={inkMuted}
              style={[styles.searchInput, { backgroundColor: glassBg, borderRadius: 12, paddingHorizontal: 12, height: 40, color: inkPrimary }]}
            />
          </View>
        )}

        {/* SUB-VIEW 3: FUNCTIONAL THEME GALLERY (1-TAP SWITCH + STUDIO EDITOR) */}
        {diaryViewMode === 'themes' && (
          <View style={[styles.subPanel, { backgroundColor: glassBg, borderColor: glassBorder }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={[styles.subPanelTitle, { color: inkPrimary }]}>Diary Paper & Ink Themes</Text>
              <TouchableOpacity
                onPress={() => setThemeModalOpen(true)}
                style={[styles.chip, styles.chipGoldActive]}
              >
                <Ionicons name="color-palette-outline" size={13} color="#1F092D" />
                <Text style={[styles.chipText, styles.chipGoldTextActive]}>Custom Studio</Text>
              </TouchableOpacity>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {allThemes.map((t) => {
                const applied = activeDiaryTheme.id === t.id;
                return (
                  <TouchableOpacity
                    key={t.id}
                    onPress={() => handleSaveThemePrefs({ ...themePrefs, globalThemeId: t.id })}
                    style={[styles.themePreviewCard, applied && { borderColor: '#F5D28A', borderWidth: 2 }]}
                  >
                    <LinearGradient colors={t.backgroundColors} style={StyleSheet.absoluteFill} />
                    <Text style={{ color: t.accentColor, fontSize: 9, fontWeight: '900' }}>
                      {t.paperStyle.toUpperCase()} · {t.fontScale.toUpperCase()}
                    </Text>
                    <Text numberOfLines={1} style={{ color: t.textColor, fontSize: 13.5, fontWeight: '800', fontFamily: SERIF }}>
                      {t.name}
                    </Text>
                    <Text style={{ color: applied ? '#F5D28A' : t.textColor, fontSize: 10.5, fontWeight: '800' }}>
                      {applied ? '● Active' : 'Tap to apply'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* Recently Opened Shelf */}
        {diaryViewMode === 'entries' && recentlyOpened.length > 0 && !search.trim() ? (
          <View style={styles.shelfSection}>
            <Text style={[styles.sectionHeading, { color: activeDiaryTheme.accentColor }]}>Recently Opened</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
              {recentlyOpened.map((item) => {
                const author = getAuthorInfo(item.authorDeviceId, item.authorRole);
                return (
                  <TouchableOpacity key={item.id} onPress={() => handleOpenEntry(item)} style={styles.recentCard}>
                    <Text style={styles.recentDate}>{item.entryDate}</Text>
                    <Text numberOfLines={1} style={styles.recentTitle}>{item.title || 'Untitled Page'}</Text>
                    <Text numberOfLines={1} style={styles.recentAuthor}>by {author.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Search & Clean Aligned Filter Rail */}
        {diaryViewMode === 'entries' && (
          <>
            <View style={[styles.searchBar, { backgroundColor: glassBg, borderColor: glassBorder }]}>
              <Ionicons name="search" size={16} color={inkMuted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search journal titles & pages locally…"
                placeholderTextColor={inkMuted}
                style={[styles.searchInput, { color: inkPrimary }]}
              />
              {search.length > 0 ? (
                <TouchableOpacity onPress={() => setSearch('')}>
                  <Ionicons name="close-circle" size={17} color={inkMuted} />
                </TouchableOpacity>
              ) : null}
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRail}>
              <TouchableOpacity
                onPress={() =>
                  setSelectedVisibility((v) => (v === 'all' ? 'private' : v === 'private' ? 'shared' : 'all'))
                }
                style={[styles.chip, selectedVisibility !== 'all' && styles.chipGoldActive]}
              >
                <Text style={[styles.chipText, selectedVisibility !== 'all' && styles.chipGoldTextActive]}>
                  {selectedVisibility === 'all'
                    ? 'All Visibility'
                    : selectedVisibility === 'private'
                      ? 'Private Only'
                      : 'Shared Only'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setBookmarkedOnly((v) => !v)}
                style={[styles.chip, bookmarkedOnly && styles.chipGoldActive]}
              >
                <Ionicons
                  name={bookmarkedOnly ? 'bookmark' : 'bookmark-outline'}
                  size={13}
                  color={bookmarkedOnly ? '#1F092D' : activeDiaryTheme.accentColor}
                />
                <Text style={[styles.chipText, bookmarkedOnly && styles.chipGoldTextActive]}>
                  Saved ({bookmarkedCount})
                </Text>
              </TouchableOpacity>

              {distinctTags.map((tg) => (
                <TouchableOpacity
                  key={`tag-${tg}`}
                  onPress={() => setSelectedTag((p) => (p === tg ? null : tg))}
                  style={[styles.chip, selectedTag === tg && styles.chipActive]}
                >
                  <Text style={[styles.chipText, selectedTag === tg && styles.chipTextActive]}>#{tg}</Text>
                </TouchableOpacity>
              ))}

              {distinctMonths.map((ym) => {
                const active = selectedMonth === ym;
                return (
                  <TouchableOpacity
                    key={ym}
                    onPress={() => setSelectedMonth((prev) => (prev === ym ? null : ym))}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {formatMonthLabel(ym)}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              {DIARY_MOODS.map((m) => {
                const active = selectedMood === m.id;
                return (
                  <TouchableOpacity
                    key={m.id}
                    onPress={() => setSelectedMood((prev) => (prev === m.id ? null : m.id))}
                    style={[styles.chip, active && { borderColor: m.color, backgroundColor: `${m.color}22` }]}
                  >
                    <View style={[styles.chipDot, { backgroundColor: m.color }]} />
                    <Text style={[styles.chipText, active && { color: m.color }]}>{m.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </>
        )}
      </View>
    );
  };

  return (
    <LinearGradient colors={activeDiaryTheme.backgroundColors} style={styles.root}>
      <FlatList
        data={filteredEntries}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{
          paddingTop: Math.max(insets.top, 12) + 6,
          paddingHorizontal: 16,
          paddingBottom: Math.max(insets.bottom, 16) + 98,
          gap: 12,
        }}
        windowSize={9}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        removeClippedSubviews={Platform.OS === 'android'}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor="#F5D28A"
          />
        }
        ListHeaderComponent={renderHeader()}
        ListEmptyComponent={
          !isLoaded ? (
            <View style={styles.emptyBox}>
              <ActivityIndicator color="#F5D28A" />
              <Text style={styles.emptyBody}>Unlocking encrypted journal pages…</Text>
            </View>
          ) : (
            <View style={styles.emptyBox}>
              <Ionicons name="book-outline" size={30} color="#F5D28A" />
              <Text style={styles.emptyTitle}>
                {search.trim() || selectedMonth || selectedMood || bookmarkedOnly
                  ? 'No Matching Journal Pages'
                  : 'Your First Page Awaits'}
              </Text>
              <Text style={styles.emptyBody}>
                {search.trim() || selectedMonth || selectedMood || bookmarkedOnly
                  ? 'Try clearing a chapter, mood, or bookmark filter.'
                  : 'Write a shared memory, reflection, or quiet note for both of you to keep forever.'}
              </Text>
              {!search.trim() && !bookmarkedOnly ? (
                <TouchableOpacity onPress={openNewComposer} style={styles.emptyWriteBtn}>
                  <Text style={styles.emptyWriteText}>Write First Page</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )
        }
        renderItem={({ item }) => {
          const author = getAuthorInfo(item.authorDeviceId, item.authorRole);
          return (
            <DiaryEntryCard
              entry={item}
              authorLabel={author.label}
              isMe={author.isMe}
              onPress={handleOpenEntry}
              onToggleBookmark={toggleDiaryBookmark}
            />
          );
        }}
      />

      {/* Stationery Reader Modal */}
      <DiaryReaderModal
        entry={activeReaderEntry}
        authorLabel={
          activeReaderEntry
            ? getAuthorInfo(activeReaderEntry.authorDeviceId, activeReaderEntry.authorRole).label
            : ''
        }
        topInset={insets.top}
        bottomInset={insets.bottom}
        onClose={() => setReaderEntryId(null)}
        onEdit={openEditComposer}
        onDelete={handleConfirmDelete}
        onToggleBookmark={toggleDiaryBookmark}
        onResolveConflictKeepBoth={(id) => void resolveDiaryConflictKeepBoth(id)}
        onUpdateProgress={markDiaryOpened}
        onUpdateVisibility={updateDiaryVisibility}
        onAddPartnerSide={addDiaryPartnerAddition}
        onAddComment={addDiaryComment}
        onRestoreVersion={restoreDiaryVersion}
        onDownloadDiaryAttachment={downloadDiaryMediaAttachment}
        activeTheme={activeDiaryTheme}
      />

      <DiaryStoryBookModal
        visible={storyBookOpen}
        onClose={() => setStoryBookOpen(false)}
        vaultId={identity?.vaultId ?? null}
        entries={diaryEntries}
        resolveAuthorLabel={(e) => getAuthorInfo(e.authorDeviceId, e.authorRole).label}
      />

      <DiaryThemeModal
        visible={themeModalOpen}
        prefs={themePrefs}
        activeEntryId={readerEntryId}
        onClose={() => setThemeModalOpen(false)}
        onSavePrefs={handleSaveThemePrefs}
      />

      <DataBackupModal
        visible={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
        diaryEntries={diaryEntries.map((e) => ({
          id: e.id,
          entryDate: e.entryDate,
          title: e.title,
          body: e.body,
          mood: e.mood ?? null,
          visibility: e.visibility ?? 'private',
          tags: e.tags,
          updatedAt: e.updatedAt,
        }))}
        onRestored={() => {
          void loadDiaryThemePrefs().then(setThemePrefs);
          void loadDiaryHabits().then(setHabitsState);
        }}
      />

      {/* Compose / Edit Page Modal */}
      <Modal
        visible={composerOpen}
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setComposerOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.composerRoot, { paddingTop: Math.max(insets.top, 12) + 4 }]}
        >
          <View style={styles.composerTop}>
            <TouchableOpacity onPress={() => setComposerOpen(false)} style={styles.composerCancel}>
              <Text style={styles.composerCancelText}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.composerHeading}>
              {editingEntryId ? 'Edit Journal Page' : 'New Journal Page'}
            </Text>
            <TouchableOpacity
              disabled={savingEntry}
              onPress={() => void handleSaveEntry()}
              style={styles.composerSaveBtn}
            >
              <Text style={styles.composerSaveText}>
                {savingEntry ? 'Saving…' : 'Save Page'}
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={[
              styles.composerScroll,
              { paddingBottom: Math.max(insets.bottom, 20) + 28 },
            ]}
            keyboardShouldPersistTaps="handled"
          >
            {/* Date Stepper */}
            <View style={styles.datePickerRow}>
              <TouchableOpacity
                onPress={() => {
                  const d = shiftIsoDate(draftDate, -1);
                  setDraftDate(d);
                  persistComposerDraft({ date: d });
                }}
                style={styles.dateStepBtn}
              >
                <Ionicons name="chevron-back" size={16} color="#F5D28A" />
              </TouchableOpacity>
              <TextInput
                value={draftDate}
                onChangeText={(d) => {
                  setDraftDate(d);
                  persistComposerDraft({ date: d });
                }}
                placeholder="YYYY-MM-DD"
                placeholderTextColor="#956F92"
                style={styles.dateInput}
                maxLength={10}
              />
              <TouchableOpacity
                onPress={() => {
                  const d = shiftIsoDate(draftDate, 1);
                  setDraftDate(d);
                  persistComposerDraft({ date: d });
                }}
                style={styles.dateStepBtn}
              >
                <Ionicons name="chevron-forward" size={16} color="#F5D28A" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  const today = formatIsoDateYmd();
                  setDraftDate(today);
                  persistComposerDraft({ date: today });
                }}
                style={styles.todayChip}
              >
                <Text style={styles.todayChipText}>Today</Text>
              </TouchableOpacity>
            </View>

            {/* Visibility Toggle: Private by Default or Shared Together */}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                onPress={() => setDraftVisibility('private')}
                style={[styles.chip, draftVisibility === 'private' && styles.chipGoldActive]}
              >
                <Ionicons
                  name="lock-closed-outline"
                  size={13}
                  color={draftVisibility === 'private' ? '#1F092D' : '#F5D28A'}
                />
                <Text style={[styles.chipText, draftVisibility === 'private' && styles.chipGoldTextActive]}>
                  Private (Only You)
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  if (draftVisibility === 'private') {
                    Alert.alert(
                      'Share Entry With Partner?',
                      'Shared pages sync end-to-end with your paired partner.',
                      [
                        { text: 'Keep Private', style: 'cancel' },
                        { text: 'Share Together', onPress: () => setDraftVisibility('shared') },
                      ],
                    );
                  }
                }}
                style={[styles.chip, draftVisibility === 'shared' && styles.chipGoldActive]}
              >
                <Ionicons
                  name="people-outline"
                  size={13}
                  color={draftVisibility === 'shared' ? '#1F092D' : '#F5D28A'}
                />
                <Text style={[styles.chipText, draftVisibility === 'shared' && styles.chipGoldTextActive]}>
                  Shared Together
                </Text>
              </TouchableOpacity>
            </View>

            {/* Blank Stationery Templates */}
            {!editingEntryId ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moodPickerRail}>
                {BLANK_TEMPLATES.map((tpl) => (
                  <TouchableOpacity
                    key={tpl.id}
                    onPress={() => {
                      if (!draftBody.trim()) {
                        setDraftBody(tpl.body);
                      } else {
                        setDraftBody((prev) => `${prev}\n${tpl.body}`);
                      }
                    }}
                    style={styles.chip}
                  >
                    <Text style={styles.chipText}>Template: {tpl.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : null}

            {/* Formatting Toolbar */}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[
                { lbl: 'B', ins: '**bold**' },
                { lbl: 'I', ins: '_italic_' },
                { lbl: 'Check', ins: '\n- [ ] ' },
                { lbl: 'Rule', ins: '\n---\n' },
              ].map((tool) => (
                <TouchableOpacity
                  key={tool.lbl}
                  onPress={() => setDraftBody((prev) => `${prev}${prev ? ' ' : ''}${tool.ins}`)}
                  style={styles.chip}
                >
                  <Text style={styles.chipText}>{tool.lbl}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Mood Row */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.moodPickerRail}
            >
              {DIARY_MOODS.map((m) => {
                const selected = draftMood === m.id;
                return (
                  <TouchableOpacity
                    key={m.id}
                    onPress={() => {
                      const nextMood = selected ? null : m.id;
                      setDraftMood(nextMood);
                      persistComposerDraft({ mood: nextMood });
                    }}
                    style={[
                      styles.chip,
                      selected && { borderColor: m.color, backgroundColor: `${m.color}26` },
                    ]}
                  >
                    <View style={[styles.chipDot, { backgroundColor: m.color }]} />
                    <Text style={[styles.chipText, selected && { color: m.color }]}>{m.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <TextInput
              value={draftTitle}
              onChangeText={(t) => {
                setDraftTitle(t);
                persistComposerDraft({ title: t });
              }}
              placeholder="Give this memory a title…"
              placeholderTextColor="#8B688B"
              style={styles.titleInput}
              maxLength={140}
            />

            <TextInput
              value={draftBody}
              onChangeText={(b) => {
                setDraftBody(b);
                persistComposerDraft({ body: b });
              }}
              placeholder="Write what only the two of you should keep…"
              placeholderTextColor="#8B688B"
              multiline
              textAlignVertical="top"
              style={styles.bodyInput}
            />

            {/* Optional Tags & Place Tag */}
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput
                value={tagInput}
                onChangeText={setTagInput}
                placeholder="Add #tag (press +)"
                placeholderTextColor="#8B688B"
                style={[styles.dateInput, { flex: 1 }]}
              />
              <TouchableOpacity
                onPress={() => {
                  const cleaned = tagInput.trim().replace(/^#+/, '').toLowerCase();
                  if (cleaned && !draftTags.includes(cleaned)) {
                    setDraftTags((p) => [...p, cleaned].slice(0, 8));
                  }
                  setTagInput('');
                }}
                style={styles.todayChip}
              >
                <Text style={styles.todayChipText}>+ Tag</Text>
              </TouchableOpacity>
            </View>
            {draftTags.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {draftTags.map((tg) => (
                  <TouchableOpacity
                    key={tg}
                    onPress={() => setDraftTags((p) => p.filter((t) => t !== tg))}
                    style={styles.chip}
                  >
                    <Text style={styles.chipText}>#{tg} ×</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            <TextInput
              value={draftPlace}
              onChangeText={setDraftPlace}
              placeholder="Optional place tag (e.g. Home Terrace, Pune)"
              placeholderTextColor="#8B688B"
              style={styles.dateInput}
              maxLength={64}
            />

            {/* Voice Note, Photo & Handwriting Sketch Toolbar */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <TouchableOpacity
                onPress={() => {
                  if (recState.isRecording || voicePaused) {
                    const dur = Math.max(1, Math.round((recState.durationMillis ?? 0) / 1000));
                    void recorder
                      .stop()
                      .then(() => {
                        setVoicePaused(false);
                        if (recorder.uri) {
                          setDraftVoiceNotes((p) => [
                            ...p,
                            {
                              id: `dvn-${Date.now()}`,
                              localUri: recorder.uri,
                              durationSec: dur,
                              createdAt: new Date().toISOString(),
                            },
                          ]);
                        }
                      })
                      .finally(() => {
                        void setAudioModeAsync({
                          allowsRecording: false,
                          playsInSilentMode: true,
                          shouldPlayInBackground: backgroundPlaybackEnabled,
                          interruptionMode: 'doNotMix',
                        }).catch(() => undefined);
                      });
                  } else {
                    void runWithExternalActivity('permission', () =>
                      requestWithPremiumPrompt(
                        'microphone',
                        async () => (await getRecordingPermissionsAsync()).granted,
                        async () => (await requestRecordingPermissionsAsync()).granted,
                      ),
                    ).then((granted) => {
                      if (!granted) {
                        Alert.alert('Microphone Needed', 'Allow mic access to attach a voice reflection.');
                        return;
                      }
                      pauseActiveForegroundAudio();
                      setVoicePaused(false);
                      void setAudioModeAsync({
                        allowsRecording: true,
                        playsInSilentMode: true,
                        shouldPlayInBackground: backgroundPlaybackEnabled,
                        interruptionMode: 'doNotMix',
                      })
                        .then(() => recorder.prepareToRecordAsync())
                        .then(() => recorder.record())
                        .catch(() => {
                          Alert.alert('Recording Unavailable', 'Could not start voice recording.');
                        });
                    });
                  }
                }}
                style={[styles.chip, (recState.isRecording || voicePaused) && styles.chipGoldActive]}
              >
                <Ionicons name="mic-outline" size={14} color={recState.isRecording || voicePaused ? '#1F092D' : '#F5D28A'} />
                <Text style={[styles.chipText, (recState.isRecording || voicePaused) && styles.chipGoldTextActive]}>
                  {recState.isRecording || voicePaused ? 'Stop Voice' : `Voice (${draftVoiceNotes.length})`}
                </Text>
              </TouchableOpacity>

              {(recState.isRecording || voicePaused) ? (
                <TouchableOpacity
                  onPress={() => {
                    if (voicePaused) {
                      recorder.record();
                      setVoicePaused(false);
                    } else {
                      recorder.pause();
                      setVoicePaused(true);
                    }
                  }}
                  style={styles.chip}
                >
                  <Ionicons name={voicePaused ? 'play-outline' : 'pause-outline'} size={14} color="#F5D28A" />
                  <Text style={styles.chipText}>{voicePaused ? 'Resume' : 'Pause'}</Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                onPress={() => {
                  void runWithExternalActivity('picker', async () => {
                    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
                    if (!perm.granted) return;
                    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
                    if (res.canceled || !res.assets?.[0]?.uri) return;
                    const dir = `${FileSystem.documentDirectory ?? ''}diary-media/`;
                    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
                    const dest = `${dir}photo-${Date.now()}.jpg`;
                    await FileSystem.copyAsync({ from: res.assets[0].uri, to: dest });
                    setDraftMedia((p) => [...p, { id: `dma-${Date.now()}`, kind: 'photo', localUri: dest }]);
                  });
                }}
                style={styles.chip}
              >
                <Ionicons name="image-outline" size={14} color="#F5D28A" />
                <Text style={styles.chipText}>Photo ({draftMedia.filter((m) => m.kind === 'photo').length})</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  void runWithExternalActivity('picker', async () => {
                    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
                    if (!perm.granted) return;
                    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 0.7 });
                    if (res.canceled || !res.assets?.[0]?.uri) return;
                    const dir = `${FileSystem.documentDirectory ?? ''}diary-media/`;
                    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
                    const dest = `${dir}video-${Date.now()}.mp4`;
                    await FileSystem.copyAsync({ from: res.assets[0].uri, to: dest });
                    setDraftMedia((p) => [...p, { id: `dmv-${Date.now()}`, kind: 'video', localUri: dest }]);
                  });
                }}
                style={styles.chip}
              >
                <Ionicons name="videocam-outline" size={14} color="#F5D28A" />
                <Text style={styles.chipText}>Video ({draftMedia.filter((m) => m.kind === 'video').length})</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={() => setSketchOpen(true)} style={styles.chip}>
                <AppIcon name="feather" size={14} color="#F5D28A" />
                <Text style={styles.chipText}>Sketch ({draftMedia.filter((m) => m.kind === 'handwriting').length})</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  if (dictating) {
                    void AaruAudioSystem.stopVoiceDictation();
                    setDictating(false);
                    return;
                  }
                  void runWithExternalActivity('permission', () =>
                    requestWithPremiumPrompt(
                      'microphone',
                      async () => (await getRecordingPermissionsAsync()).granted,
                      async () => (await requestRecordingPermissionsAsync()).granted,
                    ),
                  ).then(async (granted) => {
                    if (!granted) {
                      Alert.alert('Microphone Needed', 'Allow mic access to use voice dictation.');
                      return;
                    }
                    setDictating(true);
                    const started = await AaruAudioSystem.startVoiceDictation('en-IN');
                    if (!started.started) {
                      setDictating(false);
                      Alert.alert('Voice Dictation', started.error || 'Could not start speech dictation.');
                    }
                  });
                }}
                style={[styles.chip, dictating && styles.chipGoldActive]}
              >
                <Ionicons name={dictating ? 'radio' : 'mic'} size={14} color={dictating ? '#1F092D' : '#F5D28A'} />
                <Text style={[styles.chipText, dictating && styles.chipGoldTextActive]}>
                  {dictating ? 'Listening…' : 'Dictate'}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.wordMeta}>
              {draftBody.trim() ? `${estimateReadingMinutes(draftBody)} min read` : 'Draft saved encrypted locally while writing'}
            </Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <DiarySketchModal
        visible={sketchOpen}
        onClose={() => setSketchOpen(false)}
        onSaveSketch={(uri) =>
          setDraftMedia((p) => [...p, { id: `dsk-${Date.now()}`, kind: 'handwriting', localUri: uri }])
        }
      />

      {/* Permanent Author Display Name Modal */}
      <Modal
        visible={nameModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setNameModalVisible(false)}
      >
        <View style={styles.nameBackdrop}>
          <View style={styles.nameSheet}>
            <Text style={styles.nameTitle}>Permanent Personal Identity</Text>
            {identity?.role === 'primary' || myPermanentNameLocked ? (
              <>
                <Text style={styles.nameDesc}>
                  Your personal identity is permanently saved as &quot;
                  {identity?.role === 'primary' ? PRIMARY_PERMANENT_DISPLAY_NAME : myDisplayName}
                  &quot; across Diary, Messenger & Calling and cannot be modified.
                </Text>
                <TouchableOpacity onPress={() => setNameModalVisible(false)} style={[styles.nameSaveBtn, { flex: undefined, width: '100%' }]}>
                  <Text style={styles.nameSaveText}>Done</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.nameDesc}>
                  Enter your name once (e.g. Arya). “Anup” is reserved for the primary device. Once saved, it stays locked across Diary, Messenger, and Calling.
                </Text>
                <TextInput
                  value={penNameInput}
                  onChangeText={(t) => {
                    setPenNameInput(t);
                    if (nameError) setNameError(null);
                  }}
                  placeholder="e.g. Arya"
                  placeholderTextColor="#956F92"
                  maxLength={32}
                  style={styles.nameInput}
                />
                {nameError ? (
                  <Text style={{ color: '#FCA5A5', fontSize: 12 }}>{nameError}</Text>
                ) : null}
                <View style={styles.nameBtnRow}>
                  <TouchableOpacity
                    onPress={() => setNameModalVisible(false)}
                    style={styles.nameCancelBtn}
                  >
                    <Text style={styles.nameCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      const check = validatePermanentDisplayName('paired', penNameInput);
                      if (!check.valid) {
                        setNameError(check.error);
                        return;
                      }
                      void setMyDisplayName(check.normalized).then((res) => {
                        if (!res.ok) {
                          setNameError(res.error || 'Could not save permanent identity.');
                        } else {
                          setNameModalVisible(false);
                        }
                      });
                    }}
                    style={styles.nameSaveBtn}
                  >
                    <Text style={styles.nameSaveText}>Save Once</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

export default function DiaryScreen() {
  return (
    <TabScene>
      <PrivateContentGate sectionLabel="Shared Private Diary">
        <DiaryJournalContent />
      </PrivateContentGate>
    </TabScene>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  newTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  newTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  newIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newWriteInner: {
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
  },
  newStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  newSegRail: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
  },
  newSegTab: {
    flex: 1,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newSegTxt: {
    fontSize: 12,
  },
  subPanel: {
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
  },
  subPanelTitle: {
    fontFamily: SERIF,
    fontSize: 16,
    fontWeight: '800',
  },
  calArrowBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  habitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  themePreviewCard: {
    width: 148,
    height: 92,
    borderRadius: 16,
    overflow: 'hidden',
    padding: 12,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.28)',
  },
  headerContainer: {
    gap: 12,
    marginBottom: 4,
  },
  coverCard: {
    borderRadius: 28,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 214, 168, 0.22)',
    gap: 8,
  },
  coverTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  coverBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(94, 234, 212, 0.12)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
  },
  coverBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: '#8AF0D8',
  },
  penNameChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(245, 210, 138, 0.14)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.25)',
  },
  penNameText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#F5D28A',
  },
  coverOverline: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: '#E7C582',
    marginTop: 4,
  },
  coverTitle: {
    fontFamily: SERIF,
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: -0.2,
    color: '#FFF7ED',
  },
  coverSubtitle: {
    fontSize: 13,
    lineHeight: 19,
    color: '#D5B8D2',
  },
  coverFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  statsGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
  },
  statNumber: {
    fontFamily: SERIF,
    fontSize: 18,
    fontWeight: '700',
    color: '#FFF4E6',
  },
  statLabel: {
    fontSize: 12,
    color: '#B994B5',
  },
  statDot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#F5D28A',
    marginHorizontal: 4,
  },
  writeCta: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  writeCtaInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 15,
    paddingVertical: 10,
  },
  writeCtaText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#1E092C',
  },
  draftBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(245, 210, 138, 0.14)',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.35)',
  },
  draftBannerTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#F5D28A',
  },
  draftBannerSub: {
    fontSize: 12,
    color: '#F3DFBF',
  },
  shelfSection: {
    gap: 7,
  },
  sectionHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: '#EBD19E',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  shelfRow: {
    gap: 10,
    paddingRight: 8,
  },
  recentCard: {
    width: 158,
    backgroundColor: '#1B0A2E',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.2)',
    gap: 3,
  },
  recentDate: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#F5D28A',
  },
  recentTitle: {
    fontFamily: SERIF,
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFF6ED',
  },
  recentAuthor: {
    fontSize: 11,
    color: '#BA96B7',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#18082A',
    borderRadius: 15,
    paddingHorizontal: 13,
    paddingVertical: Platform.OS === 'ios' ? 11 : 6,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.2)',
  },
  searchInput: {
    flex: 1,
    color: '#FFF6ED',
    fontSize: 14,
  },
  filterRail: {
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: '#18082A',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  chipActive: {
    borderColor: '#FF8CCB',
    backgroundColor: 'rgba(255, 140, 203, 0.18)',
  },
  chipGoldActive: {
    backgroundColor: '#F5D28A',
    borderColor: '#F5D28A',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#D5B8D2',
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  chipGoldTextActive: {
    color: '#1F092D',
    fontWeight: '700',
  },
  chipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  emptyBox: {
    backgroundColor: '#160726',
    borderRadius: 22,
    padding: 28,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.16)',
  },
  emptyTitle: {
    fontFamily: SERIF,
    fontSize: 18,
    fontWeight: '700',
    color: '#FFF6ED',
  },
  emptyBody: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    color: '#BA96B7',
  },
  emptyWriteBtn: {
    marginTop: 8,
    backgroundColor: '#F5D28A',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 14,
  },
  emptyWriteText: {
    color: '#1E092C',
    fontWeight: '800',
    fontSize: 13.5,
  },
  composerRoot: {
    flex: 1,
    backgroundColor: '#11041E',
  },
  composerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(245, 210, 138, 0.16)',
  },
  composerCancel: {
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  composerCancelText: {
    color: '#C7A3C4',
    fontSize: 15,
  },
  composerHeading: {
    fontFamily: SERIF,
    fontSize: 17,
    fontWeight: '700',
    color: '#FFF6ED',
  },
  composerSaveBtn: {
    backgroundColor: '#F5D28A',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  composerSaveText: {
    color: '#1E092C',
    fontWeight: '800',
    fontSize: 13.5,
  },
  composerScroll: {
    padding: 18,
    gap: 14,
  },
  datePickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateStepBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1C0A2F',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.25)',
  },
  dateInput: {
    flex: 1,
    backgroundColor: '#1C0A2F',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: '#FFF6ED',
    fontSize: 14,
    textAlign: 'center',
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.22)',
  },
  todayChip: {
    backgroundColor: 'rgba(245, 210, 138, 0.16)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
  },
  todayChipText: {
    color: '#F5D28A',
    fontWeight: '700',
    fontSize: 12.5,
  },
  moodPickerRail: {
    gap: 8,
  },
  titleInput: {
    fontFamily: SERIF,
    fontSize: 23,
    fontWeight: '700',
    color: '#FFF8F0',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(245, 210, 138, 0.18)',
  },
  bodyInput: {
    fontFamily: SERIF,
    fontSize: 16.5,
    lineHeight: 26,
    color: '#F7EBF5',
    minHeight: 260,
    paddingTop: 6,
  },
  wordMeta: {
    fontSize: 12,
    color: '#A784A5',
  },
  nameBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 2, 16, 0.78)',
    justifyContent: 'center',
    padding: 24,
  },
  nameSheet: {
    backgroundColor: '#1A082E',
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.3)',
    gap: 12,
  },
  nameTitle: {
    fontFamily: SERIF,
    fontSize: 19,
    fontWeight: '700',
    color: '#FFF6ED',
  },
  nameDesc: {
    fontSize: 13,
    lineHeight: 19,
    color: '#C7A3C4',
  },
  nameInput: {
    backgroundColor: '#10031C',
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    color: '#FFFFFF',
    fontSize: 15,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.25)',
  },
  nameBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  nameCancelBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  nameCancelText: {
    color: '#D5B8D2',
    fontWeight: '600',
  },
  nameSaveBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#F5D28A',
  },
  nameSaveText: {
    color: '#1E092C',
    fontWeight: '800',
  },
});
