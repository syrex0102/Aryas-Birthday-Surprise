/**
 * Lightweight, zero-leak game sound effects manager backed by `expo-audio`.
 * Generates no external/copyrighted audio — uses tiny bundled WAV files synthesized
 * for dice, token hops, captures, carrom hits, pocketing, snakes, ladders, and victory.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

export type GameSfxKey =
  | 'dice_roll'
  | 'token_step'
  | 'capture'
  | 'carrom_shot'
  | 'carrom_hit'
  | 'pocket'
  | 'queen'
  | 'victory'
  | 'ui_tap'
  | 'ladder'
  | 'snake';

const SFX_SOURCES: Record<GameSfxKey, number> = {
  dice_roll: require('../../assets/audio/sfx/dice_roll.wav'),
  token_step: require('../../assets/audio/sfx/token_step.wav'),
  capture: require('../../assets/audio/sfx/capture.wav'),
  carrom_shot: require('../../assets/audio/sfx/carrom_shot.wav'),
  carrom_hit: require('../../assets/audio/sfx/carrom_hit.wav'),
  pocket: require('../../assets/audio/sfx/pocket.wav'),
  queen: require('../../assets/audio/sfx/queen.wav'),
  victory: require('../../assets/audio/sfx/victory.wav'),
  ui_tap: require('../../assets/audio/sfx/ui_tap.wav'),
  ladder: require('../../assets/audio/sfx/ladder.wav'),
  snake: require('../../assets/audio/sfx/snake.wav'),
};

const MUTE_KEY = 'arya_game_sfx_muted_v1';

let mutedCache = false;
let loadedMute = false;
const players = new Map<GameSfxKey, AudioPlayer>();
const lastPlayAt = new Map<GameSfxKey, number>();

export async function loadGameSfxMuted(): Promise<boolean> {
  if (loadedMute) return mutedCache;
  try {
    const raw = await AsyncStorage.getItem(MUTE_KEY);
    mutedCache = raw === '1';
  } catch {
    mutedCache = false;
  }
  loadedMute = true;
  return mutedCache;
}

export async function setGameSfxMuted(muted: boolean): Promise<void> {
  mutedCache = muted;
  loadedMute = true;
  try {
    await AsyncStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Non-fatal
  }
}

export function isGameSfxMuted(): boolean {
  return mutedCache;
}

/**
 * Plays a lightweight sound effect with cooldown throttling to prevent audio spam
 * on rapid collisions (e.g. Carrom cluster break). Safe no-op on web or when muted.
 */
export function playGameSfx(key: GameSfxKey, volume = 0.65, minGapMs = 60): void {
  if (Platform.OS === 'web' || mutedCache) return;
  const now = Date.now();
  const prev = lastPlayAt.get(key) ?? 0;
  if (now - prev < minGapMs) return;
  lastPlayAt.set(key, now);

  try {
    let player = players.get(key);
    if (!player) {
      player = createAudioPlayer(SFX_SOURCES[key]);
      players.set(key, player);
    }
    player.volume = Math.max(0, Math.min(1, volume));
    void player.seekTo(0).catch(() => undefined);
    player.play();
  } catch {
    // Audio playback must never break gameplay
  }
}

export function releaseGameSfxPlayers(): void {
  for (const player of players.values()) {
    try {
      player.remove();
    } catch {
      // Ignore cleanup errors
    }
  }
  players.clear();
}
