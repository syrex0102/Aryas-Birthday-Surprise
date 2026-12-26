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
  compact?: boolean;
  onSelectPalette: (paletteId: TunedPuckPaletteId, swapped: boolean) => void;
}

export const MatchPalettePicker = React.memo(function MatchPalettePicker({
  paletteId,
  swapped,
  p1Label = 'P1',
  p2Label = 'P2',
  compact = false,
  onSelectPalette,
}: MatchPalettePickerProps) {
  const active = resolveMatchPaletteState(paletteId, swapped);

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <View style={styles.topRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title}>Puck / Piece Style</Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {active.preset.label} · Synced across both devices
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
          <Text style={[styles.swapTxt, swapped && styles.swapTxtActive]}>
            {p1Label} ⇄ {p2Label}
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
          <Text style={styles.previewLabel}>{p1Label}</Text>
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
          <Text style={styles.previewLabel}>{p2Label}</Text>
        </View>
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
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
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
                styles.chip,
                selected && styles.chipSelected,
                pressed && { opacity: 0.84, transform: [{ scale: 0.97 }] },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${preset.label} style`}
            >
              <View style={styles.pairDots}>
                <View
                  style={[
                    styles.miniDot,
                    {
                      backgroundColor: preview.p1Color.primary,
                      borderColor: preview.p1Color.hudBorder,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.miniDot,
                    {
                      backgroundColor: preview.p2Color.primary,
                      borderColor: preview.p2Color.hudBorder,
                      marginLeft: -4,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]} numberOfLines={1}>
                {preset.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 16,
    padding: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.34)',
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.28)',
    gap: 9,
  },
  wrapCompact: {
    padding: 10,
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  },
  swapBtn: {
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.24)',
  },
  previewItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  swatchDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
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
  chipsScroll: {
    gap: 7,
    paddingRight: 6,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  chipSelected: {
    backgroundColor: 'rgba(250, 204, 21, 0.22)',
    borderColor: '#FDE047',
  },
  pairDots: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  miniDot: {
    width: 13,
    height: 13,
    borderRadius: 6.5,
    borderWidth: 1.2,
  },
  chipLabel: {
    color: '#F3E8D8',
    fontSize: 11,
    fontWeight: '700',
  },
  chipLabelSelected: {
    color: '#FEF08A',
    fontWeight: '900',
  },
});
