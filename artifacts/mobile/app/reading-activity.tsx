import React, { useCallback, useDeferredValue, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import { usePrivateAccess, usePrivateContent } from '@/modules/private-vault/PrivateAccessContext';
import { useLettersExperience } from '@/context/LettersExperienceContext';
import {
  buildReadingActivityRows,
  computeReadingActivitySummary,
  type ReadingActivityRow,
  type ReadingContentType,
  type ReadingReceiptStatus,
  type ReceiptViewerRole,
} from '@/services/letters/readingReceiptsModel';
import PillSegmentedTabs from '@/components/ui/PillSegmentedTabs';
import { getSanctuaryPillPalette, useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

function formatReceiptTime(iso: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const STATUS_FILTERS: Array<{ id: 'all' | ReadingReceiptStatus; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'not_opened', label: 'Not Opened' },
  { id: 'opened', label: 'Opened' },
  { id: 'read', label: 'Read' },
];

const ReceiptRowCard = React.memo(function ReceiptRowCard({
  row,
  contentType,
  surfaceBg,
  borderColor,
  textPrimary,
  textSecondary,
  accentColor,
}: {
  row: ReadingActivityRow;
  contentType: ReadingContentType;
  surfaceBg: string;
  borderColor: string;
  textPrimary: string;
  textSecondary: string;
  accentColor: string;
}) {
  const badge =
    row.status === 'read'
      ? { label: 'Read', bg: 'rgba(16,185,129,0.18)', border: 'rgba(52,211,153,0.45)', color: '#34D399' }
      : row.status === 'opened'
        ? { label: 'Opened', bg: 'rgba(245,210,138,0.16)', border: 'rgba(245,210,138,0.45)', color: '#F5D28A' }
        : { label: 'Not Opened', bg: 'rgba(148,163,184,0.12)', border: 'rgba(148,163,184,0.28)', color: textSecondary };

  return (
    <View style={[styles.rowCard, { backgroundColor: surfaceBg, borderColor }]}>
      <View style={styles.rowTop}>
        <Text style={[styles.rowNum, { color: accentColor }]}>
          {contentType === 'letter' ? `Letter ${row.id}` : `Shayari ${row.id}`}
        </Text>
        <View style={[styles.statusBadge, { backgroundColor: badge.bg, borderColor: badge.border }]}>
          <Text style={[styles.statusBadgeText, { color: badge.color }]}>{badge.label}</Text>
        </View>
      </View>
      <Text style={[styles.rowTitle, { color: textPrimary }]} numberOfLines={2}>
        {row.title}
      </Text>
      {row.category && (
        <Text style={[styles.rowCat, { color: textSecondary }]}>
          {row.category}
        </Text>
      )}
      <View style={styles.rowDates}>
        <Text style={[styles.rowDateTxt, { color: textSecondary }]}>
          Opened: {formatReceiptTime(row.firstOpenedAt)}
        </Text>
        <Text style={[styles.rowDateTxt, { color: row.readAt ? '#34D399' : textSecondary }]}>
          Read: {formatReceiptTime(row.readAt)}
        </Text>
      </View>
      {row.syncState === 'pending' && (
        <Text style={styles.pendingTag}>Queued offline · will sync when connected</Text>
      )}
    </View>
  );
});

function ReadingActivityContent() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const theme = useSanctuaryTheme();
  const pillPalette = getSanctuaryPillPalette(theme);
  const { isPrimaryDevice } = usePrivateAccess();
  const { loveLetters, shayariList } = usePrivateContent();
  const {
    receiptsByKey,
    pendingReceiptCount,
    lastReceiptSyncAt,
    receiptSyncError,
    refreshRemoteReadingProgress,
  } = useLettersExperience();

  const [section, setSection] = useState<ReadingContentType>(
    params.tab === 'shayari' ? 'shayari' : 'letter',
  );
  // Default on Primary (Anup's phone) to inspect Arya's (`paired`) reading activity.
  const [viewerRole, setViewerRole] = useState<ReceiptViewerRole>('paired');
  const effectiveViewerRole: ReceiptViewerRole = isPrimaryDevice ? viewerRole : 'paired';
  const [statusFilter, setStatusFilter] = useState<'all' | ReadingReceiptStatus>('all');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [syncing, setSyncing] = useState(false);

  const letterSummary = useMemo(
    () => computeReadingActivitySummary(loveLetters, receiptsByKey, 'letter', effectiveViewerRole),
    [effectiveViewerRole, loveLetters, receiptsByKey],
  );
  const shayariSummary = useMemo(
    () => computeReadingActivitySummary(shayariList, receiptsByKey, 'shayari', effectiveViewerRole),
    [effectiveViewerRole, receiptsByKey, shayariList],
  );

  const activeCatalog = section === 'letter' ? loveLetters : shayariList;
  const activeSummary = section === 'letter' ? letterSummary : shayariSummary;

  const filteredRows = useMemo(
    () =>
      buildReadingActivityRows(activeCatalog, receiptsByKey, section, effectiveViewerRole, {
        statusFilter,
        query: deferredQuery,
      }),
    [activeCatalog, deferredQuery, effectiveViewerRole, receiptsByKey, section, statusFilter],
  );

  const handleSync = useCallback(async () => {
    setSyncing(true);
    try {
      await refreshRemoteReadingProgress();
    } finally {
      setSyncing(false);
    }
  }, [refreshRemoteReadingProgress]);

  const bgColors: readonly [string, string, string] = theme.isLight
    ? ['#FFF9FC', '#F8EEF8', '#F2E4F4']
    : ['#120420', '#23083A', '#090212'];

  const renderItem = useCallback(
    ({ item }: { item: ReadingActivityRow }) => (
      <ReceiptRowCard
        row={item}
        contentType={section}
        surfaceBg={theme.surfaceCard}
        borderColor={theme.borderSubtle}
        textPrimary={theme.textPrimary}
        textSecondary={theme.textSecondary}
        accentColor={theme.isLight ? theme.accentPrimary : '#F5D28A'}
      />
    ),
    [section, theme],
  );

  return (
    <LinearGradient colors={bgColors} style={styles.root}>
      <View
        style={[
          styles.topBar,
          { paddingTop: Math.max(insets.top, 12) + 6, borderBottomColor: theme.divider },
        ]}
      >
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/letters' as never))}
          style={[styles.backBtn, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={20} color={theme.textPrimary} />
        </TouchableOpacity>
        <View style={styles.titleCol}>
          <Text style={[styles.eyebrow, { color: theme.goldAccent }]}>PRIVATE READING TRACKER</Text>
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Reading Activity</Text>
        </View>
        <TouchableOpacity
          onPress={() => void handleSync()}
          disabled={syncing}
          style={[styles.syncBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentBorder }]}
          accessibilityRole="button"
          accessibilityLabel="Sync reading activity"
        >
          {syncing ? (
            <ActivityIndicator size="small" color={theme.accentPrimary} />
          ) : (
            <Ionicons name="sync" size={16} color={theme.accentPrimary} />
          )}
        </TouchableOpacity>
      </View>

      <FlatList<ReadingActivityRow>
        data={filteredRows}
        keyExtractor={(r) => `${section}:${r.id}`}
        renderItem={renderItem}
        initialNumToRender={18}
        maxToRenderPerBatch={20}
        windowSize={11}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        ListHeaderComponent={
          <View style={styles.headerContent}>
            <View
              style={[
                styles.syncBanner,
                { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
              ]}
            >
              <Text style={[styles.syncBannerTxt, { color: theme.textSecondary }]}>
                {receiptSyncError
                  ? `Offline / Sync pending: ${pendingReceiptCount} queued locally (${receiptSyncError})`
                  : pendingReceiptCount > 0
                    ? `Pending upload: ${pendingReceiptCount} receipt${pendingReceiptCount === 1 ? '' : 's'} queued`
                    : lastReceiptSyncAt
                      ? `Synced · Updated ${formatReceiptTime(lastReceiptSyncAt)}`
                      : 'Ready · Tracks Opened vs Read without duplicating repeats'}
              </Text>
            </View>

            {isPrimaryDevice && (
              <PillSegmentedTabs
                value={viewerRole}
                onChange={setViewerRole}
                palette={pillPalette}
                accessibilityLabel="Viewer selector"
                style={{ marginBottom: 10 }}
                items={[
                  { id: 'paired', label: "Arya's Reading" },
                  { id: 'primary', label: 'My Device' },
                ]}
              />
            )}

            <PillSegmentedTabs
              value={section}
              onChange={setSection}
              palette={pillPalette}
              accessibilityLabel="Content section"
              style={{ marginBottom: 12 }}
              items={[
                { id: 'letter', label: 'Letters', count: letterSummary.total },
                { id: 'shayari', label: 'Shayari', count: shayariSummary.total },
              ]}
            />

            <View
              style={[
                styles.summaryCard,
                { backgroundColor: theme.surfaceCard, borderColor: theme.borderStrong },
              ]}
            >
              <Text style={[styles.summaryTitle, { color: theme.textPrimary }]}>
                {section === 'letter' ? 'Letters' : 'Shayari'} Summary ({effectiveViewerRole === 'paired' ? 'Arya' : 'Primary'})
              </Text>
              <View style={styles.statsGrid}>
                <View style={styles.statBox}>
                  <Text style={[styles.statValue, { color: theme.textPrimary }]}>{activeSummary.total}</Text>
                  <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Total</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={[styles.statValue, { color: '#F5D28A' }]}>{activeSummary.openedCount}</Text>
                  <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Opened</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={[styles.statValue, { color: '#34D399' }]}>{activeSummary.readCount}</Text>
                  <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Read</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={[styles.statValue, { color: theme.textSecondary }]}>{activeSummary.notOpenedCount}</Text>
                  <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Not Opened</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={[styles.statValue, { color: theme.accentPrimary }]}>{activeSummary.notYetReadCount}</Text>
                  <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Not Yet Read</Text>
                </View>
              </View>
            </View>

            <View
              style={[
                styles.searchWrap,
                { backgroundColor: theme.surfaceInput, borderColor: theme.surfaceInputBorder },
              ]}
            >
              <Ionicons name="search" size={16} color={theme.textSecondary} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={`Filter ${section === 'letter' ? 'letters' : 'shayari'} by # or title...`}
                placeholderTextColor={theme.placeholderText}
                style={[styles.searchInput, { color: theme.textPrimary }]}
              />
              {query.length > 0 && (
                <TouchableOpacity onPress={() => setQuery('')}>
                  <Ionicons name="close-circle" size={16} color={theme.textSecondary} />
                </TouchableOpacity>
              )}
            </View>

            <PillSegmentedTabs
              value={statusFilter}
              onChange={setStatusFilter}
              palette={pillPalette}
              scrollable
              accessibilityLabel="Status filter"
              style={{ marginBottom: 12 }}
              items={STATUS_FILTERS.map((f) => ({
                id: f.id,
                label: f.label,
                count:
                  f.id === 'all'
                    ? activeSummary.total
                    : f.id === 'opened'
                      ? activeSummary.inProgressOpenedCount
                      : f.id === 'read'
                        ? activeSummary.readCount
                        : activeSummary.notOpenedCount,
              }))}
            />
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>No matching entries</Text>
            <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
              Try changing the filter or search term.
            </Text>
          </View>
        }
      />
    </LinearGradient>
  );
}

export default function ReadingActivityScreen() {
  return (
    <PrivateContentGate>
      <ReadingActivityContent />
    </PrivateContentGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCol: { flex: 1 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  headerTitle: { fontSize: 22, fontWeight: '800', fontFamily: SERIF },
  syncBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: { paddingHorizontal: 16, paddingTop: 14, gap: 10 },
  headerContent: { gap: 4 },
  syncBanner: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
  },
  syncBannerTxt: { fontSize: 11.5, lineHeight: 16 },
  summaryCard: {
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 10,
    gap: 12,
  },
  summaryTitle: { fontSize: 15, fontWeight: '800', fontFamily: SERIF },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' },
  statBox: { minWidth: '17%', alignItems: 'center' },
  statValue: { fontSize: 18, fontWeight: '800' },
  statLabel: { fontSize: 10.5, fontWeight: '600', marginTop: 2 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: 13.5, paddingVertical: 4 },
  rowCard: {
    padding: 13,
    borderRadius: 15,
    borderWidth: 1,
    gap: 6,
  },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowNum: { fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, borderWidth: 1 },
  statusBadgeText: { fontSize: 11, fontWeight: '800' },
  rowTitle: { fontSize: 14.5, fontWeight: '700', fontFamily: SERIF },
  rowCat: { fontSize: 11, fontWeight: '600' },
  rowDates: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  rowDateTxt: { fontSize: 11 },
  pendingTag: { fontSize: 10.5, color: '#F59E0B', fontWeight: '600' },
  emptyBox: { alignItems: 'center', paddingVertical: 36, gap: 6 },
  emptyTitle: { fontSize: 16, fontWeight: '700' },
  emptySub: { fontSize: 13 },
});
