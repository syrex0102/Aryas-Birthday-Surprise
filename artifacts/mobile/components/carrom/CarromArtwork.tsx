import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import type {
  PocketEffectDef,
  PuckDef,
  PowerDef,
  StrikerDef,
  TrailDef,
} from '@/services/carrom/carromEquipment';

/**
 * Renders each Carrom Pool striker's authentic circular SVG art — usable both
 * in Equipment cards AND live directly on the gameplay board!
 */
export const StrikerDiscSvg = React.memo(function StrikerDiscSvg({
  id,
  size = 64,
  cx = 50,
  cy = 50,
  r = 44,
  embedded = false,
}: {
  id: string;
  size?: number;
  cx?: number;
  cy?: number;
  r?: number;
  /** When true, returns only SVG <G> elements to embed directly inside the board <Svg>. */
  embedded?: boolean;
}) {
  const s = r / 44;
  const content = (
    <G transform={`translate(${cx - 50 * s}, ${cy - 50 * s}) scale(${s})`}>
      {id === 'spirit' && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#042F2E" stroke="#34D399" strokeWidth={4} />
          <Circle cx={50} cy={50} r={39} fill="#10B981" />
          <Circle cx={50} cy={50} r={31} fill="#6EE7B7" opacity={0.85} />
          <Circle cx={50} cy={46} r={22} fill="#A7F3D0" opacity={0.65} />
          {/* Howling wolf silhouette */}
          <Path
            d="M28 84 L38 66 L44 58 L46 46 L50 38 L56 34 L58 39 L63 40 L60 46 L65 54 L70 68 L74 82 Q50 92 28 84 Z"
            fill="#022C22"
          />
          <Circle cx={33} cy={38} r={2.2} fill="#FFFFFF" opacity={0.9} />
          <Circle cx={67} cy={35} r={1.8} fill="#FFFFFF" opacity={0.8} />
          <Circle cx={50} cy={50} r={44} fill="none" stroke="#064E3B" strokeWidth={2.5} />
          <Path d="M22 30 A34 34 0 0 1 78 30" fill="none" stroke="#FFFFFF" strokeWidth={3} opacity={0.35} />
        </>
      )}
      {id === 'crimson' && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#3B0A0A" stroke="#FCA5A5" strokeWidth={3.5} />
          <Circle cx={50} cy={50} r={38} fill="#7F1D1D" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <Polygon
              key={deg}
              points="50,10 56,36 50,44 44,36"
              fill={deg % 90 === 0 ? '#FECACA' : '#EF4444'}
              transform={`rotate(${deg} 50 50)`}
            />
          ))}
          <Circle cx={50} cy={50} r={17} fill="#991B1B" stroke="#FEF2F2" strokeWidth={3} />
          <Circle cx={50} cy={50} r={8} fill="#FFFFFF" />
        </>
      )}
      {id === 'star' && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#083344" stroke="#67E8F9" strokeWidth={4} />
          <Circle cx={50} cy={50} r={34} fill="#0E7490" stroke="#22D3EE" strokeWidth={2.5} />
          <Circle cx={50} cy={50} r={24} fill="#06B6D4" />
          <Polygon
            points="50,24 57,41 75,41 61,52 66,70 50,59 34,70 39,52 25,41 43,41"
            fill="#A5F3FC"
            stroke="#FFFFFF"
            strokeWidth={2}
          />
          <Circle cx={50} cy={50} r={5} fill="#FFFFFF" />
        </>
      )}
      {id === 'pashmina' && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#0284C7" stroke="#FDE047" strokeWidth={3.5} />
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg, idx) => (
            <Path
              key={deg}
              d="M50 50 L43 18 Q50 8 57 18 Z"
              fill={idx % 3 === 0 ? '#FACC15' : idx % 3 === 1 ? '#EC4899' : '#22D3EE'}
              transform={`rotate(${deg} 50 50)`}
            />
          ))}
          <Circle cx={50} cy={50} r={20} fill="#1E3A8A" stroke="#FDE047" strokeWidth={3} />
          <Circle cx={50} cy={50} r={10} fill="#F472B6" />
          <Circle cx={50} cy={50} r={4} fill="#FEF08A" />
        </>
      )}
      {id === 'sunshine' && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#FFFBEB" stroke="#F59E0B" strokeWidth={4} />
          <Circle cx={50} cy={50} r={34} fill="none" stroke="#D97706" strokeWidth={2.5} />
          <Path
            d="M36 36 L64 64 M64 36 L36 64 M50 24 L76 50 L50 76 L24 50 Z"
            fill="none"
            stroke="#D97706"
            strokeWidth={3.5}
          />
          <Circle cx={50} cy={50} r={10} fill="none" stroke="#B45309" strokeWidth={3} />
        </>
      )}
      {id === 'blaze' && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#FFF7ED" stroke="#FB923C" strokeWidth={4} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <Path
              key={deg}
              d="M50 50 Q40 26 50 18 Q60 26 50 50"
              fill="none"
              stroke="#EA580C"
              strokeWidth={2.6}
              transform={`rotate(${deg} 50 50)`}
            />
          ))}
          <Circle cx={50} cy={50} r={9} fill="#FDBA74" stroke="#EA580C" strokeWidth={2.5} />
        </>
      )}
      {id === 'darkness' && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#09090B" stroke="#7F1D1D" strokeWidth={3.5} />
          <Circle cx={50} cy={50} r={39} fill="#18181B" />
          {/* Crimson eclipse glow & crack veins matching screenshot */}
          <Circle cx={50} cy={46} r={24} fill="#991B1B" opacity={0.42} />
          <Path d="M10 56 Q50 32 90 56" fill="none" stroke="#EF4444" strokeWidth={5.5} strokeLinecap="round" />
          <Path d="M14 58 Q50 36 86 58" fill="none" stroke="#FCA5A5" strokeWidth={1.6} opacity={0.8} />
          <Path d="M36 22 L46 42 L34 62 M64 26 L54 44 L66 66" fill="none" stroke="#DC2626" strokeWidth={2} opacity={0.7} />
          <Path d="M18 44 Q50 64 82 44" fill="none" stroke="#7F1D1D" strokeWidth={2.5} opacity={0.75} />
          <Circle cx={50} cy={45} r={5} fill="#FCA5A5" opacity={0.85} />
          <Circle cx={30} cy={66} r={2} fill="#EF4444" />
          <Circle cx={70} cy={30} r={2} fill="#EF4444" />
        </>
      )}
      {id === 'arjun' && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#F8FAFC" stroke="#CBD5E1" strokeWidth={3.5} />
          <Circle cx={50} cy={50} r={35} fill="#FFFFFF" stroke="#B91C1C" strokeWidth={3.5} />
          <Circle cx={50} cy={50} r={27} fill="none" stroke="#FFFFFF" strokeWidth={3} />
          <Circle cx={50} cy={50} r={20} fill="#991B1B" stroke="#7F1D1D" strokeWidth={2} />
          <Circle cx={46} cy={46} r={8} fill="#DC2626" opacity={0.75} />
          <Circle cx={43} cy={42} r={3.5} fill="#FCA5A5" opacity={0.55} />
        </>
      )}
      {id === 'sapphire' && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#1E3A8A" stroke="#BFDBFE" strokeWidth={4} />
          <Circle cx={50} cy={50} r={37} fill="#0284C7" />
          <Circle cx={50} cy={50} r={32} fill="none" stroke="#7DD3FC" strokeWidth={2} opacity={0.75} />
          <Circle cx={36} cy={32} r={14} fill="#38BDF8" opacity={0.42} />
          <Polygon
            points="50,24 57,41 75,41 60,52 65,69 50,59 35,69 40,52 25,41 43,41"
            fill="#FFFFFF"
            stroke="#BAE6FD"
            strokeWidth={1.5}
          />
        </>
      )}
      {id === 'liz' && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#FFFFFF" stroke="#BBF7D0" strokeWidth={3.5} />
          <Circle cx={50} cy={50} r={39} fill="#FFFFFF" stroke="#166534" strokeWidth={2} />
          {/* Curved green gecko silhouette wrapping around rim matching screenshot */}
          <Path
            d="M22 44 C20 26 36 16 54 18 C36 22 26 32 28 48 C30 62 42 74 58 76 C40 80 24 68 22 44 Z"
            fill="#14532D"
          />
          <Path
            d="M44 58 C46 46 56 38 66 36 C74 34 76 42 70 48 C64 54 58 58 52 68 C46 72 42 66 44 58 Z"
            fill="#166534"
          />
          <Circle cx={67} cy={41} r={2.2} fill="#FFFFFF" />
          <Path
            d="M52 44 L44 36 M66 48 L75 56 M46 64 L36 68 M58 60 L66 72"
            stroke="#14532D"
            strokeWidth={3.2}
            strokeLinecap="round"
          />
        </>
      )}
      {id === 'helm' && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#1D4ED8" stroke="#60A5FA" strokeWidth={3.5} />
          {/* Wooden ship wheel handles + spokes */}
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <G key={deg} transform={`rotate(${deg} 50 50)`}>
              <Rect x={47} y={5} width={6} height={90} rx={2.5} fill="#B45309" stroke="#78350F" strokeWidth={1.2} />
              <Circle cx={50} cy={7} r={4} fill="#F59E0B" />
            </G>
          ))}
          {/* Braided gold rope ring */}
          <Circle cx={50} cy={50} r={28} fill="none" stroke="#D97706" strokeWidth={7.5} />
          <Circle cx={50} cy={50} r={28} fill="none" stroke="#FDE047" strokeWidth={2.5} strokeDasharray="6 5" />
          {/* Dark center hub + skull & crossbones */}
          <Circle cx={50} cy={50} r={17} fill="#0F172A" stroke="#FDE047" strokeWidth={2.2} />
          <Line x1={40} y1={58} x2={60} y2={42} stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" />
          <Line x1={40} y1={42} x2={60} y2={58} stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" />
          <Circle cx={50} cy={46} r={6.5} fill="#FFFFFF" />
          <Rect x={46} y={50} width={8} height={4.5} rx={1.5} fill="#FFFFFF" />
          <Circle cx={47.5} cy={45.5} r={1.8} fill="#0F172A" />
          <Circle cx={52.5} cy={45.5} r={1.8} fill="#0F172A" />
        </>
      )}
      {id === 'musafir' && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#0F172A" stroke="#E2E8F0" strokeWidth={3.5} />
          <Circle cx={50} cy={50} r={37} fill="#1E3A5F" stroke="#93C5FD" strokeWidth={1.8} strokeDasharray="4 3" />
          <Circle cx={50} cy={50} r={29} fill="none" stroke="#E2E8F0" strokeWidth={1.2} opacity={0.6} />
          {[0, 90, 180, 270].map((deg) => (
            <G key={`m1-${deg}`} transform={`rotate(${deg} 50 50)`}>
              <Polygon points="50,12 56,50 50,50" fill="#FFFFFF" />
              <Polygon points="50,12 44,50 50,50" fill="#94A3B8" />
            </G>
          ))}
          {[45, 135, 225, 315].map((deg) => (
            <G key={`m2-${deg}`} transform={`rotate(${deg} 50 50)`}>
              <Polygon points="50,22 54,50 50,50" fill="#E2E8F0" />
              <Polygon points="50,22 46,50 50,50" fill="#475569" />
            </G>
          ))}
          <Circle cx={50} cy={50} r={5.5} fill="#FFFFFF" stroke="#0F172A" strokeWidth={1.5} />
        </>
      )}
      {id === 'cane' && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#ECFDF5" stroke="#059669" strokeWidth={4} />
          <Circle cx={50} cy={50} r={30} fill="none" stroke="#10B981" strokeWidth={6} strokeDasharray="10 6" />
          <Circle cx={50} cy={50} r={15} fill="#047857" />
          <Circle cx={50} cy={50} r={6} fill="#A7F3D0" />
        </>
      )}
      {id === 'fortune' && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#4C1D95" stroke="#FACC15" strokeWidth={4} />
          <Circle cx={50} cy={50} r={31} fill="#6D28D9" stroke="#FDE047" strokeWidth={3} />
          <Polygon points="50,24 68,50 50,76 32,50" fill="#FACC15" />
          <Polygon points="50,34 60,50 50,66 40,50" fill="#7C3AED" />
        </>
      )}
      {id === 'ruby' && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#9F1239" stroke="#FDA4AF" strokeWidth={4} />
          <Circle cx={50} cy={50} r={32} fill="#E11D48" />
          <Polygon points="50,22 72,50 50,78 28,50" fill="#FFE4E6" opacity={0.38} />
          <Circle cx={50} cy={50} r={11} fill="#FFE4E6" />
        </>
      )}
      {![
        'spirit', 'crimson', 'star', 'pashmina', 'sunshine', 'blaze',
        'darkness', 'arjun', 'sapphire', 'liz', 'helm', 'musafir',
        'cane', 'fortune', 'ruby',
      ].includes(id) && (
        <>
          <Circle cx={50} cy={50} r={44} fill="#F59E0B" stroke="#FEF08A" strokeWidth={4} />
          <Circle cx={50} cy={50} r={26} fill="#B45309" />
          <Circle cx={50} cy={50} r={10} fill="#FFFBEB" />
        </>
      )}
      {/* Subtle 3D glossy top rim highlight */}
      <Path
        d="M22 30 A34 34 0 0 1 78 30"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={2.5}
        strokeLinecap="round"
        opacity={0.35}
      />
    </G>
  );

  if (embedded) return content;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {content}
    </Svg>
  );
});

/**
 * Renders the ornate glowing Power Ring matching Screenshot 6!
 */
export const PowerRingSvg = React.memo(function PowerRingSvg({
  power,
  size = 80,
}: {
  power: PowerDef;
  size?: number;
}) {
  const isJagged = power.id === 'spirit_pwr';
  const isLotus = power.id === 'gaia' || power.id === 'crystal';
  const isStar = power.id === 'solaris';
  const isTarget = power.id === 'target';
  const isSwirl = power.id === 'twilight' || power.id === 'cosmos';

  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <RadialGradient id={`pw-${power.id}`} cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor={power.glow} stopOpacity="0.35" />
          <Stop offset="70%" stopColor={power.primary} stopOpacity="0.18" />
          <Stop offset="100%" stopColor={power.primary} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Circle cx={50} cy={50} r={48} fill={`url(#pw-${power.id})`} />
      {isJagged && (
        <>
          <Circle cx={50} cy={50} r={34} fill="none" stroke={power.primary} strokeWidth={5} strokeDasharray="8 4" />
          <Circle cx={50} cy={50} r={27} fill={power.primary} opacity={0.9} />
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
            <Polygon
              key={deg}
              points="50,8 55,20 45,20"
              fill={power.glow}
              transform={`rotate(${deg} 50 50)`}
            />
          ))}
        </>
      )}
      {isStar && (
        <>
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <Polygon
              key={deg}
              points="50,8 58,24 50,30 42,24"
              fill={power.primary}
              stroke={power.secondary}
              strokeWidth={2}
              transform={`rotate(${deg} 50 50)`}
            />
          ))}
          <Circle cx={50} cy={50} r={24} fill={power.primary} stroke={power.secondary} strokeWidth={3} />
        </>
      )}
      {isLotus && (
        <>
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg, idx) => (
            <Path
              key={deg}
              d="M50 18 Q58 26 50 36 Q42 26 50 18"
              fill={idx % 2 === 0 ? power.primary : power.secondary}
              transform={`rotate(${deg} 50 50)`}
            />
          ))}
          <Circle cx={50} cy={50} r={20} fill={power.primary} opacity={0.65} />
        </>
      )}
      {isTarget && (
        <>
          <Circle cx={50} cy={50} r={34} fill="none" stroke={power.primary} strokeWidth={4} />
          <Circle cx={50} cy={50} r={26} fill="none" stroke={power.glow} strokeWidth={2.5} />
          {[0, 90, 180, 270].map((deg) => (
            <Line
              key={deg}
              x1={50}
              y1={8}
              x2={50}
              y2={24}
              stroke={power.glow}
              strokeWidth={4}
              strokeLinecap="round"
              transform={`rotate(${deg} 50 50)`}
            />
          ))}
        </>
      )}
      {isSwirl && (
        <>
          <Circle cx={50} cy={50} r={36} fill="none" stroke={power.primary} strokeWidth={5} strokeDasharray="30 10" />
          <Circle cx={50} cy={50} r={26} fill="none" stroke={power.secondary} strokeWidth={4} strokeDasharray="22 8" />
          <Circle cx={50} cy={50} r={16} fill="none" stroke={power.glow} strokeWidth={3} strokeDasharray="16 6" />
        </>
      )}
      {!isJagged && !isStar && !isLotus && !isTarget && !isSwirl && (
        <>
          <Circle cx={50} cy={50} r={34} fill="none" stroke={power.primary} strokeWidth={6} />
          <Circle cx={50} cy={50} r={26} fill={power.secondary} opacity={0.75} />
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <Polygon
              key={deg}
              points="50,12 56,22 44,22"
              fill={power.primary}
              transform={`rotate(${deg} 50 50)`}
            />
          ))}
        </>
      )}
    </Svg>
  );
});

/**
 * 7-puck hex cluster preview matching Screenshot 5!
 */
export const PuckClusterSvg = React.memo(function PuckClusterSvg({
  puck,
  size = 76,
}: {
  puck: PuckDef;
  size?: number;
}) {
  const pts: Array<[number, number]> = [
    [50, 50],
    [50, 24],
    [72, 37],
    [72, 63],
    [50, 76],
    [28, 63],
    [28, 37],
  ];
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <RadialGradient id={`pk-${puck.id}`} cx="34%" cy="30%" r="72%">
          <Stop offset="0%" stopColor={puck.previewFill[0]} />
          <Stop offset="55%" stopColor={puck.previewFill[1]} />
          <Stop offset="100%" stopColor={puck.previewFill[2]} />
        </RadialGradient>
      </Defs>
      {pts.map(([x, y], idx) => (
        <G key={idx}>
          <Circle cx={x + 1} cy={y + 2} r={12.5} fill="rgba(0,0,0,0.28)" />
          <Circle cx={x} cy={y} r={12} fill={`url(#pk-${puck.id})`} stroke={puck.whiteRing} strokeWidth={1.6} />
          {puck.previewStripe && (
            <>
              <Line x1={x - 9} y1={y - 6} x2={x + 9} y2={y + 6} stroke={puck.previewStripe} strokeWidth={3.2} />
              <Line x1={x - 9} y1={y + 4} x2={x + 9} y2={y - 4} stroke={puck.previewStripe} strokeWidth={1.5} opacity={0.45} />
            </>
          )}
          <Circle cx={x} cy={y} r={8} fill="none" stroke="#FFFFFF" strokeWidth={1} opacity={0.45} />
        </G>
      ))}
    </Svg>
  );
});

/**
 * Diagonal trail card artwork matching Screenshots 3 & 4!
 */
export const TrailPreviewSvg = React.memo(function TrailPreviewSvg({
  trail,
  size = 76,
}: {
  trail: TrailDef;
  size?: number;
}) {
  if (trail.style === 'none') {
    return (
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Circle cx={50} cy={50} r={30} fill="none" stroke="#6E3A1E" strokeWidth={7} />
        <Line x1={28} y1={28} x2={72} y2={72} stroke="#6E3A1E" strokeWidth={7} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <SvgLinearGradient id={`tr-${trail.id}`} x1="0%" y1="100%" x2="100%" y2="0%">
          <Stop offset="0%" stopColor={trail.colors[2]} stopOpacity="0.1" />
          <Stop offset="45%" stopColor={trail.colors[1]} stopOpacity="0.88" />
          <Stop offset="100%" stopColor={trail.colors[0]} stopOpacity="0.96" />
        </SvgLinearGradient>
      </Defs>
      <Polygon points="8,88 30,96 76,34 52,18" fill={`url(#tr-${trail.id})`} />
      {(trail.style === 'stars' || trail.style === 'confetti') && (
        <>
          <Circle cx={28} cy={74} r={3} fill={trail.particleColor} />
          <Circle cx={44} cy={62} r={2.5} fill="#FFFFFF" />
          <Circle cx={38} cy={48} r={2.8} fill={trail.particleColor} />
          <Circle cx={56} cy={50} r={2.2} fill="#FFFFFF" />
          <Circle cx={22} cy={84} r={2.2} fill={trail.particleColor} />
        </>
      )}
      {trail.style === 'stripes' && (
        <>
          <Line x1={22} y1={84} x2={60} y2={30} stroke={trail.particleColor} strokeWidth={4} strokeDasharray="8 6" />
          <Line x1={32} y1={88} x2={68} y2={34} stroke="#FFFFFF" strokeWidth={2} opacity={0.6} />
        </>
      )}
      {trail.style === 'electric' && (
        <Path d="M18 82 L34 64 L28 58 L54 34" fill="none" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" />
      )}
      {/* Puck silhouette cap at front */}
      <Circle cx={66} cy={28} r={19} fill="#52525B" stroke="#27272A" strokeWidth={2.5} />
      <Circle cx={66} cy={28} r={13} fill="none" stroke="#71717A" strokeWidth={1.6} />
    </Svg>
  );
});

/**
 * Corner Carrom pocket preview matching Screenshot 2!
 */
export const PocketPreviewSvg = React.memo(function PocketPreviewSvg({
  pocket,
  size = 80,
}: {
  pocket: PocketEffectDef;
  size?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {/* Corner wood frame */}
      <Rect x={0} y={0} width={100} height={100} rx={10} fill="#4F2410" />
      <Path d="M12 100 L12 24 Q12 12 24 12 L100 12 L100 100 Z" fill="#D5A874" />
      {/* Orange corner bumper */}
      <Path d="M10 42 L10 22 Q10 10 22 10 L42 10 L42 16 L22 16 Q16 16 16 22 L16 42 Z" fill="#F97316" />
      {/* Dark pocket base */}
      <Circle cx={40} cy={40} r={22} fill="#09090B" />
      {pocket.style !== 'none' && (
        <>
          <Circle cx={40} cy={40} r={25} fill="none" stroke={pocket.outerColor} strokeWidth={5} opacity={0.85} />
          <Circle cx={40} cy={40} r={19} fill="none" stroke={pocket.ringColor} strokeWidth={3.5} strokeDasharray={pocket.style === 'jade' || pocket.style === 'spectral' ? '7 4' : undefined} />
          <Circle cx={40} cy={40} r={13} fill="none" stroke={pocket.innerColor} strokeWidth={2.5} opacity={0.9} />
          {pocket.style === 'mystic' && (
            <>
              <Line x1={40} y1={10} x2={40} y2={70} stroke={pocket.innerColor} strokeWidth={2} opacity={0.7} />
              <Line x1={10} y1={40} x2={70} y2={40} stroke={pocket.innerColor} strokeWidth={2} opacity={0.7} />
              <Circle cx={40} cy={40} r={9} fill={pocket.innerColor} opacity={0.85} />
            </>
          )}
          {pocket.style === 'plasma' && (
            <Circle cx={40} cy={40} r={10} fill={pocket.innerColor} opacity={0.75} />
          )}
        </>
      )}
    </Svg>
  );
});

/**
 * Crisp 15-segment Force / Aim / Time stat meter matching Screenshots 1, 6, 7!
 */
export const SegmentedStatBar = React.memo(function SegmentedStatBar({
  value,
  bonus = 0,
  max = 15,
  height = 9,
}: {
  value: number;
  bonus?: number;
  max?: number;
  height?: number;
}) {
  const baseValue = Math.max(0, Math.min(max, value - bonus));
  return (
    <View style={[statStyles.row, { height }]}>
      {Array.from({ length: max }).map((_, idx) => {
        const isBase = idx < baseValue;
        const isBonus = !isBase && idx < value;
        const bg = isBonus ? '#38BDF8' : isBase ? '#4ADE80' : '#2C1408';
        return <View key={idx} style={[statStyles.seg, { backgroundColor: bg }]} />;
      })}
    </View>
  );
});

const statStyles = StyleSheet.create({
  row: {
    flex: 1,
    flexDirection: 'row',
    gap: 1.8,
    alignItems: 'center',
  },
  seg: {
    flex: 1,
    height: '100%',
    borderRadius: 1.5,
  },
});

/**
 * Mini angled carrom board icon for Home lobby buttons (Screenshot 10!).
 */
export const MiniModeBoardIcon = React.memo(function MiniModeBoardIcon({
  mode,
}: {
  mode: 'disc_pool' | 'carrom' | 'freestyle';
}) {
  return (
    <Svg width={78} height={60} viewBox="0 0 110 86">
      <G transform="translate(8,8) rotate(-8 48 35)">
        <Rect x={2} y={4} width={92} height={68} rx={10} fill="#4F2410" />
        <Rect x={7} y={9} width={82} height={58} rx={6} fill="#E4C190" stroke="#78350F" strokeWidth={1.5} />
        <Circle cx={13} cy={15} r={5} fill="#09090B" />
        <Circle cx={83} cy={15} r={5} fill="#09090B" />
        <Circle cx={13} cy={61} r={5} fill="#09090B" />
        <Circle cx={83} cy={61} r={5} fill="#09090B" />
        {mode === 'disc_pool' && (
          <>
            <Circle cx={38} cy={38} r={6} fill="#FFFFFF" stroke="#B08952" strokeWidth={1} />
            <Circle cx={50} cy={30} r={6} fill="#FFFFFF" stroke="#B08952" strokeWidth={1} />
            <Circle cx={32} cy={22} r={8} fill="#EF4444" stroke="#7F1D1D" strokeWidth={1.5} />
            <Circle cx={62} cy={46} r={8} fill="#16A34A" stroke="#14532D" strokeWidth={1.5} />
          </>
        )}
        {mode === 'carrom' && (
          <>
            <Circle cx={36} cy={46} r={6} fill="#DC2626" stroke="#FDE68A" strokeWidth={1} />
            <Circle cx={48} cy={32} r={6} fill="#18181B" stroke="#71717A" strokeWidth={1} />
            <Circle cx={34} cy={24} r={8} fill="#A855F7" stroke="#581C87" strokeWidth={1.5} />
            <Circle cx={60} cy={46} r={8} fill="#FACC15" stroke="#854D0E" strokeWidth={1.5} />
          </>
        )}
        {mode === 'freestyle' && (
          <>
            <Rect x={24} y={20} width={20} height={18} rx={3} fill="#16A34A" />
            <Rect x={50} y={18} width={20} height={18} rx={3} fill="#DC2626" />
            <Circle cx={48} cy={46} r={6} fill="#FFFFFF" stroke="#B08952" strokeWidth={1} />
            <Circle cx={64} cy={46} r={6} fill="#18181B" />
            <Circle cx={34} cy={52} r={6} fill="#EF4444" />
          </>
        )}
      </G>
    </Svg>
  );
});
