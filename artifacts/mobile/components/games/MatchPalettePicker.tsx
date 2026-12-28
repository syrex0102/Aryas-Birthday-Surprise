import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  TUNED_PUCK_PALETTES,
  resolveMatchPaletteState,
  type TunedPuckPaletteId,
} from '@/services/games/gamePuckPalettes';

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
          <View
            style={[
              styles.swatchDot,
              {
                backgroundColor: active.p1Color.primary,
                borderColor: active.p1Color.hudBorder,
              },
            ]}
          />
          <Text style={styles.previewLabel} numberOfLines={1}>
            {p1Label}
          </Text>
        </View>
        <Text style={styles.vsSep}>vs</Text>
        <View style={styles.previewItem}>
          <View
            style={[
              styles.swatchDot,
              {
                backgroundColor: active.p2Color.primary,
                borderColor: active.p2Color.hudBorder,
              },
            ]}
          />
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
    height: 68,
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
    width: 118,
    height: 62,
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
