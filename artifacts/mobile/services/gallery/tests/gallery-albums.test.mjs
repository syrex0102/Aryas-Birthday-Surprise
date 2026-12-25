import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPhotosToAlbum,
  createAlbum,
  createEmptyGalleryOrg,
  deleteAlbum,
  hidePhotos,
  restoreHiddenPhotos,
  sanitizeGalleryOrg,
} from '../galleryAlbums.ts';

test('Gallery albums and soft-hide/restore never corrupt or duplicate photo IDs', () => {
  let state = createEmptyGalleryOrg();
  state = createAlbum(state, 'Trips', [1, 2, 2]);
  assert.equal(state.albums.length, 1);
  assert.deepEqual(state.albums[0].photoIds, [1, 2]);

  state = addPhotosToAlbum(state, state.albums[0].id, [2, 3]);
  assert.deepEqual(state.albums[0].photoIds, [1, 2, 3]);

  state = hidePhotos(state, [2, 3, 2]);
  assert.deepEqual(state.hiddenIds, [2, 3]);

  state = restoreHiddenPhotos(state, [2]);
  assert.deepEqual(state.hiddenIds, [3]);

  state = deleteAlbum(state, state.albums[0].id);
  assert.equal(state.albums.length, 0);

  const safe = sanitizeGalleryOrg({ albums: [{ id: 'a', name: 'X', photoIds: [1, 'bad'] }], hiddenIds: [4, 'z'] });
  assert.deepEqual(safe.albums[0].photoIds, [1]);
  assert.deepEqual(safe.hiddenIds, [4]);
});
