import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  TUNED_PUCK_PALETTES,
  getReadablePaletteAccent,
  resolveMatchPaletteState,
  type ResolvedMatchPalette,
  type TunedPuckPaletteId,
} from '@/services/games/gamePuckPalettes';

function renderDotsBoardPreview(preview: ResolvedMatchPalette, p1Initial: string, p2Initial: string) {
  const c1 = getReadablePaletteAccent(preview.p1Color, 'dark');
  const c2 = getReadablePaletteAccent(preview.p2Color, 'dark');
  return (
    <View style={dotsPreviewStyles.miniBoard}>
      {/* Left claimed box (P1) */}
      <View
        style={[
          dotsPreviewStyles.boxCell,
          {
            backgroundColor: `${c1}42`,
            borderTopColor: c1,
            borderLeftColor: c1,
            borderBottomColor: c1,
            borderRightColor: c1,
          },
        ]}
      >
        <Text style={[dotsPreviewStyles.boxInitial, { color: c1 }]}>{p1Initial}</Text>
      </View>
      {/* Right box (P2 with one incomplete dashed/faint edge to show open vs completed state) */}
      <View
        style={[
          dotsPreviewStyles.boxCell,
          {
            backgroundColor: `${c2}22`,
            borderTopColor: c2,
            borderRightColor: c2,
            borderBottomColor: 'rgba(255,255,255,0.28)',
            borderLeftColor: c2,
            borderStyle: 'solid',
          },
        ]}
      >
        <View style={[dotsPreviewStyles.incompleteEdge]} />
        <Text style={[dotsPreviewStyles.boxInitial, { color: c2 }]}>{p2Initial}</Text>
      </View>
      {/* Corner grid dots */}
      {[0, 1, 2].map((col) =>
        [0, 1].map((row) => (
          <View
            key={`${col}-${row}`}
            style={[
              dotsPreviewStyles.dot,
              { left: col * 21 - 2.5, top: row * 21 - 2.5 },
            ]}
          />
        )),
      )}
    </View>
  );
}

function renderGameStyleArt(
  gameType: string | undefined,
  preview: ResolvedMatchPalette,
  p1Label: string,
  p2Label: string,
) {
  const p1Initial = (p1Label.trim()[0] || 'A').toUpperCase();
  const p2Initial = (p2Label.trim()[0] || 'B').toUpperCase();

  if (gameType === 'dots') {
    return renderDotsBoardPreview(preview, p1Initial, p2Initial);
  }
  if (gameType === 'tictactoe') {
    const c1 = getReadablePaletteAccent(preview.p1Color, 'dark');
    const c2 = getReadablePaletteAccent(preview.p2Color, 'dark');
    return (
      <View style={styles.previewArtRow}>
        <Text style={[dotsPreviewStyles.xoGlyph, { color: c1 }]}>✕</Text>
        <Text style={dotsPreviewStyles.xoSep}>/</Text>
        <Text style={[dotsPreviewStyles.xoGlyph, { color: c2 }]}>○</Text>
      </View>
    );
  }
  if (gameType === 'ludo' || gameType === 'snakes') {
    const c1 = getReadablePaletteAccent(preview.p1Color, 'dark');
    const c2 = getReadablePaletteAccent(preview.p2Color, 'dark');
    return (
      <View style={[styles.previewArtRow, { gap: 6 }]}>
        <View style={[dotsPreviewStyles.pinHead, { backgroundColor: c1, borderColor: preview.p1Color.highlight }]} />
        <View style={[dotsPreviewStyles.pinHead, { backgroundColor: c2, borderColor: preview.p2Color.highlight }]} />
      </View>
    );
  }
  if (gameType === 'airhockey') {
    return (
      <View style={[styles.previewArtRow, { gap: 8 }]}>
        <View style={[dotsPreviewStyles.malletRing, { backgroundColor: preview.p1Color.primary, borderColor: preview.p1Color.hudBorder }]}>
          <View style={dotsPreviewStyles.malletKnob} />
        </View>
        <View style={[dotsPreviewStyles.malletRing, { backgroundColor: preview.p2Color.primary, borderColor: preview.p2Color.hudBorder }]}>
          <View style={dotsPreviewStyles.malletKnob} />
        </View>
      </View>
    );
  }
  if (gameType === 'chess') {
    return (
      <View style={[styles.previewArtRow, { gap: 8 }]}>
        <Text style={[dotsPreviewStyles.chessGlyph, { color: preview.p1Color.primary }]}>♔</Text>
        <Text style={[dotsPreviewStyles.chessGlyph, { color: preview.p2Color.primary }]}>♛</Text>
      </View>
    );
  }
  if (gameType === 'cardmatch') {
    return (
      <View style={styles.previewArtRow}>
        <View style={[dotsPreviewStyles.miniCard, { backgroundColor: preview.p1Color.primary, borderColor: preview.p1Color.hudBorder }]} />
        <View style={[dotsPreviewStyles.miniCard, { backgroundColor: preview.p2Color.primary, borderColor: preview.p2Color.hudBorder, marginLeft: -5, transform: [{ rotate: '9deg' }] }]} />
      </View>
    );
  }
  if (gameType === 'rope') {
    return (
      <View style={[styles.previewArtRow, { gap: 2 }]}>
        <View style={[dotsPreviewStyles.ropeCap, { backgroundColor: preview.p1Color.primary }]} />
        <View style={dotsPreviewStyles.ropeLine} />
        <View style={[dotsPreviewStyles.ropeCap, { backgroundColor: preview.p2Color.primary }]} />
      </View>
    );
  }
  // Carrom (and Connect4 disc style)
  const showQueen = !gameType || gameType === 'carrom';
  return (
    <View style={styles.previewArtRow}>
      <View
        style={[
          styles.previewDisc,
          {
            backgroundColor: preview.p1Color.primary,
            borderColor: preview.p1Color.hudBorder,
          },
        ]}
      >
        <View
          style={[
            styles.previewDiscInner,
            { backgroundColor: preview.p1Color.centerFill, borderColor: preview.p1Color.rim },
          ]}
        />
      </View>
      <View
        style={[
          styles.previewDisc,
          {
            backgroundColor: preview.p2Color.primary,
            borderColor: preview.p2Color.hudBorder,
            marginLeft: -8,
          },
        ]}
      >
        <View
          style={[
            styles.previewDiscInner,
            { backgroundColor: preview.p2Color.centerFill, borderColor: preview.p2Color.rim },
          ]}
        />
      </View>
      {showQueen && (
        <View
          style={[
            styles.previewQueenDot,
            {
              backgroundColor: preview.queen.primary,
              borderColor: preview.queen.outerGoldRing,
            },
          ]}
        />
      )}
    </View>
  );
}

interface MatchPalettePickerProps {
  paletteId: TunedPuckPaletteId;
  swapped: boolean;
  p1Label?: string;
  p2Label?: string;
  gameType?: string;
  compact?: boolean;
  onSelectPalette: (paletteId: TunedPuckPaletteId, swapped: boolean) => void;
}

function getStyleHeading(gameType?: string): string {
  switch (gameType) {
    case 'carrom':
      return 'Puck & Queen Style';
    case 'airhockey':
      return 'Paddle & Puck Style';
    case 'chess':
      return 'Piece Accent Style';
    case 'ludo':
    case 'snakes':
      return 'Token Color Style';
    case 'connect4':
      return 'Disc Color Style';
    case 'tictactoe':
      return 'Mark Color Style';
    case 'dots':
      return 'Line & Box Style';
    case 'cardmatch':
      return 'Player Color Style';
    case 'rope':
      return 'Team Color Style';
    default:
      return 'Puck / Piece Style';
  }
}

export const MatchPalettePicker = React.memo(function MatchPalettePicker({
  paletteId,
  swapped,
  p1Label = 'P1',
  p2Label = 'P2',
  gameType,
  compact = false,
  onSelectPalette,
}: MatchPalettePickerProps) {
  const active = resolveMatchPaletteState(paletteId, swapped);
  const heading = getStyleHeading(gameType);
  const showQueen = !gameType || gameType === 'carrom';

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <View style={styles.topRow}>
        <View style={styles.headingCol}>
          <Text style={styles.title} numberOfLines={1}>
            {heading}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {active.preset.label} · Synced live
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => onSelectPalette(active.paletteId, !swapped)}
          activeOpacity={0.82}
          style={[styles.swapBtn, swapped && styles.swapBtnActive]}
          accessibilityRole="button"
          accessibilityLabel={`Swap ${p1Label} and ${p2Label} piece colors`}
        >
          <Ionicons name="swap-horizontal" size={14} color={swapped ? '#0B1120' : '#FEF08A'} />
          <Text style={[styles.swapTxt, swapped && styles.swapTxtActive]} numberOfLines={1}>
            Swap Sides
          </Text>
        </TouchableOpacity>
      </View>

      {/* Active Assignment Preview Strip */}
      <View style={styles.previewRow}>
        <View style={styles.previewItem}>
          {gameType === 'dots' ? (
            <View
              style={[
                dotsPreviewStyles.badgeLineBox,
                {
                  backgroundColor: `${getReadablePaletteAccent(active.p1Color, 'dark')}38`,
                  borderColor: getReadablePaletteAccent(active.p1Color, 'dark'),
                },
              ]}
            />
          ) : (
            <View
              style={[
                styles.swatchDot,
                {
                  backgroundColor: active.p1Color.primary,
                  borderColor: active.p1Color.hudBorder,
                },
              ]}
            />
          )}
          <Text style={styles.previewLabel} numberOfLines={1}>
            {p1Label}
          </Text>
        </View>
        <Text style={styles.vsSep}>vs</Text>
        <View style={styles.previewItem}>
          {gameType === 'dots' ? (
            <View
              style={[
                dotsPreviewStyles.badgeLineBox,
                {
                  backgroundColor: `${getReadablePaletteAccent(active.p2Color, 'dark')}38`,
                  borderColor: getReadablePaletteAccent(active.p2Color, 'dark'),
                },
              ]}
            />
          ) : (
            <View
              style={[
                styles.swatchDot,
                {
                  backgroundColor: active.p2Color.primary,
                  borderColor: active.p2Color.hudBorder,
                },
              ]}
            />
          )}
          <Text style={styles.previewLabel} numberOfLines={1}>
            {p2Label}
          </Text>
        </View>
        {showQueen && (
          <View style={styles.previewItem}>
            <View
              style={[
                styles.swatchDot,
                {
                  backgroundColor: active.queen.primary,
                  borderColor: active.queen.outerGoldRing,
                },
              ]}
            />
            <Text style={styles.previewLabel}>Queen</Text>
          </View>
        )}
      </View>

      {/* Explicit fixed-height horizontal ScrollView prevents Yoga vertical stretch blowout */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        nestedScrollEnabled
        style={styles.chipsScrollView}
        contentContainerStyle={styles.chipsScroll}
      >
        {TUNED_PUCK_PALETTES.map((preset) => {
          const selected = preset.id === active.paletteId;
          const preview = resolveMatchPaletteState(preset.id, swapped);
          return (
            <Pressable
              key={preset.id}
              onPress={() => onSelectPalette(preset.id, swapped)}
              style={({ pressed }) => [
                styles.styleCard,
                selected && styles.styleCardSelected,
                pressed && styles.styleCardPressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${preset.label} style`}
            >
              {renderGameStyleArt(gameType, preview, p1Label, p2Label)}
              <Text
                style={[styles.chipLabel, selected && styles.chipLabelSelected]}
                numberOfLines={1}
              >
                {preset.label}
              </Text>
              {selected && (
                <View style={styles.selectedBadge}>
                  <Ionicons name="checkmark" size={10} color="#0B1120" />
                </View>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    flexShrink: 0,
    flexGrow: 0,
    borderRadius: 16,
    padding: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.34)',
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.28)',
    gap: 8,
  },
  wrapCompact: {
    padding: 10,
    gap: 7,
  },
  topRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headingCol: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: '#FEF3C7',
    fontSize: 12.5,
    fontWeight: '900',
  },
  subtitle: {
    color: 'rgba(253, 230, 196, 0.78)',
    fontSize: 10.5,
    fontWeight: '600',
    marginTop: 1,
  },
  swapBtn: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(253, 224, 71, 0.44)',
  },
  swapBtnActive: {
    backgroundColor: '#FDE047',
    borderColor: '#FEF9C3',
  },
  swapTxt: {
    color: '#FEF08A',
    fontSize: 11,
    fontWeight: '900',
  },
  swapTxtActive: {
    color: '#0B1120',
  },
  previewRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.24)',
  },
  previewItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: 120,
  },
  swatchDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    flexShrink: 0,
  },
  previewLabel: {
    color: '#FFFBEB',
    fontSize: 11,
    fontWeight: '800',
  },
  vsSep: {
    color: 'rgba(255, 255, 255, 0.5)',
    fontSize: 10.5,
    fontWeight: '700',
  },
  chipsScrollView: {
    width: '100%',
    height: 74,
    flexGrow: 0,
    flexShrink: 0,
  },
  chipsScroll: {
    alignItems: 'center',
    gap: 8,
    paddingRight: 8,
    paddingVertical: 2,
  },
  styleCard: {
    width: 126,
    height: 68,
    flexShrink: 0,
    flexGrow: 0,
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: 7,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'space-between',
    position: 'relative',
  },
  styleCardSelected: {
    backgroundColor: 'rgba(250, 204, 21, 0.20)',
    borderColor: '#FDE047',
  },
  styleCardPressed: {
    opacity: 0.84,
    transform: [{ scale: 0.97 }],
  },
  previewArtRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 24,
  },
  previewDisc: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewDiscInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
  },
  previewQueenDot: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    borderWidth: 1.2,
    marginLeft: 5,
  },
  chipLabel: {
    color: '#F3E8D8',
    fontSize: 10.5,
    fontWeight: '700',
    textAlign: 'center',
    width: '100%',
  },
  chipLabelSelected: {
    color: '#FEF08A',
    fontWeight: '900',
  },
  selectedBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FDE047',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

const dotsPreviewStyles = StyleSheet.create({
  badgeLineBox: {
    width: 14,
    height: 14,
    borderRadius: 4,
    borderWidth: 2,
    flexShrink: 0,
  },
  miniBoard: {
    width: 44,
    height: 23,
    flexDirection: 'row',
    position: 'relative',
    marginTop: 2,
  },
  boxCell: {
    width: 21,
    height: 21,
    borderWidth: 2.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxInitial: {
    fontSize: 9,
    fontWeight: '900',
    includeFontPadding: false,
  },
  incompleteEdge: {
    position: 'absolute',
    bottom: -2,
    left: 2,
    right: 2,
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  dot: {
    position: 'absolute',
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#0F172A',
  },
  xoGlyph: {
    fontSize: 17,
    fontWeight: '900',
    includeFontPadding: false,
  },
  xoSep: {
    color: 'rgba(255,255,255,0.42)',
    fontSize: 12,
    marginHorizontal: 4,
    fontWeight: '700',
  },
  pinHead: {
    width: 15,
    height: 18,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    borderWidth: 1.5,
  },
  malletRing: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  malletKnob: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: 'rgba(255,255,255,0.88)',
  },
  chessGlyph: {
    fontSize: 19,
    includeFontPadding: false,
  },
  miniCard: {
    width: 14,
    height: 19,
    borderRadius: 3,
    borderWidth: 1.5,
  },
  ropeCap: {
    width: 8,
    height: 10,
    borderRadius: 3,
  },
  ropeLine: {
    width: 26,
    height: 4,
    backgroundColor: '#F59E0B',
    borderRadius: 2,
  },
});
