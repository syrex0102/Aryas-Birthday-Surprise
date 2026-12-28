/**
 * Botanical vector library for all 11 individually recognizable flower species.
 * Renders BOTH crisp static catalog thumbnails and multi-layered Reanimated
 * budding/unfolding flower heads (with zero per-frame SVG string allocation).
 */
import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import {
  getFlowerColorVariant,
  type FlowerColorVariant,
  type FlowerSpeciesId,
  type StemFoliagePalette,
} from '@/services/flowers/flowerCatalog';

interface HeadLayersProps {
  colors: FlowerColorVariant;
  uid: string;
  part: 'outer' | 'inner';
}

function RoseHeadLayer({ colors, uid, part }: HeadLayersProps) {
  if (part === 'outer') {
    const outerAngles = [0, 72, 144, 216, 288];
    const midAngles = [36, 108, 180, 252, 324];
    return (
      <G>
        <Defs>
          <RadialGradient id={`rp-${uid}`} cx="50%" cy="38%" r="62%">
            <Stop offset="0%" stopColor={colors.petalHighlight} />
            <Stop offset="55%" stopColor={colors.petalPrimary} />
            <Stop offset="100%" stopColor={colors.petalSecondary} />
          </RadialGradient>
        </Defs>
        {outerAngles.map((deg) => (
          <Path
            key={`ro-${deg}`}
            d="M0,-6 C-16,-14 -24,-34 -12,-46 C-4,-52 4,-52 12,-46 C24,-34 16,-14 0,-6 Z"
            fill={`url(#rp-${uid})`}
            stroke={colors.petalEdge}
            strokeWidth={0.9}
            transform={`rotate(${deg})`}
          />
        ))}
        {midAngles.map((deg) => (
          <Path
            key={`rm-${deg}`}
            d="M0,-4 C-13,-11 -18,-28 -9,-37 C-2,-42 2,-42 9,-37 C18,-28 13,-11 0,-4 Z"
            fill={colors.petalPrimary}
            stroke={colors.petalSecondary}
            strokeWidth={0.8}
            opacity={0.96}
            transform={`rotate(${deg})`}
          />
        ))}
      </G>
    );
  }
  return (
    <G>
      {[18, 108, 198, 288].map((deg) => (
        <Path
          key={`ri-${deg}`}
          d="M0,-2 C-9,-7 -13,-19 -6,-24 C0,-27 6,-27 9,-22 C13,-15 8,-6 0,-2 Z"
          fill={colors.petalSecondary}
          stroke={colors.petalHighlight}
          strokeWidth={0.75}
          transform={`rotate(${deg})`}
        />
      ))}
      <Path
        d="M-7,2 C-9,-6 -2,-11 4,-8 C9,-5 8,4 2,7 C-4,9 -8,6 -6,0"
        fill={colors.centerPrimary}
        stroke={colors.petalHighlight}
        strokeWidth={1.1}
      />
      <Circle cx={0} cy={-1} r={3.5} fill={colors.centerSecondary} />
    </G>
  );
}

/**
 * Authentic Chafa / Frangipani / Plumeria:
 * Five subtly overlapping, obliquely cupped, smoothly rounded waxy petals
 * radiating in a gentle pinwheel with signature warm golden-orange center eye.
 */
function ChafaHeadLayer({ colors, uid, part }: HeadLayersProps) {
  if (part === 'outer') {
    const angles = [0, 72, 144, 216, 288];
    return (
      <G>
        <Defs>
          <RadialGradient id={`chafa-eye-${uid}`} cx="50%" cy="50%" r="55%">
            <Stop offset="0%" stopColor={colors.centerSecondary} />
            <Stop offset="48%" stopColor={colors.centerPrimary} />
            <Stop offset="100%" stopColor={colors.petalPrimary} stopOpacity={0} />
          </RadialGradient>
          <SvgLinearGradient id={`chafa-p-${uid}`} x1="18%" y1="92%" x2="82%" y2="8%">
            <Stop offset="0%" stopColor={colors.petalSecondary} />
            <Stop offset="36%" stopColor={colors.petalPrimary} />
            <Stop offset="100%" stopColor={colors.petalHighlight} />
          </SvgLinearGradient>
        </Defs>
        {angles.map((deg) => (
          <G key={`cf-${deg}`} transform={`rotate(${deg})`}>
            {/* Asymmetric left-curled waxy Plumeria petal overlapping neighbor's margin */}
            <Path
              d="M-1,-3 C-10,-12 -18,-27 -13,-40 C-8,-50 5,-52 14,-44 C22,-36 19,-18 6,-5 Z"
              fill={`url(#chafa-p-${uid})`}
              stroke={colors.petalEdge}
              strokeWidth={0.85}
            />
            {/* Soft curled rim crease giving Plumeria petals their sculptural depth */}
            <Path
              d="M-6,-14 C-10,-25 -8,-37 -1,-43"
              fill="none"
              stroke={colors.petalHighlight}
              strokeWidth={1.2}
              strokeLinecap="round"
              opacity={0.7}
            />
            <Path
              d="M2,-10 C6,-22 5,-34 1,-41"
              fill="none"
              stroke={colors.petalSecondary}
              strokeWidth={0.9}
              strokeLinecap="round"
              opacity={0.42}
            />
          </G>
        ))}
      </G>
    );
  }
  return (
    <G>
      {/* Characteristic warm Chafa golden-saffron throat radiating gently onto base of all 5 petals */}
      {[0, 72, 144, 216, 288].map((deg) => (
        <Path
          key={`ce-${deg}`}
          d="M0,0 C-5,-8 -6,-16 -1,-20 C4,-18 6,-10 2,0 Z"
          fill={colors.centerPrimary}
          opacity={0.72}
          transform={`rotate(${deg})`}
        />
      ))}
      <Circle cx={0} cy={0} r={9.5} fill={colors.centerPrimary} />
      <Circle cx={0} cy={0} r={5.4} fill={colors.centerSecondary} opacity={0.88} />
      <Circle cx={0} cy={0} r={2.2} fill="#FFFBEB" opacity={0.9} />
    </G>
  );
}

function SakuraHeadLayer({ colors, uid, part }: HeadLayersProps) {
  if (part === 'outer') {
    const angles = [0, 72, 144, 216, 288];
    return (
      <G>
        <Defs>
          <SvgLinearGradient id={`sak-${uid}`} x1="50%" y1="100%" x2="50%" y2="0%">
            <Stop offset="0%" stopColor={colors.petalSecondary} />
            <Stop offset="62%" stopColor={colors.petalPrimary} />
            <Stop offset="100%" stopColor={colors.petalHighlight} />
          </SvgLinearGradient>
        </Defs>
        {angles.map((deg) => (
          <Path
            key={`sk-${deg}`}
            // Iconic Sakura heart-notched petal apex
            d="M0,-4 C-9,-14 -16,-28 -11,-39 C-8,-45 -3,-45 0,-39 C3,-45 8,-45 11,-39 C16,-28 9,-14 0,-4 Z"
            fill={`url(#sak-${uid})`}
            stroke={colors.petalEdge}
            strokeWidth={0.75}
            transform={`rotate(${deg})`}
          />
        ))}
      </G>
    );
  }
  const stamens = [0, 36, 72, 108, 144, 180, 216, 252, 288, 324];
  return (
    <G>
      <Circle cx={0} cy={0} r={6.5} fill={colors.centerPrimary} opacity={0.85} />
      {stamens.map((deg) => (
        <G key={`ss-${deg}`} transform={`rotate(${deg})`}>
          <Line x1={0} y1={-3} x2={0} y2={-13} stroke={colors.petalHighlight} strokeWidth={0.9} />
          <Circle cx={0} cy={-14} r={1.6} fill={colors.centerSecondary} />
        </G>
      ))}
      <Circle cx={0} cy={0} r={3} fill={colors.centerSecondary} />
    </G>
  );
}

function TulipHeadLayer({ colors, uid, part }: HeadLayersProps) {
  if (part === 'outer') {
    return (
      <G>
        <Defs>
          <SvgLinearGradient id={`tul-${uid}`} x1="50%" y1="100%" x2="50%" y2="0%">
            <Stop offset="0%" stopColor={colors.petalSecondary} />
            <Stop offset="55%" stopColor={colors.petalPrimary} />
            <Stop offset="100%" stopColor={colors.petalHighlight} />
          </SvgLinearGradient>
        </Defs>
        {/* Left cupped wing */}
        <Path
          d="M-2,16 C-24,10 -29,-20 -17,-44 C-11,-32 -4,-18 -2,16 Z"
          fill={colors.petalSecondary}
          stroke={colors.petalEdge}
          strokeWidth={0.9}
        />
        {/* Right cupped wing */}
        <Path
          d="M2,16 C24,10 29,-20 17,-44 C11,-32 4,-18 2,16 Z"
          fill={colors.petalSecondary}
          stroke={colors.petalEdge}
          strokeWidth={0.9}
        />
        {/* Center chalice petal */}
        <Path
          d="M0,18 C-19,14 -21,-22 0,-46 C21,-22 19,14 0,18 Z"
          fill={`url(#tul-${uid})`}
          stroke={colors.petalHighlight}
          strokeWidth={0.9}
        />
      </G>
    );
  }
  return (
    <G>
      <Path
        d="M-8,-14 C-4,-28 4,-28 8,-14"
        fill="none"
        stroke={colors.centerPrimary}
        strokeWidth={2}
        opacity={0.75}
      />
      <Circle cx={0} cy={-16} r={3.2} fill={colors.centerSecondary} opacity={0.85} />
    </G>
  );
}

function LilyHeadLayer({ colors, uid, part }: HeadLayersProps) {
  if (part === 'outer') {
    const angles = [0, 60, 120, 180, 240, 300];
    return (
      <G>
        <Defs>
          <SvgLinearGradient id={`lil-${uid}`} x1="50%" y1="100%" x2="50%" y2="0%">
            <Stop offset="0%" stopColor={colors.petalSecondary} />
            <Stop offset="45%" stopColor={colors.petalPrimary} />
            <Stop offset="100%" stopColor={colors.petalHighlight} />
          </SvgLinearGradient>
        </Defs>
        {angles.map((deg) => (
          <G key={`ll-${deg}`} transform={`rotate(${deg})`}>
            <Path
              d="M0,-2 C-9,-14 -12,-34 0,-49 C12,-34 9,-14 0,-2 Z"
              fill={`url(#lil-${uid})`}
              stroke={colors.petalEdge}
              strokeWidth={0.8}
            />
            <Line
              x1={0}
              y1={-7}
              x2={0}
              y2={-38}
              stroke={colors.centerPrimary}
              strokeWidth={1.1}
              opacity={0.55}
            />
          </G>
        ))}
      </G>
    );
  }
  const stamens = [15, 75, 135, 195, 255, 315];
  return (
    <G>
      <Circle cx={0} cy={0} r={5} fill={colors.centerPrimary} />
      {stamens.map((deg) => (
        <G key={`ls-${deg}`} transform={`rotate(${deg})`}>
          <Path d="M0,0 Q3,-12 0,-22" stroke="#D9F99D" strokeWidth={1.2} fill="none" />
          <Ellipse cx={0} cy={-23} rx={3} ry={1.5} fill={colors.centerSecondary} />
        </G>
      ))}
    </G>
  );
}

function DaisyHeadLayer({ colors, uid, part }: HeadLayersProps) {
  if (part === 'outer') {
    const rays = Array.from({ length: 16 }, (_, idx) => idx * 22.5);
    return (
      <G>
        {rays.map((deg) => (
          <Path
            key={`dy-${deg}`}
            d="M0,-6 C-4.2,-20 -4.5,-39 0,-46 C4.5,-39 4.2,-20 0,-6 Z"
            fill={deg % 45 === 0 ? colors.petalPrimary : colors.petalHighlight}
            stroke={colors.petalEdge}
            strokeWidth={0.65}
            transform={`rotate(${deg})`}
          />
        ))}
      </G>
    );
  }
  return (
    <G>
      <Circle cx={0} cy={0} r={12.5} fill={colors.centerPrimary} />
      <Circle cx={0} cy={0} r={9} fill={colors.centerSecondary} opacity={0.45} />
      {[-4, 0, 4].map((x) =>
        [-4, 0, 4].map((y) =>
          Math.abs(x) + Math.abs(y) <= 5 ? (
            <Circle key={`ds-${x}-${y}`} cx={x} cy={y} r={1.1} fill="#FEF3C7" opacity={0.85} />
          ) : null,
        ),
      )}
    </G>
  );
}

function SunflowerHeadLayer({ colors, uid, part }: HeadLayersProps) {
  if (part === 'outer') {
    const backRays = Array.from({ length: 12 }, (_, i) => i * 30 + 15);
    const frontRays = Array.from({ length: 12 }, (_, i) => i * 30);
    return (
      <G>
        {backRays.map((deg) => (
          <Path
            key={`sb-${deg}`}
            d="M0,-12 C-5.5,-24 -6,-40 0,-51 C6,-40 5.5,-24 0,-12 Z"
            fill={colors.petalSecondary}
            stroke={colors.petalEdge}
            strokeWidth={0.7}
            transform={`rotate(${deg})`}
          />
        ))}
        {frontRays.map((deg) => (
          <Path
            key={`sf-${deg}`}
            d="M0,-12 C-5.5,-24 -5.5,-42 0,-52 C5.5,-42 5.5,-24 0,-12 Z"
            fill={colors.petalPrimary}
            stroke={colors.petalHighlight}
            strokeWidth={0.7}
            transform={`rotate(${deg})`}
          />
        ))}
      </G>
    );
  }
  return (
    <G>
      <Defs>
        <RadialGradient id={`sfc-${uid}`} cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor={colors.centerPrimary} />
          <Stop offset="75%" stopColor={colors.centerSecondary} />
          <Stop offset="100%" stopColor="#2A0E03" />
        </RadialGradient>
      </Defs>
      <Circle cx={0} cy={0} r={17.5} fill={`url(#sfc-${uid})`} stroke="#F59E0B" strokeWidth={1.2} />
      {Array.from({ length: 10 }, (_, idx) => {
        const a = idx * 2.4;
        const r = 4 + idx * 1.1;
        return (
          <Circle
            key={`sd-${idx}`}
            cx={Math.cos(a) * r}
            cy={Math.sin(a) * r}
            r={1.3}
            fill="#FDE68A"
            opacity={0.7}
          />
        );
      })}
    </G>
  );
}

function LavenderHeadLayer({ colors, uid, part }: HeadLayersProps) {
  const tiers = [-36, -26, -16, -6, 4];
  if (part === 'outer') {
    return (
      <G>
        <Line x1={0} y1={14} x2={0} y2={-42} stroke="#4D7C5F" strokeWidth={2.4} />
        {tiers.map((y, idx) => (
          <G key={`lv-${idx}`} transform={`translate(0, ${y})`}>
            <Ellipse cx={-6} cy={0} rx={5.2} ry={3.4} fill={colors.petalPrimary} transform="rotate(-24 -6 0)" />
            <Ellipse cx={6} cy={0} rx={5.2} ry={3.4} fill={colors.petalSecondary} transform="rotate(24 6 0)" />
          </G>
        ))}
        <Ellipse cx={0} cy={-44} rx={4.5} ry={6.5} fill={colors.petalHighlight} />
      </G>
    );
  }
  return (
    <G>
      {tiers.map((y, idx) => (
        <Ellipse
          key={`lvc-${idx}`}
          cx={0}
          cy={y - 2}
          rx={4.5}
          ry={3.2}
          fill={idx % 2 === 0 ? colors.petalHighlight : colors.petalPrimary}
          stroke={colors.petalEdge}
          strokeWidth={0.5}
        />
      ))}
    </G>
  );
}

function OrchidHeadLayer({ colors, uid, part }: HeadLayersProps) {
  if (part === 'outer') {
    return (
      <G>
        <Defs>
          <RadialGradient id={`orc-${uid}`} cx="50%" cy="50%" r="58%">
            <Stop offset="0%" stopColor={colors.petalHighlight} />
            <Stop offset="65%" stopColor={colors.petalPrimary} />
            <Stop offset="100%" stopColor={colors.petalSecondary} />
          </RadialGradient>
        </Defs>
        {/* Dorsal + lower sepals */}
        <Ellipse cx={0} cy={-26} rx={13} ry={22} fill={colors.petalSecondary} stroke={colors.petalEdge} strokeWidth={0.8} />
        <Ellipse cx={-15} cy={22} rx={12} ry={18} fill={colors.petalSecondary} transform="rotate(-24 -15 22)" />
        <Ellipse cx={15} cy={22} rx={12} ry={18} fill={colors.petalSecondary} transform="rotate(24 15 22)" />
        {/* Broad lateral moth wings */}
        <Path
          d="M-3,-2 C-24,-20 -46,-14 -44,6 C-42,22 -16,18 -3,4 Z"
          fill={`url(#orc-${uid})`}
          stroke={colors.petalEdge}
          strokeWidth={0.9}
        />
        <Path
          d="M3,-2 C24,-20 46,-14 44,6 C42,22 16,18 3,4 Z"
          fill={`url(#orc-${uid})`}
          stroke={colors.petalEdge}
          strokeWidth={0.9}
        />
      </G>
    );
  }
  return (
    <G>
      {/* Ornate speckled central labellum / lip */}
      <Path
        d="M0,-6 C-11,-3 -13,12 -6,19 C-2,23 2,23 6,19 C13,12 11,-3 0,-6 Z"
        fill={colors.centerSecondary}
        stroke={colors.centerPrimary}
        strokeWidth={1.1}
      />
      <Circle cx={0} cy={1} r={4.8} fill={colors.centerPrimary} />
      <Circle cx={-2.5} cy={11} r={1.3} fill={colors.centerPrimary} />
      <Circle cx={2.5} cy={11} r={1.3} fill={colors.centerPrimary} />
    </G>
  );
}

function HydrangeaHeadLayer({ colors, uid, part }: HeadLayersProps) {
  const florets = [
    { x: -19, y: -14, r: 0, s: 0.9 },
    { x: 18, y: -15, r: 22, s: 0.9 },
    { x: -24, y: 6, r: -14, s: 0.88 },
    { x: 23, y: 7, r: 16, s: 0.88 },
    { x: -8, y: -27, r: 10, s: 0.92 },
    { x: 10, y: -25, r: -12, s: 0.92 },
    { x: 0, y: 20, r: 6, s: 0.9 },
  ];
  const innerFlorets = [
    { x: 0, y: -8, r: 12, s: 1.05 },
    { x: -11, y: 5, r: -20, s: 0.98 },
    { x: 11, y: 5, r: 18, s: 0.98 },
  ];
  const list = part === 'outer' ? florets : innerFlorets;
  return (
    <G>
      {list.map((f, idx) => (
        <G key={`hy-${part}-${idx}`} transform={`translate(${f.x}, ${f.y}) rotate(${f.r}) scale(${f.s})`}>
          {[0, 90, 180, 270].map((a) => (
            <Path
              key={`hp-${a}`}
              d="M0,0 C-5,-4 -7,-11 0,-13 C7,-11 5,-4 0,0 Z"
              fill={idx % 2 === 0 ? colors.petalPrimary : colors.petalSecondary}
              stroke={colors.petalHighlight}
              strokeWidth={0.6}
              transform={`rotate(${a})`}
            />
          ))}
          <Circle cx={0} cy={0} r={2.2} fill={colors.centerSecondary} />
        </G>
      ))}
    </G>
  );
}

function PeonyHeadLayer({ colors, uid, part }: HeadLayersProps) {
  if (part === 'outer') {
    const outer = [0, 51, 102, 154, 205, 257, 308];
    return (
      <G>
        <Defs>
          <RadialGradient id={`peo-${uid}`} cx="50%" cy="45%" r="58%">
            <Stop offset="0%" stopColor={colors.petalHighlight} />
            <Stop offset="68%" stopColor={colors.petalPrimary} />
            <Stop offset="100%" stopColor={colors.petalSecondary} />
          </RadialGradient>
        </Defs>
        {outer.map((deg) => (
          <Path
            key={`po-${deg}`}
            d="M0,-4 C-18,-10 -26,-32 -14,-44 C-6,-49 6,-49 14,-44 C26,-32 18,-10 0,-4 Z"
            fill={`url(#peo-${uid})`}
            stroke={colors.petalEdge}
            strokeWidth={0.75}
            transform={`rotate(${deg})`}
          />
        ))}
      </G>
    );
  }
  return (
    <G>
      {[25, 97, 169, 241, 313].map((deg) => (
        <Path
          key={`pi-${deg}`}
          d="M0,-2 C-12,-6 -16,-22 -8,-28 C-2,-31 2,-31 8,-28 C16,-22 12,-6 0,-2 Z"
          fill={colors.petalHighlight}
          stroke={colors.petalPrimary}
          strokeWidth={0.8}
          transform={`rotate(${deg})`}
        />
      ))}
      <Circle cx={0} cy={0} r={8.5} fill={colors.centerPrimary} />
      <Circle cx={0} cy={0} r={4.2} fill={colors.centerSecondary} opacity={0.85} />
    </G>
  );
}

export function renderSpeciesPart(
  speciesId: FlowerSpeciesId,
  colors: FlowerColorVariant,
  uid: string,
  part: 'outer' | 'inner',
) {
  switch (speciesId) {
    case 'chafa':
      return <ChafaHeadLayer colors={colors} uid={uid} part={part} />;
    case 'rose':
      return <RoseHeadLayer colors={colors} uid={uid} part={part} />;
    case 'sakura':
      return <SakuraHeadLayer colors={colors} uid={uid} part={part} />;
    case 'tulip':
      return <TulipHeadLayer colors={colors} uid={uid} part={part} />;
    case 'lily':
      return <LilyHeadLayer colors={colors} uid={uid} part={part} />;
    case 'daisy':
      return <DaisyHeadLayer colors={colors} uid={uid} part={part} />;
    case 'sunflower':
      return <SunflowerHeadLayer colors={colors} uid={uid} part={part} />;
    case 'lavender':
      return <LavenderHeadLayer colors={colors} uid={uid} part={part} />;
    case 'orchid':
      return <OrchidHeadLayer colors={colors} uid={uid} part={part} />;
    case 'hydrangea':
      return <HydrangeaHeadLayer colors={colors} uid={uid} part={part} />;
    case 'peony':
      return <PeonyHeadLayer colors={colors} uid={uid} part={part} />;
  }
}

export const FlowerThumbSvg = React.memo(function FlowerThumbSvg({
  speciesId,
  colorId,
  size = 56,
  uidPrefix = 'th',
}: {
  speciesId: FlowerSpeciesId;
  colorId: string;
  size?: number;
  uidPrefix?: string;
}) {
  const colors = getFlowerColorVariant(speciesId, colorId);
  const uid = `${uidPrefix}-${speciesId}-${colorId}`;
  return (
    <Svg width={size} height={size} viewBox="-56 -56 112 112">
      {renderSpeciesPart(speciesId, colors, uid, 'outer')}
      {renderSpeciesPart(speciesId, colors, uid, 'inner')}
    </Svg>
  );
});

/**
 * Animated flower head with bud -> staggered outer petal unfold -> inner crown/stamens reveal.
 * Supports multi-bloom cluster arrangement for Chafa / Frangipani, Sakura, Hydrangea, Lavender.
 */
export const AnimatedFlowerBloomHead = React.memo(function AnimatedFlowerBloomHead({
  speciesId,
  colorId,
  clusterMode,
  uid,
  budDelayMs,
  bloomDelayMs,
  speedScale,
  reducedMotion,
  paused,
  replayKey,
  scale = 1,
  tiltDeg = 0,
  stemPalette,
}: {
  speciesId: FlowerSpeciesId;
  colorId: string;
  clusterMode: boolean;
  uid: string;
  budDelayMs: number;
  bloomDelayMs: number;
  speedScale: number;
  reducedMotion: boolean;
  paused: boolean;
  replayKey: number;
  scale?: number;
  tiltDeg?: number;
  stemPalette: StemFoliagePalette;
}) {
  const colors = getFlowerColorVariant(speciesId, colorId);
  const budProgress = useSharedValue(reducedMotion ? 1 : 0);
  const outerProgress = useSharedValue(reducedMotion ? 1 : 0);
  const innerProgress = useSharedValue(reducedMotion ? 1 : 0);
  const replayKeyRef = useRef<number | null>(null);

  useEffect(() => {
    if (reducedMotion) {
      budProgress.value = 1;
      outerProgress.value = 1;
      innerProgress.value = 1;
      return;
    }
    if (paused) {
      cancelAnimation(budProgress);
      cancelAnimation(outerProgress);
      cancelAnimation(innerProgress);
      return;
    }
    const budDur = Math.round(360 * speedScale);
    const outerDur = Math.round(680 * speedScale);
    const innerDur = Math.round(520 * speedScale);

    // Do not wipe settled blooms back to 0 when neighboring stems are edited or unpaused
    const replayChanged = replayKeyRef.current !== replayKey;
    if (!replayChanged && outerProgress.value >= 0.98 && innerProgress.value >= 0.98) {
      return;
    }
    if (replayChanged) {
      budProgress.value = 0;
      outerProgress.value = 0;
      innerProgress.value = 0;
      replayKeyRef.current = replayKey;
    }
    const effBudDelay = replayChanged ? budDelayMs : 0;
    const effBloomDelay = replayChanged ? bloomDelayMs : 20;

    budProgress.value = withDelay(
      effBudDelay,
      withTiming(1, { duration: replayChanged ? budDur : 180, easing: Easing.out(Easing.back(1.3)) }),
    );
    outerProgress.value = withDelay(
      effBloomDelay,
      withTiming(1, { duration: replayChanged ? outerDur : 280, easing: Easing.out(Easing.cubic) }),
    );
    innerProgress.value = withDelay(
      effBloomDelay + Math.round((replayChanged ? 200 : 70) * speedScale),
      withTiming(1, { duration: replayChanged ? innerDur : 240, easing: Easing.out(Easing.back(1.2)) }),
    );

    return () => {
      cancelAnimation(budProgress);
      cancelAnimation(outerProgress);
      cancelAnimation(innerProgress);
    };
  }, [
    bloomDelayMs,
    budDelayMs,
    budProgress,
    innerProgress,
    outerProgress,
    paused,
    reducedMotion,
    replayKey,
    speedScale,
  ]);

  const budStyle = useAnimatedStyle(() => {
    const o = interpolate(outerProgress.value, [0, 0.45], [1, 0]);
    const s = interpolate(budProgress.value, [0, 1], [0.1, 1]);
    return {
      opacity: budProgress.value * o,
      transform: [{ scale: s }],
    };
  });

  // Helical unfurl gives Chafa & Sakura an organic unfolding rotation as 5 petals open
  const outerRotateDeg = speciesId === 'chafa' ? -42 : speciesId === 'sakura' ? -24 : -10;
  const outerStyle = useAnimatedStyle(() => {
    const s = interpolate(outerProgress.value, [0, 1], [0.18, 1]);
    const rot = interpolate(outerProgress.value, [0, 1], [outerRotateDeg, 0]);
    return {
      opacity: outerProgress.value,
      transform: [{ scale: s }, { rotate: `${rot}deg` }],
    };
  });

  const innerStyle = useAnimatedStyle(() => {
    const s = interpolate(innerProgress.value, [0, 1], [0.25, 1]);
    return {
      opacity: innerProgress.value,
      transform: [{ scale: s }],
    };
  });

  const boxSize = Math.round(108 * scale);

  return (
    <View
      pointerEvents="none"
      style={{
        width: boxSize,
        height: boxSize,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ rotate: `${tiltDeg}deg` }],
      }}
    >
      {/* Closed Botanical Bud */}
      <Animated.View style={[{ position: 'absolute', width: boxSize, height: boxSize }, budStyle]}>
        <Svg width={boxSize} height={boxSize} viewBox="-56 -56 112 112">
          <Path
            d="M0,-18 C-9,-10 -8,4 0,8 C8,4 9,-10 0,-18 Z"
            fill={colors.petalSecondary}
            stroke={colors.petalEdge}
            strokeWidth={0.9}
          />
          <Path
            d="M-7,2 C-4,11 4,11 7,2 C4,6 -4,6 -7,2 Z"
            fill={stemPalette.leafFill}
          />
        </Svg>
      </Animated.View>

      {/* Secondary Sub-blooms for Multi-flower Clusters (Chafa / Sakura) */}
      {clusterMode && (speciesId === 'chafa' || speciesId === 'sakura') && (
        <>
          <Animated.View
            style={[
              {
                position: 'absolute',
                width: Math.round(boxSize * 0.62),
                height: Math.round(boxSize * 0.62),
                transform: [{ translateX: -boxSize * 0.27 }, { translateY: -boxSize * 0.16 }],
              },
              outerStyle,
            ]}
          >
            <Svg
              width={Math.round(boxSize * 0.62)}
              height={Math.round(boxSize * 0.62)}
              viewBox="-56 -56 112 112"
            >
              {renderSpeciesPart(speciesId, colors, `${uid}-c1`, 'outer')}
              {renderSpeciesPart(speciesId, colors, `${uid}-c1i`, 'inner')}
            </Svg>
          </Animated.View>
          <Animated.View
            style={[
              {
                position: 'absolute',
                width: Math.round(boxSize * 0.56),
                height: Math.round(boxSize * 0.56),
                transform: [{ translateX: boxSize * 0.26 }, { translateY: boxSize * 0.13 }],
              },
              innerStyle,
            ]}
          >
            <Svg
              width={Math.round(boxSize * 0.56)}
              height={Math.round(boxSize * 0.56)}
              viewBox="-56 -56 112 112"
            >
              {renderSpeciesPart(speciesId, colors, `${uid}-c2`, 'outer')}
              {renderSpeciesPart(speciesId, colors, `${uid}-c2i`, 'inner')}
            </Svg>
          </Animated.View>
        </>
      )}

      {/* Primary Unfolding Outer Petals */}
      <Animated.View style={[{ position: 'absolute', width: boxSize, height: boxSize }, outerStyle]}>
        <Svg width={boxSize} height={boxSize} viewBox="-56 -56 112 112">
          {renderSpeciesPart(speciesId, colors, `${uid}-main`, 'outer')}
        </Svg>
      </Animated.View>

      {/* Primary Inner Crown / Chafa Golden Eye / Stamens */}
      <Animated.View style={[{ position: 'absolute', width: boxSize, height: boxSize }, innerStyle]}>
        <Svg width={boxSize} height={boxSize} viewBox="-56 -56 112 112">
          {renderSpeciesPart(speciesId, colors, `${uid}-core`, 'inner')}
        </Svg>
      </Animated.View>
    </View>
  );
});
