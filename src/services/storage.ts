import { openDB, type IDBPDatabase } from 'idb';
import type { WorkspaceState } from '../types/domain';

const DB_NAME = 'zink_studio_db';
const DB_VERSION = 2;
const STORE_NAME = 'workspace';
const BLOB_STORE_NAME = 'media_blobs';
const LS_FALLBACK_KEY = 'zink_studio_workspace_v1';

// Threshold above which inline data URLs / WAV payloads are offloaded to media_blobs
const BLOB_OFFLOAD_THRESHOLD = 32 * 1024; // 32 KB string chars
const BLOB_REF_PREFIX = '__zkBlobRef:';
const LS_MAX_DATAURL_CHARS = 8 * 1024; // Keep localStorage emergency fallback lean

export type SaveWorkspaceStatus = 'saved' | 'partial' | 'fallback' | 'error';

export interface SaveWorkspaceResult {
  status: SaveWorkspaceStatus;
  errorCode?: 'ZK-STG-QUOTA-04' | 'ZK-STG-IO-14';
  message?: string;
  unsavedHeavyCount: number;
  unsavedHeavyBytes: number;
  storedNewBlobs: number;
  savedAt: string;
}

export interface StorageQuotaEstimate {
  usageBytes: number;
  quotaBytes: number;
  usageMb: number;
  quotaMb: number;
  percentUsed: number;
  persisted: boolean | null;
}

export type HeavyItemCategory = 'audio_wav' | 'canvas_image' | 'handwriting_sample' | 'page_cover' | 'page_icon';

export interface HeavyStorageItem {
  id: string;
  category: HeavyItemCategory;
  label: string;
  location: string;
  bytes: number;
  pageId?: string;
  itemId?: string;
  audioId?: string;
  sampleId?: string;
  field?: 'cover' | 'customIconUrl';
}

export interface WorkspaceStorageBreakdown {
  totalBytes: number;
  notesAndStructureBytes: number;
  sourcesBytes: number;
  canvasImagesBytes: number;
  audioOverviewsBytes: number;
  handwritingSamplesBytes: number;
  pageMediaBytes: number;
  heavyItems: HeavyStorageItem[];
}

interface StoredMediaBlobRecord {
  key: string;
  data: string;
  bytes: number;
  updatedAt: string;
}

let dbPromise: Promise<IDBPDatabase> | null = null;
// Track known persisted blob keys in memory so 500ms autosaves don't re-read or re-write unchanged blobs
const knownBlobKeys = new Set<string>();
// Track keys that failed due to quota in this session so we surface partial status clearly without hammering IndexedDB
const failedQuotaBlobKeys = new Set<string>();

// Coalesced single-flight save queue prevents overlapping IndexedDB writes from doubling RAM / spiking quota
const activeSaveQueue = new Map<
  string,
  {
    inFlight: boolean;
    pending: { state: WorkspaceState; resolve: (r: SaveWorkspaceResult) => void } | null;
  }
>();

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
        if (!db.objectStoreNames.contains(BLOB_STORE_NAME)) {
          db.createObjectStore(BLOB_STORE_NAME, { keyPath: 'key' });
        }
      },
      blocked() {
        console.warn('IndexedDB upgrade is waiting for another tab to close.');
      },
      blocking() {
        // Gracefully release handle if a newer tab upgrades DB
        dbPromise?.then((db) => db.close()).catch(() => undefined);
        dbPromise = null;
      },
      terminated() {
        dbPromise = null;
      },
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

export function isQuotaError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object') {
    const anyErr = err as { name?: string; code?: number; message?: string };
    const name = String(anyErr.name || '');
    const msg = String(anyErr.message || '').toLowerCase();
    if (
      name === 'QuotaExceededError' ||
      name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      name === 'DataCloneError' ||
      anyErr.code === 22 ||
      anyErr.code === 1014
    ) {
      return true;
    }
    if (msg.includes('quota') || msg.includes('disk full') || msg.includes('space') || msg.includes('too large')) {
      return true;
    }
  }
  const str = String(err).toLowerCase();
  return str.includes('quota') || str.includes('disk full') || str.includes('too large');
}

export function estimateStringBytes(str: string | undefined | null): number {
  if (!str) return 0;
  // Accurate fast estimate for UTF-8 strings (base64/ASCII are 1 byte/char, non-ASCII ~2-3)
  return str.length;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function makeBlobKey(data: string): string {
  // Fast deterministic dual-hash + length to deduplicate identical images/audio without async crypto overhead
  let h1 = 2166136261;
  let h2 = 0x9e3779b9;
  const len = data.length;
  const step = Math.max(1, Math.floor(len / 2048));
  for (let i = 0; i < len; i += step) {
    const c = data.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 ^= c + ((h2 << 6) + (h2 >> 2));
    h2 = Math.imul(h2, 2246822507);
  }
  // Mix tail characters explicitly to catch same-header PNG/JPEG variations
  const tailStart = Math.max(0, len - 64);
  for (let i = tailStart; i < len; i++) {
    const c = data.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
  }
  return `b_${len.toString(36)}_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
}

function isBlobRef(val: string | undefined): boolean {
  return typeof val === 'string' && val.startsWith(BLOB_REF_PREFIX);
}

function extractBlobRefKey(val: string): string {
  return val.slice(BLOB_REF_PREFIX.length);
}

function makeBlobRef(key: string): string {
  return `${BLOB_REF_PREFIX}${key}`;
}

function isHeavyInlinePayload(val: string | undefined): val is string {
  return typeof val === 'string' && !isBlobRef(val) && val.length >= BLOB_OFFLOAD_THRESHOLD;
}

function collectAndDehydrateWorkspace(state: WorkspaceState): {
  slim: WorkspaceState;
  blobsToPersist: Array<{ key: string; data: string; bytes: number }>;
} {
  const blobsMap = new Map<string, string>();

  const registerPayload = (val: string | undefined): string | undefined => {
    if (!isHeavyInlinePayload(val)) return val;
    const key = makeBlobKey(val);
    if (!blobsMap.has(key)) {
      blobsMap.set(key, val);
    }
    return makeBlobRef(key);
  };

  const slim: WorkspaceState = {
    ...state,
    handwritingProfile: {
      ...state.handwritingProfile,
      samples: state.handwritingProfile.samples.map((s) => {
        const ref = registerPayload(s.dataUrl);
        return ref === s.dataUrl ? s : { ...s, dataUrl: ref };
      }),
    },
    pages: state.pages.map((p) => {
      const nextCover = p.cover && p.cover.startsWith('data:') ? registerPayload(p.cover) : p.cover;
      const nextIcon = p.customIconUrl && p.customIconUrl.startsWith('data:') ? registerPayload(p.customIconUrl) : p.customIconUrl;
      let itemsChanged = false;
      const nextItems = p.canvas.items.map((it) => {
        if (it.kind === 'image' && isHeavyInlinePayload(it.dataUrl)) {
          itemsChanged = true;
          return { ...it, dataUrl: registerPayload(it.dataUrl) || '' };
        }
        return it;
      });
      if (!itemsChanged && nextCover === p.cover && nextIcon === p.customIconUrl) return p;
      return {
        ...p,
        cover: nextCover,
        customIconUrl: nextIcon,
        canvas: itemsChanged ? { ...p.canvas, items: nextItems } : p.canvas,
      };
    }),
    audioOverviews: state.audioOverviews.map((a) => {
      const ref = registerPayload(a.wavBase64);
      return ref === a.wavBase64 ? a : { ...a, wavBase64: ref };
    }),
  };

  const blobsToPersist = Array.from(blobsMap.entries()).map(([key, data]) => ({
    key,
    data,
    bytes: estimateStringBytes(data),
  }));

  return { slim, blobsToPersist };
}

function collectReferencedBlobKeysFromSlim(slim: WorkspaceState): Set<string> {
  const keys = new Set<string>();
  const add = (val: string | undefined) => {
    if (val && isBlobRef(val)) keys.add(extractBlobRefKey(val));
  };
  for (const s of slim.handwritingProfile?.samples || []) add(s.dataUrl);
  for (const p of slim.pages || []) {
    add(p.cover);
    add(p.customIconUrl);
    for (const it of p.canvas?.items || []) {
      if (it.kind === 'image') add(it.dataUrl);
    }
  }
  for (const a of slim.audioOverviews || []) add(a.wavBase64);
  return keys;
}

async function rehydrateWorkspace(db: IDBPDatabase | null, state: WorkspaceState): Promise<WorkspaceState> {
  const refKeys = collectReferencedBlobKeysFromSlim(state);
  if (refKeys.size === 0 || !db) return state;

  const resolved = new Map<string, string>();
  try {
    if (db.objectStoreNames.contains(BLOB_STORE_NAME)) {
      const tx = db.transaction(BLOB_STORE_NAME, 'readonly');
      const store = tx.objectStore(BLOB_STORE_NAME);
      await Promise.all(
        Array.from(refKeys).map(async (key) => {
          try {
            const rec = (await store.get(key)) as StoredMediaBlobRecord | undefined;
            if (rec && typeof rec.data === 'string') {
              resolved.set(key, rec.data);
              knownBlobKeys.add(key);
            }
          } catch {
            // Keep note record completely intact even if a single blob is unreadable
          }
        })
      );
    }
  } catch (err) {
    console.warn('Could not fully rehydrate media blobs; notes remain intact:', err);
  }

  const restore = (val: string | undefined, fallbackEmpty = ''): string | undefined => {
    if (!val || !isBlobRef(val)) return val;
    const key = extractBlobRefKey(val);
    return resolved.has(key) ? resolved.get(key) : fallbackEmpty || undefined;
  };

  return {
    ...state,
    handwritingProfile: {
      ...state.handwritingProfile,
      samples: (state.handwritingProfile?.samples || []).map((s) =>
        isBlobRef(s.dataUrl) ? { ...s, dataUrl: restore(s.dataUrl) } : s
      ),
    },
    pages: (state.pages || []).map((p) => {
      const cover = isBlobRef(p.cover) ? restore(p.cover) : p.cover;
      const customIconUrl = isBlobRef(p.customIconUrl) ? restore(p.customIconUrl) : p.customIconUrl;
      const nextItems = (p.canvas?.items || []).map((it) => {
        if (it.kind === 'image' && isBlobRef(it.dataUrl)) {
          return { ...it, dataUrl: restore(it.dataUrl, '') || '' };
        }
        return it;
      });
      return {
        ...p,
        cover,
        customIconUrl,
        canvas: { ...p.canvas, items: nextItems },
      };
    }),
    audioOverviews: (state.audioOverviews || []).map((a) =>
      isBlobRef(a.wavBase64) ? { ...a, wavBase64: restore(a.wavBase64) } : a
    ),
  };
}

function buildEmergencyNotesOnlySnapshot(state: WorkspaceState): WorkspaceState {
  const stripBigDataUrl = (val: string | undefined): string | undefined => {
    if (!val) return val;
    if (isBlobRef(val)) return undefined;
    if (val.startsWith('data:') && val.length > LS_MAX_DATAURL_CHARS) return undefined;
    return val;
  };

  return {
    ...state,
    handwritingProfile: {
      ...state.handwritingProfile,
      samples: state.handwritingProfile.samples.map((s) => ({
        ...s,
        dataUrl: stripBigDataUrl(s.dataUrl),
      })),
    },
    pages: state.pages.map((p) => ({
      ...p,
      cover: stripBigDataUrl(p.cover),
      customIconUrl: stripBigDataUrl(p.customIconUrl),
      canvas: {
        ...p.canvas,
        items: p.canvas.items.map((it) =>
          it.kind === 'image'
            ? {
                ...it,
                dataUrl: stripBigDataUrl(it.dataUrl) || '',
              }
            : it
        ),
      },
    })),
    audioOverviews: state.audioOverviews.map((a) => ({
      ...a,
      wavBase64: undefined,
    })),
  };
}

export async function loadWorkspaceState(userKey = 'primary'): Promise<WorkspaceState | null> {
  try {
    const db = await getDb();
    const record = (await db.get(STORE_NAME, userKey)) as WorkspaceState | undefined;
    if (record && record.version === 1) {
      return await rehydrateWorkspace(db, record);
    }
  } catch (err) {
    console.warn('IndexedDB load failed, falling back to localStorage:', err);
  }
  try {
    const raw = localStorage.getItem(`${LS_FALLBACK_KEY}_${userKey}`);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceState;
      if (parsed && parsed.version === 1) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

async function performSaveWorkspace(state: WorkspaceState, userKey: string): Promise<SaveWorkspaceResult> {
  const savedAt = new Date().toISOString();
  const { slim, blobsToPersist } = collectAndDehydrateWorkspace(state);

  let db: IDBPDatabase | null = null;
  try {
    db = await getDb();
  } catch (err) {
    console.warn('IndexedDB open failed, trying notes-safe localStorage fallback:', err);
  }

  if (db) {
    let unsavedHeavyCount = 0;
    let unsavedHeavyBytes = 0;
    let storedNewBlobs = 0;
    let blobQuotaHit = false;

    // 1. Persist any new heavy media blobs individually (skip already persisted keys!)
    if (db.objectStoreNames.contains(BLOB_STORE_NAME)) {
      for (const blob of blobsToPersist) {
        if (knownBlobKeys.has(blob.key)) continue;
        try {
          const exists = await db.getKey(BLOB_STORE_NAME, blob.key);
          if (exists !== undefined) {
            knownBlobKeys.add(blob.key);
            failedQuotaBlobKeys.delete(blob.key);
            continue;
          }
          const rec: StoredMediaBlobRecord = {
            key: blob.key,
            data: blob.data,
            bytes: blob.bytes,
            updatedAt: savedAt,
          };
          await db.put(BLOB_STORE_NAME, rec);
          knownBlobKeys.add(blob.key);
          failedQuotaBlobKeys.delete(blob.key);
          storedNewBlobs += 1;
        } catch (blobErr) {
          unsavedHeavyCount += 1;
          unsavedHeavyBytes += blob.bytes;
          if (isQuotaError(blobErr)) {
            blobQuotaHit = true;
            failedQuotaBlobKeys.add(blob.key);
          }
          console.warn(`Could not persist heavy media blob (${formatBytes(blob.bytes)}):`, blobErr);
        }
      }
    }

    // 2. Always persist the lightweight core workspace record (all books, notes, blocks, strokes)
    try {
      await db.put(STORE_NAME, slim, userKey);
      if (unsavedHeavyCount > 0) {
        return {
          status: 'partial',
          errorCode: blobQuotaHit ? 'ZK-STG-QUOTA-04' : 'ZK-STG-IO-14',
          message: `All typed notes saved locally, but ${unsavedHeavyCount} heavy media item${unsavedHeavyCount === 1 ? '' : 's'} (${formatBytes(unsavedHeavyBytes)}) could not fit in browser storage. They remain open in memory for this session.`,
          unsavedHeavyCount,
          unsavedHeavyBytes,
          storedNewBlobs,
          savedAt,
        };
      }
      return {
        status: 'saved',
        unsavedHeavyCount: 0,
        unsavedHeavyBytes: 0,
        storedNewBlobs,
        savedAt,
      };
    } catch (coreErr) {
      console.warn('IndexedDB core workspace save failed, trying notes-safe localStorage fallback:', coreErr);
      // Fall through to localStorage emergency notes-safe fallback
      const quota = isQuotaError(coreErr);
      try {
        const emergency = buildEmergencyNotesOnlySnapshot(state);
        localStorage.setItem(`${LS_FALLBACK_KEY}_${userKey}`, JSON.stringify(emergency));
        return {
          status: 'fallback',
          errorCode: quota ? 'ZK-STG-QUOTA-04' : 'ZK-STG-IO-14',
          message: 'IndexedDB storage is full or unavailable. Your typed notes were backed up to emergency localStorage (heavy audio/images remain in memory). Export a JSON backup now.',
          unsavedHeavyCount: blobsToPersist.length,
          unsavedHeavyBytes: blobsToPersist.reduce((s, b) => s + b.bytes, 0),
          storedNewBlobs,
          savedAt,
        };
      } catch {
        return {
          status: 'error',
          errorCode: 'ZK-STG-QUOTA-04',
          message: 'Browser storage is full and blocked emergency saving. Do not close this tab — click Export JSON Backup to save everything safely.',
          unsavedHeavyCount: blobsToPersist.length,
          unsavedHeavyBytes: blobsToPersist.reduce((s, b) => s + b.bytes, 0),
          storedNewBlobs,
          savedAt,
        };
      }
    }
  }

  // IndexedDB could not even open — try emergency notes-safe localStorage fallback
  try {
    const emergency = buildEmergencyNotesOnlySnapshot(state);
    localStorage.setItem(`${LS_FALLBACK_KEY}_${userKey}`, JSON.stringify(emergency));
    return {
      status: 'fallback',
      errorCode: 'ZK-STG-QUOTA-04',
      message: 'IndexedDB is unavailable in this browser session. Notes were saved to emergency localStorage (heavy media stays in memory). Export a JSON backup for full safety.',
      unsavedHeavyCount: blobsToPersist.length,
      unsavedHeavyBytes: blobsToPersist.reduce((s, b) => s + b.bytes, 0),
      storedNewBlobs: 0,
      savedAt,
    };
  } catch {
    return {
      status: 'error',
      errorCode: 'ZK-STG-QUOTA-04',
      message: 'Could not write to local browser storage. Keep this tab open and export a JSON backup right away.',
      unsavedHeavyCount: blobsToPersist.length,
      unsavedHeavyBytes: blobsToPersist.reduce((s, b) => s + b.bytes, 0),
      storedNewBlobs: 0,
      savedAt,
    };
  }
}

/**
 * Coalescing, single-flight workspace save.
 * Guarantees notes are always prioritized over heavy media blobs, never throws on quota exhaustion,
 * and never auto-deletes user data.
 */
export function saveWorkspaceState(state: WorkspaceState, userKey = 'primary'): Promise<SaveWorkspaceResult> {
  let slot = activeSaveQueue.get(userKey);
  if (!slot) {
    slot = { inFlight: false, pending: null };
    activeSaveQueue.set(userKey, slot);
  }

  if (slot.inFlight) {
    return new Promise<SaveWorkspaceResult>((resolve) => {
      if (slot!.pending) {
        // Supersede older queued snapshot cleanly (avoid double RAM queue)
        slot!.pending.resolve({
          status: 'saved',
          unsavedHeavyCount: 0,
          unsavedHeavyBytes: 0,
          storedNewBlobs: 0,
          savedAt: new Date().toISOString(),
        });
      }
      slot!.pending = { state, resolve };
    });
  }

  slot.inFlight = true;
  return performSaveWorkspace(state, userKey).then(async (firstResult) => {
    while (slot!.pending) {
      const next = slot!.pending;
      slot!.pending = null;
      const nextRes = await performSaveWorkspace(next.state, userKey);
      next.resolve(nextRes);
    }
    slot!.inFlight = false;
    return firstResult;
  });
}

export async function clearWorkspaceState(userKey = 'primary'): Promise<void> {
  try {
    const db = await getDb();
    await db.delete(STORE_NAME, userKey);
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(`${LS_FALLBACK_KEY}_${userKey}`);
  } catch {
    // ignore
  }
}

export async function getStorageQuotaEstimate(): Promise<StorageQuotaEstimate | null> {
  if (typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.estimate !== 'function') {
    return null;
  }
  try {
    const [est, persisted] = await Promise.all([
      navigator.storage.estimate(),
      typeof navigator.storage.persisted === 'function'
        ? navigator.storage.persisted().catch(() => null)
        : Promise.resolve(null),
    ]);
    const usageBytes = est.usage || 0;
    const quotaBytes = est.quota || 0;
    const usageMb = Number((usageBytes / (1024 * 1024)).toFixed(2));
    const quotaMb = Number((quotaBytes / (1024 * 1024)).toFixed(0));
    const percentUsed = quotaBytes > 0 ? Math.min(100, Number(((usageBytes / quotaBytes) * 100).toFixed(1))) : 0;
    return { usageBytes, quotaBytes, usageMb, quotaMb, percentUsed, persisted };
  } catch {
    return null;
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.persist !== 'function') {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export function analyzeWorkspaceStorage(state: WorkspaceState): WorkspaceStorageBreakdown {
  const heavyItems: HeavyStorageItem[] = [];
  let canvasImagesBytes = 0;
  let audioOverviewsBytes = 0;
  let handwritingSamplesBytes = 0;
  let pageMediaBytes = 0;
  let sourcesBytes = 0;

  const pageTitleById = new Map(state.pages.map((p) => [p.id, p.title || 'Untitled page']));
  const bookTitleById = new Map(state.books.map((b) => [b.id, b.title || 'Book']));

  for (const s of state.sources) {
    sourcesBytes += estimateStringBytes(s.rawText);
    for (const c of s.chunks) sourcesBytes += estimateStringBytes(c.text);
  }

  for (const p of state.pages) {
    const pageLoc = `${bookTitleById.get(p.bookId) || 'Book'} › ${pageTitleById.get(p.id) || 'Page'}`;
    if (p.cover && p.cover.startsWith('data:')) {
      const bytes = estimateStringBytes(p.cover);
      pageMediaBytes += bytes;
      if (bytes >= 8192) {
        heavyItems.push({
          id: `cover_${p.id}`,
          category: 'page_cover',
          label: `Cover image (${p.title})`,
          location: pageLoc,
          bytes,
          pageId: p.id,
          field: 'cover',
        });
      }
    }
    if (p.customIconUrl && p.customIconUrl.startsWith('data:')) {
      const bytes = estimateStringBytes(p.customIconUrl);
      pageMediaBytes += bytes;
      if (bytes >= 8192) {
        heavyItems.push({
          id: `icon_${p.id}`,
          category: 'page_icon',
          label: `Custom icon (${p.title})`,
          location: pageLoc,
          bytes,
          pageId: p.id,
          field: 'customIconUrl',
        });
      }
    }
    for (const it of p.canvas.items) {
      if (it.kind === 'image' && it.dataUrl) {
        const bytes = estimateStringBytes(it.dataUrl);
        canvasImagesBytes += bytes;
        if (bytes >= 8192) {
          heavyItems.push({
            id: `img_${p.id}_${it.id}`,
            category: 'canvas_image',
            label: it.title || 'Embedded image / PDF page',
            location: pageLoc,
            bytes,
            pageId: p.id,
            itemId: it.id,
          });
        }
      }
    }
  }

  for (const a of state.audioOverviews) {
    if (a.wavBase64) {
      const bytes = estimateStringBytes(a.wavBase64);
      audioOverviewsBytes += bytes;
      heavyItems.push({
        id: `wav_${a.id}`,
        category: 'audio_wav',
        label: `${a.title || 'Audio Overview'} (WAV audio)`,
        location: bookTitleById.get(a.bookId) || 'Book',
        bytes,
        audioId: a.id,
      });
    }
  }

  for (const s of state.handwritingProfile.samples) {
    if (s.dataUrl) {
      const bytes = estimateStringBytes(s.dataUrl);
      handwritingSamplesBytes += bytes;
      if (bytes >= 8192) {
        heavyItems.push({
          id: `hw_${s.id}`,
          category: 'handwriting_sample',
          label: s.label || 'Handwriting sample',
          location: 'Handwriting Profile',
          bytes,
          sampleId: s.id,
        });
      }
    }
  }

  // Approximate core notes, blocks, strokes, and metadata without duplicating heavy payloads
  let notesAndStructureBytes = 0;
  try {
    const { slim } = collectAndDehydrateWorkspace(state);
    const fullSlimLen = JSON.stringify(slim).length;
    notesAndStructureBytes = Math.max(0, fullSlimLen - sourcesBytes);
  } catch {
    notesAndStructureBytes = state.pages.reduce(
      (sum, p) => sum + p.blocks.reduce((bSum, b) => bSum + estimateStringBytes(b.content), 0),
      0
    );
  }

  heavyItems.sort((a, b) => b.bytes - a.bytes);

  const totalBytes =
    notesAndStructureBytes +
    sourcesBytes +
    canvasImagesBytes +
    audioOverviewsBytes +
    handwritingSamplesBytes +
    pageMediaBytes;

  return {
    totalBytes,
    notesAndStructureBytes,
    sourcesBytes,
    canvasImagesBytes,
    audioOverviewsBytes,
    handwritingSamplesBytes,
    pageMediaBytes,
    heavyItems,
  };
}

/**
 * Explicitly triggered by the user ONLY — removes ONLY unreferenced blobs from media_blobs
 * after scanning every single saved profile in the workspace store.
 * Never removes anything referenced by any profile or active workspace.
 */
export async function reclaimUnreferencedMediaBlobs(
  activeWorkspace?: WorkspaceState | null
): Promise<{ removedCount: number; freedBytes: number }> {
  try {
    const db = await getDb();
    if (!db.objectStoreNames.contains(BLOB_STORE_NAME)) {
      return { removedCount: 0, freedBytes: 0 };
    }

    const referenced = new Set<string>();
    // 1. Scan every saved workspace profile in IndexedDB
    const allWorkspaces = (await db.getAll(STORE_NAME)) as WorkspaceState[];
    for (const ws of allWorkspaces) {
      for (const k of collectReferencedBlobKeysFromSlim(ws)) referenced.add(k);
    }
    // 2. Also protect every key currently referenced in memory
    if (activeWorkspace) {
      const { blobsToPersist } = collectAndDehydrateWorkspace(activeWorkspace);
      for (const b of blobsToPersist) referenced.add(b.key);
    }

    const allKeys = (await db.getAllKeys(BLOB_STORE_NAME)) as string[];
    let removedCount = 0;
    let freedBytes = 0;

    for (const key of allKeys) {
      if (referenced.has(key)) continue;
      try {
        const rec = (await db.get(BLOB_STORE_NAME, key)) as StoredMediaBlobRecord | undefined;
        await db.delete(BLOB_STORE_NAME, key);
        knownBlobKeys.delete(key);
        failedQuotaBlobKeys.delete(key);
        removedCount += 1;
        freedBytes += rec?.bytes || 0;
      } catch {
        // skip individual entry safely
      }
    }

    return { removedCount, freedBytes };
  } catch {
    return { removedCount: 0, freedBytes: 0 };
  }
}

export function triggerFileDownload(content: string | Blob, fileName: string, mimeType = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Exports either the full workspace JSON (including embedded media) or a lean notes-only JSON backup
 * if a gigantic workspace exceeds browser JSON string serialization limits.
 */
export function exportWorkspaceBackupSafe(
  workspace: WorkspaceState,
  mode: 'full' | 'notes-only' = 'full'
): { ok: boolean; fileName?: string; mode: 'full' | 'notes-only'; error?: string } {
  const dateStamp = new Date().toISOString().slice(0, 10);
  try {
    const payload: WorkspaceState =
      mode === 'notes-only'
        ? { ...buildEmergencyNotesOnlySnapshot(workspace), exportedAt: new Date().toISOString() }
        : { ...workspace, exportedAt: new Date().toISOString() };
    const serialized = JSON.stringify(payload, null, 2);
    const fileName =
      mode === 'notes-only'
        ? `ziink_studio_notes_only_${dateStamp}.json`
        : `ziink_studio_backup_${dateStamp}.json`;
    triggerFileDownload(serialized, fileName, 'application/json');
    return { ok: true, fileName, mode };
  } catch (err) {
    if (mode === 'full') {
      return {
        ok: false,
        mode: 'full',
        error:
          err instanceof Error
            ? `Full backup was too large for one JSON file (${err.message}). Try Notes-Only JSON Backup or remove heavy media first.`
            : 'Full backup was too large for one JSON file.',
      };
    }
    return {
      ok: false,
      mode: 'notes-only',
      error: err instanceof Error ? err.message : 'Backup export failed.',
    };
  }
}

export function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 10)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}
