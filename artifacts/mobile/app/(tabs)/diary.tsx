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
import PillSegmentedTabs, { SECTION_TAB_PALETTES } from '@/components/ui/PillSegmentedTabs';
import { SkeletonList } from '@/components/ui/SkeletonLoader';
import TabScene, { useScreenFocused } from '@/components/TabScene';
import { useMusicPlayer } from '@/context/MusicPlayerContext';
import { usePrivateSpace } from '@/context/PrivateSpaceContext';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { DiaryEntryCard } from '@/components/diary/DiaryEntryCard';
import { DiaryReaderModal } from '@/components/diary/DiaryReaderModal';
import { DiarySketchModal } from '@/components/diary/DiarySketchModal';
import { DiaryStoryBookModal } from '@/components/diary/DiaryStoryBookModal';
import { CoupleAvatarSeal } from '@/components/privacy/CoupleAvatarSeal';
import { DiaryThemeModal } from '@/components/diary/DiaryThemeModal';
import { DiaryHabitsPanel } from '@/components/diary/DiaryHabitsPanel';
import { DiaryCalendarPanel } from '@/components/diary/DiaryCalendarPanel';
import { PaintCanvasRenderer, type PaintDocumentData } from '@/components/common/RealPaintStudio';
import { DataBackupModal } from '@/components/backup/DataBackupModal';
import { ensureAppSubdirectory } from '@/services/storage/safeFilePaths';
import {
  clearStudioRecoveryDraft,
  loadStudioRecoveryDraft,
  type StudioRecoveryDraft,
} from '@/services/gallery/galleryDrawingsStore';
import {
  deleteDiarySketch,
  loadDiarySketches,
  readSketchDocumentFromUri,
  type SavedDiarySketch,
} from '@/services/diary/diarySketchesStore';
import {
  loadCalendarEvents,
  saveCalendarEvents,
  type DiaryCalendarEvent,
} from '@/services/diary/diaryCalendarEvents';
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
  const [calendarEvents, setCalendarEvents] = useState<DiaryCalendarEvent[]>([]);
  const [savedSketches, setSavedSketches] = useState<SavedDiarySketch[]>([]);
  const [studioDraft, setStudioDraft] = useState<StudioRecoveryDraft | null>(null);
  const [activeSketchEdit, setActiveSketchEdit] = useState<{
    id?: string;
    title?: string;
    fileUri?: string;
    attachToComposer?: boolean;
    initialData?: PaintDocumentData | null;
  } | null>(null);
  const [reminder, setReminder] = useState<DiaryReminderSettings>(DEFAULT_DIARY_REMINDER);
  const [diaryViewMode, setDiaryViewMode] = useState<'entries' | 'calendar' | 'habits' | 'themes'>('entries');
  const [calMonthOffset, setCalMonthOffset] = useState(0);

  useEffect(() => {
    void loadDiaryThemePrefs().then(setThemePrefs);
    void loadDiaryHabits().then(setHabitsState);
    void loadDiaryReminder().then(setReminder);
    void loadCalendarEvents().then(setCalendarEvents);
    void loadDiarySketches().then(setSavedSketches);
    void loadStudioRecoveryDraft().then(setStudioDraft);
  }, []);

  const handleToggleReminder = useCallback(async () => {
    try {
      const next = await toggleDailyDiaryReminder(!reminder.enabled, 21, 0);
      setReminder(next);
    } catch (err) {
      Alert.alert('Reminder', err instanceof Error ? err.message : 'Could not update reminder.');
    }
  }, [reminder.enabled]);

  const todayYmd = formatIsoDateYmd();
  const habitStreak = useMemo(
    () => getHabitCompletionStreak(habitsState, todayYmd),
    [habitsState, todayYmd],
  );
  const handleChangeHabits = useCallback((next: DiaryHabitsState) => {
    setHabitsState(next);
    void saveDiaryHabits(next);
  }, []);
  const handleChangeCalendarEvents = useCallback((next: DiaryCalendarEvent[]) => {
    setCalendarEvents(next);
    void saveCalendarEvents(next);
  }, []);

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
  const [draftThemeId, setDraftThemeId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [draftPlace, setDraftPlace] = useState('');
  const [draftVoiceNotes, setDraftVoiceNotes] = useState<DiaryVoiceNoteMeta[]>([]);
  const [draftMedia, setDraftMedia] = useState<DiaryMediaAttachmentMeta[]>([]);
  const [draftSavedAtLabel, setDraftSavedAtLabel] = useState<string>('Encrypted draft active');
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

  const openNewComposer = useCallback(
    (explicitDate?: string) => {
      if (Platform.OS !== 'web') {
        void Haptics.selectionAsync().catch(() => undefined);
      }
      if (!explicitDate && diaryDraft && !diaryDraft.id && (diaryDraft.title.trim() || diaryDraft.body.trim())) {
        setEditingEntryId(null);
        setDraftDate(diaryDraft.entryDate);
        setDraftMood(diaryDraft.mood);
        setDraftVisibility('private');
        setDraftThemeId(null);
        setDraftTitle(diaryDraft.title);
        setDraftBody(diaryDraft.body);
        setDraftTags([]);
        setDraftPlace('');
        setDraftVoiceNotes([]);
        setDraftMedia([]);
      } else {
        setEditingEntryId(null);
        setDraftDate(explicitDate && /^\d{4}-\d{2}-\d{2}$/.test(explicitDate) ? explicitDate : formatIsoDateYmd());
        setDraftMood('warm');
        setDraftVisibility('private');
        setDraftThemeId(null);
        setDraftTitle('');
        setDraftBody('');
        setDraftTags([]);
        setDraftPlace('');
        setDraftVoiceNotes([]);
        setDraftMedia([]);
      }
      setDraftSavedAtLabel('Encrypted draft ready');
      setComposerOpen(true);
    },
    [diaryDraft],
  );

  const openEditComposer = useCallback(
    (entry: LocalDiaryEntry) => {
      setReaderEntryId(null);
      setEditingEntryId(entry.id);
      setDraftDate(entry.entryDate);
      setDraftMood(entry.mood);
      setDraftVisibility(entry.visibility ?? 'private');
      setDraftThemeId(themePrefs.perEntryThemeIds[entry.id] ?? null);
      setDraftTitle(entry.title);
      setDraftBody(entry.body);
      setDraftTags(entry.tags ?? []);
      setDraftPlace(entry.locationTag?.label ?? '');
      setDraftVoiceNotes(entry.voiceNotes ?? []);
      setDraftMedia(entry.mediaAttachments ?? []);
      setDraftSavedAtLabel('Editing saved page');
      setComposerOpen(true);
    },
    [themePrefs.perEntryThemeIds],
  );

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
      const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setDraftSavedAtLabel(`Draft auto-saved locally · ${nowLabel}`);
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
      const savedEntry = await saveDiaryEntry({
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
      if (savedEntry && draftThemeId) {
        const nextPrefs: DiaryThemePreferences = {
          ...themePrefs,
          perEntryThemeIds: {
            ...themePrefs.perEntryThemeIds,
            [savedEntry.id]: draftThemeId,
          },
        };
        handleSaveThemePrefs(nextPrefs);
      }
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
      setComposerOpen(false);
    } finally {
      setSavingEntry(false);
    }
  }, [
    draftBody,
    draftDate,
    draftMedia,
    draftMood,
    draftPlace,
    draftTags,
    draftThemeId,
    draftTitle,
    draftVisibility,
    draftVoiceNotes,
    editingEntryId,
    handleSaveThemePrefs,
    saveDiaryEntry,
    themePrefs,
  ]);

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
          <CoupleAvatarSeal size={36} accentHex={activeDiaryTheme.accentColor} animate={false} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.coverOverline, { color: activeDiaryTheme.accentColor }]}>
              ENCRYPTED JOURNAL · {diaryEntries.length} PAGES · {bookmarkedCount} SAVED
            </Text>
            <Text style={[styles.coverTitle, { color: inkPrimary }]}>Our Diary</Text>
          </View>
          <View style={styles.newTopActions}>
            <TouchableOpacity
              onPress={() => {
                setActiveSketchEdit({
                  initialData: studioDraft?.data ?? null,
                  title: studioDraft?.title || 'Diary Paint Studio',
                  id: studioDraft?.drawingId,
                  attachToComposer: false,
                });
                setSketchOpen(true);
              }}
              style={[styles.newIconBtn, { backgroundColor: glassBg, borderColor: glassBorder }]}
              accessibilityLabel="Open Diary Landscape Paint Studio"
            >
              <AppIcon name="feather" size={16} color="#FF5AA8" />
            </TouchableOpacity>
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
              onPress={() => openNewComposer()}
              style={styles.writeCta}
              accessibilityRole="button"
              accessibilityLabel="Write a new diary page"
            >
              <LinearGradient
                colors={['#FF5AA8', '#D62482']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.newWriteInner}
              >
                <Ionicons name="create-outline" size={16} color="#FFFFFF" />
                <Text style={[styles.writeCtaText, { color: '#FFFFFF' }]}>Write</Text>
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

        {/* Capsule 4-Mode Diary View Switcher (Reference Image 1 pink/magenta capsule style) */}
        <PillSegmentedTabs
          value={diaryViewMode}
          onChange={setDiaryViewMode}
          palette={isLightTheme ? SECTION_TAB_PALETTES.diaryLight : SECTION_TAB_PALETTES.diary}
          variant="stacked"
          height={58}
          accessibilityLabel="Diary views"
          items={[
            { id: 'entries', label: 'Entries', icon: 'book-open' },
            { id: 'calendar', label: 'Calendar', icon: 'calendar' },
            { id: 'habits', label: 'Habits', icon: 'check-circle' },
            { id: 'themes', label: 'Themes', icon: 'star' },
          ]}
        />

        {/* Unsaved Draft / Offline Banner */}
        {diaryDraft && !diaryDraft.id && (diaryDraft.title.trim() || diaryDraft.body.trim()) ? (
          <TouchableOpacity
            onPress={() => openNewComposer()}
            style={[
              styles.draftBanner,
              isLightTheme && {
                backgroundColor: 'rgba(245, 158, 11, 0.14)',
                borderColor: 'rgba(180, 83, 9, 0.35)',
              },
            ]}
          >
            <Ionicons name="document-text-outline" size={17} color={isLightTheme ? '#92400E' : '#F5D28A'} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.draftBannerTitle, isLightTheme && { color: '#78350F' }]}>Resume Saved Draft</Text>
              <Text numberOfLines={1} style={[styles.draftBannerSub, isLightTheme && { color: '#92400E' }]}>
                {diaryDraft.title.trim() || diaryDraft.body.trim()}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={isLightTheme ? '#92400E' : '#F5D28A'} />
          </TouchableOpacity>
        ) : null}

        {connectionState === 'offline' || pendingOrFailedCount > 0 ? (
          <TouchableOpacity
            onPress={() => void syncNow({ silent: false })}
            style={[
              styles.draftBanner,
              isLightTheme
                ? {
                    borderColor: 'rgba(180, 83, 9, 0.42)',
                    backgroundColor: 'rgba(245, 158, 11, 0.14)',
                  }
                : {
                    borderColor: 'rgba(253, 230, 138, 0.45)',
                    backgroundColor: 'rgba(253, 230, 138, 0.08)',
                  },
            ]}
          >
            <Ionicons name="cloud-upload-outline" size={17} color={isLightTheme ? '#92400E' : '#FDE68A'} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.draftBannerTitle, { color: isLightTheme ? '#78350F' : '#FDE68A' }]}>
                {pendingOrFailedCount > 0
                  ? `${pendingOrFailedCount} page${pendingOrFailedCount === 1 ? '' : 's'} waiting to sync · Tap to retry`
                  : 'Offline mode · Tap to reconnect & sync'}
              </Text>
              {firstDiarySyncError ? (
                <Text numberOfLines={2} style={[styles.draftBannerSub, { color: isLightTheme ? '#92400E' : '#FDE68A' }]}>
                  {firstDiarySyncError}
                </Text>
              ) : null}
            </View>
            <Ionicons name="refresh" size={16} color={isLightTheme ? '#92400E' : '#FDE68A'} />
          </TouchableOpacity>
        ) : null}

        {/* SUB-VIEW 1: INTERACTIVE CALENDAR */}
        {diaryViewMode === 'calendar' && (
          <DiaryCalendarPanel
            monthOffset={calMonthOffset}
            todayYmd={todayYmd}
            entries={diaryEntries}
            habitsState={habitsState}
            events={calendarEvents}
            accentColor={activeDiaryTheme.accentColor}
            inkPrimary={inkPrimary}
            inkMuted={inkMuted}
            glassBg={glassBg}
            glassBorder={glassBorder}
            onChangeMonthOffset={setCalMonthOffset}
            onResetToToday={() => setCalMonthOffset(0)}
            onChangeEvents={handleChangeCalendarEvents}
            onOpenEntry={handleOpenEntry}
            onCreateEntryForDate={(ymd) => openNewComposer(ymd)}
          />
        )}

        {/* SUB-VIEW 2: FULL HABITS & PERSONAL GOALS */}
        {diaryViewMode === 'habits' && (
          <DiaryHabitsPanel
            habitsState={habitsState}
            todayYmd={todayYmd}
            streak={habitStreak}
            reminder={reminder}
            accentColor={activeDiaryTheme.accentColor}
            inkPrimary={inkPrimary}
            inkMuted={inkMuted}
            glassBg={glassBg}
            glassBorder={glassBorder}
            onChangeHabits={handleChangeHabits}
            onToggleReminder={() => void handleToggleReminder()}
          />
        )}

        {/* Diary Paint Studio Hub inside Entries */}
        {diaryViewMode === 'entries' && (
          <View style={[styles.subPanel, { backgroundColor: glassBg, borderColor: glassBorder }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.subPanelTitle, { color: inkPrimary }]}>Diary Paint Studio</Text>
                <Text style={{ color: inkMuted, fontSize: 11.5 }}>
                  Full-screen landscape canvas · {savedSketches.length} saved sketch{savedSketches.length === 1 ? '' : 'es'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  setActiveSketchEdit({ attachToComposer: false, title: 'New Diary Artwork' });
                  setSketchOpen(true);
                }}
                style={styles.writeCta}
              >
                <LinearGradient
                  colors={['#FF5AA8', '#D62482']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 13, height: 34 }}
                >
                  <AppIcon name="feather" size={13} color="#FFFFFF" />
                  <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>Open Studio</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>

            {studioDraft && (
              <View
                style={[
                  styles.draftBanner,
                  isLightTheme && {
                    backgroundColor: 'rgba(245, 158, 11, 0.14)',
                    borderColor: 'rgba(180, 83, 9, 0.35)',
                  },
                ]}
              >
                <TouchableOpacity
                  onPress={() => {
                    setActiveSketchEdit({
                      id: studioDraft.drawingId,
                      title: studioDraft.title || 'Recovered Sketch',
                      initialData: studioDraft.data,
                      attachToComposer: false,
                    });
                    setSketchOpen(true);
                  }}
                  style={{ flex: 1 }}
                >
                  <Text style={[styles.draftBannerTitle, isLightTheme && { color: '#78350F' }]}>Recover Unsaved Canvas Draft</Text>
                  <Text style={[styles.draftBannerSub, isLightTheme && { color: '#92400E' }]}>Tap to continue drawing in Landscape Studio</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setStudioDraft(null);
                    void clearStudioRecoveryDraft();
                  }}
                  hitSlop={8}
                >
                  <Ionicons name="close" size={16} color={isLightTheme ? '#92400E' : '#FDE68A'} />
                </TouchableOpacity>
              </View>
            )}

            {savedSketches.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {savedSketches.map((sk) => (
                  <View
                    key={sk.id}
                    style={{
                      width: 146,
                      borderRadius: 14,
                      overflow: 'hidden',
                      borderWidth: 1,
                      borderColor: glassBorder,
                      backgroundColor: glassBg,
                    }}
                  >
                    <TouchableOpacity
                      onPress={() => {
                        setActiveSketchEdit({
                          id: sk.id,
                          title: sk.title,
                          fileUri: sk.fileUri,
                          initialData: sk.data,
                          attachToComposer: false,
                        });
                        setSketchOpen(true);
                      }}
                      activeOpacity={0.85}
                      style={{ width: 146, height: 86, overflow: 'hidden' }}
                    >
                      <PaintCanvasRenderer data={sk.data} patternIdSuffix={`diary-${sk.id}`} />
                    </TouchableOpacity>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        paddingHorizontal: 8,
                        paddingVertical: 6,
                      }}
                    >
                      <Text numberOfLines={1} style={{ color: inkPrimary, fontSize: 11, fontWeight: '700', flex: 1 }}>
                        {sk.title}
                      </Text>
                      <TouchableOpacity
                        onPress={() =>
                          Alert.alert('Delete Sketch?', `Remove "${sk.title}" from Paint Studio?`, [
                            { text: 'Cancel', style: 'cancel' },
                            {
                              text: 'Delete',
                              style: 'destructive',
                              onPress: () => void deleteDiarySketch(sk.id).then(setSavedSketches),
                            },
                          ])
                        }
                        hitSlop={8}
                      >
                        <Ionicons name="trash-outline" size={13} color="#FCA5A5" />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </ScrollView>
            )}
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
                const sampleSize = t.fontScale === 'large' ? 15 : t.fontScale === 'compact' ? 12 : 13.5;
                return (
                  <TouchableOpacity
                    key={t.id}
                    onPress={() => handleSaveThemePrefs({ ...themePrefs, globalThemeId: t.id })}
                    activeOpacity={0.86}
                    style={[
                      styles.themePreviewCard,
                      applied && { borderColor: '#FF5AA8', borderWidth: 2 },
                    ]}
                  >
                    <LinearGradient colors={t.backgroundColors} style={StyleSheet.absoluteFill} />
                    {t.paperStyle === 'lined' && (
                      <View
                        pointerEvents="none"
                        style={{
                          position: 'absolute',
                          left: 10,
                          right: 10,
                          top: 46,
                          height: 1,
                          backgroundColor: `${t.accentColor}33`,
                        }}
                      />
                    )}
                    {t.paperStyle === 'grid' && (
                      <View
                        pointerEvents="none"
                        style={{
                          position: 'absolute',
                          right: 10,
                          top: 10,
                          width: 14,
                          height: 14,
                          borderWidth: 1,
                          borderColor: `${t.accentColor}44`,
                        }}
                      />
                    )}
                    <Text style={{ color: t.accentColor, fontSize: 9, fontWeight: '900', letterSpacing: 0.6 }}>
                      {t.paperStyle.toUpperCase()} · {t.fontScale.toUpperCase()}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{ color: t.textColor, fontSize: sampleSize, fontWeight: '800', fontFamily: SERIF }}
                    >
                      {t.name}
                    </Text>
                    <Text style={{ color: applied ? '#FF5AA8' : t.accentColor, fontSize: 10.5, fontWeight: '800' }}>
                      {applied ? '● Active Theme' : 'Tap to apply'}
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
        data={diaryViewMode === 'entries' ? filteredEntries : []}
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
          diaryViewMode !== 'entries' ? undefined : !isLoaded ? (
            <SkeletonList
              count={4}
              itemHeight={116}
              light={activeDiaryTheme.category === 'light' || activeDiaryTheme.category === 'pastel'}
            />
          ) : (
            <View
              style={[
                styles.emptyBox,
                {
                  backgroundColor: activeDiaryTheme.cardSurface,
                  borderColor:
                    activeDiaryTheme.category === 'light' || activeDiaryTheme.category === 'pastel'
                      ? 'rgba(92, 64, 34, 0.20)'
                      : 'rgba(255, 90, 168, 0.24)',
                },
              ]}
            >
              <Ionicons name="book-outline" size={30} color={activeDiaryTheme.accentColor} />
              <Text style={[styles.emptyTitle, { color: activeDiaryTheme.textColor }]}>
                {search.trim() || selectedMonth || selectedMood || bookmarkedOnly
                  ? 'No Matching Journal Pages'
                  : 'Your First Page Awaits'}
              </Text>
              <Text
                style={[
                  styles.emptyBody,
                  {
                    color:
                      activeDiaryTheme.category === 'light' || activeDiaryTheme.category === 'pastel'
                        ? 'rgba(46,31,17,0.72)'
                        : '#D5B8D2',
                  },
                ]}
              >
                {search.trim() || selectedMonth || selectedMood || bookmarkedOnly
                  ? 'Try clearing a chapter, mood, or bookmark filter.'
                  : 'Write a shared memory, reflection, or quiet note for both of you to keep forever.'}
              </Text>
              {!search.trim() && !bookmarkedOnly ? (
                <TouchableOpacity onPress={() => openNewComposer()} style={styles.writeCta}>
                  <LinearGradient
                    colors={['#FF5AA8', '#D62482']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={{ paddingHorizontal: 20, paddingVertical: 11 }}
                  >
                    <Text style={[styles.emptyWriteText, { color: '#FFFFFF' }]}>Write First Page</Text>
                  </LinearGradient>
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
              theme={resolveDiaryTheme(themePrefs, item.id)}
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
          void loadCalendarEvents().then(setCalendarEvents);
          void loadDiarySketches().then(setSavedSketches);
        }}
      />

      {/* Compose / Edit Page Modal — Redesigned Luxury Diary Paper & Editable Theme Experience */}
      <Modal
        visible={composerOpen}
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setComposerOpen(false)}
      >
        {(() => {
          const availableComposerThemes = getAllDiaryThemes(themePrefs);
          const composerTheme =
            availableComposerThemes.find((t) => t.id === draftThemeId) ?? activeDiaryTheme;
          const compIsLight =
            composerTheme.category === 'light' || composerTheme.category === 'pastel';
          const compInk = compIsLight ? composerTheme.textColor : '#FFF7ED';
          const compMuted = compIsLight ? 'rgba(46,31,17,0.66)' : '#D5B8D2';
          const compSurface = compIsLight ? 'rgba(92,64,34,0.08)' : 'rgba(255,255,255,0.07)';
          const compBorder = compIsLight ? 'rgba(92,64,34,0.22)' : 'rgba(245,210,138,0.22)';
          const bodyFontSz =
            composerTheme.fontScale === 'large'
              ? 18
              : composerTheme.fontScale === 'compact'
                ? 15
                : 16.5;

          return (
            <LinearGradient colors={composerTheme.backgroundColors} style={{ flex: 1 }}>
              <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={{ flex: 1, paddingTop: Math.max(insets.top, 12) + 6 }}
              >
                <View style={[styles.composerTop, { borderBottomColor: compBorder }]}>
                  <TouchableOpacity onPress={() => setComposerOpen(false)} style={styles.composerCancel}>
                    <Text style={[styles.composerCancelText, { color: compMuted }]}>Cancel</Text>
                  </TouchableOpacity>
                  <View style={{ alignItems: 'center' }}>
                    <Text style={[styles.composerHeading, { color: compInk }]}>
                      {editingEntryId ? 'Edit Journal Page' : 'New Journal Page'}
                    </Text>
                    <Text style={{ color: composerTheme.accentColor, fontSize: 10.5, fontWeight: '700' }}>
                      {composerTheme.name} · {draftVisibility === 'private' ? 'Private' : 'Shared'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    disabled={savingEntry}
                    onPress={() => void handleSaveEntry()}
                    style={styles.writeCta}
                  >
                    <LinearGradient
                      colors={['#FF5AA8', '#D62482']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={{ paddingHorizontal: 15, paddingVertical: 8 }}
                    >
                      <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13 }}>
                        {savingEntry ? 'Saving…' : 'Save Page'}
                      </Text>
                    </LinearGradient>
                  </TouchableOpacity>
                </View>

                <ScrollView
                  contentContainerStyle={[
                    styles.composerScroll,
                    { paddingBottom: Math.max(insets.bottom, 22) + 34 },
                  ]}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  {/* Date & Visibility Row */}
                  <View style={[styles.subPanel, { backgroundColor: compSurface, borderColor: compBorder }]}>
                    <View style={styles.datePickerRow}>
                      <TouchableOpacity
                        onPress={() => {
                          const d = shiftIsoDate(draftDate, -1);
                          setDraftDate(d);
                          persistComposerDraft({ date: d });
                        }}
                        style={[styles.dateStepBtn, { backgroundColor: compSurface, borderColor: compBorder }]}
                      >
                        <Ionicons name="chevron-back" size={16} color={composerTheme.accentColor} />
                      </TouchableOpacity>
                      <TextInput
                        value={draftDate}
                        onChangeText={(d) => {
                          setDraftDate(d);
                          persistComposerDraft({ date: d });
                        }}
                        placeholder="YYYY-MM-DD"
                        placeholderTextColor={compMuted}
                        style={[styles.dateInput, { backgroundColor: compSurface, borderColor: compBorder, color: compInk }]}
                        maxLength={10}
                      />
                      <TouchableOpacity
                        onPress={() => {
                          const d = shiftIsoDate(draftDate, 1);
                          setDraftDate(d);
                          persistComposerDraft({ date: d });
                        }}
                        style={[styles.dateStepBtn, { backgroundColor: compSurface, borderColor: compBorder }]}
                      >
                        <Ionicons name="chevron-forward" size={16} color={composerTheme.accentColor} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => {
                          const today = formatIsoDateYmd();
                          setDraftDate(today);
                          persistComposerDraft({ date: today });
                        }}
                        style={[styles.todayChip, { backgroundColor: `${composerTheme.accentColor}22` }]}
                      >
                        <Text style={[styles.todayChipText, { color: composerTheme.accentColor }]}>Today</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <TouchableOpacity
                        onPress={() => setDraftVisibility('private')}
                        style={[
                          styles.chip,
                          { flex: 1, justifyContent: 'center', backgroundColor: compSurface, borderColor: compBorder },
                          draftVisibility === 'private' && { borderColor: composerTheme.accentColor, backgroundColor: `${composerTheme.accentColor}28` },
                        ]}
                      >
                        <Ionicons name="lock-closed-outline" size={13} color={composerTheme.accentColor} />
                        <Text style={[styles.chipText, { color: compInk }]}>Private (Only You)</Text>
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
                          } else {
                            setDraftVisibility('private');
                          }
                        }}
                        style={[
                          styles.chip,
                          { flex: 1, justifyContent: 'center', backgroundColor: compSurface, borderColor: compBorder },
                          draftVisibility === 'shared' && { borderColor: '#FF5AA8', backgroundColor: 'rgba(255,90,168,0.22)' },
                        ]}
                      >
                        <Ionicons name="people-outline" size={13} color={draftVisibility === 'shared' ? '#FF5AA8' : composerTheme.accentColor} />
                        <Text style={[styles.chipText, { color: compInk }]}>Shared Together</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Live Page Theme Picker */}
                  <View style={{ gap: 6 }}>
                    <Text style={{ color: composerTheme.accentColor, fontSize: 10.5, fontWeight: '900', letterSpacing: 1 }}>
                      PAGE PAPER THEME
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                      {availableComposerThemes.map((tm) => {
                        const selected = composerTheme.id === tm.id;
                        return (
                          <TouchableOpacity
                            key={`cmp-thm-${tm.id}`}
                            onPress={() => setDraftThemeId(tm.id)}
                            style={{
                              paddingHorizontal: 12,
                              paddingVertical: 8,
                              borderRadius: 12,
                              borderWidth: selected ? 2 : 1,
                              borderColor: selected ? '#FF5AA8' : 'rgba(255,255,255,0.18)',
                              backgroundColor: tm.backgroundColors[0],
                            }}
                          >
                            <Text style={{ color: tm.textColor, fontSize: 11.5, fontWeight: '800' }}>{tm.name}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>

                  {/* Mood + Templates Row (Wrapped cleanly without cramped overflow) */}
                  <View style={{ gap: 6 }}>
                    <Text style={{ color: composerTheme.accentColor, fontSize: 10.5, fontWeight: '900', letterSpacing: 1 }}>
                      MOOD &amp; STATIONERY
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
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
                              { backgroundColor: compSurface, borderColor: compBorder },
                              selected && { borderColor: m.color, backgroundColor: `${m.color}28` },
                            ]}
                          >
                            <View style={[styles.chipDot, { backgroundColor: m.color }]} />
                            <Text style={[styles.chipText, { color: selected ? m.color : compInk }]}>{m.label}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  {!editingEntryId && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moodPickerRail}>
                      {BLANK_TEMPLATES.map((tpl) => (
                        <TouchableOpacity
                          key={tpl.id}
                          onPress={() => {
                            const updated = !draftBody.trim() ? tpl.body : `${draftBody}\n${tpl.body}`;
                            setDraftBody(updated);
                            persistComposerDraft({ body: updated });
                          }}
                          style={[styles.chip, { backgroundColor: compSurface, borderColor: compBorder }]}
                        >
                          <Text style={[styles.chipText, { color: compInk }]}>Template: {tpl.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  )}

                  {/* Styled Stationery Paper Surface */}
                  <View
                    style={{
                      borderRadius: 20,
                      padding: 14,
                      backgroundColor: composerTheme.cardSurface,
                      borderWidth: 1,
                      borderColor: compBorder,
                      gap: 10,
                    }}
                  >
                    <TextInput
                      value={draftTitle}
                      onChangeText={(t) => {
                        setDraftTitle(t);
                        persistComposerDraft({ title: t });
                      }}
                      placeholder="Give this memory a title…"
                      placeholderTextColor={compMuted}
                      style={[styles.titleInput, { color: compInk, borderBottomColor: compBorder }]}
                      maxLength={140}
                    />

                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {[
                        { lbl: 'Bold', ins: '**bold**' },
                        { lbl: 'Italic', ins: '_italic_' },
                        { lbl: 'Checklist', ins: '\n- [ ] ' },
                        { lbl: 'Divider', ins: '\n---\n' },
                      ].map((tool) => (
                        <TouchableOpacity
                          key={tool.lbl}
                          onPress={() => {
                            const next = `${draftBody}${draftBody ? ' ' : ''}${tool.ins}`;
                            setDraftBody(next);
                            persistComposerDraft({ body: next });
                          }}
                          style={[styles.chip, { backgroundColor: compSurface, borderColor: compBorder, paddingVertical: 5 }]}
                        >
                          <Text style={[styles.chipText, { color: composerTheme.accentColor, fontSize: 11.5 }]}>{tool.lbl}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    <TextInput
                      value={draftBody}
                      onChangeText={(b) => {
                        setDraftBody(b);
                        persistComposerDraft({ body: b });
                      }}
                      placeholder="Write what only the two of you should keep…"
                      placeholderTextColor={compMuted}
                      multiline
                      textAlignVertical="top"
                      style={[styles.bodyInput, { color: compInk, fontSize: bodyFontSz }]}
                    />
                  </View>

                  {/* Tags & Place */}
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <TextInput
                      value={tagInput}
                      onChangeText={setTagInput}
                      placeholder="Add #tag (press +)"
                      placeholderTextColor={compMuted}
                      style={[styles.dateInput, { flex: 1, textAlign: 'left', backgroundColor: compSurface, borderColor: compBorder, color: compInk }]}
                    />
                    <TouchableOpacity
                      onPress={() => {
                        const cleaned = tagInput.trim().replace(/^#+/, '').toLowerCase();
                        if (cleaned && !draftTags.includes(cleaned)) {
                          setDraftTags((p) => [...p, cleaned].slice(0, 8));
                        }
                        setTagInput('');
                      }}
                      style={[styles.todayChip, { backgroundColor: `${composerTheme.accentColor}26` }]}
                    >
                      <Text style={[styles.todayChipText, { color: composerTheme.accentColor }]}>+ Tag</Text>
                    </TouchableOpacity>
                  </View>
                  {draftTags.length > 0 ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {draftTags.map((tg) => (
                        <TouchableOpacity
                          key={tg}
                          onPress={() => setDraftTags((p) => p.filter((t) => t !== tg))}
                          style={[styles.chip, { backgroundColor: compSurface, borderColor: compBorder }]}
                        >
                          <Text style={[styles.chipText, { color: compInk }]}>#{tg} ×</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : null}

                  <TextInput
                    value={draftPlace}
                    onChangeText={setDraftPlace}
                    placeholder="Optional place tag (e.g. Home Terrace, Pune)"
                    placeholderTextColor={compMuted}
                    style={[styles.dateInput, { textAlign: 'left', backgroundColor: compSurface, borderColor: compBorder, color: compInk }]}
                    maxLength={64}
                  />

                  {/* Voice Note, Photo, Video, Paint Studio Sketch & Dictation Controls */}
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
                      style={[
                        styles.chip,
                        { backgroundColor: compSurface, borderColor: compBorder },
                        (recState.isRecording || voicePaused) && styles.chipGoldActive,
                      ]}
                    >
                      <Ionicons
                        name="mic-outline"
                        size={14}
                        color={recState.isRecording || voicePaused ? '#1F092D' : composerTheme.accentColor}
                      />
                      <Text style={[styles.chipText, { color: recState.isRecording || voicePaused ? '#1F092D' : compInk }]}>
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
                        style={[styles.chip, { backgroundColor: compSurface, borderColor: compBorder }]}
                      >
                        <Ionicons name={voicePaused ? 'play-outline' : 'pause-outline'} size={14} color={composerTheme.accentColor} />
                        <Text style={[styles.chipText, { color: compInk }]}>{voicePaused ? 'Resume' : 'Pause'}</Text>
                      </TouchableOpacity>
                    ) : null}

                    <TouchableOpacity
                      onPress={() => {
                        void runWithExternalActivity('picker', async () => {
                          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
                          if (!perm.granted) return;
                          const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
                          if (res.canceled || !res.assets?.[0]?.uri) return;
                          const dir = await ensureAppSubdirectory('diary-media', 'document');
                          const dest = `${dir}photo-${Date.now()}.jpg`;
                          await FileSystem.copyAsync({ from: res.assets[0].uri, to: dest });
                          setDraftMedia((p) => [...p, { id: `dma-${Date.now()}`, kind: 'photo', localUri: dest }]);
                        });
                      }}
                      style={[styles.chip, { backgroundColor: compSurface, borderColor: compBorder }]}
                    >
                      <Ionicons name="image-outline" size={14} color={composerTheme.accentColor} />
                      <Text style={[styles.chipText, { color: compInk }]}>Photo ({draftMedia.filter((m) => m.kind === 'photo').length})</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        void runWithExternalActivity('picker', async () => {
                          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
                          if (!perm.granted) return;
                          const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 0.7 });
                          if (res.canceled || !res.assets?.[0]?.uri) return;
                          const dir = await ensureAppSubdirectory('diary-media', 'document');
                          const dest = `${dir}video-${Date.now()}.mp4`;
                          await FileSystem.copyAsync({ from: res.assets[0].uri, to: dest });
                          setDraftMedia((p) => [...p, { id: `dmv-${Date.now()}`, kind: 'video', localUri: dest }]);
                        });
                      }}
                      style={[styles.chip, { backgroundColor: compSurface, borderColor: compBorder }]}
                    >
                      <Ionicons name="videocam-outline" size={14} color={composerTheme.accentColor} />
                      <Text style={[styles.chipText, { color: compInk }]}>Video ({draftMedia.filter((m) => m.kind === 'video').length})</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        setActiveSketchEdit({
                          attachToComposer: true,
                          title: draftTitle.trim() ? `Sketch · ${draftTitle.trim()}` : 'Page Sketch',
                        });
                        setSketchOpen(true);
                      }}
                      style={[styles.chip, { backgroundColor: 'rgba(255,90,168,0.18)', borderColor: '#FF5AA8' }]}
                    >
                      <AppIcon name="feather" size={14} color="#FF5AA8" />
                      <Text style={[styles.chipText, { color: compInk }]}>
                        Sketch Studio ({draftMedia.filter((m) => m.kind === 'handwriting').length})
                      </Text>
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
                      style={[
                        styles.chip,
                        { backgroundColor: compSurface, borderColor: compBorder },
                        dictating && styles.chipGoldActive,
                      ]}
                    >
                      <Ionicons name={dictating ? 'radio' : 'mic'} size={14} color={dictating ? '#1F092D' : composerTheme.accentColor} />
                      <Text style={[styles.chipText, { color: dictating ? '#1F092D' : compInk }]}>
                        {dictating ? 'Listening…' : 'Dictate'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {/* Interactive Attached Sketches Shelf (tap to reopen & edit in Landscape Paint Studio!) */}
                  {draftMedia.some((m) => m.kind === 'handwriting') && (
                    <View style={{ gap: 6 }}>
                      <Text style={{ color: '#FF5AA8', fontSize: 11, fontWeight: '800' }}>
                        ATTACHED SKETCHES (TAP TO REOPEN IN LANDSCAPE STUDIO)
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {draftMedia
                          .filter((m) => m.kind === 'handwriting')
                          .map((skMedia, sIdx) => (
                            <View key={skMedia.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                              <TouchableOpacity
                                onPress={() => {
                                  if (!skMedia.localUri) return;
                                  void readSketchDocumentFromUri(skMedia.localUri).then((loadedDoc) => {
                                    setActiveSketchEdit({
                                      fileUri: skMedia.localUri ?? undefined,
                                      title: `Page Sketch ${sIdx + 1}`,
                                      initialData: loadedDoc,
                                      attachToComposer: true,
                                    });
                                    setSketchOpen(true);
                                  });
                                }}
                                style={[styles.chip, { backgroundColor: compSurface, borderColor: '#FF5AA8' }]}
                              >
                                <AppIcon name="feather" size={13} color="#FF5AA8" />
                                <Text style={[styles.chipText, { color: compInk }]}>Edit Sketch #{sIdx + 1}</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                onPress={() => setDraftMedia((p) => p.filter((x) => x.id !== skMedia.id))}
                                hitSlop={6}
                              >
                                <Ionicons name="close-circle" size={17} color="#FCA5A5" />
                              </TouchableOpacity>
                            </View>
                          ))}
                      </View>
                    </View>
                  )}

                  {/* Safe Padded Status Footer (never behind Android gesture bar) */}
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingTop: 6,
                      paddingBottom: 8,
                    }}
                  >
                    <Text style={[styles.wordMeta, { color: compMuted }]}>
                      {draftBody.trim() ? `${estimateReadingMinutes(draftBody)} min read · ` : ''}
                      {draftSavedAtLabel}
                    </Text>
                  </View>
                </ScrollView>
              </KeyboardAvoidingView>
            </LinearGradient>
          );
        })()}
      </Modal>

      <DiarySketchModal
        visible={sketchOpen}
        sketchId={activeSketchEdit?.id}
        sketchTitle={activeSketchEdit?.title}
        existingFileUri={activeSketchEdit?.fileUri}
        linkedEntryId={editingEntryId ?? undefined}
        initialData={activeSketchEdit?.initialData}
        onClose={() => {
          setSketchOpen(false);
          setActiveSketchEdit(null);
          void loadDiarySketches().then(setSavedSketches);
          void loadStudioRecoveryDraft().then(setStudioDraft);
        }}
        onSaveSketch={(uri) => {
          if (activeSketchEdit?.attachToComposer) {
            setDraftMedia((p) => {
              const alreadyAttached = p.some((m) => m.kind === 'handwriting' && m.localUri === uri);
              if (alreadyAttached) return p;
              return [...p, { id: `dsk-${Date.now()}`, kind: 'handwriting', localUri: uri }];
            });
          }
          void loadDiarySketches().then(setSavedSketches);
        }}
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
