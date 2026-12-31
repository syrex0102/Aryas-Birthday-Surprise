/**
 * Pure domain model for Letter & Shayari Opened / Read tracking.
 *
 * Guarantees:
 * - Strictly separates `not_opened` vs `opened` vs `read`.
 * - Enforces one unique record per `(viewerRole, contentType, contentItemId)`
 *   (and on the server `UNIQUE (viewer_user_id, content_type, content_item_id)`).
 * - Repeated opens update `lastOpenedAt` only and NEVER preserve-overwrite `firstOpenedAt`,
 *   inflate unique counts, or downgrade `readAt` back to `opened`.
 */

export type ReadingContentType = 'letter' | 'shayari';
export type ReadingReceiptStatus = 'not_opened' | 'opened' | 'read';
export type ReceiptViewerRole = 'primary' | 'paired';
export type ReceiptSyncState = 'synced' | 'pending';

export interface ContentReadReceipt {
  contentType: ReadingContentType;
  contentItemId: number;
  viewerRole: ReceiptViewerRole;
  viewerUserId?: string | null;
  firstOpenedAt: string;
  lastOpenedAt: string;
  readAt: string | null;
  updatedAt: string;
  syncState: ReceiptSyncState;
}

export interface ReadingActivitySummary {
  total: number;
  openedCount: number;
  readCount: number;
  inProgressOpenedCount: number;
  notOpenedCount: number;
  notYetReadCount: number;
}

export interface ReadingCatalogEntry {
  id: number;
  title: string;
  category?: string;
}

export interface ReadingActivityRow {
  id: number;
  title: string;
  category?: string;
  status: ReadingReceiptStatus;
  firstOpenedAt: string | null;
  lastOpenedAt: string | null;
  readAt: string | null;
  syncState: ReceiptSyncState | null;
}

export function makeReceiptKey(
  viewerRole: ReceiptViewerRole,
  contentType: ReadingContentType,
  contentItemId: number,
): string {
  return `${viewerRole}:${contentType}:${contentItemId}`;
}

export function deriveReceiptStatus(
  receipt?: Pick<ContentReadReceipt, 'firstOpenedAt' | 'readAt'> | null,
): ReadingReceiptStatus {
  if (!receipt || !receipt.firstOpenedAt) return 'not_opened';
  if (receipt.readAt) return 'read';
  return 'opened';
}

function isValidItemId(id: unknown, maxId = 1550): id is number {
  return typeof id === 'number' && Number.isSafeInteger(id) && id >= 1 && id <= maxId;
}

function earlierIso(a: string | null | undefined, b: string | null | undefined): string {
  if (!a) return b || new Date().toISOString();
  if (!b) return a;
  return Date.parse(a) <= Date.parse(b) ? a : b;
}

function laterIso(a: string | null | undefined, b: string | null | undefined): string {
  if (!a) return b || new Date().toISOString();
  if (!b) return a;
  return Date.parse(a) >= Date.parse(b) ? a : b;
}

/**
 * Records that an item was opened and displayed to the viewer.
 * Never sets `readAt` on open, and never overwrites `firstOpenedAt` on repeat opens.
 */
export function recordItemOpened(
  map: Record<string, ContentReadReceipt>,
  params: {
    contentType: ReadingContentType;
    contentItemId: number;
    viewerRole?: ReceiptViewerRole;
    viewerUserId?: string | null;
    nowIso?: string;
    maxId?: number;
  },
): Record<string, ContentReadReceipt> {
  const {
    contentType,
    contentItemId,
    viewerRole = 'paired',
    viewerUserId = null,
    nowIso = new Date().toISOString(),
    maxId = 1550,
  } = params;
  if (!isValidItemId(contentItemId, maxId)) return map;

  const key = makeReceiptKey(viewerRole, contentType, contentItemId);
  const existing = map[key];

  if (!existing) {
    return {
      ...map,
      [key]: {
        contentType,
        contentItemId,
        viewerRole,
        viewerUserId,
        firstOpenedAt: nowIso,
        lastOpenedAt: nowIso,
        readAt: null,
        updatedAt: nowIso,
        syncState: 'pending',
      },
    };
  }

  return {
    ...map,
    [key]: {
      ...existing,
      viewerUserId: existing.viewerUserId ?? viewerUserId,
      firstOpenedAt: existing.firstOpenedAt,
      lastOpenedAt: laterIso(existing.lastOpenedAt, nowIso),
      // Never downgrade Read back to Opened
      readAt: existing.readAt,
      updatedAt: laterIso(existing.updatedAt, nowIso),
      syncState: 'pending',
    },
  };
}

/**
 * Marks an item completed as Read (`readAt`).
 * Idempotent: preserves existing `firstOpenedAt` and earliest `readAt`.
 */
export function recordItemRead(
  map: Record<string, ContentReadReceipt>,
  params: {
    contentType: ReadingContentType;
    contentItemId: number;
    viewerRole?: ReceiptViewerRole;
    viewerUserId?: string | null;
    nowIso?: string;
    maxId?: number;
  },
): Record<string, ContentReadReceipt> {
  const {
    contentType,
    contentItemId,
    viewerRole = 'paired',
    viewerUserId = null,
    nowIso = new Date().toISOString(),
    maxId = 1550,
  } = params;
  if (!isValidItemId(contentItemId, maxId)) return map;

  const key = makeReceiptKey(viewerRole, contentType, contentItemId);
  const existing = map[key];

  return {
    ...map,
    [key]: {
      contentType,
      contentItemId,
      viewerRole,
      viewerUserId: existing?.viewerUserId ?? viewerUserId,
      firstOpenedAt: existing?.firstOpenedAt ?? nowIso,
      lastOpenedAt: laterIso(existing?.lastOpenedAt, nowIso),
      readAt: existing?.readAt ?? nowIso,
      updatedAt: laterIso(existing?.updatedAt, nowIso),
      syncState: 'pending',
    },
  };
}

/**
 * Monotonic merge between local receipts and server receipts.
 * Stale remote events missing `readAt` can NEVER downgrade a locally Read item.
 */
export function mergeRemoteReceipts(
  localMap: Record<string, ContentReadReceipt>,
  remoteList: Array<Partial<ContentReadReceipt> & {
    contentType: ReadingContentType;
    contentItemId: number;
    viewerRole?: ReceiptViewerRole;
  }>,
  syncedKeys?: Set<string>,
): Record<string, ContentReadReceipt> {
  const next: Record<string, ContentReadReceipt> = { ...localMap };

  if (syncedKeys) {
    for (const k of syncedKeys) {
      if (next[k] && next[k].syncState === 'pending') {
        next[k] = { ...next[k], syncState: 'synced' };
      }
    }
  }

  for (const rem of remoteList) {
    if (!rem || (rem.contentType !== 'letter' && rem.contentType !== 'shayari')) continue;
    if (!isValidItemId(rem.contentItemId)) continue;
    const role: ReceiptViewerRole = rem.viewerRole === 'primary' ? 'primary' : 'paired';
    const key = makeReceiptKey(role, rem.contentType, rem.contentItemId);
    const cur = next[key];
    const remFirst = typeof rem.firstOpenedAt === 'string' && rem.firstOpenedAt ? rem.firstOpenedAt : null;
    if (!cur && !remFirst) continue;

    if (!cur && remFirst) {
      next[key] = {
        contentType: rem.contentType,
        contentItemId: rem.contentItemId,
        viewerRole: role,
        viewerUserId: rem.viewerUserId ?? null,
        firstOpenedAt: remFirst,
        lastOpenedAt: laterIso(remFirst, rem.lastOpenedAt),
        readAt: typeof rem.readAt === 'string' && rem.readAt ? rem.readAt : null,
        updatedAt: laterIso(remFirst, rem.updatedAt),
        syncState: 'synced',
      };
      continue;
    }

    if (cur) {
      const mergedFirst = remFirst ? earlierIso(cur.firstOpenedAt, remFirst) : cur.firstOpenedAt;
      const mergedLast = laterIso(cur.lastOpenedAt, rem.lastOpenedAt ?? remFirst);
      const remRead = typeof rem.readAt === 'string' && rem.readAt ? rem.readAt : null;
      const mergedRead = cur.readAt && remRead
        ? earlierIso(cur.readAt, remRead)
        : (cur.readAt ?? remRead ?? null);
      const staysPending = cur.syncState === 'pending' && Boolean(cur.readAt && !remRead);
      next[key] = {
        contentType: cur.contentType,
        contentItemId: cur.contentItemId,
        viewerRole: cur.viewerRole,
        viewerUserId: rem.viewerUserId ?? cur.viewerUserId ?? null,
        firstOpenedAt: mergedFirst,
        lastOpenedAt: mergedLast,
        readAt: mergedRead,
        updatedAt: laterIso(cur.updatedAt, rem.updatedAt),
        syncState: staysPending ? 'pending' : 'synced',
      };
    }
  }

  return next;
}

export function listPendingReceipts(
  map: Record<string, ContentReadReceipt>,
): ContentReadReceipt[] {
  return Object.values(map).filter((r) => r.syncState === 'pending');
}

export function computeReadingActivitySummary(
  catalog: readonly ReadingCatalogEntry[],
  map: Record<string, ContentReadReceipt>,
  contentType: ReadingContentType,
  viewerRole: ReceiptViewerRole,
): ReadingActivitySummary {
  const uniqueIds = new Set<number>();
  let openedCount = 0;
  let readCount = 0;

  for (const item of catalog) {
    if (uniqueIds.has(item.id)) continue;
    uniqueIds.add(item.id);
    const receipt = map[makeReceiptKey(viewerRole, contentType, item.id)];
    const status = deriveReceiptStatus(receipt);
    if (status === 'opened' || status === 'read') {
      openedCount += 1;
    }
    if (status === 'read') {
      readCount += 1;
    }
  }

  const total = uniqueIds.size;
  return {
    total,
    openedCount,
    readCount,
    inProgressOpenedCount: Math.max(0, openedCount - readCount),
    notOpenedCount: Math.max(0, total - openedCount),
    notYetReadCount: Math.max(0, total - readCount),
  };
}

export function buildReadingActivityRows(
  catalog: readonly ReadingCatalogEntry[],
  map: Record<string, ContentReadReceipt>,
  contentType: ReadingContentType,
  viewerRole: ReceiptViewerRole,
  options?: {
    statusFilter?: 'all' | ReadingReceiptStatus;
    query?: string;
  },
): ReadingActivityRow[] {
  const statusFilter = options?.statusFilter ?? 'all';
  const q = (options?.query ?? '').trim().toLowerCase();
  const seen = new Set<number>();
  const rows: ReadingActivityRow[] = [];

  for (const item of catalog) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const receipt = map[makeReceiptKey(viewerRole, contentType, item.id)];
    const status = deriveReceiptStatus(receipt);
    if (statusFilter !== 'all' && status !== statusFilter) continue;
    if (q) {
      const idMatch = String(item.id) === q || `#${item.id}` === q || String(item.id).includes(q);
      const titleMatch = item.title.toLowerCase().includes(q);
      const catMatch = item.category ? item.category.toLowerCase().includes(q) : false;
      if (!idMatch && !titleMatch && !catMatch) continue;
    }
    rows.push({
      id: item.id,
      title: item.title,
      category: item.category,
      status,
      firstOpenedAt: receipt?.firstOpenedAt ?? null,
      lastOpenedAt: receipt?.lastOpenedAt ?? null,
      readAt: receipt?.readAt ?? null,
      syncState: receipt?.syncState ?? null,
    });
  }

  return rows;
}
