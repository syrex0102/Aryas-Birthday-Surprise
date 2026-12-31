import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path, Polygon, Rect } from 'react-native-svg';
import {
  LUDO_COLORS,
  LUDO_HOME_COLUMNS,
  LUDO_MAIN_PATH,
  LUDO_SAFE_INDICES,
  getTokenGridCoords,
  type LudoColor,
  type LudoToken,
} from '@/services/ludo/ludoEngine';
import { PinTokenSvg } from '@/components/games/WhiteDice';
import { useAdaptivePerformance } from '@/modules/adaptive-performance';

export interface LudoColorOverride {
  main: string;
  dark: string;
  light: string;
  tint?: string;
}

interface LudoBoardViewProps {
  tokens: LudoToken[];
  movableIds: ReadonlySet<string>;
  activeMovePhase: boolean;
  hoppingTokenId?: string | null;
  selectedTokenId?: string | null;
  fxEvent?: { key: number; kind: 'capture' | 'safe' | 'home'; row: number; col: number; color: LudoColor } | null;
  colorOverrides?: Partial<Record<LudoColor, LudoColorOverride>>;
  size: number;
  onPressToken: (tokenId: string) => void;
}

const CELL = 100;
const BOARD_PX = 1500;

const STAR_POINTS = (cx: number, cy: number, outer = 34, inner = 14) => {
  const pts: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const rad = i % 2 === 0 ? outer : inner;
    const ang = (i * Math.PI) / 5 - Math.PI / 2;
    pts.push(`${(cx + Math.cos(ang) * rad).toFixed(1)},${(cy + Math.sin(ang) * rad).toFixed(1)}`);
  }
  return pts.join(' ');
};

export const LUDO_CLASSIC_HEX: Record<LudoColor, { main: string; dark: string; light: string; tint: string }> = {
  red: { main: '#E11D25', dark: '#991B1B', light: '#FCA5A5', tint: '#FEE2E2' },
  green: { main: '#16A34A', dark: '#14532D', light: '#86EFAC', tint: '#DCFCE7' },
  yellow: { main: '#FACC15', dark: '#A16207', light: '#FEF08A', tint: '#FEF9C3' },
  blue: { main: '#2563EB', dark: '#1E3A8A', light: '#93C5FD', tint: '#DBEAFE' },
};

const StaticLudoBoard = React.memo(function StaticLudoBoard({
  size,
  colorOverrides,
}: {
  size: number;
  colorOverrides?: Partial<Record<LudoColor, LudoColorOverride>>;
}) {
  const resolveColor = (color: LudoColor) => colorOverrides?.[color] ?? LUDO_CLASSIC_HEX[color];
  const renderYard = (color: LudoColor, r0: number, c0: number) => {
    const pal = resolveColor(color);
    const tintFill = pal.tint ?? LUDO_CLASSIC_HEX[color].tint;
    const x = c0 * CELL;
    const y = r0 * CELL;
    return (
      <G key={`yard-${color}`}>
        <Rect x={x} y={y} width={600} height={600} fill={pal.main} />
        <Rect x={x + 12} y={y + 12} width={576} height={576} rx={18} fill={pal.dark} opacity={0.18} />
        <Rect x={x + 84} y={y + 84} width={432} height={432} rx={26} fill="#FFFFFF" stroke={pal.dark} strokeWidth={5} />
        {[
          [x + 190, y + 190],
          [x + 410, y + 190],
          [x + 190, y + 410],
          [x + 410, y + 410],
        ].map(([cx, cy], i) => (
          <G key={`slot-${color}-${i}`}>
            <Circle cx={cx} cy={cy} r={62} fill={tintFill} stroke={pal.main} strokeWidth={8} />
            <Circle cx={cx} cy={cy} r={44} fill={pal.main} />
            <Circle cx={cx} cy={cy} r={34} fill="none" stroke="#FFFFFF" strokeWidth={3} opacity={0.45} />
          </G>
        ))}
      </G>
    );
  };

  const renderEntryArrow = (x: number, y: number, color: string, dir: 'up' | 'down' | 'left' | 'right') => {
    const cx = x + 50;
    const cy = y + 50;
    const rot = dir === 'right' ? 0 : dir === 'down' ? 90 : dir === 'left' ? 180 : -90;
    return (
      <G transform={`rotate(${rot} ${cx} ${cy})`}>
        <Path
          d={`M ${cx - 22} ${cy} L ${cx + 22} ${cy} M ${cx + 6} ${cy - 16} L ${cx + 24} ${cy} L ${cx + 6} ${cy + 16}`}
          fill="none"
          stroke={color}
          strokeWidth={8.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </G>
    );
  };

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      renderToHardwareTextureAndroid
      shouldRasterizeIOS
    >
      <Svg width={size} height={size} viewBox={`0 0 ${BOARD_PX} ${BOARD_PX}`} style={StyleSheet.absoluteFill}>
      <Rect x={0} y={0} width={BOARD_PX} height={BOARD_PX} fill="#FFFFFF" />

      {renderYard('green', 0, 0)}
      {renderYard('yellow', 0, 9)}
      {renderYard('red', 9, 0)}
      {renderYard('blue', 9, 9)}

      {(Object.keys(LUDO_HOME_COLUMNS) as LudoColor[]).map((color) =>
        LUDO_HOME_COLUMNS[color].map(([r, c], idx) => (
          <Rect
            key={`hc-${color}-${idx}`}
            x={c * CELL}
            y={r * CELL}
            width={CELL}
            height={CELL}
            fill={resolveColor(color).main}
            stroke="#475569"
            strokeWidth={3.5}
          />
        )),
      )}

      {LUDO_MAIN_PATH.map(([r, c], idx) => {
        const isRedStart = idx === 0;
        const isGreenStart = idx === 13;
        const isYellowStart = idx === 26;
        const isBlueStart = idx === 39;
        const fill = isRedStart
          ? resolveColor('red').main
          : isGreenStart
            ? resolveColor('green').main
            : isYellowStart
              ? resolveColor('yellow').main
              : isBlueStart
                ? resolveColor('blue').main
                : '#FFFFFF';
        const isSafeStar = LUDO_SAFE_INDICES.has(idx);
        return (
          <G key={`cell-${idx}`}>
            <Rect x={c * CELL} y={r * CELL} width={CELL} height={CELL} fill={fill} stroke="#64748B" strokeWidth={3.5} />
            {isSafeStar && (
              <Polygon
                points={STAR_POINTS(c * CELL + 50, r * CELL + 50, 34, 14)}
                fill={fill === '#FFFFFF' ? '#F8FAFC' : 'rgba(255,255,255,0.22)'}
                stroke={fill === '#FFFFFF' ? '#334155' : '#FFFFFF'}
                strokeWidth={5}
                strokeLinejoin="round"
              />
            )}
          </G>
        );
      })}

      {renderEntryArrow(0 * CELL, 7 * CELL, resolveColor('green').main, 'right')}
      {renderEntryArrow(7 * CELL, 0 * CELL, resolveColor('yellow').main, 'down')}
      {renderEntryArrow(14 * CELL, 7 * CELL, resolveColor('blue').main, 'left')}
      {renderEntryArrow(7 * CELL, 14 * CELL, resolveColor('red').main, 'up')}

      <Polygon points="600,600 900,600 750,750" fill={resolveColor('yellow').main} stroke="#334155" strokeWidth={3} />
      <Polygon points="900,600 900,900 750,750" fill={resolveColor('blue').main} stroke="#334155" strokeWidth={3} />
      <Polygon points="600,900 900,900 750,750" fill={resolveColor('red').main} stroke="#334155" strokeWidth={3} />
      <Polygon points="600,600 600,900 750,750" fill={resolveColor('green').main} stroke="#334155" strokeWidth={3} />
      <Circle cx={750} cy={750} r={34} fill="#FFFFFF" stroke="#334155" strokeWidth={5} />
      <Polygon points={STAR_POINTS(750, 750, 22, 9)} fill="#FACC15" stroke="#B45309" strokeWidth={2.5} />
    </Svg>
    </View>
  );
});

export const LudoBoardView = React.memo(function LudoBoardView({
  tokens,
  movableIds,
  activeMovePhase,
  hoppingTokenId = null,
  selectedTokenId = null,
  fxEvent = null,
  colorOverrides,
  size,
  onPressToken,
}: LudoBoardViewProps) {
  const perf = useAdaptivePerformance();
  const pulseAnim = useRef(new Animated.Value(0)).current;
  const fxAnim = useRef(new Animated.Value(0)).current;
  const [stackPicker, setStackPicker] = useState<{
    tokens: LudoToken[];
    x: number;
    y: number;
  } | null>(null);

  const hasMovable = movableIds.size > 0;

  useEffect(() => {
    if (!hasMovable) {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 480,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 480,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [hasMovable, perf.tier, pulseAnim]);

  // Clear stack picker whenever movable set changes
  useEffect(() => {
    setStackPicker(null);
  }, [movableIds, activeMovePhase]);

  useEffect(() => {
    if (!fxEvent) return;
    fxAnim.setValue(0);
    Animated.timing(fxAnim, {
      toValue: 1,
      duration: fxEvent.kind === 'home' ? 620 : 480,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [fxEvent, fxAnim]);

  const cellPx = size / 15;

  // Group tokens by exact visual square coordinates so overlapping pieces fan out cleanly
  const positioned = useMemo(() => {
    const grouped = new Map<string, LudoToken[]>();
    for (const t of tokens) {
      const [r, c] = getTokenGridCoords(t);
      const key = `${r.toFixed(2)},${c.toFixed(2)}`;
      const list = grouped.get(key) ?? [];
      list.push(t);
      grouped.set(key, list);
    }

    const result: Array<{
      token: LudoToken;
      centerX: number;
      centerY: number;
      stackCount: number;
      stackTokens: LudoToken[];
      movableStackTokens: LudoToken[];
    }> = [];

    for (const stack of grouped.values()) {
      const count = stack.length;
      const movableStackTokens = stack.filter((t) => movableIds.has(t.id));
      stack.forEach((token, idx) => {
        const [r, c] = getTokenGridCoords(token);
        const baseX = (c + 0.5) * cellPx;
        const baseY = (r + 0.5) * cellPx;
        const spread = count === 2 ? cellPx * 0.24 : count >= 3 ? cellPx * 0.27 : 0;
        const ang = count === 2 ? (idx === 0 ? Math.PI : 0) : (idx * Math.PI * 2) / count - Math.PI / 2;
        result.push({
          token,
          centerX: baseX + (count > 1 ? Math.cos(ang) * spread : 0),
          centerY: baseY + (count > 1 ? Math.sin(ang) * spread * 0.85 : 0),
          stackCount: count,
          stackTokens: stack,
          movableStackTokens,
        });
      });
    }

    // Draw non-movable tokens first, movable on top, hopping on very top
    result.sort((a, b) => {
      const aHop = a.token.id === hoppingTokenId ? 4 : 0;
      const bHop = b.token.id === hoppingTokenId ? 4 : 0;
      const aMov = movableIds.has(a.token.id) ? 2 : 0;
      const bMov = movableIds.has(b.token.id) ? 2 : 0;
      return aHop + aMov + a.centerY * 0.001 - (bHop + bMov + b.centerY * 0.001);
    });

    return result;
  }, [cellPx, hoppingTokenId, movableIds, tokens]);

  const pulseScale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1.24] });
  const pulseOpacity = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.92, 0.35] });
  const bobY = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -3.2] });

  const fxColor = fxEvent
    ? fxEvent.kind === 'capture'
      ? '#EF4444'
      : fxEvent.kind === 'safe'
        ? '#38BDF8'
        : '#FACC15'
    : '#FFFFFF';

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <StaticLudoBoard size={size} />

      {/* Impact / Safe-Zone / Home celebration burst */}
      {fxEvent && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.fxRing,
            {
              left: (fxEvent.col + 0.5) * cellPx - cellPx * 0.8,
              top: (fxEvent.row + 0.5) * cellPx - cellPx * 0.8,
              width: cellPx * 1.6,
              height: cellPx * 1.6,
              borderRadius: cellPx * 0.8,
              borderColor: fxColor,
              backgroundColor: `${fxColor}28`,
              opacity: fxAnim.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.65, 0] }),
              transform: [{ scale: fxAnim.interpolate({ inputRange: [0, 1], outputRange: [0.4, 2.0] }) }],
            },
          ]}
        />
      )}

      {/* Native GPU-aligned Tokens + Exact Touch Hitboxes */}
      {positioned.map(({ token, centerX, centerY, stackCount, movableStackTokens }) => {
        const pal = colorOverrides?.[token.color] ?? LUDO_CLASSIC_HEX[token.color] ?? LUDO_COLORS[token.color];
        const isMovable = movableIds.has(token.id);
        const isSelected = selectedTokenId === token.id;
        const isHopping = hoppingTokenId === token.id;
        const isDimmed = activeMovePhase && !isMovable && !isHopping && token.progress < 57;

        const visualSize = Math.round(
          token.progress === 0
            ? cellPx * 1.18
            : stackCount > 1
              ? cellPx * 0.88
              : cellPx * 1.02,
        );
        // Generous minimum hitbox strictly centered around token base
        const hitSize = Math.max(visualSize, Math.round(cellPx * 1.45), 38);
        const ringDiam = Math.round(
          token.progress === 0 ? cellPx * 1.1 : stackCount > 1 ? cellPx * 0.78 : cellPx * 0.96,
        );

        const handlePress = () => {
          if (!isMovable) return;
          // If multiple DIFFERENT movable tokens share this exact tile, show crisp chooser
          if (movableStackTokens.length > 1) {
            const distinctIds = new Set(movableStackTokens.map((t) => t.id));
            if (distinctIds.size > 1) {
              setStackPicker({
                tokens: movableStackTokens,
                x: Math.max(10, Math.min(size - 166, centerX - 78)),
                y: centerY > size * 0.45 ? centerY - 82 : centerY + 26,
              });
              return;
            }
          }
          setStackPicker(null);
          onPressToken(token.id);
        };

        return (
          <View
            key={token.id}
            pointerEvents={isMovable ? 'box-none' : 'none'}
            style={[
              styles.tokenAnchor,
              {
                left: centerX - hitSize / 2,
                top: centerY - hitSize / 2,
                width: hitSize,
                height: hitSize,
                zIndex: isHopping ? 40 : isSelected ? 35 : isMovable ? 20 : 10,
              },
            ]}
          >
            {/* Concentric pulsing selection indicator centered EXACTLY at token base */}
            {isMovable && (
              <Animated.View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  width: ringDiam,
                  height: ringDiam,
                  borderRadius: ringDiam / 2,
                  borderWidth: isSelected ? 3.5 : 2.8,
                  borderColor: isSelected ? '#FACC15' : '#FFFFFF',
                  backgroundColor: isSelected ? 'rgba(250,204,21,0.34)' : 'rgba(255,255,255,0.28)',
                  opacity: pulseOpacity,
                  transform: [{ scale: pulseScale }],
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 1 },
                  shadowOpacity: 0.45,
                  shadowRadius: 3,
                }}
              />
            )}

            {/* Static crisp dark halo ring so indicator is ALWAYS legible even on white tiles */}
            {isMovable && (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  width: ringDiam + 3,
                  height: ringDiam + 3,
                  borderRadius: (ringDiam + 3) / 2,
                  borderWidth: 2,
                  borderColor: isSelected ? '#B45309' : '#0F172A',
                  opacity: 0.78,
                }}
              />
            )}

            <Pressable
              onPress={handlePress}
              disabled={!isMovable}
              accessibilityRole="button"
              accessibilityLabel={`${LUDO_COLORS[token.color].label} token ${token.slotIndex + 1}${isMovable ? ', movable' : ''}`}
              style={({ pressed }) => [
                styles.tokenPressable,
                {
                  width: hitSize,
                  height: hitSize,
                  transform: [
                    { scale: isHopping ? 1.22 : pressed && isMovable ? 0.92 : 1 },
                    { translateY: isHopping ? -8 : 0 },
                  ],
                },
              ]}
            >
              <Animated.View
                pointerEvents="none"
                style={{
                  transform: [{ translateY: isMovable && !isHopping ? bobY : 0 }],
                  marginTop: -visualSize * 0.4,
                }}
              >
                <PinTokenSvg
                  color={pal.main}
                  darkColor={pal.dark}
                  lightColor={pal.light}
                  size={visualSize}
                  showBaseRing
                  highlight={isMovable}
                  selected={isSelected}
                  dimmed={isDimmed}
                />
              </Animated.View>
            </Pressable>
          </View>
        );
      })}

      {/* Floating Stack Token Chooser for overlapping legal tokens */}
      {stackPicker && (
        <View style={styles.pickerBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setStackPicker(null)} />
          <View style={[styles.pickerCard, { left: stackPicker.x, top: stackPicker.y }]}>
            <Text style={styles.pickerTitle}>Choose Token</Text>
            <View style={styles.pickerRow}>
              {stackPicker.tokens.map((t) => {
                const pal = colorOverrides?.[t.color] ?? LUDO_CLASSIC_HEX[t.color];
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => {
                      setStackPicker(null);
                      onPressToken(t.id);
                    }}
                    style={[styles.pickerBtn, { borderColor: pal.main }]}
                  >
                    <PinTokenSvg color={pal.main} darkColor={pal.dark} lightColor={pal.light} size={26} showBaseRing={false} />
                    <Text style={styles.pickerBtnText}>#{t.slotIndex + 1}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.42,
    shadowRadius: 16,
    elevation: 14,
  },
  tokenAnchor: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tokenPressable: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fxRing: {
    position: 'absolute',
    borderWidth: 4,
    zIndex: 32,
  },
  pickerBackdrop: {
    ...StyleSheet.absoluteFill,
    zIndex: 60,
  },
  pickerCard: {
    position: 'absolute',
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#FACC15',
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 5,
    minWidth: 150,
    alignItems: 'center',
  },
  pickerTitle: {
    color: '#FEF08A',
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  pickerRow: {
    flexDirection: 'row',
    gap: 6,
  },
  pickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1.5,
  },
  pickerBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
  },
});
