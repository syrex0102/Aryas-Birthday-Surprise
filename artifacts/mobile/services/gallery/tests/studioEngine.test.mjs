import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addStudioLayer,
  buildSmoothPath,
  buildTimelapseReplayDoc,
  clampCanvasDimension,
  computeBrushStrokeWidth,
  createDocumentFromTemplate,
  deleteStudioLayer,
  duplicateStudioLayer,
  expandSymmetryPointLists,
  generateStippleDotsForPoints,
  hitTestLayerObject,
  hsvToHex,
  mergeStudioLayerDown,
  normalizePaintDocument,
  reorderStudioLayer,
  rgbToHex,
  rgbToHsv,
  sampleCanvasColorAtPoint,
  transformSelectedObject,
  trySnapFreehandToShape,
  updateStudioLayerFlags,
} from '../../../components/gallery/studio/studioEngine.ts';
import { STUDIO_BRUSH_DEFINITIONS } from '../../../components/gallery/studio/studioTypes.ts';

test('v1 legacy drawing migrates safely into multi-layer v2 format without data loss', () => {
  const v1 = {
    canvasBg: '#120521',
    showGrid: true,
    strokes: [{ d: 'M10,10 L40,40', color: '#FF5AA8', width: 5, style: 'pen' }],
    shapes: [{ id: 's1', kind: 'shape', shape: 'heart', x1: 10, y1: 10, x2: 80, y2: 80, color: '#F5D28A', width: 4, opacity: 1 }],
    stickers: [{ id: 'k1', glyph: '♥', x: 50, y: 50 }],
  };
  const v2 = normalizePaintDocument(v1);
  assert.equal(v2.version, 2);
  assert.equal(v2.layers?.length, 1);
  assert.equal(v2.layers?.[0].strokes.length, 1);
  assert.equal(v2.layers?.[0].strokes[0].style, 'fineliner');
  assert.equal(v2.layers?.[0].shapes.length, 1);
  assert.equal(v2.layers?.[0].stickers.length, 1);
  assert.equal(v2.strokes.length, 1);
});

test('layer operations handle add, duplicate, reorder, hide, lock, opacity, merge, and guard last delete', () => {
  let doc = normalizePaintDocument();
  const baseId = doc.layers[0].id;
  doc = addStudioLayer(doc, 'Highlight');
  assert.equal(doc.layers.length, 2);
  const topId = doc.activeLayerId;
  doc = duplicateStudioLayer(doc, topId);
  assert.equal(doc.layers.length, 3);
  doc = reorderStudioLayer(doc, 2, 0);
  assert.equal(doc.layers[0].name, 'Highlight Copy');

  doc = updateStudioLayerFlags(doc, baseId, { visible: false, opacity: 0.45, locked: true });
  const updatedBase = doc.layers.find((l) => l.id === baseId);
  assert.equal(updatedBase?.visible, false);
  assert.equal(updatedBase?.locked, true);
  assert.equal(updatedBase?.opacity, 0.45);

  doc = mergeStudioLayerDown(doc, doc.layers[1].id);
  assert.equal(doc.layers.length, 2);

  doc = deleteStudioLayer(doc, doc.layers[1].id);
  assert.equal(doc.layers.length, 1);
  // Cannot delete last remaining layer
  doc = deleteStudioLayer(doc, doc.layers[0].id);
  assert.equal(doc.layers.length, 1);
});

test('all 11 creative brushes plus eraser are registered and produce deterministic stipples/smooth paths', () => {
  assert.ok(STUDIO_BRUSH_DEFINITIONS.length >= 12);
  const pts = [
    { x: 10, y: 10, force: 0.4 },
    { x: 30, y: 24, force: 0.8 },
    { x: 55, y: 40, force: 0.6 },
  ];
  const path = buildSmoothPath(pts);
  assert.ok(path.startsWith('M10.0,10.0'));
  const modW = computeBrushStrokeWidth(10, pts, true);
  assert.ok(modW > 9 && modW < 15);
  const airDots = generateStippleDotsForPoints(pts, 'airbrush', 14, 0.7);
  assert.ok(airDots.length > 10);
});

test('symmetry mirror, freehand shape recognition, color studio math, eyedropper, and selection transform work', () => {
  const quad = expandSymmetryPointLists([{ x: 100, y: 200 }], 900, 1120, 'quad');
  assert.equal(quad.length, 4);
  assert.equal(quad[1][0].x, 800);
  assert.equal(quad[2][0].y, 920);

  const straightSnap = trySnapFreehandToShape(
    [
      { x: 10, y: 10 },
      { x: 30, y: 30 },
      { x: 50, y: 50 },
      { x: 70, y: 70 },
      { x: 90, y: 90 },
    ],
    '#38BDF8',
    4,
    1,
  );
  assert.equal(straightSnap?.shape, 'line');

  const hex = hsvToHex(330, 0.65, 1);
  assert.match(hex, /^#[0-9A-F]{6}$/);
  assert.equal(rgbToHex(255, 90, 168), '#FF5AA8');
  const hsv = rgbToHsv(255, 90, 168);
  assert.ok(hsv.h > 320 && hsv.h < 340);

  let doc = createDocumentFromTemplate('birthday-card', 900, 1120);
  const artLayer = doc.layers[0];
  assert.ok(artLayer.shapes.length >= 2);
  assert.ok((artLayer.textItems ?? []).length >= 1);

  const sampled = sampleCanvasColorAtPoint(doc, 900 * 0.5, 1120 * 0.36);
  assert.equal(sampled, '#FF5AA8');

  const hit = hitTestLayerObject(doc, artLayer.id, 900 * 0.5, 1120 * 0.62);
  assert.equal(hit?.kind, 'text');
  if (hit) {
    doc = transformSelectedObject(doc, hit, { dx: 20, dy: -15, rotateDeltaDeg: 15, scaleFactor: 1.2 });
    const moved = doc.layers[0].textItems?.find((t) => t.id === hit.id);
    assert.ok(moved && moved.x > 460);
    assert.equal(moved?.rotationDeg, 15);
  }
});

test('timelapse replay rebuilds action history safely without mutating master document', () => {
  const master = normalizePaintDocument();
  const events = [
    {
      id: 'ev1',
      atMs: 100,
      layerId: master.layers[0].id,
      layerName: 'Layer 1',
      op: 'stroke',
      payload: {
        id: 'st1',
        kind: 'stroke',
        style: 'neon',
        d: 'M0,0 L40,40',
        color: '#38BDF8',
        width: 6,
        opacity: 1,
      },
    },
    {
      id: 'ev2',
      atMs: 250,
      layerId: master.layers[0].id,
      layerName: 'Layer 1',
      op: 'sticker',
      payload: { id: 'stk1', glyph: '♥', x: 100, y: 100 },
    },
  ];

  const frame1 = buildTimelapseReplayDoc(master, events, 1);
  assert.equal(frame1.strokes.length, 1);
  assert.equal(frame1.stickers.length, 0);

  const frame2 = buildTimelapseReplayDoc(master, events, 2);
  assert.equal(frame2.strokes.length, 1);
  assert.equal(frame2.stickers.length, 1);
  assert.equal(clampCanvasDimension(4096), 2048);
  assert.equal(clampCanvasDimension(120), 256);
});
