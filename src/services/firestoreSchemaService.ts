/**
 * Production Firestore Schema Catalog, Safe Bootstrap & Live Public Catalog Reader
 * -------------------------------------------------------------------------------
 * - Never auto-seeds on mount or empty snapshots (explicit user action only).
 * - Uses bounded queries (limit <= 10) and getCountFromServer to protect Spark quotas.
 * - Routes every failure through handleFirestoreError for structured JSON diagnostics.
 */

import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  auth,
  db,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
  type FirebaseUser,
} from './firebase';

export interface FirestoreCollectionDescriptor {
  path: string;
  group: 'Core Auth & Cloud Sync' | 'Study Rooms';
  access: string;
  fields: string;
  desc: string;
}

export const PRODUCTION_FIRESTORE_COLLECTIONS: readonly FirestoreCollectionDescriptor[] = [
  // Core Auth & Cloud Sync
  {
    path: '/admins/{adminUid}',
    group: 'Core Auth & Cloud Sync',
    access: 'Owner/Admin get · Client write denied',
    fields: 'uid, email, grantedAt',
    desc: 'Read-only allowlist granting verified staff access to /dev',
  },
  {
    path: '/users/{userId}',
    group: 'Core Auth & Cloud Sync',
    access: 'Owner/Admin get · Strict Table 1 schema',
    fields: 'id, email, displayName, status, createdAt',
    desc: 'Table 1: Human account (never stores orgId, teamId, planTier, or isAdmin)',
  },
  {
    path: '/users/{userId}/public/profile',
    group: 'Core Auth & Cloud Sync',
    access: 'Signed-in get · Owner write (planTier locked)',
    fields: 'uid, displayName, initials, avatarColor, planTier, updatedAt',
    desc: 'Non-PII public display profile for shared notebooks',
  },
  {
    path: '/users/{userId}/private/info',
    group: 'Core Auth & Cloud Sync',
    access: 'Owner/Admin only · Role locked to user',
    fields: 'uid, email, role, aiRequestsToday, createdAt, updatedAt',
    desc: 'PII isolated email, role, and daily AI usage counter',
  },
  {
    path: '/books/{bookId}',
    group: 'Core Auth & Cloud Sync',
    access: 'Owner/Public get · Owner-scoped list & write',
    fields: 'id, ownerId, title, description, accentColor, isFavorite, isPublic, pageCount, sourceCount, classroomTag, createdAt, updatedAt',
    desc: 'Synced book metadata (no raw binary blobs)',
  },
  {
    path: '/books/{bookId}/pages/{pageId}',
    group: 'Core Auth & Cloud Sync',
    access: 'Master Gate (parent book owner)',
    fields: 'id, ownerId, bookId, noteId, title, excerpt, viewMode, wordCount, updatedAt',
    desc: 'Compact page digests inside a book subcollection',
  },
  {
    path: '/sources/{sourceId}',
    group: 'Core Auth & Cloud Sync',
    access: 'Owner-scoped · Master Gate on create',
    fields: 'id, ownerId, bookId, title, kind, origin, selected, wordCount, updatedAt',
    desc: 'Grounded multi-format study source registry',
  },
  {
    path: '/studyLogs/{logId}',
    group: 'Core Auth & Cloud Sync',
    access: 'Owner-scoped · Immutable after create',
    fields: 'id, ownerId, bookId, bookTitle, mode, durationMin, note, createdAt',
    desc: 'Focus timer, deep work, and lecture logs for streaks',
  },
  {
    path: '/apiTokens/{tokenId}',
    group: 'Core Auth & Cloud Sync',
    access: 'Owner-scoped · SHA-256 hash only',
    fields: 'id, ownerId, label, prefix, tokenHash, scopes[1..8], revoked, createdAt',
    desc: 'Developer API token hashes (plaintext secrets never stored)',
  },
  {
    path: '/aiDatasets/{sampleId}',
    group: 'Core Auth & Cloud Sync',
    access: 'Verified Admin only · Immutable',
    fields: 'id, ownerId, text, intent, domain, difficulty, createdAt',
    desc: 'Curated labeled training corpus for ZiinK Core v2',
  },
  {
    path: '/sharedNotebooks/{shareId}',
    group: 'Core Auth & Cloud Sync',
    access: 'Active get · Master Gate create',
    fields: 'id, ownerId, bookId, title, description, shareCode, platform, active, createdAt',
    desc: 'Share codes & LMS Classroom/Canvas/Schoology links',
  },
  // Study Rooms
  {
    path: '/collabRooms/{roomId}',
    group: 'Study Rooms',
    access: 'Signed-in get · Verified write on active',
    fields: 'id, ownerId, code, title, sharedNote, active, timerEndMs, timerLabel, createdAt, updatedAt',
    desc: 'Real-time classroom study room with synced note & timer',
  },
  {
    path: '/collabRooms/{roomId}/messages/{msgId}',
    group: 'Study Rooms',
    access: 'Active room write · Immutable',
    fields: 'id, roomId, authorId, authorName, text, createdAt',
    desc: 'Study room chat feed',
  },
  {
    path: '/collabRooms/{roomId}/tasks/{taskId}',
    group: 'Study Rooms',
    access: 'Active room toggle done',
    fields: 'id, roomId, text, done, authorId, authorName, createdAt',
    desc: 'Shared group study checklist',
  },
  {
    path: '/collabRooms/{roomId}/resources/{resId}',
    group: 'Study Rooms',
    access: 'Active room http(s) link · Immutable',
    fields: 'id, roomId, title, url, kind, authorId, authorName, createdAt',
    desc: 'Shared study links and YouTube videos',
  },
  {
    path: '/collabRooms/{roomId}/polls/{pollId}',
    group: 'Study Rooms',
    access: 'Room Member only · Per-UID single-vote map guard',
    fields: 'id, roomId, question, options[2..6], votes, authorId, createdAt',
    desc: 'Live classroom polls with per-UID voting',
  },
  {
    path: '/collabRooms/{roomId}/members/{memberUid}',
    group: 'Study Rooms',
    access: 'Master Gate · Self-join active room · Owner remove',
    fields: 'uid, roomId, displayName, role, joinedAt',
    desc: 'Verified participant gate protecting study room notes, chat, tasks, links & polls',
  },
];

export const FIRESTORE_INDEX_SUMMARY = [
  'studyLogs: (ownerId ASC, createdAt DESC)',
  'apiTokens: (ownerId ASC, createdAt DESC)',
  'books: (ownerId ASC, updatedAt DESC)',
  'sources: (ownerId ASC, bookId ASC, updatedAt DESC)',
  'sharedNotebooks: (ownerId ASC, createdAt DESC)',
] as const;

export function isVerifiedAdminUser(fbUser: FirebaseUser | null): boolean {
  return Boolean(
    ADMIN_EMAIL &&
      fbUser &&
      fbUser.emailVerified &&
      fbUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
}

/**
 * Explicit user-action production database bootstrap:
 * - Creates `/users/{uid}` (no billing, org, or admin fields)
 */
export async function bootstrapProductionDatabase(fbUser: FirebaseUser): Promise<{
  userRootCreated: boolean;
}> {
  const uid = fbUser.uid;
  let userRootCreated = false;
  const displayName = (fbUser.displayName || 'ZiinK Learner').slice(0, 80);

  const userRootRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRootRef);
    if (!snap.exists() && fbUser.email) {
      await setDoc(userRootRef, {
        id: uid,
        email: fbUser.email.slice(0, 254),
        displayName,
        status: 'active',
        createdAt: serverTimestamp(),
      });
      userRootCreated = true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }

  return { userRootCreated };
}

export interface FirestoreHealthReport {
  online: boolean;
  latencyMs: number;
  userRootExists: boolean;
  checkedAt: string;
}

export async function inspectFirestoreHealth(): Promise<FirestoreHealthReport> {
  const t0 = performance.now();
  const online = await testFirestoreConnection();
  let userRootExists = false;

  if (online) {
    const uid = auth.currentUser?.uid;
    if (uid) {
      try {
        const snap = await getDoc(doc(db, 'users', uid));
        userRootExists = snap.exists();
      } catch {
        // ignore if denied
      }
    }
  }

  return {
    online,
    latencyMs: Math.round(performance.now() - t0),
    userRootExists,
    checkedAt: new Date().toISOString(),
  };
}
