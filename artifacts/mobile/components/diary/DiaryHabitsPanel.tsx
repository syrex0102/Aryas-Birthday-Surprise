import React, { useEffect, useMemo, useState } from 'react';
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
import {
  HABIT_ICON_CHOICES,
  createCustomHabit,
  deleteCustomHabit,
  getHabitDayProgress,
  getHabitWeeklyProgress,
  isHabitScheduledOnDate,
  savePersonalGoalState,
  toggleHabitForDate,
  updateCustomHabit,
  type DiaryHabitDef,
  type DiaryHabitsState,
  type HabitIconId,
} from '@/services/diary/diaryHabits';
import type { DiaryReminderSettings } from '@/services/diary/diaryReminder';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function shiftDateYmd(ymd: string, delta: number): string {
  const base = Date.parse(`${ymd}T12:00:00Z`);
  const dt = new Date((Number.isNaN(base) ? Date.now() : base) + delta * 86400000);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

interface DiaryHabitsPanelProps {
  habitsState: DiaryHabitsState;
  todayYmd: string;
  streak: number;
  reminder: DiaryReminderSettings;
  accentColor: string;
  inkPrimary: string;
  inkMuted: string;
  glassBg: string;
  glassBorder: string;
  onChangeHabits: (next: DiaryHabitsState) => void;
  onToggleReminder: () => void;
}

export function DiaryHabitsPanel({
  habitsState,
  todayYmd,
  streak,
  reminder,
  accentColor,
  inkPrimary,
  inkMuted,
  glassBg,
  glassBorder,
  onChangeHabits,
  onToggleReminder,
}: DiaryHabitsPanelProps) {
  const [selectedYmd, setSelectedYmd] = useState(todayYmd);
  const [goalDraft, setGoalDraft] = useState(habitsState.personalGoal);
  const [goalEditing, setGoalEditing] = useState(() => !habitsState.personalGoal.trim());
  const [goalSavedBanner, setGoalSavedBanner] = useState(false);

  const [habitModalOpen, setHabitModalOpen] = useState(false);
  const [editingHabitId, setEditingHabitId] = useState<string | null>(null);
  const [habitName, setHabitName] = useState('');
  const [habitDesc, setHabitDesc] = useState('');
  const [habitIcon, setHabitIcon] = useState<HabitIconId>('heart');
  const [habitDays, setHabitDays] = useState<number[]>([]);
  const [habitReminder, setHabitReminder] = useState('');

  useEffect(() => {
    // Only sync externally if user isn't mid-edit on unsaved text
    if (!goalEditing) {
      setGoalDraft(habitsState.personalGoal);
    }
  }, [goalEditing, habitsState.personalGoal]);

  const goalDirty = goalDraft.trim() !== habitsState.personalGoal.trim();
  const dayProgress = useMemo(
    () => getHabitDayProgress(habitsState, selectedYmd),
    [habitsState, selectedYmd],
  );
  const weeklyProgress = useMemo(
    () => getHabitWeeklyProgress(habitsState, selectedYmd),
    [habitsState, selectedYmd],
  );

  const doneIdsSet = useMemo(
    () => new Set(habitsState.completedByDate[selectedYmd] ?? []),
    [habitsState.completedByDate, selectedYmd],
  );

  const handleSaveGoal = () => {
    const clean = goalDraft.trim();
    if (!clean) {
      Alert.alert('Enter a Goal', 'Type a personal journaling goal before saving.');
      return;
    }
    const next = savePersonalGoalState(habitsState, clean);
    onChangeHabits(next);
    setGoalDraft(clean);
    setGoalEditing(false);
    setGoalSavedBanner(true);
    setTimeout(() => setGoalSavedBanner(false), 2400);
  };

  const handleDeleteGoal = () => {
    Alert.alert('Remove Personal Goal?', 'Clear your saved journaling goal?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete Goal',
        style: 'destructive',
        onPress: () => {
          const next = savePersonalGoalState(habitsState, '');
          onChangeHabits(next);
          setGoalDraft('');
          setGoalEditing(true);
        },
      },
    ]);
  };

  const openAddHabit = () => {
    setEditingHabitId(null);
    setHabitName('');
    setHabitDesc('');
    setHabitIcon('sparkles');
    setHabitDays([]);
    setHabitReminder('');
    setHabitModalOpen(true);
  };

  const openEditHabit = (h: DiaryHabitDef) => {
    setEditingHabitId(h.id);
    setHabitName(h.label);
    setHabitDesc(h.description ?? '');
    setHabitIcon(h.icon);
    setHabitDays(h.scheduleDays ?? []);
    setHabitReminder(h.reminderTime ?? '');
    setHabitModalOpen(true);
  };

  const handleSaveHabitModal = () => {
    if (!habitName.trim()) {
      Alert.alert('Habit Name Needed', 'Give your custom habit a clear name.');
      return;
    }
    const next = editingHabitId
      ? updateCustomHabit(habitsState, editingHabitId, {
          label: habitName,
          description: habitDesc,
          icon: habitIcon,
          scheduleDays: habitDays,
          reminderTime: habitReminder.trim() || null,
        })
      : createCustomHabit(habitsState, {
          label: habitName,
          description: habitDesc,
          icon: habitIcon,
          scheduleDays: habitDays,
          reminderTime: habitReminder.trim() || null,
        });
    onChangeHabits(next);
    setHabitModalOpen(false);
  };

  const handleDeleteHabit = (h: DiaryHabitDef) => {
    Alert.alert(
      'Delete Habit?',
      `Remove "${h.label}"? Historical completions for your other habits stay intact.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => onChangeHabits(deleteCustomHabit(habitsState, h.id)),
        },
      ],
    );
  };

  return (
    <View style={[styles.panel, { backgroundColor: glassBg, borderColor: glassBorder }]}>
      {/* Header + Reminder */}
      <View style={styles.topRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.heading, { color: inkPrimary }]}>Habits &amp; Personal Goals</Text>
          <Text style={{ color: inkMuted, fontSize: 12 }}>
            {streak > 0 ? `${streak}-day streak · ` : ''}Today {dayProgress.completed}/{dayProgress.total} ({dayProgress.pct}%) · 7-day {weeklyProgress.pct}%
          </Text>
        </View>
        <TouchableOpacity
          onPress={onToggleReminder}
          style={[styles.pillBtn, reminder.enabled && { backgroundColor: accentColor, borderColor: accentColor }]}
        >
          <Ionicons
            name={reminder.enabled ? 'notifications' : 'notifications-outline'}
            size={13}
            color={reminder.enabled ? '#1E092C' : accentColor}
          />
          <Text style={[styles.pillTxt, { color: reminder.enabled ? '#1E092C' : inkPrimary }]}>
            {reminder.enabled ? '9 PM On' : 'Reminder'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Date Navigation Row (preserves per-date historical progress) */}
      <View style={[styles.dateStrip, { borderColor: glassBorder }]}>
        <TouchableOpacity onPress={() => setSelectedYmd((d) => shiftDateYmd(d, -1))} style={styles.dateStep}>
          <Ionicons name="chevron-back" size={16} color={accentColor} />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ color: inkPrimary, fontSize: 13, fontWeight: '800' }}>
            {selectedYmd === todayYmd ? `Today · ${selectedYmd}` : selectedYmd}
          </Text>
          <Text style={{ color: inkMuted, fontSize: 10.5 }}>
            {dayProgress.completed}/{dayProgress.total} scheduled habits complete
          </Text>
        </View>
        {selectedYmd !== todayYmd && (
          <TouchableOpacity onPress={() => setSelectedYmd(todayYmd)} style={[styles.miniTag, { borderColor: accentColor }]}>
            <Text style={{ color: accentColor, fontSize: 11, fontWeight: '800' }}>Today</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={() => setSelectedYmd((d) => (d < todayYmd ? shiftDateYmd(d, 1) : d))}
          disabled={selectedYmd >= todayYmd}
          style={[styles.dateStep, selectedYmd >= todayYmd && { opacity: 0.35 }]}
        >
          <Ionicons name="chevron-forward" size={16} color={accentColor} />
        </TouchableOpacity>
      </View>

      {/* Progress Bar */}
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${dayProgress.pct}%`, backgroundColor: accentColor }]} />
      </View>

      {/* Personal Journaling Goal Card (with explicit Save, Edit & Delete) */}
      <View style={[styles.goalCard, { borderColor: glassBorder }]}>
        <View style={styles.goalHeaderRow}>
          <Text style={[styles.sectionSub, { color: accentColor }]}>PERSONAL JOURNALING GOAL</Text>
          {goalSavedBanner ? (
            <Text style={styles.savedChipTxt}>✓ Saved</Text>
          ) : goalDirty ? (
            <Text style={{ color: '#FACC15', fontSize: 11, fontWeight: '800' }}>Unsaved changes</Text>
          ) : habitsState.personalGoal.trim() ? (
            <Text style={{ color: '#4ADE80', fontSize: 11, fontWeight: '700' }}>Persisted</Text>
          ) : null}
        </View>

        {habitsState.personalGoal.trim() && !goalEditing ? (
          <View style={styles.savedGoalRow}>
            <Text style={{ color: inkPrimary, fontSize: 14, fontWeight: '700', flex: 1 }}>
              “{habitsState.personalGoal}”
            </Text>
            <TouchableOpacity onPress={() => { setGoalDraft(habitsState.personalGoal); setGoalEditing(true); }} style={styles.iconSq}>
              <Ionicons name="create-outline" size={15} color={accentColor} />
            </TouchableOpacity>
            <TouchableOpacity onPress={handleDeleteGoal} style={styles.iconSq}>
              <Ionicons name="trash-outline" size={15} color="#FCA5A5" />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            <TextInput
              value={goalDraft}
              onChangeText={setGoalDraft}
              placeholder="Write your personal journaling goal…"
              placeholderTextColor={inkMuted}
              maxLength={160}
              style={[styles.goalInput, { color: inkPrimary, borderColor: goalDirty ? accentColor : glassBorder }]}
            />
            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
              {habitsState.personalGoal.trim() ? (
                <TouchableOpacity
                  onPress={() => {
                    setGoalDraft(habitsState.personalGoal);
                    setGoalEditing(false);
                  }}
                  style={[styles.pillBtn, { borderColor: glassBorder }]}
                >
                  <Text style={{ color: inkMuted, fontSize: 12, fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={handleSaveGoal}
                style={[styles.saveGoalBtn, { backgroundColor: accentColor }]}
              >
                <Ionicons name="checkmark" size={15} color="#1E092C" />
                <Text style={styles.saveGoalTxt}>Save Goal</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      {/* Habits Header + Add Custom Habit Button */}
      <View style={styles.topRow}>
        <Text style={[styles.sectionSub, { color: accentColor }]}>
          YOUR HABITS ({habitsState.habits.length})
        </Text>
        <TouchableOpacity onPress={openAddHabit} style={[styles.addHabitBtn, { backgroundColor: '#FF5AA8' }]}>
          <Ionicons name="add" size={15} color="#FFFFFF" />
          <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>Add Habit</Text>
        </TouchableOpacity>
      </View>

      {/* Habit Rows */}
      <View style={{ gap: 7 }}>
        {habitsState.habits.map((h) => {
          const isScheduledToday = isHabitScheduledOnDate(h, selectedYmd);
          const done = doneIdsSet.has(h.id);
          const isDisabled = h.enabled === false;
          return (
            <View
              key={h.id}
              style={[
                styles.habitCard,
                { borderColor: done ? accentColor : glassBorder, opacity: isDisabled ? 0.52 : 1 },
                done && { backgroundColor: `${accentColor}1E` },
              ]}
            >
              <TouchableOpacity
                disabled={isDisabled || !isScheduledToday}
                onPress={() => onChangeHabits(toggleHabitForDate(habitsState, selectedYmd, h.id))}
                style={styles.habitCheckTap}
              >
                <Ionicons
                  name={done ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={done ? accentColor : inkMuted}
                />
                <Ionicons name={h.icon} size={16} color={accentColor} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: inkPrimary, fontSize: 13.5, fontWeight: '800' }}>{h.label}</Text>
                  <Text style={{ color: inkMuted, fontSize: 11 }}>
                    {isDisabled
                      ? 'Paused'
                      : !isScheduledToday
                        ? 'Rest day for this schedule'
                        : h.description || (h.scheduleDays?.length ? h.scheduleDays.map((d) => DAY_LABELS[d]).join('·') : 'Every day')}
                    {h.reminderTime ? ` · ${h.reminderTime}` : ''}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() =>
                  onChangeHabits(updateCustomHabit(habitsState, h.id, { enabled: isDisabled }))
                }
                style={styles.iconSq}
                accessibilityLabel={isDisabled ? 'Enable habit' : 'Pause habit'}
              >
                <Ionicons name={isDisabled ? 'play-outline' : 'pause-outline'} size={14} color={inkMuted} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => openEditHabit(h)} style={styles.iconSq} accessibilityLabel="Edit habit">
                <Ionicons name="create-outline" size={14} color={accentColor} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => handleDeleteHabit(h)} style={styles.iconSq} accessibilityLabel="Delete habit">
                <Ionicons name="trash-outline" size={14} color="#FCA5A5" />
              </TouchableOpacity>
            </View>
          );
        })}
      </View>

      {/* Add / Edit Custom Habit Modal */}
      <Modal visible={habitModalOpen} transparent animationType="fade" onRequestClose={() => setHabitModalOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <ScrollView
            contentContainerStyle={styles.modalScrollWrap}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{editingHabitId ? 'Edit Habit' : 'New Custom Habit'}</Text>
              <TextInput
                value={habitName}
                onChangeText={setHabitName}
                placeholder="Habit name (e.g. Write one memory)"
                placeholderTextColor="rgba(255,255,255,0.45)"
                style={styles.modalInput}
                maxLength={64}
              />
              <TextInput
                value={habitDesc}
                onChangeText={setHabitDesc}
                placeholder="Optional description (e.g. Spend 15 quiet mins)"
                placeholderTextColor="rgba(255,255,255,0.45)"
                style={styles.modalInput}
                maxLength={140}
              />
              <Text style={styles.modalLabel}>Icon</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {HABIT_ICON_CHOICES.map((ic) => {
                  const active = habitIcon === ic.id;
                  return (
                    <TouchableOpacity
                      key={ic.id}
                      onPress={() => setHabitIcon(ic.id)}
                      style={[styles.iconChoice, active && { backgroundColor: '#FF5AA8', borderColor: '#FF9AD0' }]}
                    >
                      <Ionicons name={ic.id} size={16} color="#FFF" />
                      <Text style={{ color: '#FFF', fontSize: 10.5, fontWeight: '700' }}>{ic.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <Text style={styles.modalLabel}>Schedule Days (blank = Every day)</Text>
              <View style={{ flexDirection: 'row', gap: 5, flexWrap: 'wrap' }}>
                {DAY_LABELS.map((lbl, idx) => {
                  const sel = habitDays.includes(idx);
                  return (
                    <TouchableOpacity
                      key={lbl}
                      onPress={() =>
                        setHabitDays((prev) =>
                          sel ? prev.filter((d) => d !== idx) : [...prev, idx].sort(),
                        )
                      }
                      style={[styles.dayBtn, sel && { backgroundColor: '#F5D28A', borderColor: '#F5D28A' }]}
                    >
                      <Text style={{ color: sel ? '#1E092C' : '#F3CBDF', fontSize: 11, fontWeight: '800' }}>
                        {lbl}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TextInput
                value={habitReminder}
                onChangeText={setHabitReminder}
                placeholder="Optional reminder note (e.g. 21:00)"
                placeholderTextColor="rgba(255,255,255,0.45)"
                style={styles.modalInput}
                maxLength={16}
              />

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                <TouchableOpacity onPress={() => setHabitModalOpen(false)} style={styles.modalCancelBtn}>
                  <Text style={{ color: '#E2D0EC', fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleSaveHabitModal} style={styles.modalSaveBtn}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>
                    {editingHabitId ? 'Save Changes' : 'Create Habit'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 14, borderRadius: 20, borderWidth: 1, gap: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heading: { fontSize: 17, fontWeight: '800', fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif' },
  sectionSub: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1.1 },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  pillTxt: { fontSize: 11.5, fontWeight: '800' },
  dateStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: 'rgba(0,0,0,0.14)',
  },
  dateStep: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 3 },
  goalCard: {
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: 'rgba(0,0,0,0.14)',
    gap: 8,
  },
  goalHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  savedChipTxt: { color: '#4ADE80', fontSize: 11.5, fontWeight: '900' },
  savedGoalRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  goalInput: {
    minHeight: 42,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.06)',
    fontSize: 13.5,
  },
  saveGoalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    height: 34,
    borderRadius: 10,
  },
  saveGoalTxt: { color: '#1E092C', fontSize: 12.5, fontWeight: '800' },
  addHabitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 999,
  },
  habitCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 13,
    borderWidth: 1,
  },
  habitCheckTap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9 },
  iconSq: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(6,2,14,0.82)' },
  modalScrollWrap: { flexGrow: 1, justifyContent: 'center', padding: 18 },
  modalCard: {
    backgroundColor: '#19062D',
    borderRadius: 22,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,90,168,0.38)',
  },
  modalTitle: { color: '#FFF6FA', fontSize: 18, fontWeight: '800' },
  modalLabel: { color: '#E8B8D4', fontSize: 11, fontWeight: '800' },
  modalInput: {
    height: 42,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    color: '#FFF',
    fontSize: 13.5,
  },
  iconChoice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  dayBtn: {
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  modalCancelBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#D62482',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
