/**
 * Persists and validates the last visited private bottom-tab route so cold starts
 * and inactivity-timeout re-unlocks return the user to the exact section they were using
 * right after 7-tap + fingerprint authentication completes (without touching navigation
 * before authentication).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const VALID_TAB_ROUTES = [
  'index',
  'letters',
  'shayari',
  'gallery',
  'melody',
  'diary',
  'bookmarks',
  'liked',
] as const;

export type TabRouteName = (typeof VALID_TAB_ROUTES)[number];

export const LAST_SECTION_STORAGE_KEY = 'arya_last_valid_tab_section_v1';
export const LAST_APP_ROUTE_STORAGE_KEY = 'arya_last_valid_app_route_v1';

const VALID_TAB_SET = new Set<string>(VALID_TAB_ROUTES);

const VALID_STACK_ROUTES = [
  '/messenger',
  '/games',
  '/tournaments',
  '/journey',
  '/surprises',
  '/bucket-list',
  '/achievements',
  '/player-profile',
  '/carrom',
  '/chess',
  '/airhockey',
  '/rope',
  '/ludo',
  '/snakes',
  '/dots',
  '/connect4',
  '/cardmatch',
  '/tictactoe',
  '/flower-studio',
  '/mystery-envelope',
  '/constellation',
  '/scrapbook',
  '/heartbeat',
  '/date-night',
  '/shared-canvas',
  '/keepsakes',
  '/reading-activity',
  '/transfer-manager',
  '/storage-dashboard',
  '/device-dashboard',
  '/cinema',
  '/message-bottle',
  '/photo-studio',
  '/special-calendar',
  '/time-capsule',
  '/memory-map',
  '/mood-lights',
  '/relationship-museum',
] as const;

const VALID_STACK_SET = new Set<string>(VALID_STACK_ROUTES);

export function sanitizeAppStackRoute(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().split('?')[0];
  if (VALID_STACK_SET.has(trimmed)) {
    return trimmed;
  }
  return null;
}

export function sanitizeTabRouteName(value: unknown): TabRouteName {
  if (typeof value === 'string') {
    const cleaned = value.trim();
    if (VALID_TAB_SET.has(cleaned)) {
      return cleaned as TabRouteName;
    }
  }
  return 'index';
}

export function resolvePostUnlockTabRoute(params: {
  inMemoryTab: string | null | undefined;
  persistedTab: string | null | undefined;
}): TabRouteName {
  if (typeof params.inMemoryTab === 'string' && VALID_TAB_SET.has(params.inMemoryTab.trim())) {
    return params.inMemoryTab.trim() as TabRouteName;
  }
  return sanitizeTabRouteName(params.persistedTab);
}

/**
 * Computes the next tap count for the 7-tap hidden Arya gesture.
 * Rejects duplicate triggers once an unlock attempt is already in flight.
 */
export function evaluateSevenTapProgress(params: {
  previousCount: number;
  previousTapAtMs: number;
  nowMs: number;
  authInFlight: boolean;
  maxGapMs?: number;
  requiredTaps?: number;
}): {
  nextCount: number;
  nextLastAtMs: number;
  shouldTriggerAuth: boolean;
} {
  const maxGapMs = params.maxGapMs ?? 1800;
  const requiredTaps = params.requiredTaps ?? 7;

  if (params.authInFlight) {
    return {
      nextCount: params.previousCount,
      nextLastAtMs: params.previousTapAtMs,
      shouldTriggerAuth: false,
    };
  }

  const nextCount =
    params.nowMs - params.previousTapAtMs > maxGapMs ? 1 : params.previousCount + 1;

  if (nextCount >= requiredTaps) {
    return {
      nextCount: 0,
      nextLastAtMs: 0,
      shouldTriggerAuth: true,
    };
  }

  return {
    nextCount,
    nextLastAtMs: params.nowMs,
    shouldTriggerAuth: false,
  };
}

let memoryCachedLastTab: TabRouteName | null = null;
let loadedOnce = false;

export async function loadLastTabRoute(): Promise<TabRouteName> {
  if (loadedOnce && memoryCachedLastTab) {
    return memoryCachedLastTab;
  }
  // Closing the app from background/Recents starts a fresh JS process, so always
  // begin cold launches at Home ('index') instead of restoring an old closed tab.
  // Switching between apps while the process stays alive keeps memoryCachedLastTab intact.
  loadedOnce = true;
  if (!memoryCachedLastTab) {
    memoryCachedLastTab = 'index';
    await AsyncStorage.removeItem(LAST_SECTION_STORAGE_KEY).catch(() => undefined);
  }
  return memoryCachedLastTab;
}

export function getCachedLastTabRoute(): TabRouteName | null {
  return memoryCachedLastTab;
}

export function clearSessionNavigationMemory(): void {
  memoryCachedLastTab = null;
  loadedOnce = true;
  memoryCachedAppRoute = null;
  appRouteLoadedOnce = true;
  void AsyncStorage.removeItem(LAST_SECTION_STORAGE_KEY).catch(() => undefined);
  void AsyncStorage.removeItem(LAST_APP_ROUTE_STORAGE_KEY).catch(() => undefined);
}

export async function saveLastTabRoute(routeName: string): Promise<TabRouteName> {
  const normalized = sanitizeTabRouteName(routeName);
  memoryCachedLastTab = normalized;
  loadedOnce = true;
  return normalized;
}

let memoryCachedAppRoute: string | null = null;
let appRouteLoadedOnce = false;

export function getCachedLastAppRoute(): string | null {
  return memoryCachedAppRoute;
}

export async function loadLastAppRoute(): Promise<string | null> {
  if (appRouteLoadedOnce) {
    return memoryCachedAppRoute;
  }
  appRouteLoadedOnce = true;
  if (!memoryCachedAppRoute) {
    await AsyncStorage.removeItem(LAST_APP_ROUTE_STORAGE_KEY).catch(() => undefined);
  }
  return memoryCachedAppRoute;
}

export async function saveLastAppRoute(pathname: string): Promise<string | null> {
  const stackRoute = sanitizeAppStackRoute(pathname);
  memoryCachedAppRoute = stackRoute;
  appRouteLoadedOnce = true;
  return stackRoute;
}
