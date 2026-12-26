/**
 * Safe cold-start routing & launch guards.
 * Prevents "Attempted to navigate before mounting the Root Layout component" crashes
 * when launching from terminated state via notification tap or deep link.
 */

export type StartupNotificationRoute = '/games' | '/messenger';

export function resolveNotificationTargetRoute(
  rawData: unknown,
): StartupNotificationRoute | null {
  if (!rawData || typeof rawData !== 'object') return null;
  const data = rawData as { type?: unknown };
  if (data.type === 'game_invite') {
    return '/games';
  }
  if (data.type === 'chat_message' || data.type === 'incoming_call') {
    return '/messenger';
  }
  return null;
}

export function canDispatchStartupNavigation(params: {
  rootNavKey?: string | null;
  pendingRoute: StartupNotificationRoute | null;
}): boolean {
  return Boolean(
    params.pendingRoute &&
      typeof params.rootNavKey === 'string' &&
      params.rootNavKey.trim().length > 0,
  );
}
