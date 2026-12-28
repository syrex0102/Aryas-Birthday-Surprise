/**
 * Botanical catalog for the Animated Flower Studio.
 * Defines 11 individually recognizable flower varieties (with authentic
 * botanical silhouettes, layered petals, stamens/centers, stems, foliage,
 * curated colorways, and blooming choreography), 8 coordinated backdrop themes,
 * and 6 gift ribbon styles.
 */

export type FlowerSpeciesId =
  | 'rose'
  | 'tulip'
  | 'sakura'
  | 'lily'
  | 'daisy'
  | 'sunflower'
  | 'lavender'
  | 'orchid'
  | 'hydrangea'
  | 'peony'
  | 'chafa';

export type BouquetSizeId = 'small' | 'medium' | 'large';
export type BouquetArrangementId = 'balanced' | 'rounded' | 'tall' | 'wild-garden' | 'compact';
export type StemFoliageStyleId = 'classic-green' | 'blush-tinted' | 'frosted-sage';
export type RibbonColorId =
  | 'satin-pink'
  | 'deep-red'
  | 'champagne-gold'
  | 'lavender'
  | 'white-pearl'
  | 'midnight-blue';
export type RibbonFinishId = 'satin' | 'velvet' | 'shimmer';
export type AnimationSpeedId = 'slow' | 'normal' | 'breeze';
export type GiftMessageTypographyId = 'editorial-serif' | 'soft-sans' | 'poetic-italic';

export type FlowerThemeId =
  | 'cherry-blossom-garden'
  | 'romantic-moonlight'
  | 'starry-night'
  | 'dreamy-pink'
  | 'magical-galaxy'
  | 'sunrise-garden'
  | 'elegant-dark'
  | 'soft-pastel';

export interface FlowerColorVariant {
  id: string;
  label: string;
  petalPrimary: string;
  petalSecondary: string;
  petalHighlight: string;
  petalEdge: string;
  centerPrimary: string;
  centerSecondary: string;
}

export interface FlowerSpeciesDefinition {
  id: FlowerSpeciesId;
  name: string;
  botanicalName: string;
  shortDesc: string;
  meaning: string;
  petalCountLabel: string;
  supportsCluster: boolean;
  defaultClusterMode: boolean;
  bloomScaleFactor: number;
  leafStyle: 'serrated' | 'lance' | 'blossom-twig' | 'broad-plumeria' | 'heart' | 'slender';
  colors: readonly FlowerColorVariant[];
}

export const FLOWER_SPECIES_CATALOG: readonly FlowerSpeciesDefinition[] = [
  {
    id: 'chafa',
    name: 'Chafa / Frangipani',
    botanicalName: 'Plumeria rubra · Sonchafa',
    shortDesc: 'Velvety 5-petal pinwheel with a warm golden sun eye',
    meaning: 'Grace, devotion & timeless spring warmth',
    petalCountLabel: '5 curved waxy petals',
    supportsCluster: true,
    defaultClusterMode: true,
    bloomScaleFactor: 1.06,
    leafStyle: 'broad-plumeria',
    colors: [
      {
        id: 'white-gold',
        label: 'Creamy White & Gold Eye',
        petalPrimary: '#FFFDF7',
        petalSecondary: '#F8F0DA',
        petalHighlight: '#FFFFFF',
        petalEdge: '#F2E4C6',
        centerPrimary: '#FFB800',
        centerSecondary: '#E57A00',
      },
      {
        id: 'soft-pink',
        label: 'Soft Rose Frangipani',
        petalPrimary: '#FFD2E0',
        petalSecondary: '#F69AB9',
        petalHighlight: '#FFF1F6',
        petalEdge: '#E8739B',
        centerPrimary: '#FFBC2C',
        centerSecondary: '#E6632E',
      },
      {
        id: 'yellow',
        label: 'Golden Sun Frangipani',
        petalPrimary: '#FFE670',
        petalSecondary: '#F6BE2A',
        petalHighlight: '#FFF8CE',
        petalEdge: '#DDA012',
        centerPrimary: '#FF8A00',
        centerSecondary: '#C85100',
      },
      {
        id: 'cream-ivory',
        label: 'Ivory Champagne Chafa',
        petalPrimary: '#FDF6E2',
        petalSecondary: '#EEDCA9',
        petalHighlight: '#FFFDF5',
        petalEdge: '#DEC788',
        centerPrimary: '#F7A70B',
        centerSecondary: '#CF6F00',
      },
    ],
  },
  {
    id: 'rose',
    name: 'Garden Rose',
    botanicalName: 'Rosa hybrida',
    shortDesc: 'Spiraling layered velvet petals embracing a deep heart',
    meaning: 'Deep, unmistakable love',
    petalCountLabel: 'Spiral multi-whorl',
    supportsCluster: false,
    defaultClusterMode: false,
    bloomScaleFactor: 1.04,
    leafStyle: 'serrated',
    colors: [
      {
        id: 'red',
        label: 'Classic Red',
        petalPrimary: '#E11D48',
        petalSecondary: '#9F1239',
        petalHighlight: '#FB7185',
        petalEdge: '#BE123C',
        centerPrimary: '#881337',
        centerSecondary: '#4C0519',
      },
      {
        id: 'deep-red',
        label: 'Crimson Velvet',
        petalPrimary: '#991B1B',
        petalSecondary: '#580A12',
        petalHighlight: '#DC2626',
        petalEdge: '#7F1D1D',
        centerPrimary: '#450A0A',
        centerSecondary: '#2A0308',
      },
      {
        id: 'pink',
        label: 'Rose Pink',
        petalPrimary: '#F472B6',
        petalSecondary: '#DB2777',
        petalHighlight: '#FBCFE8',
        petalEdge: '#BE185D',
        centerPrimary: '#9D174D',
        centerSecondary: '#FDE68A',
      },
      {
        id: 'blush',
        label: 'Blush Petal',
        petalPrimary: '#FCD5E4',
        petalSecondary: '#F4A2C0',
        petalHighlight: '#FFF0F6',
        petalEdge: '#E87CA6',
        centerPrimary: '#E16593',
        centerSecondary: '#FEF08A',
      },
      {
        id: 'white',
        label: 'Alabaster White',
        petalPrimary: '#FFFFFF',
        petalSecondary: '#E7E5EC',
        petalHighlight: '#FFFFFF',
        petalEdge: '#D6CFE2',
        centerPrimary: '#EDE9CE',
        centerSecondary: '#FCD34D',
      },
      {
        id: 'yellow',
        label: 'Golden Rose',
        petalPrimary: '#FCD34D',
        petalSecondary: '#D97706',
        petalHighlight: '#FEF9C3',
        petalEdge: '#B45309',
        centerPrimary: '#B45309',
        centerSecondary: '#78350F',
      },
    ],
  },
  {
    id: 'sakura',
    name: 'Sakura Blossom',
    botanicalName: 'Prunus serrulata',
    shortDesc: 'Delicate 5-petal notched cherry blossoms along a slender spray',
    meaning: 'Fleeting magic held forever',
    petalCountLabel: 'Notched 5-petal cluster',
    supportsCluster: true,
    defaultClusterMode: true,
    bloomScaleFactor: 0.96,
    leafStyle: 'blossom-twig',
    colors: [
      {
        id: 'pink',
        label: 'Sakura Blush Pink',
        petalPrimary: '#FFC8DC',
        petalSecondary: '#F691B9',
        petalHighlight: '#FFF2F7',
        petalEdge: '#EC6FA0',
        centerPrimary: '#D91B60',
        centerSecondary: '#FDE047',
      },
      {
        id: 'white',
        label: 'Snow Sakura White',
        petalPrimary: '#FFF9FB',
        petalSecondary: '#FCE2EE',
        petalHighlight: '#FFFFFF',
        petalEdge: '#F2BDD4',
        centerPrimary: '#F472B6',
        centerSecondary: '#FBBF24',
      },
    ],
  },
  {
    id: 'tulip',
    name: 'Dutch Tulip',
    botanicalName: 'Tulipa gesneriana',
    shortDesc: 'Sculpted goblet petals curving gracefully upward',
    meaning: 'Pure affection & quiet elegance',
    petalCountLabel: 'Cupped 6-petal chalice',
    supportsCluster: false,
    defaultClusterMode: false,
    bloomScaleFactor: 0.98,
    leafStyle: 'lance',
    colors: [
      {
        id: 'pink',
        label: 'Spring Pink',
        petalPrimary: '#F472B6',
        petalSecondary: '#BE185D',
        petalHighlight: '#FDE0EE',
        petalEdge: '#EC4899',
        centerPrimary: '#FEF08A',
        centerSecondary: '#9D174D',
      },
      {
        id: 'red',
        label: 'Scarlet Tulip',
        petalPrimary: '#EF4444',
        petalSecondary: '#991B1B',
        petalHighlight: '#FCA5A5',
        petalEdge: '#B91C1C',
        centerPrimary: '#1E1B2E',
        centerSecondary: '#FDE047',
      },
      {
        id: 'purple',
        label: 'Royal Plum',
        petalPrimary: '#A855F7',
        petalSecondary: '#6B21A8',
        petalHighlight: '#E9D5FF',
        petalEdge: '#7E22CE',
        centerPrimary: '#FAF5FF',
        centerSecondary: '#FDE047',
      },
      {
        id: 'white',
        label: 'Pearl White',
        petalPrimary: '#FAF8FF',
        petalSecondary: '#DDD6EA',
        petalHighlight: '#FFFFFF',
        petalEdge: '#CBC3DA',
        centerPrimary: '#FDE047',
        centerSecondary: '#D97706',
      },
      {
        id: 'yellow',
        label: 'Sunbeam Yellow',
        petalPrimary: '#FACC15',
        petalSecondary: '#CA8A04',
        petalHighlight: '#FEF9C3',
        petalEdge: '#EAB308',
        centerPrimary: '#92400E',
        centerSecondary: '#FEF08A',
      },
    ],
  },
  {
    id: 'lily',
    name: 'Stargazer Lily',
    botanicalName: 'Lilium orientalis',
    shortDesc: 'Six pointed star-swept tepals with poised golden anthers',
    meaning: 'Admiration & radiant grace',
    petalCountLabel: '6 star tepals + stamens',
    supportsCluster: false,
    defaultClusterMode: false,
    bloomScaleFactor: 1.08,
    leafStyle: 'lance',
    colors: [
      {
        id: 'white',
        label: 'Casablanca White',
        petalPrimary: '#FFFFFF',
        petalSecondary: '#ECE8F3',
        petalHighlight: '#FFFFFF',
        petalEdge: '#D8D2E5',
        centerPrimary: '#A3E635',
        centerSecondary: '#D97706',
      },
      {
        id: 'pink',
        label: 'Stargazer Pink',
        petalPrimary: '#F9A8D4',
        petalSecondary: '#DB2777',
        petalHighlight: '#FFF5FA',
        petalEdge: '#EC4899',
        centerPrimary: '#9F1239',
        centerSecondary: '#F59E0B',
      },
      {
        id: 'orange',
        label: 'Sunset Tiger Lily',
        petalPrimary: '#FB923C',
        petalSecondary: '#C2410C',
        petalHighlight: '#FFEDD5',
        petalEdge: '#EA580C',
        centerPrimary: '#7C2D12',
        centerSecondary: '#FBBF24',
      },
    ],
  },
  {
    id: 'daisy',
    name: 'Meadow Daisy',
    botanicalName: 'Bellis perennis',
    shortDesc: 'Crisp sunlit ray petals haloing a domed golden center',
    meaning: 'Cheerfulness & new mornings',
    petalCountLabel: '16 radiating ray petals',
    supportsCluster: true,
    defaultClusterMode: false,
    bloomScaleFactor: 0.94,
    leafStyle: 'slender',
    colors: [
      {
        id: 'white',
        label: 'Classic White',
        petalPrimary: '#FFFFFF',
        petalSecondary: '#E7E9F0',
        petalHighlight: '#FFFFFF',
        petalEdge: '#CBD5E1',
        centerPrimary: '#FBBF24',
        centerSecondary: '#B45309',
      },
      {
        id: 'yellow',
        label: 'Buttercup Yellow',
        petalPrimary: '#FDE047',
        petalSecondary: '#EAB308',
        petalHighlight: '#FEF9C3',
        petalEdge: '#CA8A04',
        centerPrimary: '#D97706',
        centerSecondary: '#78350F',
      },
      {
        id: 'pink',
        label: 'Rose Meadow',
        petalPrimary: '#FBCFE8',
        petalSecondary: '#F472B6',
        petalHighlight: '#FFF1F7',
        petalEdge: '#DB2777',
        centerPrimary: '#F59E0B',
        centerSecondary: '#B45309',
      },
    ],
  },
  {
    id: 'sunflower',
    name: 'Golden Sunflower',
    botanicalName: 'Helianthus annuus',
    shortDesc: 'Double-layered sun-flame petals around a textured espresso heart',
    meaning: 'Unwavering warmth toward your light',
    petalCountLabel: '24 dual-ring ray petals',
    supportsCluster: false,
    defaultClusterMode: false,
    bloomScaleFactor: 1.14,
    leafStyle: 'heart',
    colors: [
      {
        id: 'golden',
        label: 'Warm Sun Gold',
        petalPrimary: '#FBBF24',
        petalSecondary: '#D97706',
        petalHighlight: '#FEF08A',
        petalEdge: '#B45309',
        centerPrimary: '#451A03',
        centerSecondary: '#92400E',
      },
      {
        id: 'amber-bronze',
        label: 'Autumn Amber',
        petalPrimary: '#F59E0B',
        petalSecondary: '#B45309',
        petalHighlight: '#FDE68A',
        petalEdge: '#9A3412',
        centerPrimary: '#3B1206',
        centerSecondary: '#78350F',
      },
    ],
  },
  {
    id: 'lavender',
    name: 'French Lavender',
    botanicalName: 'Lavandula angustifolia',
    shortDesc: 'Whorled purple blossom spikes rising above silvery foliage',
    meaning: 'Calm devotion & serenity',
    petalCountLabel: 'Tiered floret spire',
    supportsCluster: true,
    defaultClusterMode: true,
    bloomScaleFactor: 0.96,
    leafStyle: 'slender',
    colors: [
      {
        id: 'purple',
        label: 'Provence Purple',
        petalPrimary: '#A78BFA',
        petalSecondary: '#6D28D9',
        petalHighlight: '#DDD6FE',
        petalEdge: '#5B21B6',
        centerPrimary: '#4C1D95',
        centerSecondary: '#C4B5FD',
      },
      {
        id: 'violet',
        label: 'Deep Violet',
        petalPrimary: '#C084FC',
        petalSecondary: '#7E22CE',
        petalHighlight: '#F3E8FF',
        petalEdge: '#6B21A8',
        centerPrimary: '#3B0764',
        centerSecondary: '#E9D5FF',
      },
    ],
  },
  {
    id: 'orchid',
    name: 'Moth Orchid',
    botanicalName: 'Phalaenopsis',
    shortDesc: 'Winged lateral petals crowned by a sculpted spotted labellum',
    meaning: 'Rare beauty & admiration',
    petalCountLabel: 'Winged petals + lip',
    supportsCluster: false,
    defaultClusterMode: false,
    bloomScaleFactor: 1.04,
    leafStyle: 'broad-plumeria',
    colors: [
      {
        id: 'violet-blush',
        label: 'Velvet Orchid',
        petalPrimary: '#E879F9',
        petalSecondary: '#A21CAF',
        petalHighlight: '#FAE8FF',
        petalEdge: '#86198F',
        centerPrimary: '#FFE4E6',
        centerSecondary: '#BE185D',
      },
      {
        id: 'white',
        label: 'Moon Orchid',
        petalPrimary: '#FFFFFF',
        petalSecondary: '#F1EBF8',
        petalHighlight: '#FFFFFF',
        petalEdge: '#DFD4EC',
        centerPrimary: '#FEF08A',
        centerSecondary: '#DB2777',
      },
      {
        id: 'magenta',
        label: 'Royal Fuchsia',
        petalPrimary: '#F43F5E',
        petalSecondary: '#9D174D',
        petalHighlight: '#FDA4AF',
        petalEdge: '#BE123C',
        centerPrimary: '#FDE047',
        centerSecondary: '#881337',
      },
    ],
  },
  {
    id: 'hydrangea',
    name: 'Cloud Hydrangea',
    botanicalName: 'Hydrangea macrophylla',
    shortDesc: 'Lush dome gathered from dozens of delicate four-petal florets',
    meaning: 'Heartfelt gratitude & abundance',
    petalCountLabel: 'Multi-floret dome',
    supportsCluster: true,
    defaultClusterMode: true,
    bloomScaleFactor: 1.08,
    leafStyle: 'heart',
    colors: [
      {
        id: 'periwinkle-blue',
        label: 'Periwinkle Sky',
        petalPrimary: '#93C5FD',
        petalSecondary: '#3B82F6',
        petalHighlight: '#EFF6FF',
        petalEdge: '#60A5FA',
        centerPrimary: '#E0F2FE',
        centerSecondary: '#FDE047',
      },
      {
        id: 'pastel-pink',
        label: 'Pastel Blush',
        petalPrimary: '#FBCFE8',
        petalSecondary: '#EC4899',
        petalHighlight: '#FFF1F7',
        petalEdge: '#F472B6',
        centerPrimary: '#FDF2F8',
        centerSecondary: '#FBBF24',
      },
      {
        id: 'lavender',
        label: 'Soft Lilac',
        petalPrimary: '#DDD6FE',
        petalSecondary: '#8B5CF6',
        petalHighlight: '#F5F3FF',
        petalEdge: '#A78BFA',
        centerPrimary: '#EDE9FE',
        centerSecondary: '#FDE68A',
      },
    ],
  },
  {
    id: 'peony',
    name: 'Silk Peony',
    botanicalName: 'Paeonia lactiflora',
    shortDesc: 'Generous billowing silk ruffles circling a champagne-gold center',
    meaning: 'Romance & treasured happiness',
    petalCountLabel: 'Layered billowing crown',
    supportsCluster: false,
    defaultClusterMode: false,
    bloomScaleFactor: 1.1,
    leafStyle: 'serrated',
    colors: [
      {
        id: 'blush',
        label: 'Bridal Blush',
        petalPrimary: '#FECDD3',
        petalSecondary: '#FB7185',
        petalHighlight: '#FFF5F7',
        petalEdge: '#F43F5E',
        centerPrimary: '#FDE047',
        centerSecondary: '#D97706',
      },
      {
        id: 'coral',
        label: 'Coral Charm',
        petalPrimary: '#FDA4AF',
        petalSecondary: '#E11D48',
        petalHighlight: '#FFE4E6',
        petalEdge: '#BE123C',
        centerPrimary: '#FBBF24',
        centerSecondary: '#B45309',
      },
      {
        id: 'ivory',
        label: 'Creamy Ivory',
        petalPrimary: '#FFFDF8',
        petalSecondary: '#FCE7F3',
        petalHighlight: '#FFFFFF',
        petalEdge: '#FBCFE8',
        centerPrimary: '#FCD34D',
        centerSecondary: '#D97706',
      },
    ],
  },
];

export interface FlowerThemeDefinition {
  id: FlowerThemeId;
  name: string;
  subtitle: string;
  gradientColors: readonly [string, string, string];
  radialGlowColor: string;
  particleColor: string;
  starColor: string;
  textPrimary: string;
  textSecondary: string;
  cardBg: string;
  cardBorder: string;
  accentColor: string;
  isDark: boolean;
  defaultSakuraPetalFall: boolean;
}

export const FLOWER_THEME_CATALOG: readonly FlowerThemeDefinition[] = [
  {
    id: 'cherry-blossom-garden',
    name: 'Cherry Blossom Garden',
    subtitle: 'Drifting sakura petals & spring twilight',
    gradientColors: ['#1D0C24', '#391538', '#5B224B'],
    radialGlowColor: 'rgba(255, 168, 208, 0.30)',
    particleColor: '#FFC4DC',
    starColor: '#FFE8F2',
    textPrimary: '#FFF7FB',
    textSecondary: '#F8CFE3',
    cardBg: 'rgba(30, 10, 36, 0.72)',
    cardBorder: 'rgba(255, 198, 224, 0.36)',
    accentColor: '#FF8FC4',
    isDark: true,
    defaultSakuraPetalFall: true,
  },
  {
    id: 'romantic-moonlight',
    name: 'Romantic Moonlight',
    subtitle: 'Velvet indigo sky & silver moonbeams',
    gradientColors: ['#090D24', '#161D47', '#2A235C'],
    radialGlowColor: 'rgba(182, 198, 255, 0.28)',
    particleColor: '#DDE7FF',
    starColor: '#FFFFFF',
    textPrimary: '#F8FAFF',
    textSecondary: '#C8D4FA',
    cardBg: 'rgba(12, 16, 46, 0.76)',
    cardBorder: 'rgba(196, 210, 255, 0.34)',
    accentColor: '#B4C6FF',
    isDark: true,
    defaultSakuraPetalFall: false,
  },
  {
    id: 'starry-night',
    name: 'Starry Night',
    subtitle: 'Deep midnight sky & quiet constellations',
    gradientColors: ['#040714', '#0B132B', '#1C2541'],
    radialGlowColor: 'rgba(245, 210, 138, 0.22)',
    particleColor: '#FDE68A',
    starColor: '#FFFBEB',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    cardBg: 'rgba(7, 11, 28, 0.78)',
    cardBorder: 'rgba(245, 210, 138, 0.30)',
    accentColor: '#F5D28A',
    isDark: true,
    defaultSakuraPetalFall: false,
  },
  {
    id: 'dreamy-pink',
    name: 'Dreamy Pink',
    subtitle: 'Rose-quartz mist & luminous warmth',
    gradientColors: ['#3A0E2B', '#681948', '#8F2961'],
    radialGlowColor: 'rgba(255, 196, 224, 0.34)',
    particleColor: '#FFD6EB',
    starColor: '#FFF0F7',
    textPrimary: '#FFF8FB',
    textSecondary: '#FCD5E8',
    cardBg: 'rgba(46, 12, 34, 0.72)',
    cardBorder: 'rgba(255, 190, 222, 0.38)',
    accentColor: '#FFA6D2',
    isDark: true,
    defaultSakuraPetalFall: true,
  },
  {
    id: 'magical-galaxy',
    name: 'Magical Galaxy',
    subtitle: 'Astral violet nebula & stardust',
    gradientColors: ['#0D0520', '#24104A', '#3D1766'],
    radialGlowColor: 'rgba(216, 148, 255, 0.28)',
    particleColor: '#E9D5FF',
    starColor: '#FDF4FF',
    textPrimary: '#FAF5FF',
    textSecondary: '#E9D5FF',
    cardBg: 'rgba(20, 9, 44, 0.76)',
    cardBorder: 'rgba(221, 180, 255, 0.35)',
    accentColor: '#D8B4FE',
    isDark: true,
    defaultSakuraPetalFall: false,
  },
  {
    id: 'sunrise-garden',
    name: 'Sunrise Garden',
    subtitle: 'Warm dawn gold & dewy coral sky',
    gradientColors: ['#FFF2E3', '#FFE0C7', '#FDD0D8'],
    radialGlowColor: 'rgba(251, 191, 36, 0.24)',
    particleColor: '#FDBA74',
    starColor: '#FEF3C7',
    textPrimary: '#3B1822',
    textSecondary: '#6F3443',
    cardBg: 'rgba(255, 251, 245, 0.86)',
    cardBorder: 'rgba(217, 119, 6, 0.28)',
    accentColor: '#D97706',
    isDark: false,
    defaultSakuraPetalFall: false,
  },
  {
    id: 'elegant-dark',
    name: 'Elegant Dark',
    subtitle: 'Black velvet & restrained champagne',
    gradientColors: ['#0B090C', '#171219', '#231A26'],
    radialGlowColor: 'rgba(245, 210, 138, 0.20)',
    particleColor: '#F5D28A',
    starColor: '#FDE68A',
    textPrimary: '#FBF8F3',
    textSecondary: '#DED3C2',
    cardBg: 'rgba(18, 14, 21, 0.84)',
    cardBorder: 'rgba(245, 210, 138, 0.32)',
    accentColor: '#F5D28A',
    isDark: true,
    defaultSakuraPetalFall: false,
  },
  {
    id: 'soft-pastel',
    name: 'Soft Pastel',
    subtitle: 'Petal cream, lavender mist & gentle glow',
    gradientColors: ['#FDF4FA', '#F7EAF9', '#EDEAFB'],
    radialGlowColor: 'rgba(244, 114, 182, 0.18)',
    particleColor: '#F9A8D4',
    starColor: '#FFFFFF',
    textPrimary: '#2D1635',
    textSecondary: '#623F70',
    cardBg: 'rgba(255, 255, 255, 0.88)',
    cardBorder: 'rgba(192, 132, 252, 0.34)',
    accentColor: '#C0267A',
    isDark: false,
    defaultSakuraPetalFall: false,
  },
];

export interface RibbonDefinition {
  id: RibbonColorId;
  name: string;
  primary: string;
  secondary: string;
  highlight: string;
  shadow: string;
  tagText: string;
}

export const RIBBON_CATALOG: readonly RibbonDefinition[] = [
  {
    id: 'satin-pink',
    name: 'Satin Pink',
    primary: '#F472B6',
    secondary: '#DB2777',
    highlight: '#FDE2F0',
    shadow: '#9D174D',
    tagText: '#831843',
  },
  {
    id: 'deep-red',
    name: 'Deep Red',
    primary: '#E11D48',
    secondary: '#9F1239',
    highlight: '#FDA4AF',
    shadow: '#580A21',
    tagText: '#881337',
  },
  {
    id: 'champagne-gold',
    name: 'Champagne Gold',
    primary: '#F5D28A',
    secondary: '#C7932E',
    highlight: '#FFF6DB',
    shadow: '#855A10',
    tagText: '#78350F',
  },
  {
    id: 'lavender',
    name: 'Lavender',
    primary: '#C084FC',
    secondary: '#7E22CE',
    highlight: '#F3E8FF',
    shadow: '#4C1D95',
    tagText: '#581C87',
  },
  {
    id: 'white-pearl',
    name: 'White / Pearl',
    primary: '#FAF8F5',
    secondary: '#D6D0DE',
    highlight: '#FFFFFF',
    shadow: '#A39BB0',
    tagText: '#3F3450',
  },
  {
    id: 'midnight-blue',
    name: 'Midnight Blue',
    primary: '#3B82F6',
    secondary: '#1E3A8A',
    highlight: '#BFDBFE',
    shadow: '#0F172A',
    tagText: '#1E3A8A',
  },
];

export interface StemFoliagePalette {
  id: StemFoliageStyleId;
  name: string;
  stemPrimary: string;
  stemHighlight: string;
  leafFill: string;
  leafShadow: string;
  leafVein: string;
}

export const STEM_FOLIAGE_PALETTES: readonly StemFoliagePalette[] = [
  {
    id: 'classic-green',
    name: 'Classic Garden',
    stemPrimary: '#2E7D4F',
    stemHighlight: '#55A872',
    leafFill: '#358F5B',
    leafShadow: '#1D5B37',
    leafVein: '#74C693',
  },
  {
    id: 'frosted-sage',
    name: 'Frosted Sage',
    stemPrimary: '#4F7A68',
    stemHighlight: '#7FAE9A',
    leafFill: '#649380',
    leafShadow: '#3A5E50',
    leafVein: '#A3C8B9',
  },
  {
    id: 'blush-tinted',
    name: 'Blush Botanical',
    stemPrimary: '#4B6E57',
    stemHighlight: '#83A385',
    leafFill: '#548264',
    leafShadow: '#2F513B',
    leafVein: '#C89EA9',
  },
];

export function getFlowerSpecies(id: FlowerSpeciesId | string): FlowerSpeciesDefinition {
  return FLOWER_SPECIES_CATALOG.find((s) => s.id === id) ?? FLOWER_SPECIES_CATALOG[0];
}

export function getFlowerColorVariant(
  speciesId: FlowerSpeciesId | string,
  colorId: string,
): FlowerColorVariant {
  const species = getFlowerSpecies(speciesId);
  return species.colors.find((c) => c.id === colorId) ?? species.colors[0];
}

export function getFlowerTheme(id: FlowerThemeId | string): FlowerThemeDefinition {
  return FLOWER_THEME_CATALOG.find((t) => t.id === id) ?? FLOWER_THEME_CATALOG[0];
}

export function getRibbonDefinition(id: RibbonColorId | string): RibbonDefinition {
  return RIBBON_CATALOG.find((r) => r.id === id) ?? RIBBON_CATALOG[0];
}

export function getStemFoliagePalette(id: StemFoliageStyleId | string): StemFoliagePalette {
  return STEM_FOLIAGE_PALETTES.find((s) => s.id === id) ?? STEM_FOLIAGE_PALETTES[0];
}
