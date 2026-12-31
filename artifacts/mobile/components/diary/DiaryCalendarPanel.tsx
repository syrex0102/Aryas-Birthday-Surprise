import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { LocalDiaryEntry } from '@/services/sync/privateSpaceModel';
import type { DiaryHabitsState } from '@/services/diary/diaryHabits';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import {
  CALENDAR_CATEGORY_META,
  getCalendarMonthMeta,
  removeCalendarEventFromList,
  upsertCalendarEventInList,
  type DiaryCalendarCategory,
  type DiaryCalendarEvent,
} from '@/services/diary/diaryCalendarEvents';
import {
  isEventActiveOnDate,
  type CalendarRepeatRule,
} from '@/services/diary/diaryCalendarModel';
import { scheduleCalendarEventReminder } from '@/services/diary/diaryReminder';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

interface DiaryCalendarPanelProps {
  monthOffset: number;
  todayYmd: string;
  entries: LocalDiaryEntry[];
  habitsState: DiaryHabitsState;
  events: DiaryCalendarEvent[];
  accentColor: string;
  inkPrimary: string;
  inkMuted: string;
  glassBg: string;
  glassBorder: string;
  onChangeMonthOffset: (updater: (prev: number) => number) => void;
  onResetToToday: () => void;
  onChangeEvents: (next: DiaryCalendarEvent[]) => void;
  onOpenEntry: (entry: LocalDiaryEntry) => void;
  onCreateEntryForDate: (ymd: string) => void;
}

export function DiaryCalendarPanel({
  monthOffset,
  todayYmd,
  entries,
  habitsState,
  events,
  accentColor,
  inkPrimary,
  inkMuted,
  glassBg,
  glassBorder,
  onChangeMonthOffset,
  onResetToToday,
  onChangeEvents,
  onOpenEntry,
  onCreateEntryForDate,
}: DiaryCalendarPanelProps) {
  const theme = useSanctuaryTheme();
  const [selectedYmd, setSelectedYmd] = useState<string>(todayYmd);
  const [sheetVisible, setSheetVisible] = useState(false);

  // Special Event / Note form state inside Date Detail sheet
  const [formOpen, setFormOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evTime, setEvTime] = useState('');
  const [evCategory, setEvCategory] = useState<DiaryCalendarCategory>('memory');
  const [evRepeat, setEvRepeat] = useState<CalendarRepeatRule>('none');
  const [evReminder, setEvReminder] = useState(false);

  const meta = useMemo(() => getCalendarMonthMeta(monthOffset), [monthOffset]);

  const entryDatesSet = useMemo(
    () => new Set(entries.filter((e) => !e.deletedAt).map((e) => e.entryDate)),
    [entries],
  );
  const eventDatesSet = useMemo(
    () => new Set(events.map((e) => e.dateYmd)),
    [events],
  );

  const selectedEntries = useMemo(
    () =>
      entries
        .filter((e) => !e.deletedAt && e.entryDate === selectedYmd)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [entries, selectedYmd],
  );

  const selectedEvents = useMemo(
    () => events.filter((ev) => isEventActiveOnDate(ev, selectedYmd)),
    [events, selectedYmd],
  );

  const selectedHabitsDoneCount = (habitsState.completedByDate[selectedYmd] ?? []).length;

  const openDateSheet = (ymd: string) => {
    setSelectedYmd(ymd);
    setFormOpen(false);
    setEditingEventId(null);
    setSheetVisible(true);
  };

  const openNewEventForm = () => {
    setEditingEventId(null);
    setEvTitle('');
    setEvDesc('');
    setEvTime('');
    setEvCategory('memory');
    setEvRepeat('none');
    setEvReminder(false);
    setFormOpen(true);
  };

  const openEditEventForm = (ev: DiaryCalendarEvent) => {
    setEditingEventId(ev.id);
    setEvTitle(ev.title);
    setEvDesc(ev.description ?? '');
    setEvTime(ev.timeLabel ?? '');
    setEvCategory(ev.category);
    setEvRepeat(ev.repeatRule ?? 'none');
    setEvReminder(Boolean(ev.reminderEnabled));
    setFormOpen(true);
  };

  const handleSaveEvent = async () => {
    if (!evTitle.trim()) {
      Alert.alert('Title Needed', 'Add a title for this calendar memory or note.');
      return;
    }
    const { events: updatedList, saved } = upsertCalendarEventInList(events, {
      id: editingEventId ?? undefined,
      dateYmd: selectedYmd,
      title: evTitle,
      description: evDesc,
      timeLabel: evTime,
      category: evCategory,
      repeatRule: evRepeat,
      reminderEnabled: evReminder,
    });
    const notificationId = await scheduleCalendarEventReminder(saved);
    const finalized = updatedList.map((e) =>
      e.id === saved.id ? { ...e, notificationId } : e,
    );
    onChangeEvents(finalized);
    setFormOpen(false);
    setEditingEventId(null);
  };

  const handleDeleteEvent = (ev: DiaryCalendarEvent) => {
    Alert.alert('Delete Calendar Note?', `Remove "${ev.title}" from ${ev.dateYmd}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          const { events: next } = removeCalendarEventFromList(events, ev.id);
          onChangeEvents(next);
        },
      },
    ]);
  };

  return (
    <View style={[styles.panel, { backgroundColor: glassBg, borderColor: glassBorder }]}>
      {/* Month Bar + Today Shortcut */}
      <View style={styles.monthBar}>
        <TouchableOpacity onPress={() => onChangeMonthOffset((o) => o - 1)} style={styles.arrowBtn}>
          <Ionicons name="chevron-back" size={18} color={accentColor} />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={[styles.monthTitle, { color: inkPrimary }]}>{meta.label}</Text>
        </View>
        {monthOffset !== 0 && (
          <TouchableOpacity onPress={onResetToToday} style={[styles.todayBtn, { borderColor: accentColor }]}>
            <Text style={{ color: accentColor, fontSize: 11, fontWeight: '800' }}>Today</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={() => onChangeMonthOffset((o) => o + 1)} style={styles.arrowBtn}>
          <Ionicons name="chevron-forward" size={18} color={accentColor} />
        </TouchableOpacity>
      </View>

      {/* Legend + Quick Add Event CTA */}
      <View style={styles.calendarToolbar}>
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: '#FF5AA8' }]} />
            <Text style={[styles.legendTxt, { color: inkMuted }]}>Journal</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: '#FACC15' }]} />
            <Text style={[styles.legendTxt, { color: inkMuted }]}>Event</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: '#34D399' }]} />
            <Text style={[styles.legendTxt, { color: inkMuted }]}>Habit</Text>
          </View>
        </View>
        <TouchableOpacity
          onPress={() => {
            setSheetVisible(true);
            openNewEventForm();
          }}
          style={[styles.quickAddEventBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
        >
          <Ionicons name="sparkles-outline" size={13} color={theme.accentPrimary} />
          <Text style={{ color: theme.accentChipText, fontSize: 11, fontWeight: '800' }}>
            + Add Event
          </Text>
        </TouchableOpacity>
      </View>

      {/* Weekday Grid */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {WEEKDAYS.map((wd) => (
          <Text key={wd} style={[styles.weekdayHdr, { color: inkMuted }]}>
            {wd}
          </Text>
        ))}
        {Array.from({ length: meta.startWeekday }).map((_, i) => (
          <View key={`sp-${i}`} style={styles.dayCell} />
        ))}
        {Array.from({ length: meta.daysInMonth }).map((_, idx) => {
          const dayNum = idx + 1;
          const dYmd = `${meta.ym}-${String(dayNum).padStart(2, '0')}`;
          const hasEntry = entryDatesSet.has(dYmd);
          const hasEvent =
            eventDatesSet.has(dYmd) || events.some((ev) => isEventActiveOnDate(ev, dYmd));
          const hasHabit = (habitsState.completedByDate[dYmd]?.length ?? 0) > 0;
          const isToday = dYmd === todayYmd;
          const isSelected = dYmd === selectedYmd && sheetVisible;

          return (
            <TouchableOpacity
              key={dYmd}
              onPress={() => openDateSheet(dYmd)}
              activeOpacity={0.78}
              style={styles.dayCell}
            >
              <View
                style={[
                  styles.dayCircle,
                  isToday && { borderWidth: 1.5, borderColor: accentColor },
                  isSelected && { backgroundColor: accentColor },
                ]}
              >
                <Text
                  style={{
                    color: isSelected ? '#1E092C' : hasEntry || hasEvent || isToday ? inkPrimary : inkMuted,
                    fontSize: 12.5,
                    fontWeight: isSelected || hasEntry || hasEvent || isToday ? '800' : '500',
                  }}
                >
                  {dayNum}
                </Text>
              </View>
              <View style={styles.dotsRow}>
                {hasEntry && <View style={[styles.dotSmall, { backgroundColor: '#FF5AA8' }]} />}
                {hasEvent && <View style={[styles.dotSmall, { backgroundColor: '#FACC15' }]} />}
                {hasHabit && <View style={[styles.dotSmall, { backgroundColor: '#34D399' }]} />}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={{ color: inkMuted, fontSize: 11.5, textAlign: 'center' }}>
        Tap any date to add special notes, anniversaries, memories, or write a journal page for that exact date.
      </Text>

      {/* Date Detail Sheet / Modal */}
      <Modal
        visible={sheetVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setSheetVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.sheetBackdrop, { backgroundColor: theme.surfaceModalBackdrop }]}
        >
          <View style={[styles.sheetBox, { backgroundColor: theme.surfaceModalSheet, borderColor: theme.borderStrong }]}>
            <View style={styles.sheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.sheetEyebrow, { color: theme.goldAccent }]}>{selectedYmd}</Text>
                <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>
                  {new Date(`${selectedYmd}T12:00:00Z`).toLocaleDateString([], {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                    timeZone: 'UTC',
                  })}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setSheetVisible(false)}
                style={[styles.closeBtn, { backgroundColor: theme.surfaceCard }]}
              >
                <Ionicons name="close" size={20} color={theme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
              {/* Quick Action Row */}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity
                  onPress={() => {
                    setSheetVisible(false);
                    onCreateEntryForDate(selectedYmd);
                  }}
                  style={[styles.primaryActionBtn, { flex: 1, backgroundColor: theme.accentGradient[0] }]}
                >
                  <Ionicons name="create-outline" size={16} color={theme.textOnAccent} />
                  <Text style={[styles.primaryActionTxt, { color: theme.textOnAccent }]}>Journal Entry Here</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={openNewEventForm}
                  style={[styles.secondaryActionBtn, { flex: 1, backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
                >
                  <Ionicons name="sparkles-outline" size={16} color={theme.accentPrimary} />
                  <Text style={[styles.secondaryActionTxt, { color: theme.accentChipText }]}>+ Special Note</Text>
                </TouchableOpacity>
              </View>

              {selectedHabitsDoneCount > 0 && (
                <View style={[styles.habitSummaryStrip, { backgroundColor: theme.successTint, borderColor: theme.successText }]}>
                  <Ionicons name="checkmark-circle" size={15} color={theme.successText} />
                  <Text style={{ color: theme.successText, fontSize: 12, fontWeight: '700' }}>
                    {selectedHabitsDoneCount} daily habit{selectedHabitsDoneCount === 1 ? '' : 's'} completed on {selectedYmd}
                  </Text>
                </View>
              )}

              {/* Add / Edit Calendar Event Form */}
              {formOpen && (
                <View style={[styles.eventForm, { backgroundColor: theme.surfaceCard, borderColor: theme.borderStrong }]}>
                  <Text style={[styles.formHeading, { color: theme.textPrimary }]}>
                    {editingEventId ? 'Edit Calendar Memory' : 'New Special Note / Event'}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {(Object.keys(CALENDAR_CATEGORY_META) as DiaryCalendarCategory[]).map((cat) => {
                      const info = CALENDAR_CATEGORY_META[cat];
                      const active = evCategory === cat;
                      return (
                        <TouchableOpacity
                          key={cat}
                          onPress={() => setEvCategory(cat)}
                          style={[
                            styles.catChip,
                            { backgroundColor: theme.surfaceInput, borderColor: theme.borderSubtle },
                            active && { backgroundColor: `${info.color}2A`, borderColor: info.color },
                          ]}
                        >
                          <Ionicons name={info.icon as keyof typeof Ionicons.glyphMap} size={13} color={info.color} />
                          <Text style={{ color: active ? theme.textPrimary : theme.textSecondary, fontSize: 11, fontWeight: '700' }}>
                            {info.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                  <TextInput
                    value={evTitle}
                    onChangeText={setEvTitle}
                    placeholder="Title (e.g. Our First Date Anniversary)"
                    placeholderTextColor={theme.placeholderText}
                    style={[styles.input, { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                  />
                  <TextInput
                    value={evDesc}
                    onChangeText={setEvDesc}
                    placeholder="Details or special memory note…"
                    placeholderTextColor={theme.placeholderText}
                    multiline
                    style={[
                      styles.input,
                      {
                        height: 76,
                        paddingTop: 10,
                        textAlignVertical: 'top',
                        backgroundColor: theme.surfaceInput,
                        borderColor: theme.surfaceInputBorder,
                        color: theme.textPrimary,
                      },
                    ]}
                  />
                  <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                    {(['none', 'weekly', 'monthly', 'yearly'] as const).map((r) => (
                      <TouchableOpacity
                        key={r}
                        onPress={() => setEvRepeat(r)}
                        style={[
                          styles.catChip,
                          { backgroundColor: theme.surfaceInput, borderColor: evRepeat === r ? theme.accentPrimary : theme.borderSubtle },
                          evRepeat === r && { backgroundColor: theme.accentSoftBg },
                        ]}
                      >
                        <Text style={{ color: evRepeat === r ? theme.accentChipText : theme.textSecondary, fontSize: 11, fontWeight: '700' }}>
                          {r === 'none' ? 'Once' : r[0].toUpperCase() + r.slice(1)}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                    <TextInput
                      value={evTime}
                      onChangeText={setEvTime}
                      placeholder="Time HH:MM (opt)"
                      placeholderTextColor={theme.placeholderText}
                      style={[styles.input, { flex: 1, backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder, color: theme.textPrimary }]}
                    />
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>Remind</Text>
                      <Switch value={evReminder} onValueChange={setEvReminder} />
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity onPress={() => setFormOpen(false)} style={[styles.cancelMini, { flex: 1, backgroundColor: theme.surfaceInput }]}>
                      <Text style={{ color: theme.textSecondary, fontWeight: '700' }}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => void handleSaveEvent()} style={[styles.saveMini, { flex: 1, backgroundColor: theme.accentGradient[0] }]}>
                      <Text style={{ color: theme.textOnAccent, fontWeight: '800' }}>Save to Date</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* Saved Special Memories / Events on this date */}
              <Text style={[styles.sectionLbl, { color: theme.textMuted }]}>SPECIAL NOTES &amp; EVENTS ({selectedEvents.length})</Text>
              {selectedEvents.length === 0 ? (
                <Text style={[styles.emptySub, { color: theme.textMuted }]}>No events saved on this date yet.</Text>
              ) : (
                selectedEvents.map((ev) => {
                  const metaInfo = CALENDAR_CATEGORY_META[ev.category];
                  return (
                    <View key={ev.id} style={[styles.itemCard, { backgroundColor: theme.surfaceCard, borderColor: `${ev.accentColor}55` }]}>
                      <Ionicons name={metaInfo.icon as keyof typeof Ionicons.glyphMap} size={17} color={ev.accentColor} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={{ color: ev.accentColor, fontSize: 10, fontWeight: '900' }}>
                          {metaInfo.label.toUpperCase()} {ev.timeLabel ? `· ${ev.timeLabel}` : ''}
                        </Text>
                        <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>{ev.title}</Text>
                        {ev.description ? <Text style={[styles.itemDesc, { color: theme.textSecondary }]}>{ev.description}</Text> : null}
                      </View>
                      <TouchableOpacity onPress={() => openEditEventForm(ev)} style={[styles.sqBtn, { backgroundColor: theme.surfaceInput }]}>
                        <Ionicons name="create-outline" size={14} color={theme.goldAccent} />
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => handleDeleteEvent(ev)} style={[styles.sqBtn, { backgroundColor: theme.surfaceInput }]}>
                        <Ionicons name="trash-outline" size={14} color={theme.dangerText} />
                      </TouchableOpacity>
                    </View>
                  );
                })
              )}

              {/* Journal Entries on this date */}
              <Text style={[styles.sectionLbl, { color: theme.textMuted }]}>JOURNAL PAGES ({selectedEntries.length})</Text>
              {selectedEntries.length === 0 ? (
                <Text style={[styles.emptySub, { color: theme.textMuted }]}>No journal entries on {selectedYmd}.</Text>
              ) : (
                selectedEntries.map((entry) => (
                  <TouchableOpacity
                    key={entry.id}
                    onPress={() => {
                      setSheetVisible(false);
                      onOpenEntry(entry);
                    }}
                    style={[styles.itemCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
                  >
                    <Ionicons name="book-outline" size={16} color={theme.accentPrimary} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>{entry.title || 'Untitled Page'}</Text>
                      <Text numberOfLines={2} style={[styles.itemDesc, { color: theme.textSecondary }]}>{entry.body}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 14, borderRadius: 20, borderWidth: 1, gap: 10 },
  monthBar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  arrowBtn: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitle: { fontSize: 16, fontWeight: '800', fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif' },
  todayBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  calendarToolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  quickAddEventBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 999,
    borderWidth: 1,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendTxt: { fontSize: 10.5, fontWeight: '700' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  weekdayHdr: { width: '14.28%', textAlign: 'center', fontSize: 10.5, fontWeight: '800', marginBottom: 4 },
  dayCell: { width: '14.28%', height: 42, alignItems: 'center', justifyContent: 'center', gap: 2 },
  dayCircle: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dotsRow: { flexDirection: 'row', gap: 3, height: 5, alignItems: 'center' },
  dotSmall: { width: 4.5, height: 4.5, borderRadius: 2.5 },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(6,2,14,0.8)', justifyContent: 'flex-end' },
  sheetBox: {
    maxHeight: '88%',
    backgroundColor: '#19062C',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 18,
    gap: 12,
    borderTopWidth: 1.5,
    borderColor: 'rgba(255,90,168,0.45)',
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sheetEyebrow: { color: '#F5D28A', fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  sheetTitle: { color: '#FFF8F0', fontSize: 18, fontWeight: '800', fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif' },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#D62482',
  },
  primaryActionTxt: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  secondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(245,210,138,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.45)',
  },
  secondaryActionTxt: { color: '#FDE68A', fontSize: 12.5, fontWeight: '800' },
  habitSummaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(52,211,153,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.32)',
  },
  eventForm: {
    padding: 13,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(245,210,138,0.3)',
    gap: 9,
  },
  formHeading: { color: '#FFF8ED', fontSize: 14.5, fontWeight: '800' },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  input: {
    height: 40,
    borderRadius: 11,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(13,0,24,0.6)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    color: '#FFF',
    fontSize: 13,
  },
  cancelMini: {
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveMini: {
    height: 38,
    borderRadius: 10,
    backgroundColor: '#F5D28A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionLbl: { color: '#D8CAE6', fontSize: 10.5, fontWeight: '900', letterSpacing: 1.1 },
  emptySub: { color: '#B596BA', fontSize: 12.5, fontStyle: 'italic' },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  itemTitle: { color: '#FFF8F0', fontSize: 14, fontWeight: '800' },
  itemDesc: { color: '#CEB4CC', fontSize: 12 },
  sqBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
