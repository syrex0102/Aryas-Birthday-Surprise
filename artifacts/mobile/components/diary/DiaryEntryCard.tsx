import React, { memo } from 'react';
import { Platform, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  DIARY_MOODS,
  estimateReadingMinutes,
  type DiaryMoodId,
  type LocalDiaryEntry,
} from '@/services/sync/privateSpaceModel';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

interface DiaryEntryCardProps {
  entry: LocalDiaryEntry;
  authorLabel: string;
  isMe: boolean;
  onPress: (entry: LocalDiaryEntry) => void;
  onToggleBookmark: (entryId: string) => void;
}

function parseEntryDateBadge(ymd: string): { day: string; month: string; weekday: string } {
  const dt = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return { day: '--', month: ymd, weekday: '' };
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return {
    day: String(dt.getUTCDate()).padStart(2, '0'),
    month: months[dt.getUTCMonth()] ?? '',
    weekday: days[dt.getUTCDay()] ?? '',
  };
}

function getMoodMeta(mood: DiaryMoodId | null) {
  return DIARY_MOODS.find((m) => m.id === mood) ?? null;
}

function DiaryEntryCardInner({
  entry,
  authorLabel,
  isMe,
  onPress,
  onToggleBookmark,
}: DiaryEntryCardProps) {
  const dateBadge = parseEntryDateBadge(entry.entryDate);
  const moodMeta = getMoodMeta(entry.mood);
  const readMins = estimateReadingMinutes(entry.body);
  const progress = Math.max(0, Math.min(1, entry.readingProgress ?? 0));

  return (
    <Pressable
      onPress={() => onPress(entry)}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.92 }]}
      accessibilityRole="button"
      accessibilityLabel={`Diary entry ${entry.title || 'Untitled Page'} on ${entry.entryDate} by ${authorLabel}`}
    >
      {/* Left Date Column */}
      <View style={styles.dateColumn}>
        <Text style={styles.dateMonth}>{dateBadge.month}</Text>
        <Text style={styles.dateDay}>{dateBadge.day}</Text>
        <Text style={styles.dateWeekday}>{dateBadge.weekday}</Text>
      </View>

      <View style={styles.goldRule} />

      {/* Right Stationery Body */}
      <View style={styles.contentColumn}>
        <View style={styles.topRow}>
          <View style={styles.authorSeal}>
            <View
              style={[
                styles.authorDot,
                { backgroundColor: isMe ? '#F5D28A' : '#FF8CCB' },
              ]}
            />
            <Text numberOfLines={1} style={styles.authorText}>
              {authorLabel}
            </Text>
            <View
              style={[
                styles.sharedChip,
                entry.visibility !== 'shared' && { backgroundColor: 'rgba(255,255,255,0.08)' },
              ]}
            >
              <Text
                style={[
                  styles.sharedChipText,
                  entry.visibility !== 'shared' && { color: '#C7A3C4' },
                ]}
              >
                {entry.visibility !== 'shared'
                  ? 'Private Page'
                  : isMe
                    ? 'Shared by You'
                    : 'Shared Memory'}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            onPress={() => onToggleBookmark(entry.id)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityLabel={entry.isBookmarked ? 'Remove bookmark' : 'Bookmark entry'}
          >
            <Ionicons
              name={entry.isBookmarked ? 'bookmark' : 'bookmark-outline'}
              size={18}
              color={entry.isBookmarked ? '#F5D28A' : '#A882A8'}
            />
          </TouchableOpacity>
        </View>

        <Text numberOfLines={2} style={styles.title}>
          {entry.title || 'Untitled Journal Page'}
        </Text>

        {entry.body.trim().length > 0 ? (
          <Text numberOfLines={3} style={styles.excerpt}>
            {entry.body.trim()}
          </Text>
        ) : null}

        <View style={styles.bottomRow}>
          <View style={styles.tagCluster}>
            {moodMeta ? (
              <View style={[styles.moodPill, { borderColor: `${moodMeta.color}55` }]}>
                <View style={[styles.moodDot, { backgroundColor: moodMeta.color }]} />
                <Text style={[styles.moodText, { color: moodMeta.color }]}>
                  {moodMeta.label}
                </Text>
              </View>
            ) : null}
            {entry.tags && entry.tags.length > 0 ? (
              <Text style={styles.readTimeText} numberOfLines={1}>
                #{entry.tags[0]}
              </Text>
            ) : null}
            {entry.locationTag?.label ? (
              <Text style={styles.readTimeText} numberOfLines={1}>
                · {entry.locationTag.label}
              </Text>
            ) : null}
            <Text style={styles.readTimeText}>{readMins} min read</Text>
          </View>

          <View style={styles.rightStatus}>
            {entry.syncStatus !== 'synced' ? (
              <View
                style={[
                  styles.syncPill,
                  entry.syncStatus === 'conflict' && styles.syncConflictPill,
                ]}
              >
                <Text
                  style={[
                    styles.syncText,
                    entry.syncStatus === 'conflict' && { color: '#FCA5A5' },
                  ]}
                >
                  {entry.syncStatus === 'conflict'
                    ? 'Conflict'
                    : entry.syncStatus === 'failed'
                      ? 'Retry Sync'
                      : 'Offline Queue'}
                </Text>
              </View>
            ) : (
              <Ionicons
                name={entry.keyVersion === 2 ? 'shield-checkmark-outline' : 'lock-closed-outline'}
                size={13}
                color={entry.keyVersion === 2 ? '#5EEAD4' : '#B992B5'}
              />
            )}
          </View>
        </View>

        {progress > 0.05 ? (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

export const DiaryEntryCard = memo(DiaryEntryCardInner);

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    backgroundColor: '#190A2B',
    borderRadius: 20,
    padding: 15,
    borderWidth: 1,
    borderColor: 'rgba(245, 210, 138, 0.22)',
    gap: 12,
  },
  dateColumn: {
    width: 46,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 2,
  },
  dateMonth: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: '#F5D28A',
  },
  dateDay: {
    fontFamily: SERIF,
    fontSize: 24,
    fontWeight: '700',
    color: '#FFF6ED',
    lineHeight: 28,
  },
  dateWeekday: {
    fontSize: 10.5,
    color: '#BA96B7',
  },
  goldRule: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: 'rgba(245, 210, 138, 0.2)',
  },
  contentColumn: {
    flex: 1,
    gap: 6,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  authorSeal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  authorDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  authorText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#F7E7CE',
    flexShrink: 1,
  },
  sharedChip: {
    backgroundColor: 'rgba(245, 210, 138, 0.1)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  sharedChipText: {
    fontSize: 9.5,
    fontWeight: '600',
    color: '#EBD19E',
  },
  title: {
    fontFamily: SERIF,
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 24,
    color: '#FFF7EE',
  },
  excerpt: {
    fontSize: 13.5,
    lineHeight: 20,
    color: '#D5BBD2',
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  tagCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  moodPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  moodDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  moodText: {
    fontSize: 11,
    fontWeight: '600',
  },
  readTimeText: {
    fontSize: 11,
    color: '#A784A5',
  },
  rightStatus: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  syncPill: {
    backgroundColor: 'rgba(253, 230, 138, 0.14)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  syncConflictPill: {
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
  },
  syncText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FDE68A',
  },
  progressTrack: {
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
    marginTop: 2,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#F5D28A',
  },
});
