import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildReadingActivityRows,
  computeReadingActivitySummary,
  deriveReceiptStatus,
  listPendingReceipts,
  makeReceiptKey,
  mergeRemoteReceipts,
  recordItemOpened,
  recordItemRead,
} from '../readingReceiptsModel.ts';

function makeCatalog(count, prefix) {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    title: `${prefix} #${i + 1}`,
  }));
}

test('Letter 1 repeated 10x stays 1 unique opened record and remains Opened without completing read rule', () => {
  let receipts = {};
  receipts = recordItemOpened(receipts, {
    contentType: 'letter',
    contentItemId: 1,
    viewerRole: 'paired',
    nowIso: '2026-12-31T10:00:00.000Z',
  });
  for (let i = 1; i <= 10; i += 1) {
    receipts = recordItemOpened(receipts, {
      contentType: 'letter',
      contentItemId: 1,
      viewerRole: 'paired',
      nowIso: `2026-12-31T10:${String(i).padStart(2, '0')}:00.000Z`,
    });
  }

  const key = makeReceiptKey('paired', 'letter', 1);
  assert.equal(Object.keys(receipts).length, 1);
  assert.equal(receipts[key].firstOpenedAt, '2026-12-31T10:00:00.000Z');
  assert.equal(receipts[key].lastOpenedAt, '2026-12-31T10:10:00.000Z');
  assert.equal(receipts[key].readAt, null);
  assert.equal(deriveReceiptStatus(receipts[key]), 'opened');
});

test('Marking Read creates 1 Read record and repeated opens never downgrade Read back to Opened', () => {
  let receipts = {};
  receipts = recordItemOpened(receipts, {
    contentType: 'letter',
    contentItemId: 1,
    viewerRole: 'paired',
    nowIso: '2026-12-31T10:00:00.000Z',
  });
  receipts = recordItemRead(receipts, {
    contentType: 'letter',
    contentItemId: 1,
    viewerRole: 'paired',
    nowIso: '2026-12-31T10:05:00.000Z',
  });
  // Stale open or re-open afterwards must NEVER downgrade readAt
  receipts = recordItemOpened(receipts, {
    contentType: 'letter',
    contentItemId: 1,
    viewerRole: 'paired',
    nowIso: '2026-12-31T10:08:00.000Z',
  });
  receipts = mergeRemoteReceipts(receipts, [
    {
      contentType: 'letter',
      contentItemId: 1,
      viewerRole: 'paired',
      firstOpenedAt: '2026-12-31T10:00:00.000Z',
      lastOpenedAt: '2026-12-31T10:07:00.000Z',
      readAt: null,
      updatedAt: '2026-12-31T10:07:00.000Z',
    },
  ]);

  const rec = receipts[makeReceiptKey('paired', 'letter', 1)];
  assert.equal(rec.readAt, '2026-12-31T10:05:00.000Z');
  assert.equal(deriveReceiptStatus(rec), 'read');
});

test('Shayari and Letter unique totals & remaining counts calculate dynamically for 1550 items', () => {
  const letters = makeCatalog(1550, 'Letter');
  const shayari = makeCatalog(1550, 'Shayari');

  let receipts = {};
  for (let id = 1; id <= 25; id += 1) {
    receipts = recordItemOpened(receipts, { contentType: 'letter', contentItemId: id, viewerRole: 'paired' });
  }
  for (let id = 1; id <= 18; id += 1) {
    receipts = recordItemRead(receipts, { contentType: 'letter', contentItemId: id, viewerRole: 'paired' });
  }
  receipts = recordItemOpened(receipts, { contentType: 'shayari', contentItemId: 1, viewerRole: 'paired' });
  receipts = recordItemRead(receipts, { contentType: 'shayari', contentItemId: 1, viewerRole: 'paired' });
  receipts = recordItemOpened(receipts, { contentType: 'shayari', contentItemId: 2, viewerRole: 'paired' });

  const letterSummary = computeReadingActivitySummary(letters, receipts, 'letter', 'paired');
  assert.deepEqual(letterSummary, {
    total: 1550,
    openedCount: 25,
    readCount: 18,
    inProgressOpenedCount: 7,
    notOpenedCount: 1525,
    notYetReadCount: 1532,
  });

  const shayariSummary = computeReadingActivitySummary(shayari, receipts, 'shayari', 'paired');
  assert.deepEqual(shayariSummary, {
    total: 1550,
    openedCount: 2,
    readCount: 1,
    inProgressOpenedCount: 1,
    notOpenedCount: 1548,
    notYetReadCount: 1549,
  });

  const readRows = buildReadingActivityRows(letters, receipts, 'letter', 'paired', { statusFilter: 'read' });
  const openedOnlyRows = buildReadingActivityRows(letters, receipts, 'letter', 'paired', { statusFilter: 'opened' });
  const notOpenedRows = buildReadingActivityRows(letters, receipts, 'letter', 'paired', { statusFilter: 'not_opened' });
  assert.equal(readRows.length, 18);
  assert.equal(openedOnlyRows.length, 7);
  assert.equal(notOpenedRows.length, 1525);
});

test('Offline receipts remain queued until server sync acknowledges them cleanly', () => {
  let receipts = {};
  receipts = recordItemOpened(receipts, {
    contentType: 'shayari',
    contentItemId: 12,
    viewerRole: 'paired',
    nowIso: '2026-12-31T12:00:00.000Z',
  });
  assert.equal(listPendingReceipts(receipts).length, 1);

  const syncedKey = makeReceiptKey('paired', 'shayari', 12);
  receipts = mergeRemoteReceipts(
    receipts,
    [
      {
        contentType: 'shayari',
        contentItemId: 12,
        viewerRole: 'paired',
        firstOpenedAt: '2026-12-31T12:00:00.000Z',
        lastOpenedAt: '2026-12-31T12:00:00.000Z',
        readAt: null,
        updatedAt: '2026-12-31T12:00:00.000Z',
      },
    ],
    new Set([syncedKey]),
  );
  assert.equal(listPendingReceipts(receipts).length, 0);
});
