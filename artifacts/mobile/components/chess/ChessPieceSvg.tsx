import React from 'react';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient as SvgGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import type { ChessColor, ChessPieceType } from '@/services/chess/chessEngine';
import type { ChessPieceStyleDef } from '@/services/collection/collectionCatalog';

export interface ChessPieceSvgProps {
  type: ChessPieceType;
  color: ChessColor;
  size: number;
  styleDef?: ChessPieceStyleDef;
  inCheck?: boolean;
}

interface Palette {
  bodyTop: string;
  bodyMid: string;
  bodyBot: string;
  stroke: string;
  trim: string;
  highlight: string;
  shadow: string;
  accent: string;
}

function getPalette(color: ChessColor, styleDef?: ChessPieceStyleDef): Palette {
  const id = styleDef?.id ?? 'classic_pieces';
  if (id === 'royal_gold_pieces') {
    return color === 'w'
      ? {
          bodyTop: '#FFFBEB',
          bodyMid: '#FCD34D',
          bodyBot: '#B45309',
          stroke: '#451A03',
          trim: '#FEF3C7',
          highlight: 'rgba(255,255,255,0.72)',
          shadow: 'rgba(0,0,0,0.45)',
          accent: '#FFFBEB',
        }
      : {
          bodyTop: '#475569',
          bodyMid: '#1E293B',
          bodyBot: '#090D16',
          stroke: '#F59E0B',
          trim: '#FBBF24',
          highlight: 'rgba(253,230,138,0.34)',
          shadow: 'rgba(0,0,0,0.58)',
          accent: '#FDE68A',
        };
  }
  if (id === 'ivory_rose_pieces') {
    return color === 'w'
      ? {
          bodyTop: '#FFFFFF',
          bodyMid: '#FBCFE8',
          bodyBot: '#BE185D',
          stroke: '#500724',
          trim: '#FFF1F2',
          highlight: 'rgba(255,255,255,0.75)',
          shadow: 'rgba(0,0,0,0.42)',
          accent: '#FCE7F3',
        }
      : {
          bodyTop: '#9D174D',
          bodyMid: '#581C87',
          bodyBot: '#2E0833',
          stroke: '#F9A8D4',
          trim: '#F472B6',
          highlight: 'rgba(251,207,232,0.38)',
          shadow: 'rgba(0,0,0,0.56)',
          accent: '#FBCFE8',
        };
  }
  // Classic Ivory & Obsidian Staunton
  return color === 'w'
    ? {
        bodyTop: '#FFFFFF',
        bodyMid: '#F5E6CA',
        bodyBot: '#C9AE82',
        stroke: '#3B2412',
        trim: '#FFFDF7',
        highlight: 'rgba(255,255,255,0.8)',
        shadow: 'rgba(0,0,0,0.42)',
        accent: '#D4AF37',
      }
    : {
        bodyTop: '#4B3C33',
        bodyMid: '#241A15',
        bodyBot: '#0D0806',
        stroke: '#E5C687',
        trim: '#C9A25B',
        highlight: 'rgba(255,235,195,0.32)',
        shadow: 'rgba(0,0,0,0.6)',
        accent: '#E5C687',
      };
}

/**
 * High-craft Staunton-inspired royal SVG chess pieces with 3D linear gradients,
 * carved pedestal bases, specular highlights, and theme-aware materials.
 */
function ChessPieceSvgInner({ type, color, size, styleDef, inCheck }: ChessPieceSvgProps) {
  const p = getPalette(color, styleDef);
  const gradId = `cp_${color}_${styleDef?.id ?? 'classic'}_${type}`;
  const trimId = `ct_${color}_${styleDef?.id ?? 'classic'}_${type}`;

  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Defs>
        <SvgGradient id={gradId} x1="0.18" y1="0.06" x2="0.86" y2="0.96">
          <Stop offset="0%" stopColor={p.bodyTop} />
          <Stop offset="52%" stopColor={p.bodyMid} />
          <Stop offset="100%" stopColor={p.bodyBot} />
        </SvgGradient>
        <SvgGradient id={trimId} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0%" stopColor={p.bodyBot} />
          <Stop offset="35%" stopColor={p.trim} />
          <Stop offset="65%" stopColor={p.bodyTop} />
          <Stop offset="100%" stopColor={p.bodyBot} />
        </SvgGradient>
      </Defs>

      {/* Check radial glow behind King */}
      {inCheck && (
        <Circle cx="32" cy="32" r="29" fill="rgba(239,68,68,0.42)" stroke="#F87171" strokeWidth="2" />
      )}

      {/* Grounded ambient contact shadow */}
      <Ellipse cx="32" cy="57.5" rx="19" ry="4" fill={p.shadow} />

      {/* Shared sculpted Staunton pedestal base */}
      <G>
        <Path
          d="M14 55.5 C14 51.5 18 49.5 22 49 H42 C46 49.5 50 51.5 50 55.5 C50 57 48.5 58 47 58 H17 C15.5 58 14 57 14 55.5 Z"
          fill={`url(#${gradId})`}
          stroke={p.stroke}
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <Rect
          x="17"
          y="46.2"
          width="30"
          height="3.6"
          rx="1.8"
          fill={`url(#${trimId})`}
          stroke={p.stroke}
          strokeWidth="1.5"
        />
        <Path d="M18.5 54.4 H45.5" stroke={p.highlight} strokeWidth="1.2" strokeLinecap="round" opacity={0.65} />
      </G>

      {type === 'p' && (
        <G>
          {/* Tapered body */}
          <Path
            d="M22.5 46.2 C24.5 39 26.8 33 27 28 H37 C37.2 33 39.5 39 41.5 46.2 Z"
            fill={`url(#${gradId})`}
            stroke={p.stroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          {/* Collar ring */}
          <Rect
            x="23.5"
            y="25.5"
            width="17"
            height="3.6"
            rx="1.8"
            fill={`url(#${trimId})`}
            stroke={p.stroke}
            strokeWidth="1.5"
          />
          {/* Sphere head */}
          <Circle cx="32" cy="18.2" r="8.4" fill={`url(#${gradId})`} stroke={p.stroke} strokeWidth="1.9" />
          {/* Specular gleam */}
          <Ellipse cx="28.8" cy="15.2" rx="2.7" ry="1.8" transform="rotate(-25 28.8 15.2)" fill={p.highlight} />
          <Path d="M27.5 42.5 C28.5 37.5 29.2 33.5 29.5 30.5" stroke={p.highlight} strokeWidth="1.6" strokeLinecap="round" fill="none" opacity={0.65} />
        </G>
      )}

      {type === 'r' && (
        <G>
          {/* Fortress shaft */}
          <Path
            d="M20.5 46.2 L23.5 24 H40.5 L43.5 46.2 Z"
            fill={`url(#${gradId})`}
            stroke={p.stroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          {/* Masonry belt */}
          <Rect
            x="21.2"
            y="21.8"
            width="21.6"
            height="3.4"
            rx="1.6"
            fill={`url(#${trimId})`}
            stroke={p.stroke}
            strokeWidth="1.5"
          />
          {/* Crenellated battlement crown */}
          <Path
            d="M18 22 V11 H23.5 V16 H28 V11 H36 V16 H40.5 V11 H46 V22 Z"
            fill={`url(#${gradId})`}
            stroke={p.stroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          {/* Carved slit windows */}
          <Rect x="29.8" y="29" width="4.4" height="8.2" rx="2.2" fill={p.stroke} opacity={0.48} />
          <Path d="M24.8 43.2 L26.5 27.5" stroke={p.highlight} strokeWidth="1.8" strokeLinecap="round" opacity={0.65} />
          <Path d="M20 13 H22" stroke={p.highlight} strokeWidth="1.5" strokeLinecap="round" opacity={0.75} />
        </G>
      )}

      {type === 'n' && (
        <G>
          {/* Sculpted royal knight silhouette */}
          <Path
            d="M20 46.2
               C21 40 24.5 34.5 26.8 30.8
               C22.2 31.8 18.2 32.5 16.5 29.8
               C15.2 27.8 17.5 24.2 20.5 21.5
               L25.5 15.8
               C25 12.2 26.5 9.2 28.6 8.5
               C29.4 10.6 30.8 12.2 32.2 12.2
               C33.6 10 35.6 8.8 37.8 9.2
               C37.2 11.4 37.6 12.8 39.2 13.8
               C44.5 17 47.6 24.5 47.4 33
               C47.2 39 45.2 43.4 43.2 46.2 Z"
            fill={`url(#${gradId})`}
            stroke={p.stroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {/* Flowing mane ridges */}
          <Path
            d="M36 16.8 C40.5 20.2 43 26.5 42.6 34.5 C42.4 38.2 41.2 41.8 39.6 44.2"
            stroke={p.accent}
            strokeWidth="1.8"
            strokeLinecap="round"
            fill="none"
            opacity={0.75}
          />
          <Path
            d="M33.5 19 C37.2 22.5 39 27.5 38.8 33.8"
            stroke={p.stroke}
            strokeWidth="1.2"
            strokeLinecap="round"
            fill="none"
            opacity={0.5}
          />
          {/* Bridle & eye */}
          <Circle cx="26.8" cy="19.6" r="1.65" fill={p.stroke} />
          <Circle cx="26.2" cy="19.1" r="0.55" fill="#FFFFFF" />
          <Circle cx="19.4" cy="27.9" r="1.15" fill={p.stroke} opacity={0.75} />
          {/* Specular cheek highlight */}
          <Path
            d="M23.2 24.2 C25.2 21.8 27.5 18.8 29.8 17.5"
            stroke={p.highlight}
            strokeWidth="1.6"
            strokeLinecap="round"
            fill="none"
            opacity={0.7}
          />
        </G>
      )}

      {type === 'b' && (
        <G>
          {/* Tapered body */}
          <Path
            d="M21.5 46.2 C23.8 39.2 26 33.5 26.5 29.5 H37.5 C38 33.5 40.2 39.2 42.5 46.2 Z"
            fill={`url(#${gradId})`}
            stroke={p.stroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          {/* Gold neck collar */}
          <Rect
            x="22.8"
            y="27"
            width="18.4"
            height="3.5"
            rx="1.7"
            fill={`url(#${trimId})`}
            stroke={p.stroke}
            strokeWidth="1.5"
          />
          {/* Bishop mitre */}
          <Path
            d="M32 10.8 C24.5 14 21.6 21 25.5 27 H38.5 C42.4 21 39.5 14 32 10.8 Z"
            fill={`url(#${gradId})`}
            stroke={p.stroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          {/* Diagonal mitre cleft */}
          <Path d="M35.2 14.8 L29.4 21.2" stroke={p.stroke} strokeWidth="2.1" strokeLinecap="round" opacity={0.72} />
          {/* Crown finial orb */}
          <Circle cx="32" cy="8.4" r="3" fill={`url(#${trimId})`} stroke={p.stroke} strokeWidth="1.5" />
          {/* Specular gleam */}
          <Path
            d="M27.2 23.2 C26.2 19.6 27.6 15.8 30.2 14"
            stroke={p.highlight}
            strokeWidth="1.8"
            strokeLinecap="round"
            fill="none"
            opacity={0.72}
          />
        </G>
      )}

      {type === 'q' && (
        <G>
          {/* Regal flared gown */}
          <Path
            d="M19.8 46.2 C21.8 39 23.8 34 24.4 29.8 H39.6 C40.2 34 42.2 39 44.2 46.2 Z"
            fill={`url(#${gradId})`}
            stroke={p.stroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          {/* Royal coronet body */}
          <Path
            d="M22.8 30 L14.5 17 L24.5 23 L27.5 12.2 L32 21.5 L36.5 12.2 L39.5 23 L49.5 17 L41.2 30 Z"
            fill={`url(#${gradId})`}
            stroke={p.stroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          {/* Jewelled crown tips */}
          <Circle cx="13.8" cy="15.8" r="2.7" fill={`url(#${trimId})`} stroke={p.stroke} strokeWidth="1.4" />
          <Circle cx="27.2" cy="10.8" r="2.8" fill={`url(#${trimId})`} stroke={p.stroke} strokeWidth="1.4" />
          <Circle cx="36.8" cy="10.8" r="2.8" fill={`url(#${trimId})`} stroke={p.stroke} strokeWidth="1.4" />
          <Circle cx="50.2" cy="15.8" r="2.7" fill={`url(#${trimId})`} stroke={p.stroke} strokeWidth="1.4" />
          <Circle cx="32" cy="18.6" r="2.1" fill={p.accent} opacity={0.9} />
          {/* Waistband ring */}
          <Rect
            x="21.5"
            y="27.6"
            width="21"
            height="3.8"
            rx="1.9"
            fill={`url(#${trimId})`}
            stroke={p.stroke}
            strokeWidth="1.5"
          />
          <Path d="M24.2 43.2 C25.2 38.2 26.2 34.8 26.6 32" stroke={p.highlight} strokeWidth="1.7" strokeLinecap="round" fill="none" opacity={0.7} />
        </G>
      )}

      {type === 'k' && (
        <G>
          {/* Sovereign torso */}
          <Path
            d="M19.5 46.2 C21.8 39.2 24.2 34.2 24.6 30 H39.4 C39.8 34.2 42.2 39.2 44.5 46.2 Z"
            fill={`url(#${gradId})`}
            stroke={p.stroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          {/* Rounded imperial crown lobes */}
          <Path
            d="M23.2 29.8 C15 24 14.5 16.2 22.8 15.8 C27.2 15.6 30.2 18.8 32 21.8 C33.8 18.8 36.8 15.6 41.2 15.8 C49.5 16.2 49 24 40.8 29.8 Z"
            fill={`url(#${gradId})`}
            stroke={p.stroke}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          {/* Royal cross finial */}
          <Rect x="29.9" y="5.5" width="4.2" height="12.5" rx="1.4" fill={`url(#${trimId})`} stroke={p.stroke} strokeWidth="1.4" />
          <Rect x="26" y="8.8" width="12" height="3.8" rx="1.3" fill={`url(#${trimId})`} stroke={p.stroke} strokeWidth="1.4" />
          {/* Crown base band */}
          <Rect
            x="21.2"
            y="27.2"
            width="21.6"
            height="4"
            rx="2"
            fill={`url(#${trimId})`}
            stroke={p.stroke}
            strokeWidth="1.5"
          />
          {/* Center jewel */}
          <Circle cx="32" cy="29.2" r="1.6" fill={p.accent} />
          {/* Specular highlights */}
          <Path d="M19.8 20 C20.8 17.8 23.2 17.2 25.5 18.2" stroke={p.highlight} strokeWidth="1.7" strokeLinecap="round" fill="none" opacity={0.75} />
          <Path d="M24.2 43 C25.2 38.2 26.2 34.8 26.6 32.2" stroke={p.highlight} strokeWidth="1.7" strokeLinecap="round" fill="none" opacity={0.68} />
        </G>
      )}
    </Svg>
  );
}

export const ChessPieceSvg = React.memo(ChessPieceSvgInner);
