import React from 'react';
import { StyleSheet, View } from 'react-native';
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

interface LudoBoardViewProps {
  tokens: LudoToken[];
  movableIds: ReadonlySet<string>;
  size: number;
  onPressToken: (tokenId: string) => void;
}

const CELL = 100;
const BOARD_PX = 1500;

/** Crisp outlined 5-point SVG star matching Screenshot 8! */
const STAR_POINTS = (cx: number, cy: number, outer = 34, inner = 14) => {
  const pts: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const rad = i % 2 === 0 ? outer : inner;
    const ang = (i * Math.PI) / 5 - Math.PI / 2;
    pts.push(`${(cx + Math.cos(ang) * rad).toFixed(1)},${(cy + Math.sin(ang) * rad).toFixed(1)}`);
  }
  return pts.join(' ');
};

/** Authentic vibrant Ludo King colors matching Screenshot 8 */
const CLASSIC_HEX: Record<LudoColor, { main: string; dark: string; light: string }> = {
  red: { main: '#E11D25', dark: '#991B1B', light: '#FCA5A5' },
  green: { main: '#169C3B', dark: '#14532D', light: '#86EFAC' },
  yellow: { main: '#FDD416', dark: '#A16207', light: '#FEF08A' },
  blue: { main: '#1F99F2', dark: '#0369A1', light: '#BAE6FD' },
};

export const LudoBoardView = React.memo(function LudoBoardView({
  tokens,
  movableIds,
  size,
  onPressToken,
}: LudoBoardViewProps) {
  // Group tokens occupying the exact same tile so stacks fan out neatly
  const grouped = new Map<string, LudoToken[]>();
  for (const t of tokens) {
    const [r, c] = getTokenGridCoords(t);
    const key = `${r.toFixed(1)},${c.toFixed(1)}`;
    const list = grouped.get(key) ?? [];
    list.push(t);
    grouped.set(key, list);
  }

  const renderYard = (color: LudoColor, r0: number, c0: number) => {
    const pal = CLASSIC_HEX[color];
    const x = c0 * CELL;
    const y = r0 * CELL;
    return (
      <G key={`yard-${color}`}>
        <Rect x={x} y={y} width={600} height={600} fill={pal.main} />
        {/* Crisp pure white inner home square (exact Screenshot 8!) */}
        <Rect x={x + 86} y={y + 86} width={428} height={428} fill="#FFFFFF" />
        {[
          [x + 190, y + 190],
          [x + 410, y + 190],
          [x + 190, y + 410],
          [x + 410, y + 410],
        ].map(([cx, cy], i) => (
          <Circle key={`slot-${color}-${i}`} cx={cx} cy={cy} r={54} fill={pal.main} />
        ))}
      </G>
    );
  };

  /** Entry lane directional arrow inside the middle edge square (Screenshot 8!) */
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
          strokeWidth={8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </G>
    );
  };

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox={`0 0 ${BOARD_PX} ${BOARD_PX}`}>
        {/* Clean crisp white base */}
        <Rect x={0} y={0} width={BOARD_PX} height={BOARD_PX} fill="#FFFFFF" />

        {/* 4 Corner Home Yards */}
        {renderYard('green', 0, 0)}
        {renderYard('yellow', 0, 9)}
        {renderYard('red', 9, 0)}
        {renderYard('blue', 9, 9)}

        {/* Home stretch columns */}
        {(Object.keys(LUDO_HOME_COLUMNS) as LudoColor[]).map((color) =>
          LUDO_HOME_COLUMNS[color].map(([r, c], idx) => (
            <Rect
              key={`hc-${color}-${idx}`}
              x={c * CELL}
              y={r * CELL}
              width={CELL}
              height={CELL}
              fill={CLASSIC_HEX[color].main}
              stroke="#64748B"
              strokeWidth={3.5}
            />
          )),
        )}

        {/* 52-tile outer ring */}
        {LUDO_MAIN_PATH.map(([r, c], idx) => {
          const isRedStart = idx === 0;
          const isGreenStart = idx === 13;
          const isYellowStart = idx === 26;
          const isBlueStart = idx === 39;
          const fill = isRedStart
            ? CLASSIC_HEX.red.main
            : isGreenStart
              ? CLASSIC_HEX.green.main
              : isYellowStart
                ? CLASSIC_HEX.yellow.main
                : isBlueStart
                  ? CLASSIC_HEX.blue.main
                  : '#FFFFFF';
          const isSafeStar = LUDO_SAFE_INDICES.has(idx) && fill === '#FFFFFF';
          return (
            <G key={`cell-${idx}`}>
              <Rect x={c * CELL} y={r * CELL} width={CELL} height={CELL} fill={fill} stroke="#64748B" strokeWidth={3.5} />
              {isSafeStar && (
                <Polygon
                  points={STAR_POINTS(c * CELL + 50, r * CELL + 50, 34, 14)}
                  fill="none"
                  stroke="#334155"
                  strokeWidth={5}
                  strokeLinejoin="round"
                />
              )}
            </G>
          );
        })}

        {/* Directional entry arrows on home edge middle squares (exact Screenshot 8!) */}
        {renderEntryArrow(0 * CELL, 7 * CELL, CLASSIC_HEX.green.main, 'right')}
        {renderEntryArrow(7 * CELL, 0 * CELL, CLASSIC_HEX.yellow.main, 'down')}
        {renderEntryArrow(14 * CELL, 7 * CELL, CLASSIC_HEX.blue.main, 'left')}
        {renderEntryArrow(7 * CELL, 14 * CELL, CLASSIC_HEX.red.main, 'up')}

        {/* Crisp 4-triangle winning center home (exact Screenshot 8!) */}
        <Polygon points="600,600 900,600 750,750" fill={CLASSIC_HEX.yellow.main} />
        <Polygon points="900,600 900,900 750,750" fill={CLASSIC_HEX.blue.main} />
        <Polygon points="600,900 900,900 750,750" fill={CLASSIC_HEX.red.main} />
        <Polygon points="600,600 600,900 750,750" fill={CLASSIC_HEX.green.main} />
        <Rect x={600} y={600} width={300} height={300} fill="none" stroke="#475569" strokeWidth={4} />

        {/* Glossy Teardrop Map-Pin Pieces (exact Screenshot 8 look!) */}
        {Array.from(grouped.values()).map((stack) =>
          stack.map((token, sIdx) => {
            const [r, c] = getTokenGridCoords(token);
            const count = stack.length;
            const spread = count > 1 ? 26 : 0;
            const ang = (sIdx * Math.PI * 2) / count;
            const cx = c * CELL + 50 + (count > 1 ? Math.cos(ang) * spread : 0);
            const cy = r * CELL + 48 + (count > 1 ? Math.sin(ang) * spread : 0);
            const pal = CLASSIC_HEX[token.color] ?? LUDO_COLORS[token.color];
            const isMovable = movableIds.has(token.id);
            const pinScale = count > 1 ? 0.92 : token.progress === 0 ? 1.48 : 1.15;

            return (
              <G
                key={token.id}
                onPress={() => {
                  if (isMovable) onPressToken(token.id);
                }}
              >
                <PinTokenSvg
                  color={pal.main}
                  darkColor={pal.dark}
                  lightColor={pal.light}
                  cx={cx}
                  cy={cy}
                  scale={pinScale}
                  embedded
                  showBaseRing
                  highlight={isMovable}
                />
              </G>
            );
          }),
        )}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.45)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.4,
    shadowRadius: 18,
    elevation: 14,
  },
});
