import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import * as FileSystem from 'expo-file-system/legacy';
import Svg, { Circle, Line } from 'react-native-svg';
import { PaintCanvasRenderer, type PaintDocumentData } from '@/components/common/RealPaintStudio';
import type { DiaryThemeDef } from '@/services/diary/diaryThemes';
import { createAudioPlayer } from 'expo-audio';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { beginForegroundAudio } from '@/context/AudioCoordinator';
import AppIcon from '@/components/AppIcon';
import { parseFormattedSegments } from '@/components/messenger/MessengerHelpers';
import {
  DIARY_MOODS,
  estimateReadingMinutes,
  type DiaryVisibility,
  type LocalDiaryEntry,
} from '@/services/sync/privateSpaceModel';

const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

interface DiaryReaderModalProps {
  entry: LocalDiaryEntry | null;
  authorLabel: string;
  bottomInset: number;
  topInset: number;
  onClose: () => void;
  onEdit: (entry: LocalDiaryEntry) => void;
  onDelete: (entry: LocalDiaryEntry) => void;
  onToggleBookmark: (entryId: string) => void;
  onResolveConflictKeepBoth: (entryId: string) => void;
  onUpdateProgress: (entryId: string, progress: number) => void;
  onUpdateVisibility?: (entryId: string, visibility: DiaryVisibility) => Promise<void>;
  activeTheme?: DiaryThemeDef;
  onAddPartnerSide?: (entryId: string, text: string) => Promise<void>;
  onAddComment?: (entryId: string, text: string) => Promise<void>;
  onRestoreVersion?: (entryId: string, versionNumber: number) => Promise<void>;
  onDownloadDiaryAttachment?: (
    entryId: string,
    kind: 'media' | 'voice',
    itemId: string,
  ) => Promise<string | null>;
}

function formatFullDate(ymd: string): string {
  const dt = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return ymd;
  return dt.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatUpdatedTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function SketchPreviewCard({ uri }: { uri: string }) {
  const [paintData, setPaintData] = useState<PaintDocumentData | null>(null);
  useEffect(() => {
    void FileSystem.readAsStringAsync(uri)
      .then((raw) => {
        const parsed = JSON.parse(raw) as Partial<PaintDocumentData>;
        const strokes = Array.isArray(parsed.strokes) ? parsed.strokes : [];
        const shapes = Array.isArray(parsed.shapes) ? parsed.shapes : [];
        const stickers = Array.isArray(parsed.stickers) ? parsed.stickers : [];
        if (strokes.length > 0 || shapes.length > 0 || stickers.length > 0) {
          setPaintData({
            version: parsed.version,
            canvasBg: parsed.canvasBg,
            showGrid: parsed.showGrid,
            canvasWidth: parsed.canvasWidth,
            canvasHeight: parsed.canvasHeight,
            strokes,
            shapes,
            stickers,
          });
        }
      })
      .catch(() => undefined);
  }, [uri]);
  if (!paintData) return null;
  return (
    <View style={{ height: 220, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(245, 210, 138, 0.25)' }}>
      <PaintCanvasRenderer data={paintData} patternIdSuffix={uri.replace(/[^a-zA-Z0-9]/g, '').slice(-12)} />
    </View>
  );
}

function DiaryVoiceChip({ uri, durationSec, isIvory }: { uri: string; durationSec: number; isIvory: boolean }) {
  const [playing, setPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  const playerRef = useRef<ReturnType<typeof createAudioPlayer> | null>(null);
  const endForegroundRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    return () => {
      endForegroundRef.current?.();
      endForegroundRef.current = null;
      try {
        playerRef.current?.pause();
        playerRef.current?.remove();
      } catch {
        // Ignore cleanup errors
      }
      playerRef.current = null;
    };
  }, [uri]);
  const toggle = () => {
    if (!playerRef.current) {
      const p = createAudioPlayer(uri);
      p.addListener('playbackStatusUpdate', (s) => {
        setPlaying(Boolean(s.playing));
        if (s.didJustFinish) {
          setFinished(true);
          endForegroundRef.current?.();
          endForegroundRef.current = null;
        } else if (s.playing) {
          setFinished(false);
        }
      });
      playerRef.current = p;
      endForegroundRef.current?.();
      endForegroundRef.current = beginForegroundAudio(() => {
        try {
          p.pause();
        } catch {
          // Ignore pause error
        }
      });
      p.play();
      return;
    }
    const p = playerRef.current;
    if (p.playing) {
      p.pause();
      endForegroundRef.current?.();
      endForegroundRef.current = null;
    } else {
      endForegroundRef.current?.();
      endForegroundRef.current = beginForegroundAudio(() => {
        try {
          p.pause();
        } catch {
          // Ignore pause error
        }
      });
      if (finished) {
        setFinished(false);
        void p.seekTo(0).catch(() => undefined).finally(() => p.play());
      } else {
        p.play();
      }
    }
  };
  return (
    <TouchableOpacity
      onPress={toggle}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 12,
        backgroundColor: isIvory ? 'rgba(67,39,53,0.1)' : 'rgba(245, 210, 138, 0.14)',
      }}
    >
      <Ionicons name={playing ? 'pause' : 'play'} size={15} color={isIvory ? '#432735' : '#F5D28A'} />
      <Text style={{ color: isIvory ? '#432735' : '#FFF7ED', fontSize: 12.5, fontWeight: '700' }}>
        Voice Reflection · {durationSec}s
      </Text>
    </TouchableOpacity>
  );
}

function DiaryVideoCard({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
    p.addListener('playingChange', (ev) => {
      if (ev.isPlaying) {
        beginForegroundAudio(() => {
          try {
            p.pause();
          } catch {
            // Ignore pause error
          }
        });
      }
    });
  });
  return (
    <View style={{ width: '100%', height: 220, borderRadius: 14, overflow: 'hidden', backgroundColor: '#0A0414' }}>
      <VideoView player={player} style={{ width: '100%', height: '100%' }} nativeControls />
    </View>
  );
}

function EncryptedDiaryMediaLoader({
  entryId,
  kind,
  itemId,
  hasEncryptedMeta,
  onDownload,
}: {
  entryId: string;
  kind: 'media' | 'voice';
  itemId: string;
  hasEncryptedMeta: boolean;
  onDownload?: (entryId: string, kind: 'media' | 'voice', itemId: string) => Promise<string | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const triggerDownload = () => {
    if (!onDownload || !hasEncryptedMeta || busy) return;
    setBusy(true);
    setError(null);
    void onDownload(entryId, kind, itemId)
      .then((res) => {
        if (mountedRef.current && !res) setError('Could not decrypt remote attachment.');
      })
      .catch((err) => {
        if (mountedRef.current) setError(err instanceof Error ? err.message : 'Download failed.');
      })
      .finally(() => {
        if (mountedRef.current) setBusy(false);
      });
  };

  useEffect(() => {
    triggerDownload();
  }, [entryId, itemId]);

  if (!hasEncryptedMeta) return null;
  return (
    <TouchableOpacity
      onPress={triggerDownload}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        padding: 12,
        borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.06)',
        borderWidth: 1,
        borderColor: 'rgba(244,114,182,0.28)',
      }}
    >
      <Ionicons name={busy ? 'cloud-download-outline' : 'lock-open-outline'} size={16} color="#F5D28A" />
      <Text style={{ color: '#F3DFBF', fontSize: 12.5, flex: 1 }}>
        {busy
          ? `Decrypting shared ${kind === 'voice' ? 'voice note' : 'attachment'}…`
          : error
            ? `${error} Tap to retry.`
            : 'Tap to decrypt shared attachment'}
      </Text>
    </TouchableOpacity>
  );
}

export function DiaryReaderModal({
  entry,
  authorLabel,
  bottomInset,
  topInset,
  onClose,
  onEdit,
  onDelete,
  onToggleBookmark,
  onResolveConflictKeepBoth,
  onUpdateProgress,
  onUpdateVisibility,
  onAddPartnerSide,
  onAddComment,
  onRestoreVersion,
  onDownloadDiaryAttachment,
  activeTheme,
}: DiaryReaderModalProps) {
  const [paperMode, setPaperMode] = useState<'midnight' | 'ivory'>('midnight');
  const [fontScale, setFontScale] = useState(
    activeTheme?.fontScale === 'large' ? 20.5 : activeTheme?.fontScale === 'compact' ? 15.5 : 17.5,
  );
  useEffect(() => {
    if (!activeTheme) return;
    setFontScale(
      activeTheme.fontScale === 'large' ? 20.5 : activeTheme.fontScale === 'compact' ? 15.5 : 17.5,
    );
  }, [activeTheme]);
  const [calmMode, setCalmMode] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [partnerSideDraft, setPartnerSideDraft] = useState('');
  const [commentDraft, setCommentDraft] = useState('');

  const bodySegments = useMemo(
    () => parseFormattedSegments(entry?.body.trim() || 'No written reflection added yet.'),
    [entry?.body],
  );

  if (!entry) return null;

  const isIvory = paperMode === 'ivory' || activeTheme?.category === 'light' || activeTheme?.category === 'pastel';
  const paperBgColor =
    paperMode === 'ivory'
      ? '#FAF2E3'
      : activeTheme?.backgroundColors[0] ?? '#120520';
  const paperStyle = activeTheme?.paperStyle ?? 'plain';
  const bodyInkColor =
    paperMode === 'ivory'
      ? '#2E1A2B'
      : activeTheme?.textColor ?? '#F6EBF4';
  const moodMeta = DIARY_MOODS.find((m) => m.id === entry.mood) ?? null;
  const mins = estimateReadingMinutes(entry.body);
  const isShared = entry.visibility === 'shared';

  const handleToggleShare = () => {
    if (!onUpdateVisibility) return;
    if (!isShared) {
      Alert.alert(
        'Share This Private Page?',
        'Switching from Private to Shared lets your paired partner read, add their side, and comment on this page.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Share Page', onPress: () => void onUpdateVisibility(entry.id, 'shared') },
        ],
      );
    } else {
      void onUpdateVisibility(entry.id, 'private');
    }
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const maxScroll = contentSize.height - layoutMeasurement.height;
    if (maxScroll <= 12) {
      onUpdateProgress(entry.id, 1);
      return;
    }
    const pct = Math.max(0.05, Math.min(1, contentOffset.y / maxScroll));
    onUpdateProgress(entry.id, pct);
  };

  return (
    <Modal visible animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View
        style={[
          styles.root,
          { backgroundColor: paperBgColor, paddingTop: Math.max(topInset, 12) },
        ]}
      >
        {paperStyle !== 'plain' ? (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%">
              {paperStyle === 'lined' &&
                Array.from({ length: 34 }).map((_, i) => (
                  <Line
                    key={`ln-${i}`}
                    x1="0%"
                    y1={i * 28 + 64}
                    x2="100%"
                    y2={i * 28 + 64}
                    stroke={isIvory ? 'rgba(92,64,34,0.14)' : 'rgba(245,210,138,0.10)'}
                    strokeWidth={1}
                  />
                ))}
              {paperStyle === 'grid' && (
                <>
                  {Array.from({ length: 34 }).map((_, i) => (
                    <Line
                      key={`grh-${i}`}
                      x1="0%"
                      y1={i * 26 + 52}
                      x2="100%"
                      y2={i * 26 + 52}
                      stroke={isIvory ? 'rgba(30,41,59,0.12)' : 'rgba(148,163,184,0.11)'}
                      strokeWidth={1}
                    />
                  ))}
                  {Array.from({ length: 18 }).map((_, j) => (
                    <Line
                      key={`grv-${j}`}
                      x1={j * 26}
                      y1={0}
                      x2={j * 26}
                      y2="100%"
                      stroke={isIvory ? 'rgba(30,41,59,0.12)' : 'rgba(148,163,184,0.11)'}
                      strokeWidth={1}
                    />
                  ))}
                </>
              )}
              {paperStyle === 'dotted' &&
                Array.from({ length: 24 }).map((_, r) =>
                  Array.from({ length: 14 }).map((__, c) => (
                    <Circle
                      key={`dt-${r}-${c}`}
                      cx={c * 30 + 18}
                      cy={r * 30 + 68}
                      r={1.3}
                      fill={isIvory ? 'rgba(131,24,67,0.22)' : 'rgba(245,210,138,0.18)'}
                    />
                  )),
                )}
            </Svg>
          </View>
        ) : null}
        {/* Stationery Top Toolbar */}
        <View
          style={[
            styles.toolbar,
            {
              borderBottomColor: isIvory
                ? 'rgba(92, 61, 46, 0.14)'
                : 'rgba(245, 210, 138, 0.16)',
            },
          ]}
        >
          <TouchableOpacity
            onPress={onClose}
            style={[styles.toolBtn, isIvory && styles.toolBtnIvory]}
            accessibilityLabel="Close journal page"
          >
            <Ionicons
              name="chevron-down"
              size={21}
              color={isIvory ? '#432735' : '#FFF4E8'}
            />
          </TouchableOpacity>

          <View style={styles.toolCenter}>
            <TouchableOpacity
              onPress={() => setFontScale((s) => Math.max(15, s - 1.5))}
              style={[styles.toolSmallBtn, isIvory && styles.toolBtnIvory]}
              accessibilityLabel="Decrease text size"
            >
              <Text style={[styles.fontStepText, isIvory && { color: '#432735' }]}>A-</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setFontScale((s) => Math.min(24, s + 1.5))}
              style={[styles.toolSmallBtn, isIvory && styles.toolBtnIvory]}
              accessibilityLabel="Increase text size"
            >
              <Text style={[styles.fontStepText, isIvory && { color: '#432735' }]}>A+</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setPaperMode((m) => (m === 'midnight' ? 'ivory' : 'midnight'))}
              style={[styles.paperToggleBtn, isIvory && styles.toolBtnIvory]}
              accessibilityLabel="Switch paper theme"
            >
              <Ionicons
                name={isIvory ? 'moon-outline' : 'sunny-outline'}
                size={15}
                color={isIvory ? '#432735' : '#F5D28A'}
              />
              <Text style={[styles.paperToggleText, isIvory && { color: '#432735' }]}>
                {isIvory ? 'Midnight' : 'Ivory'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setCalmMode((c) => !c)}
              style={[styles.toolSmallBtn, isIvory && styles.toolBtnIvory]}
              accessibilityLabel="Toggle calm reading mode"
            >
              <Text style={[styles.fontStepText, isIvory && { color: '#432735' }]}>
                {calmMode ? 'Exit Calm' : 'Calm'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.toolRight}>
            <TouchableOpacity
              onPress={() => onToggleBookmark(entry.id)}
              style={[styles.toolBtn, isIvory && styles.toolBtnIvory]}
              accessibilityLabel={entry.isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
            >
              <Ionicons
                name={entry.isBookmarked ? 'bookmark' : 'bookmark-outline'}
                size={19}
                color={entry.isBookmarked ? '#D97706' : isIvory ? '#432735' : '#F5D28A'}
              />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onEdit(entry)}
              style={[styles.toolBtn, isIvory && styles.toolBtnIvory]}
              accessibilityLabel="Edit journal page"
            >
              <Ionicons
                name="pencil"
                size={18}
                color={isIvory ? '#432735' : '#F5D28A'}
              />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onDelete(entry)}
              style={[styles.toolBtn, isIvory && styles.toolBtnIvory]}
              accessibilityLabel="Delete journal page"
            >
              <Ionicons name="trash-outline" size={18} color="#EF4444" />
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          onScroll={handleScroll}
          scrollEventThrottle={150}
          contentContainerStyle={[
            styles.pageScroll,
            { paddingBottom: Math.max(bottomInset, 20) + 40 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {entry.syncStatus === 'conflict' ? (
            <View style={styles.conflictBox}>
              <Ionicons name="git-branch-outline" size={18} color="#FDE68A" />
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={styles.conflictTitle}>Concurrent Edit Detected</Text>
                <Text style={styles.conflictDesc}>
                  Both devices edited this memory simultaneously. Preserve both entries cleanly as separate pages so no words are lost.
                </Text>
                <TouchableOpacity
                  onPress={() => onResolveConflictKeepBoth(entry.id)}
                  style={styles.conflictBtn}
                >
                  <Text style={styles.conflictBtnText}>Keep Both Pages</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          {/* Date Eyebrow & Protection Line */}
          <Text style={[styles.dateOverline, isIvory && { color: '#9D4E6E' }]}>
            {formatFullDate(entry.entryDate)}
          </Text>

          {/* Editorial Title */}
          <Text style={[styles.pageTitle, isIvory && { color: '#241122' }]}>
            {entry.title || 'Untitled Journal Page'}
          </Text>

          {/* Author, Visibility & Mood Bar (hidden in Calm Mode) */}
          {!calmMode ? (
            <View style={styles.metaStrip}>
              <View style={[styles.authorBadge, isIvory && { backgroundColor: 'rgba(157, 78, 110, 0.1)' }]}>
                <AppIcon name="feather" size={13} color={isIvory ? '#8B2252' : '#F5D28A'} />
                <Text style={[styles.authorName, isIvory && { color: '#4A213C' }]}>
                  Written by {authorLabel}
                </Text>
              </View>

              {onUpdateVisibility ? (
                <TouchableOpacity
                  onPress={handleToggleShare}
                  style={[
                    styles.moodTag,
                    { borderColor: isShared ? '#5EEAD4' : 'rgba(245, 210, 138, 0.3)' },
                  ]}
                >
                  <Ionicons
                    name={isShared ? 'people-outline' : 'lock-closed-outline'}
                    size={12}
                    color={isShared ? '#0F766E' : isIvory ? '#432735' : '#F5D28A'}
                  />
                  <Text style={[styles.moodLabel, isIvory && { color: '#432735' }]}>
                    {isShared ? 'Shared Together' : 'Private (Tap to Share)'}
                  </Text>
                </TouchableOpacity>
              ) : null}

              {moodMeta ? (
                <View
                  style={[
                    styles.moodTag,
                    {
                      borderColor: isIvory ? 'rgba(67, 39, 53, 0.25)' : `${moodMeta.color}55`,
                    },
                  ]}
                >
                  <View style={[styles.moodDot, { backgroundColor: moodMeta.color }]} />
                  <Text style={[styles.moodLabel, isIvory && { color: '#432735' }]}>
                    {moodMeta.label}
                  </Text>
                </View>
              ) : null}

              {entry.locationTag?.label ? (
                <Text style={[styles.readMeta, isIvory && { color: '#785769' }]}>
                  📍 {entry.locationTag.label}
                </Text>
              ) : null}

              <Text style={[styles.readMeta, isIvory && { color: '#785769' }]}>
                {mins} min read
              </Text>
            </View>
          ) : null}

          {!calmMode && entry.tags && entry.tags.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {entry.tags.map((tg) => (
                <Text key={tg} style={{ color: isIvory ? '#8B2252' : '#FF9CD0', fontSize: 12, fontWeight: '700' }}>
                  #{tg}
                </Text>
              ))}
            </View>
          ) : null}

          <View
            style={[
              styles.dividerOrnament,
              { backgroundColor: isIvory ? 'rgba(139, 34, 82, 0.18)' : 'rgba(245, 210, 138, 0.22)' },
            ]}
          />

          {/* Formatted Body */}
          <Text
            selectable
            style={[
              styles.bodyText,
              {
                fontSize: fontScale,
                lineHeight: Math.round(fontScale * 1.62),
                color: bodyInkColor,
              },
            ]}
          >
            {bodySegments.map((seg, i) => {
              if (seg.type === 'bold') return <Text key={i} style={{ fontWeight: '800' }}>{seg.value}</Text>;
              if (seg.type === 'italic') return <Text key={i} style={{ fontStyle: 'italic' }}>{seg.value}</Text>;
              if (seg.type === 'strike') return <Text key={i} style={{ textDecorationLine: 'line-through' }}>{seg.value}</Text>;
              return <React.Fragment key={i}>{seg.value}</React.Fragment>;
            })}
          </Text>

          {/* Voice Reflections & Media / Sketches */}
          {!calmMode && entry.voiceNotes && entry.voiceNotes.length > 0 ? (
            <View style={{ gap: 8, marginTop: 10 }}>
              {entry.voiceNotes.map((vn) =>
                vn.localUri ? (
                  <DiaryVoiceChip
                    key={vn.id}
                    uri={vn.localUri}
                    durationSec={vn.durationSec}
                    isIvory={isIvory}
                  />
                ) : (
                  <EncryptedDiaryMediaLoader
                    key={vn.id}
                    entryId={entry.id}
                    kind="voice"
                    itemId={vn.id}
                    hasEncryptedMeta={Boolean(vn.encryptedAttachment)}
                    onDownload={onDownloadDiaryAttachment}
                  />
                ),
              )}
            </View>
          ) : null}

          {!calmMode && entry.mediaAttachments && entry.mediaAttachments.length > 0 ? (
            <View style={{ gap: 10, marginTop: 10 }}>
              {entry.mediaAttachments.map((ma) =>
                ma.kind === 'handwriting' && ma.localUri ? (
                  <SketchPreviewCard key={ma.id} uri={ma.localUri} />
                ) : ma.kind === 'video' && ma.localUri ? (
                  <DiaryVideoCard key={ma.id} uri={ma.localUri} />
                ) : ma.localUri ? (
                  <Image
                    key={ma.id}
                    source={{ uri: ma.localUri }}
                    style={{ width: '100%', height: 220, borderRadius: 14 }}
                    contentFit="cover"
                  />
                ) : (
                  <EncryptedDiaryMediaLoader
                    key={ma.id}
                    entryId={entry.id}
                    kind="media"
                    itemId={ma.id}
                    hasEncryptedMeta={Boolean(ma.encryptedAttachment)}
                    onDownload={onDownloadDiaryAttachment}
                  />
                ),
              )}
            </View>
          ) : null}

          {/* Collaborative "Add Your Side" & Shared Comments (Shared entries only) */}
          {!calmMode && isShared ? (
            <View style={{ marginTop: 18, gap: 12 }}>
              <View style={{ padding: 14, borderRadius: 16, backgroundColor: isIvory ? 'rgba(139,34,82,0.06)' : 'rgba(255,255,255,0.05)', gap: 8 }}>
                <Text style={{ fontFamily: SERIF, fontSize: 15, fontWeight: '700', color: isIvory ? '#4A213C' : '#FF9CD0' }}>
                  Your Partner&apos;s Side
                </Text>
                {entry.partnerAddition ? (
                  <Text style={{ fontFamily: SERIF, fontSize: 14.5, lineHeight: 22, color: isIvory ? '#2E1A2B' : '#F6EBF4' }}>
                    {entry.partnerAddition.authorName}: {entry.partnerAddition.body}
                  </Text>
                ) : null}
                {onAddPartnerSide ? (
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                    <TextInput
                      value={partnerSideDraft}
                      onChangeText={setPartnerSideDraft}
                      placeholder={entry.partnerAddition ? 'Update your perspective…' : 'Add your side to this memory…'}
                      placeholderTextColor="#9C789A"
                      style={{
                        flex: 1,
                        borderRadius: 10,
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        backgroundColor: isIvory ? '#FFF' : 'rgba(0,0,0,0.28)',
                        color: isIvory ? '#241122' : '#FFF',
                      }}
                    />
                    <TouchableOpacity
                      onPress={() => {
                        if (!partnerSideDraft.trim()) return;
                        void onAddPartnerSide(entry.id, partnerSideDraft.trim());
                        setPartnerSideDraft('');
                      }}
                      style={{ backgroundColor: '#F5D28A', borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center' }}
                    >
                      <Text style={{ color: '#1E092C', fontWeight: '800', fontSize: 12 }}>Save</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>

              <View style={{ padding: 14, borderRadius: 16, backgroundColor: isIvory ? 'rgba(139,34,82,0.05)' : 'rgba(255,255,255,0.04)', gap: 8 }}>
                <Text style={{ fontFamily: SERIF, fontSize: 14.5, fontWeight: '700', color: isIvory ? '#4A213C' : '#F5D28A' }}>
                  Shared Notes ({entry.comments?.length ?? 0})
                </Text>
                {(entry.comments ?? []).map((c) => (
                  <Text key={c.id} style={{ color: isIvory ? '#2E1A2B' : '#E9D6E8', fontSize: 13.5, lineHeight: 19 }}>
                    <Text style={{ fontWeight: '700' }}>{c.authorName}: </Text>
                    {c.text}
                  </Text>
                ))}
                {onAddComment ? (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TextInput
                      value={commentDraft}
                      onChangeText={setCommentDraft}
                      placeholder="Leave a margin note…"
                      placeholderTextColor="#9C789A"
                      style={{
                        flex: 1,
                        borderRadius: 10,
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        backgroundColor: isIvory ? '#FFF' : 'rgba(0,0,0,0.28)',
                        color: isIvory ? '#241122' : '#FFF',
                      }}
                    />
                    <TouchableOpacity
                      onPress={() => {
                        if (!commentDraft.trim()) return;
                        void onAddComment(entry.id, commentDraft.trim());
                        setCommentDraft('');
                      }}
                      style={{ backgroundColor: 'rgba(245, 210, 138, 0.25)', borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center' }}
                    >
                      <Text style={{ color: isIvory ? '#432735' : '#F5D28A', fontWeight: '700', fontSize: 12 }}>Add</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}

          {/* Version History Toggle & Restore */}
          {!calmMode && entry.versions && entry.versions.length > 0 ? (
            <View style={{ marginTop: 12 }}>
              <TouchableOpacity onPress={() => setHistoryOpen((v) => !v)}>
                <Text style={{ color: isIvory ? '#8B2252' : '#F5D28A', fontSize: 12.5, fontWeight: '700' }}>
                  {historyOpen ? 'Hide Version History' : `View Version History (${entry.versions.length})`}
                </Text>
              </TouchableOpacity>
              {historyOpen ? (
                <View style={{ gap: 8, marginTop: 8 }}>
                  {entry.versions.map((ver) => (
                    <View key={ver.version} style={{ padding: 10, borderRadius: 12, backgroundColor: isIvory ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: isIvory ? '#241122' : '#FFF7ED', fontSize: 12.5, fontWeight: '700' }}>
                          Rev {ver.version} · {ver.editorName}
                        </Text>
                        <Text numberOfLines={1} style={{ color: isIvory ? '#5A414E' : '#BA96B7', fontSize: 11.5 }}>
                          {ver.title} · {new Date(ver.savedAt).toLocaleString()}
                        </Text>
                      </View>
                      {onRestoreVersion ? (
                        <TouchableOpacity
                          onPress={() => {
                            void onRestoreVersion(entry.id, ver.version);
                            setHistoryOpen(false);
                          }}
                          style={{ backgroundColor: '#F5D28A', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 }}
                        >
                          <Text style={{ color: '#1E092C', fontSize: 11.5, fontWeight: '800' }}>Restore</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Colophon Signature */}
          <View
            style={[
              styles.colophon,
              {
                borderTopColor: isIvory
                  ? 'rgba(92, 61, 46, 0.16)'
                  : 'rgba(245, 210, 138, 0.18)',
              },
            ]}
          >
            <View style={styles.colophonRow}>
              <Ionicons
                name={entry.keyVersion === 2 ? 'shield-checkmark' : 'lock-closed-outline'}
                size={14}
                color={isIvory ? '#0F766E' : '#5EEAD4'}
              />
              <Text style={[styles.colophonText, isIvory && { color: '#5A414E' }]}>
                {entry.keyVersion === 2
                  ? 'Encrypted locally with per-entry AES-256 key wrapped per linked Signal device.'
                  : 'Legacy v1 encrypted entry preserved safely in vault.'}
              </Text>
            </View>
            <Text style={[styles.colophonTime, isIvory && { color: '#7E6471' }]}>
              Updated {formatUpdatedTimestamp(entry.updatedAt)} · Rev {entry.version}
            </Text>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  toolBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  toolBtnIvory: {
    backgroundColor: 'rgba(67, 39, 53, 0.08)',
  },
  toolCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toolSmallBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  fontStepText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#F5D28A',
  },
  paperToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 210, 138, 0.14)',
  },
  paperToggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#F5D28A',
  },
  toolRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pageScroll: {
    paddingHorizontal: 22,
    paddingTop: 22,
    gap: 14,
  },
  conflictBox: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: 'rgba(180, 83, 9, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.45)',
    borderRadius: 16,
    padding: 13,
  },
  conflictTitle: {
    color: '#FDE68A',
    fontWeight: '700',
    fontSize: 14,
  },
  conflictDesc: {
    color: '#FEF3C7',
    fontSize: 12.5,
    lineHeight: 18,
  },
  conflictBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#F59E0B',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  conflictBtnText: {
    color: '#1D092B',
    fontWeight: '700',
    fontSize: 12,
  },
  dateOverline: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: '#F5D28A',
  },
  pageTitle: {
    fontFamily: SERIF,
    fontSize: 28,
    lineHeight: 35,
    fontWeight: '700',
    color: '#FFF7ED',
  },
  metaStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  authorBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(245, 210, 138, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  authorName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFE9D2',
  },
  moodTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
  },
  moodDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  moodLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#F6E8D8',
  },
  readMeta: {
    fontSize: 12,
    color: '#BA96B7',
  },
  dividerOrnament: {
    height: 1,
    marginVertical: 4,
  },
  bodyText: {
    fontFamily: SERIF,
  },
  colophon: {
    marginTop: 22,
    paddingTop: 14,
    borderTopWidth: 1,
    gap: 6,
  },
  colophonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  colophonText: {
    flex: 1,
    fontSize: 12,
    color: '#C7A3C4',
    lineHeight: 17,
  },
  colophonTime: {
    fontSize: 11,
    color: '#9C789A',
  },
});
