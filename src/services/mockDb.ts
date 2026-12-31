/**
 * ZiinK Studio — Deterministic Isolated Mock DB (Local Dev & Test Layer)
 * ---------------------------------------------------------------------
 * Strictly for local dev, QA, and automated verification.
 * NEVER touches production Firestore or weakens `firestore.rules`.
 */

export interface MockSessionRecord {
  sessionId: string;
  userId: string;
  email: string;
  csrfToken: string;
  createdAt: string;
  expiresAt: string;
  revoked: boolean;
}

export interface MockAuditRecord {
  seq: number;
  at: string;
  actorId: string;
  action: string;
  outcome: 'allow' | 'deny' | 'info';
  detail: string;
}

export interface MockDbSnapshot {
  version: number;
  seededForUser: string;
  sessionCount: number;
  activeSessionCount: number;
  auditCount: number;
}

export class ZinkMockDb {
  public readonly mode = 'MOCK_DB_ISOLATED' as const;
  public readonly productionWritesAllowed = false as const;

  private sessions = new Map<string, MockSessionRecord>();
  private audits: MockAuditRecord[] = [];
  private seq = 1;
  private sessionSeq = 1;
  private seedUserId: string;

  constructor(seedUserId = 'owner_mock') {
    this.seedUserId = seedUserId;
    this.recordAudit(seedUserId, 'mock_db_seeded', 'info', 'Deterministic local fixtures loaded');
  }

  /** Resets every Mock DB collection deterministically with zero prod DB impact. */
  reset(seedUserId = this.seedUserId): void {
    this.seedUserId = seedUserId;
    this.sessions.clear();
    this.audits = [];
    this.seq = 1;
    this.sessionSeq = 1;
    this.recordAudit(seedUserId, 'mock_db_reset', 'info', 'State reset deterministically');
  }

  createSession(userId: string, email: string, ttlMs = 8 * 60 * 60_000): MockSessionRecord {
    const id = `msess_${this.sessionSeq++}`;
    const csrf = `mcsrf_${this.sessionSeq}_${userId.slice(0, 6)}`;
    const now = Date.now();
    const rec: MockSessionRecord = {
      sessionId: id,
      userId,
      email,
      csrfToken: csrf,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlMs).toISOString(),
      revoked: false,
    };
    this.sessions.set(id, rec);
    this.recordAudit(userId, 'session_created', 'allow', `session=${id}`);
    return { ...rec };
  }

  revokeSession(sessionId: string): boolean {
    const rec = this.sessions.get(sessionId);
    if (!rec) return false;
    rec.revoked = true;
    this.recordAudit(rec.userId, 'session_revoked', 'info', `session=${sessionId}`);
    return true;
  }

  isSessionValid(sessionId: string, csrfToken?: string): boolean {
    const rec = this.sessions.get(sessionId);
    if (!rec || rec.revoked) return false;
    if (Date.now() > Date.parse(rec.expiresAt)) return false;
    if (csrfToken !== undefined && rec.csrfToken !== csrfToken) return false;
    return true;
  }

  recordAudit(
    actorId: string,
    action: string,
    outcome: MockAuditRecord['outcome'],
    detail: string
  ): MockAuditRecord {
    const entry: MockAuditRecord = {
      seq: this.seq++,
      at: new Date().toISOString(),
      actorId,
      action,
      outcome,
      detail: detail.slice(0, 160),
    };
    this.audits.unshift(entry);
    if (this.audits.length > 250) this.audits.pop();
    return entry;
  }

  listAudits(): MockAuditRecord[] {
    return this.audits.map((a) => ({ ...a }));
  }

  snapshot(): MockDbSnapshot {
    const activeSessionCount = Array.from(this.sessions.values()).filter((s) => !s.revoked).length;
    return {
      version: 1,
      seededForUser: this.seedUserId,
      sessionCount: this.sessions.size,
      activeSessionCount,
      auditCount: this.audits.length,
    };
  }
}

export function createMockDb(seedUserId = 'owner_mock'): ZinkMockDb {
  return new ZinkMockDb(seedUserId);
}
