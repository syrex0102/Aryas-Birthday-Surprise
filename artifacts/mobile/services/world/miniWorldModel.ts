/**
 * Pure model for Shared Mini-World environments, locations, time-of-day lighting,
 * interactive objects, and coordinate clamping.
 */

export type WorldLocationId = 'sunset' | 'garden' | 'music' | 'rooftop';
export type WorldTimeOfDay = 'dawn' | 'day' | 'golden' | 'twilight' | 'starlight';

export interface WorldLocationMeta {
  id: WorldLocationId;
  title: string;
  subtitle: string;
  defaultPose: 'sit' | 'relaxed' | 'heart';
  defaultTime: WorldTimeOfDay;
  interactiveLabel: string;
  interactiveEmoji: string;
}

export const WORLD_LOCATIONS: ReadonlyArray<WorldLocationMeta> = [
  {
    id: 'sunset',
    title: 'Virtual Sunset',
    subtitle: 'Sit together by the calm shimmering water',
    defaultPose: 'sit',
    defaultTime: 'golden',
    interactiveLabel: 'Send Ripple & Heart',
    interactiveEmoji: '💗',
  },
  {
    id: 'garden',
    title: 'Shared Garden',
    subtitle: 'Stroll beneath lantern-lit jasmine & roses',
    defaultPose: 'relaxed',
    defaultTime: 'twilight',
    interactiveLabel: 'Bloom Flowers',
    interactiveEmoji: '🌸',
  },
  {
    id: 'music',
    title: 'Music Together',
    subtitle: 'Listen to our soundtrack under glowing lights',
    defaultPose: 'heart',
    defaultTime: 'starlight',
    interactiveLabel: 'Glow Pulse',
    interactiveEmoji: '🎵',
  },
  {
    id: 'rooftop',
    title: 'Starlight Rooftop',
    subtitle: 'Trace constellations above the sleeping city',
    defaultPose: 'relaxed',
    defaultTime: 'starlight',
    interactiveLabel: 'Release Lantern',
    interactiveEmoji: '🏮',
  },
] as const;

export const SKY_PALETTES: Record<WorldTimeOfDay, [string, string, string]> = {
  dawn: ['#3B1C5A', '#C0527F', '#FDE2B8'],
  day: ['#1E4D8C', '#4A90C2', '#D7EFFB'],
  golden: ['#3A114E', '#B8336A', '#F9B16E'],
  twilight: ['#190733', '#4C1D6B', '#9D3B72'],
  starlight: ['#070312', '#1B0B3B', '#311457'],
};

export const TIME_OF_DAY_OPTIONS: ReadonlyArray<{ id: WorldTimeOfDay; label: string }> = [
  { id: 'dawn', label: 'Dawn' },
  { id: 'golden', label: 'Sunset' },
  { id: 'twilight', label: 'Dusk' },
  { id: 'starlight', label: 'Stars' },
] as const;

export function clampWorldCoord(x: number, y: number): { x: number; y: number } {
  const safeX = Number.isFinite(x) ? Math.max(0.14, Math.min(0.86, x)) : 0.5;
  const safeY = Number.isFinite(y) ? Math.max(0.42, Math.min(0.84, y)) : 0.66;
  return { x: Number(safeX.toFixed(3)), y: Number(safeY.toFixed(3)) };
}

export function getLocationMeta(id: string): WorldLocationMeta {
  return WORLD_LOCATIONS.find((l) => l.id === id) ?? WORLD_LOCATIONS[0];
}
