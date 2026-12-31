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
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import { usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import { useExpansionFeatures } from '@/hooks/useExpansionFeatures';
import {
  CALENDAR_CATEGORY_META,
  computeEventCountdownDays,
  getCalendarMonthMeta,
  getNextOccurrenceYmd,
  isEventActiveOnDate,
  isValidYmd,
  type CalendarRepeatRule,
  type DiaryCalendarCategory,
  type DiaryCalendarEvent,
} from '@/services/diary/diaryCalendarModel';
import PillSegmentedTabs from '@/components/ui/PillSegmentedTabs';
import { getSanctuaryPillPalette, useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { triggerGentleHaptic } from '@/utils/haptics';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const REPEAT_RULES: ReadonlyArray<{ id: CalendarRepeatRule; label: string }> = [
  { id: 'none', label: 'One-Time' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'yearly', label: 'Yearly' },
];

function formatTodayUtcYmd(): string {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

function SpecialCalendarContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);
  const { galleryItems } = usePrivateContent();
  const {
    loaded,
    calendarEvents,
    upsertSpecialCalendarEvent,
    deleteSpecialCalendarEvent,
  } = useExpansionFeatures();

  const todayYmd = formatTodayUtcYmd();
  const [monthOffset, setMonthOffset] = useState(0);
  const [selectedYmd, setSelectedYmd] = useState(todayYmd);
  const [viewMode, setViewMode] = useState<'upcoming' | 'calendar'>('upcoming');
  const [modalOpen, setModalOpen] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [dateInput, setDateInput] = useState(todayYmd);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [timeLabel, setTimeLabel] = useState('');
  const [category, setCategory] = useState<DiaryCalendarCategory>('anniversary');
  const [repeatRule, setRepeatRule] = useState<CalendarRepeatRule>('yearly');
  const [linkedPhotoId, setLinkedPhotoId] = useState<number | null>(null);
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const monthMeta = useMemo(() => getCalendarMonthMeta(monthOffset), [monthOffset]);

  const upcomingCountdowns = useMemo(() => {
    return calendarEvents
      .map((ev) => ({
        event: ev,
        nextYmd: getNextOccurrenceYmd(ev, todayYmd),
        daysLeft: computeEventCountdownDays(ev, todayYmd),
      }))
      .filter((x): x is { event: DiaryCalendarEvent; nextYmd: string; daysLeft: number } => x.daysLeft !== null && Boolean(x.nextYmd))
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [calendarEvents, todayYmd]);

  const selectedDateEvents = useMemo(
    () => calendarEvents.filter((ev) => isEventActiveOnDate(ev, selectedYmd)),
    [calendarEvents, selectedYmd],
  );

  const openEditor = (existing?: DiaryCalendarEvent, ymdOverride?: string) => {
    if (existing) {
      setEditingId(existing.id);
      setDateInput(existing.dateYmd);
      setTitle(existing.title);
      setDescription(existing.description ?? '');
      setTimeLabel(existing.timeLabel ?? '');
      setCategory(existing.category);
      setRepeatRule(existing.repeatRule ?? 'none');
      setLinkedPhotoId(existing.linkedPhotoId ?? null);
      setReminderEnabled(Boolean(existing.reminderEnabled));
    } else {
      setEditingId(null);
      setDateInput(ymdOverride ?? selectedYmd);
      setTitle('');
      setDescription('');
      setTimeLabel('09:00');
      setCategory('anniversary');
      setRepeatRule('yearly');
      setLinkedPhotoId(null);
      setReminderEnabled(true);
    }
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!title.trim()) {
      Alert.alert('Title Needed', 'Name this special date or milestone.');
      return;
    }
    if (!isValidYmd(dateInput.trim())) {
      Alert.alert('Invalid Date', 'Enter date in YYYY-MM-DD format.');
      return;
    }
    setSaving(true);
    try {
      const synced = await upsertSpecialCalendarEvent({
        id: editingId ?? undefined,
        dateYmd: dateInput.trim(),
        title: title.trim(),
        description: description.trim() || undefined,
        timeLabel: timeLabel.trim() || undefined,
        category,
        repeatRule,
        linkedPhotoId,
        reminderEnabled,
      });
      triggerGentleHaptic('success');
      setSelectedYmd(dateInput.trim());
      setModalOpen(false);
      setToast(synced ? 'Saved & synced across both phones ✓' : 'Saved offline ✓');
      setTimeout(() => setToast(null), 2600);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (ev: DiaryCalendarEvent) => {
    Alert.alert('Delete Special Date?', ev.title, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void deleteSpecialCalendarEvent(ev.id) },
    ]);
  };

  const bg: readonly [string, string, string] = theme.isLight
    ? [theme.backdropColors[0], theme.backdropColors[1], theme.backdropColors[2]]
    : ['#150526', '#290A3F', '#090212'];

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
            <Text style={[styles.eyebrow, { color: theme.goldAccent }]}>COUNTDOWNS &amp; MILESTONE DATES</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Special Moments Calendar</Text>
          </View>
          <TouchableOpacity
            onPress={() => openEditor(undefined, selectedYmd)}
            style={[styles.addBtn, { backgroundColor: theme.accentGradient[0] }]}
          >
            <Ionicons name="add" size={18} color={theme.textOnAccent} />
            <Text style={{ color: theme.textOnAccent, fontSize: 12.5, fontWeight: '900' }}>Event</Text>
          </TouchableOpacity>
        </View>

        <PillSegmentedTabs
          value={viewMode}
          onChange={setViewMode}
          palette={pillPalette}
          height={40}
          accessibilityLabel="Calendar view toggle"
          items={[
            { id: 'upcoming', label: 'Countdowns', count: upcomingCountdowns.length },
            { id: 'calendar', label: 'Month Grid' },
          ]}
        />

        {toast ? (
          <View style={[styles.toast, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}>
            <Text style={{ color: theme.accentChipText, fontSize: 12, fontWeight: '800' }}>{toast}</Text>
          </View>
        ) : null}

        {viewMode === 'upcoming' ? (
          !loaded ? (
            <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
              <Text style={{ color: theme.textSecondary }}>Loading shared countdowns…</Text>
            </View>
          ) : upcomingCountdowns.length === 0 ? (
            <View style={[styles.emptyBox, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
              <Ionicons name="calendar-outline" size={30} color={theme.goldAccent} />
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>No Special Moments Added</Text>
              <Text style={{ color: theme.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 19 }}>
                Add birthdays, anniversaries, firsts, or recurring date nights with automatic countdowns and E2EE sync.
              </Text>
              <TouchableOpacity
                onPress={() => openEditor()}
                style={[styles.ctaBtn, { backgroundColor: theme.accentGradient[0] }]}
              >
                <Text style={{ color: theme.textOnAccent, fontWeight: '800' }}>Add First Date</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {upcomingCountdowns.map(({ event, nextYmd, daysLeft }) => {
                const meta = CALENDAR_CATEGORY_META[event.category];
                const memPhoto = event.linkedPhotoId ? galleryItems.find((g) => g.id === event.linkedPhotoId) : null;
                return (
                  <View key={event.id} style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderStrong }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                        <Ionicons name={meta.icon as never} size={18} color={event.accentColor} />
                        <Text style={[styles.cardTitle, { color: theme.textPrimary, flex: 1 }]} numberOfLines={1}>
                          {event.title}
                        </Text>
                      </View>
                      <View style={[styles.countdownPill, { backgroundColor: daysLeft === 0 ? '#34D39926' : theme.accentSoftBg }]}>
                        <Text style={{ color: daysLeft === 0 ? '#34D399' : theme.accentChipText, fontSize: 11.5, fontWeight: '900' }}>
                          {daysLeft === 0 ? 'TODAY' : daysLeft === 1 ? 'Tomorrow' : `In ${daysLeft}d`}
                        </Text>
                      </View>
                    </View>
                    <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                      Next: {nextYmd}
                      {event.timeLabel ? ` · ${event.timeLabel}` : ''}
                      {event.repeatRule && event.repeatRule !== 'none' ? ` · Repeats ${event.repeatRule}` : ''}
                    </Text>
                    {event.description ? (
                      <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{event.description}</Text>
                    ) : null}
                    {memPhoto ? (
                      <PrivateVaultImage assetId={memPhoto.assetId} style={{ width: '100%', height: 130, borderRadius: 12 }} />
                    ) : null}
                    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 14 }}>
                      <TouchableOpacity onPress={() => openEditor(event)}>
                        <Text style={{ color: theme.accentChipText, fontSize: 12.5, fontWeight: '800' }}>Edit</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => handleDelete(event)}>
                        <Text style={{ color: theme.dangerText, fontSize: 12.5, fontWeight: '700' }}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>
          )
        ) : (
          <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderStrong }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <TouchableOpacity onPress={() => setMonthOffset((o) => o - 1)} style={styles.arrowBtn}>
                <Ionicons name="chevron-back" size={18} color={theme.accentPrimary} />
              </TouchableOpacity>
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>{monthMeta.label}</Text>
              <TouchableOpacity onPress={() => setMonthOffset((o) => o + 1)} style={styles.arrowBtn}>
                <Ionicons name="chevron-forward" size={18} color={theme.accentPrimary} />
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {WEEKDAYS.map((w) => (
                <Text key={w} style={[styles.wdCell, { color: theme.textMuted }]}>{w}</Text>
              ))}
              {Array.from({ length: monthMeta.startWeekday }).map((_, i) => (
                <View key={`sp-${i}`} style={styles.dayCell} />
              ))}
              {Array.from({ length: monthMeta.daysInMonth }).map((_, idx) => {
                const day = idx + 1;
                const ymd = `${monthMeta.ym}-${String(day).padStart(2, '0')}`;
                const hasEv = calendarEvents.some((ev) => isEventActiveOnDate(ev, ymd));
                const isSel = ymd === selectedYmd;
                return (
                  <TouchableOpacity
                    key={ymd}
                    onPress={() => setSelectedYmd(ymd)}
                    style={styles.dayCell}
                  >
                    <View
                      style={[
                        styles.dayBubble,
                        isSel && { backgroundColor: theme.accentPrimary },
                        ymd === todayYmd && !isSel && { borderWidth: 1, borderColor: theme.goldAccent },
                      ]}
                    >
                      <Text style={{ color: isSel ? '#FFFFFF' : theme.textPrimary, fontSize: 12.5, fontWeight: hasEv || isSel ? '800' : '500' }}>
                        {day}
                      </Text>
                    </View>
                    {hasEv ? <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#FACC15', marginTop: 2 }} /> : null}
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={[styles.cardTitle, { color: theme.goldAccent, fontSize: 14, marginTop: 4 }]}>
              {selectedYmd} · {selectedDateEvents.length} moment(s)
            </Text>
            {selectedDateEvents.map((ev) => (
              <TouchableOpacity
                key={ev.id}
                onPress={() => openEditor(ev)}
                style={[styles.subRow, { backgroundColor: theme.surfaceInput }]}
              >
                <Text style={{ color: theme.textPrimary, fontWeight: '700', flex: 1 }}>{ev.title}</Text>
                <Text style={{ color: theme.textMuted, fontSize: 11 }}>{ev.repeatRule || 'once'}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.backdrop, { backgroundColor: theme.surfaceModalBackdrop }]}>
          <View style={[styles.sheet, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <ScrollView contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
              <Text style={[styles.title, { color: theme.textPrimary, fontSize: 19 }]}>
                {editingId ? 'Edit Special Moment' : 'New Special Moment'}
              </Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Event title (e.g. Our Anniversary)"
                placeholderTextColor={theme.placeholderText}
                style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  value={dateInput}
                  onChangeText={setDateInput}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={theme.placeholderText}
                  maxLength={10}
                  style={[styles.input, { flex: 1.4, backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                />
                <TextInput
                  value={timeLabel}
                  onChangeText={setTimeLabel}
                  placeholder="HH:MM"
                  placeholderTextColor={theme.placeholderText}
                  maxLength={5}
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {(Object.keys(CALENDAR_CATEGORY_META) as DiaryCalendarCategory[]).map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    onPress={() => setCategory(cat)}
                    style={[
                      styles.chip,
                      { backgroundColor: category === cat ? theme.accentSoftBg : theme.surfaceInput, borderColor: category === cat ? theme.accentPrimary : theme.borderSubtle },
                    ]}
                  >
                    <Text style={{ color: category === cat ? theme.accentChipText : theme.textPrimary, fontSize: 11.5, fontWeight: '800' }}>
                      {CALENDAR_CATEGORY_META[cat].label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                {REPEAT_RULES.map((r) => (
                  <TouchableOpacity
                    key={r.id}
                    onPress={() => setRepeatRule(r.id)}
                    style={[
                      styles.chip,
                      { backgroundColor: repeatRule === r.id ? theme.accentSoftBg : theme.surfaceInput, borderColor: repeatRule === r.id ? theme.accentPrimary : theme.borderSubtle },
                    ]}
                  >
                    <Text style={{ color: repeatRule === r.id ? theme.accentChipText : theme.textPrimary, fontSize: 11.5, fontWeight: '800' }}>
                      {r.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity
                onPress={() => setReminderEnabled((v) => !v)}
                style={[styles.chip, { backgroundColor: reminderEnabled ? theme.accentSoftBg : theme.surfaceInput, borderColor: reminderEnabled ? theme.accentPrimary : theme.borderSubtle, alignSelf: 'flex-start' }]}
              >
                <Ionicons name={reminderEnabled ? 'notifications' : 'notifications-off-outline'} size={14} color={theme.accentPrimary} />
                <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '700' }}>
                  {reminderEnabled ? 'Local Notification Reminder On' : 'Reminder Off'}
                </Text>
              </TouchableOpacity>
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="Notes or details…"
                placeholderTextColor={theme.placeholderText}
                multiline
                style={[styles.input, { height: 74, paddingTop: 10, backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity onPress={() => setModalOpen(false)} style={[styles.ctaBtn, { flex: 1, backgroundColor: theme.surfaceInput }]}>
                  <Text style={{ color: theme.textSecondary, fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity disabled={saving} onPress={() => void handleSave()} style={[styles.ctaBtn, { flex: 1.5, backgroundColor: theme.accentGradient[0] }]}>
                  <Text style={{ color: theme.textOnAccent, fontWeight: '900' }}>{saving ? 'Saving…' : 'Save & Sync'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </LinearGradient>
  );
}

export default function SpecialCalendarScreen() {
  return (
    <PrivateContentGate sectionLabel="Special Moments Calendar">
      <SpecialCalendarContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 22, fontWeight: '900', fontFamily: SERIF },
  addBtn: { height: 38, paddingHorizontal: 13, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 4 },
  toast: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  card: { padding: 15, borderRadius: 18, borderWidth: 1, gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '800', fontFamily: SERIF },
  countdownPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  emptyBox: { padding: 24, borderRadius: 20, borderWidth: 1, alignItems: 'center', gap: 10 },
  ctaBtn: { height: 42, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  arrowBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  wdCell: { width: '14.28%', textAlign: 'center', fontSize: 11, fontWeight: '800', paddingBottom: 6 },
  dayCell: { width: '14.28%', alignItems: 'center', paddingVertical: 5 },
  dayBubble: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  subRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 10, borderRadius: 10 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, borderTopWidth: 1.5, maxHeight: '88%' },
  input: { height: 42, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, fontSize: 13.5 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 32, borderRadius: 10, borderWidth: 1 },
});
