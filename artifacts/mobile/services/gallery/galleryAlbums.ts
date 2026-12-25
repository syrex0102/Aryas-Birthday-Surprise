/**
 * Stage 10B: Custom Albums & Non-Destructive Hide/Restore for the EXISTING Gallery.
 * Never deletes or moves private vault media files.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface GalleryAlbum {
  id: string;
  name: string;
  photoIds: number[];
  createdAt: string;
}

export interface GalleryOrganizationState {
  albums: GalleryAlbum[];
  hiddenIds: number[];
}

export const GALLERY_ORG_STORAGE_KEY = 'arya_gallery_org_v1';

export function createEmptyGalleryOrg(): GalleryOrganizationState {
  return { albums: [], hiddenIds: [] };
}

export function createAlbum(
  state: GalleryOrganizationState,
  name: string,
  photoIds: number[] = [],
): GalleryOrganizationState {
  const clean = name.trim().slice(0, 40);
  if (!clean) return state;
  const album: GalleryAlbum = {
    id: `alb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: clean,
    photoIds: Array.from(new Set(photoIds)),
    createdAt: new Date().toISOString(),
  };
  return { ...state, albums: [...state.albums, album] };
}

export function addPhotosToAlbum(
  state: GalleryOrganizationState,
  albumId: string,
  photoIds: number[],
): GalleryOrganizationState {
  return {
    ...state,
    albums: state.albums.map((a) =>
      a.id === albumId
        ? { ...a, photoIds: Array.from(new Set([...a.photoIds, ...photoIds])) }
        : a,
    ),
  };
}

export function deleteAlbum(
  state: GalleryOrganizationState,
  albumId: string,
): GalleryOrganizationState {
  return { ...state, albums: state.albums.filter((a) => a.id !== albumId) };
}

export function hidePhotos(
  state: GalleryOrganizationState,
  photoIds: number[],
): GalleryOrganizationState {
  return { ...state, hiddenIds: Array.from(new Set([...state.hiddenIds, ...photoIds])) };
}

export function restoreHiddenPhotos(
  state: GalleryOrganizationState,
  photoIds: number[],
): GalleryOrganizationState {
  const set = new Set(photoIds);
  return { ...state, hiddenIds: state.hiddenIds.filter((id) => !set.has(id)) };
}

export function sanitizeGalleryOrg(raw: unknown): GalleryOrganizationState {
  if (!raw || typeof raw !== 'object') return createEmptyGalleryOrg();
  const r = raw as Partial<GalleryOrganizationState>;
  const albums = Array.isArray(r.albums)
    ? r.albums
        .filter((a): a is GalleryAlbum => Boolean(a && typeof a.id === 'string' && typeof a.name === 'string'))
        .map((a) => ({
          id: a.id,
          name: a.name.slice(0, 40),
          photoIds: Array.isArray(a.photoIds) ? a.photoIds.filter((n) => typeof n === 'number') : [],
          createdAt: typeof a.createdAt === 'string' ? a.createdAt : new Date().toISOString(),
        }))
    : [];
  const hiddenIds = Array.isArray(r.hiddenIds)
    ? r.hiddenIds.filter((n): n is number => typeof n === 'number')
    : [];
  return { albums, hiddenIds };
}

export async function loadGalleryOrg(): Promise<GalleryOrganizationState> {
  try {
    const raw = await AsyncStorage.getItem(GALLERY_ORG_STORAGE_KEY);
    if (!raw) return createEmptyGalleryOrg();
    return sanitizeGalleryOrg(JSON.parse(raw));
  } catch {
    return createEmptyGalleryOrg();
  }
}

export async function saveGalleryOrg(state: GalleryOrganizationState): Promise<void> {
  await AsyncStorage.setItem(GALLERY_ORG_STORAGE_KEY, JSON.stringify(state)).catch(() => undefined);
}
