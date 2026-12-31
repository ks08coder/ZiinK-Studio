import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  type FirebaseUser,
} from './firebase';
import type { WorkspaceState } from '../types/domain';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function ensureUserDocs(fbUser: FirebaseUser): Promise<void> {
  const uid = fbUser.uid;
  const pubPath = `users/${uid}/public/profile`;
  const privPath = `users/${uid}/private/info`;
  const displayName = (fbUser.displayName || 'ZiinK Learner').slice(0, 80);
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'Z';

  const userRootPath = `users/${uid}`;
  try {
    const rootRef = doc(db, 'users', uid);
    const rootSnap = await getDoc(rootRef);
    if (!rootSnap.exists() && fbUser.email && fbUser.emailVerified) {
      await setDoc(rootRef, {
        id: uid,
        email: fbUser.email.slice(0, 254),
        displayName,
        status: 'active',
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userRootPath);
  }

  try {
    const pubRef = doc(db, 'users', uid, 'public', 'profile');
    const pubSnap = await getDoc(pubRef);
    if (!pubSnap.exists()) {
      await setDoc(pubRef, {
        uid,
        displayName,
        initials,
        avatarColor: '#1F5673',
        planTier: 'free',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, pubPath);
  }

  try {
    const privRef = doc(db, 'users', uid, 'private', 'info');
    const privSnap = await getDoc(privRef);
    if (!privSnap.exists() && fbUser.email) {
      await setDoc(privRef, {
        uid,
        email: fbUser.email,
        role: 'user',
        aiRequestsToday: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, privPath);
  }
}

export async function syncWorkspaceSummaryToCloud(workspace: WorkspaceState): Promise<{ books: number; pages: number; sources: number }> {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('Sign in with Google first to sync to Cloud.');
  const uid = fbUser.uid;
  await ensureUserDocs(fbUser);

  // Quota-conscious batch sync: max 10 books, 25 pages, 20 sources per explicit sync
  const booksToSync = workspace.books.slice(0, 10);
  const syncedBookIds = new Set<string>();
  const batch = writeBatch(db);

  for (const b of booksToSync) {
    const bid = sanitizeId(b.id);
    syncedBookIds.add(bid);
    const bookRef = doc(db, 'books', bid);
    const existingBook = await getDoc(bookRef).catch(() => null);
    if (existingBook?.exists()) {
      batch.update(bookRef, {
        title: b.title.slice(0, 120),
        description: (b.description || '').slice(0, 500),
        accentColor: (b.accentColor || '#1F5673').slice(0, 16),
        isFavorite: Boolean(b.isFavorite),
        pageCount: workspace.pages.filter((p) => p.bookId === b.id).length,
        sourceCount: workspace.sources.filter((s) => s.bookId === b.id).length,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(bookRef, {
        id: bid,
        ownerId: uid,
        title: b.title.slice(0, 120),
        description: (b.description || '').slice(0, 500),
        accentColor: (b.accentColor || '#1F5673').slice(0, 16),
        isFavorite: Boolean(b.isFavorite),
        isPublic: false,
        pageCount: workspace.pages.filter((p) => p.bookId === b.id).length,
        sourceCount: workspace.sources.filter((s) => s.bookId === b.id).length,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'books');
  }

  // Subcollection pages written after parent books exist (satisfies Master Gate)
  let pagesWritten = 0;
  for (const p of workspace.pages.slice(0, 25)) {
    const bid = sanitizeId(p.bookId);
    if (!syncedBookIds.has(bid)) continue;
    const pid = sanitizeId(p.id);
    const text = p.blocks.map((bl) => bl.content).join('\n').trim();
    const wc = text ? text.split(/\s+/).length : 0;
    try {
      await setDoc(doc(db, 'books', bid, 'pages', pid), {
        id: pid,
        ownerId: uid,
        bookId: bid,
        noteId: p.noteId.slice(0, 128),
        title: p.title.slice(0, 160),
        excerpt: text.slice(0, 8000),
        viewMode: p.viewMode,
        wordCount: wc,
        updatedAt: serverTimestamp(),
      });
      pagesWritten += 1;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `books/${bid}/pages/${pid}`);
    }
  }

  let sourcesWritten = 0;
  for (const s of workspace.sources.slice(0, 20)) {
    const bid = sanitizeId(s.bookId);
    if (!syncedBookIds.has(bid)) continue;
    const sid = sanitizeId(s.id);
    const wc = s.rawText ? s.rawText.trim().split(/\s+/).length : 0;
    try {
      await setDoc(doc(db, 'sources', sid), {
        id: sid,
        ownerId: uid,
        bookId: bid,
        title: s.title.slice(0, 160),
        kind: s.kind,
        origin: (s.origin || '').slice(0, 500),
        selected: Boolean(s.selected),
        wordCount: wc,
        updatedAt: serverTimestamp(),
      });
      sourcesWritten += 1;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `sources/${sid}`);
    }
  }

  return { books: booksToSync.length, pages: pagesWritten, sources: sourcesWritten };
}

export interface CloudStudyLog {
  id: string;
  bookId?: string;
  bookTitle?: string;
  mode: 'pomodoro' | 'deep' | 'sprint' | 'review' | 'lecture' | 'custom';
  durationMin: number;
  note?: string;
  createdAt: string;
}

export async function logStudySessionCloud(entry: CloudStudyLog): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = sanitizeId(entry.id);
  const path = `studyLogs/${id}`;
  try {
    await setDoc(doc(db, 'studyLogs', id), {
      id,
      ownerId: uid,
      bookId: (entry.bookId || '').slice(0, 128),
      bookTitle: (entry.bookTitle || '').slice(0, 120),
      mode: entry.mode,
      durationMin: Math.max(1, Math.min(600, Math.round(entry.durationMin))),
      note: (entry.note || '').slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchStudyLogsCloud(): Promise<CloudStudyLog[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  try {
    const q = query(collection(db, 'studyLogs'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        bookId: data.bookId || undefined,
        bookTitle: data.bookTitle || undefined,
        mode: data.mode || 'pomodoro',
        durationMin: Number(data.durationMin || 25),
        note: data.note || undefined,
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'studyLogs');
  }
}

export interface ApiTokenView {
  id: string;
  label: string;
  prefix: string;
  scopes: string[];
  revoked: boolean;
  createdAt: string;
}

export async function listApiTokensCloud(): Promise<ApiTokenView[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  try {
    const q = query(collection(db, 'apiTokens'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        label: String(data.label || 'Token'),
        prefix: String(data.prefix || 'zk_live_'),
        scopes: Array.isArray(data.scopes) ? data.scopes : ['ask'],
        revoked: Boolean(data.revoked),
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'apiTokens');
  }
}

export async function createApiTokenCloud(
  label: string,
  scopes: string[]
): Promise<{ token: string; view: ApiTokenView }> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in with Google first.');
  const randBytes = new Uint8Array(24);
  crypto.getRandomValues(randBytes);
  const rawHex = Array.from(randBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const token = `zk_live_${rawHex}`;
  const prefix = token.slice(0, 14);
  const tokenHash = await sha256Hex(token);
  const id = sanitizeId(`tok_${Date.now()}_${rawHex.slice(0, 6)}`);
  const cleanScopes = scopes.slice(0, 8).filter(Boolean);
  if (cleanScopes.length === 0) cleanScopes.push('zink_core:ask');

  try {
    await setDoc(doc(db, 'apiTokens', id), {
      id,
      ownerId: uid,
      label: label.trim().slice(0, 80) || 'Developer Key',
      prefix,
      tokenHash,
      scopes: cleanScopes,
      revoked: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `apiTokens/${id}`);
  }

  return {
    token,
    view: {
      id,
      label: label.trim().slice(0, 80) || 'Developer Key',
      prefix,
      scopes: cleanScopes,
      revoked: false,
      createdAt: new Date().toISOString(),
    },
  };
}

export async function revokeApiTokenCloud(id: string): Promise<void> {
  const clean = sanitizeId(id);
  try {
    await updateDoc(doc(db, 'apiTokens', clean), { revoked: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `apiTokens/${clean}`);
  }
}

export async function deleteApiTokenCloud(id: string): Promise<void> {
  const clean = sanitizeId(id);
  try {
    await deleteDoc(doc(db, 'apiTokens', clean));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `apiTokens/${clean}`);
  }
}

export async function createShareLinkCloud(input: {
  bookId: string;
  title: string;
  description?: string;
  accentColor?: string;
  isFavorite?: boolean;
  pageCount?: number;
  sourceCount?: number;
  platform: 'web' | 'classroom' | 'canvas' | 'schoology';
}): Promise<{ id: string; shareCode: string; url: string }> {
  const fbUser = auth.currentUser;
  const uid = fbUser?.uid;
  if (!fbUser || !uid) throw new Error('Sign in with Google to generate a cloud share code.');

  const safeTitle = (input.title || '').trim().slice(0, 120) || 'Untitled Notebook';
  const safeShareTitle = (input.title || '').trim().slice(0, 140) || 'Untitled Notebook';
  const safeBookDesc = (input.description || '').slice(0, 500);
  const safeShareDesc = (input.description || '').slice(0, 400);
  const safeAccent = (input.accentColor && input.accentColor.length >= 4 && input.accentColor.length <= 16)
    ? input.accentColor
    : '#1F5673';

  // Ensure the parent /books/{bookId} document exists and is owned by this user
  // to satisfy the Master Gate (isParentBookOwner) in firestore.rules.
  let targetBookId = sanitizeId(input.bookId);
  const ensureParentBook = async (bid: string): Promise<'ready' | 'conflict'> => {
    const bookRef = doc(db, 'books', bid);
    const existingBook = await getDoc(bookRef).catch(() => null);
    if (existingBook?.exists()) {
      return existingBook.data()?.ownerId === uid ? 'ready' : 'conflict';
    }
    try {
      await setDoc(bookRef, {
        id: bid,
        ownerId: uid,
        title: safeTitle,
        description: safeBookDesc,
        accentColor: safeAccent,
        isFavorite: Boolean(input.isFavorite),
        isPublic: false,
        pageCount: Math.max(0, Math.min(50000, Math.round(input.pageCount ?? 0))),
        sourceCount: Math.max(0, Math.min(10000, Math.round(input.sourceCount ?? 0))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return 'ready';
    } catch {
      // Another account may already own a seeded default bookId in Firestore.
      return 'conflict';
    }
  };

  await ensureUserDocs(fbUser);
  const bookStatus = await ensureParentBook(targetBookId);
  if (bookStatus === 'conflict') {
    const scopedBookId = sanitizeId(`${uid.slice(0, 12)}_${targetBookId}`);
    const scopedStatus = await ensureParentBook(scopedBookId);
    if (scopedStatus === 'ready') {
      targetBookId = scopedBookId;
    } else {
      throw new Error('Could not register this notebook in Cloud Firestore before creating a share code. Sync the notebook from your Profile first and try again.');
    }
  }

  const rand = Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, '0');
  const shareCode = `ZINK-${rand}`;
  const id = sanitizeId(`shr_${Date.now()}_${rand.toLowerCase()}`);

  try {
    await setDoc(doc(db, 'sharedNotebooks', id), {
      id,
      ownerId: uid,
      bookId: targetBookId,
      title: safeShareTitle,
      description: safeShareDesc,
      shareCode,
      platform: input.platform,
      active: true,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `sharedNotebooks/${id}`);
  }

  return {
    id,
    shareCode,
    url: `${window.location.origin}/?share=${shareCode}`,
  };
}

export async function saveTrainingSampleCloud(sample: {
  text: string;
  intent: string;
  domain: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
}): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in with Google as admin to persist training samples.');
  const id = sanitizeId(`ds_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  try {
    await setDoc(doc(db, 'aiDatasets', id), {
      id,
      ownerId: uid,
      text: sample.text.slice(0, 1200),
      intent: sample.intent.slice(0, 40),
      domain: sample.domain.slice(0, 40),
      difficulty: sample.difficulty,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `aiDatasets/${id}`);
  }
}
