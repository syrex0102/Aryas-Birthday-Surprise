import * as FileSystem from 'expo-file-system/legacy';

/**
 * Safely resolves an app-owned subdirectory inside Expo FileSystem's cache or
 * documents directory, failing explicitly if no storage root is mounted instead
 * of emitting a relative URI that crashes Android FileProvider / Share sheets.
 */
export async function ensureAppSubdirectory(
  subdir: string,
  prefer: 'cache' | 'document' = 'cache',
): Promise<string> {
  const root =
    prefer === 'cache'
      ? FileSystem.cacheDirectory ?? FileSystem.documentDirectory
      : FileSystem.documentDirectory ?? FileSystem.cacheDirectory;
  if (!root) {
    throw new Error('Local storage directory is temporarily unavailable on this device.');
  }
  const normalizedSub = subdir.replace(/^\/+/, '').replace(/\/+$/, '');
  const fullDir = normalizedSub ? `${root}${normalizedSub}/` : root;
  await FileSystem.makeDirectoryAsync(fullDir, { intermediates: true });
  return fullDir;
}
