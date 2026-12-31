/**
 * Shared Server-Side Admin Authentication & Session Security Middleware
 * ---------------------------------------------------------------------
 * Enforces fail-closed access control for `/api/admin/*` and mutating
 * `/api/v1/zink-core/*` routes (train, weights/import, ontology write, dataset export).
 *
 * Security controls:
 * - Timing-safe `ZINK_ADMIN_TOKEN` + `ZINK_ADMIN_EMAIL` comparison (`crypto.timingSafeEqual`).
 * - Firebase Auth ID token verification (`accounts:lookup`) confirming `emailVerified === true`.
 * - Optional IP allowlist (`ZINK_ADMIN_IP_ALLOWLIST`, comma-separated exact IPs/CIDR /24 /16 /8).
 * - Auth failure rate limiting with exponential backoff / lockout per IP.
 * - Optional server-side session cookies (`HttpOnly; Secure; SameSite=<Strict|Lax|None>`
 *   controlled by `ZINK_COOKIE_SAMESITE`, defaulting to `Strict` on first-party hosts).
 * - Double-submit CSRF token validation for state-changing cookie-authenticated requests.
 * - Step-up re-authentication & MFA verifier hooks (configurable via env / adapter).
 * - Clean session revocation on logout / credential rotation.
 * - Redacted security audit ring buffer (never logs tokens, cookies, bodies, or secrets).
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';

const CACHE_TTL_MS = 60_000;
const CACHE_MAX = 200;
const SESSION_COOKIE_NAME = 'zk_admin_session';
const CSRF_COOKIE_NAME = 'zk_csrf';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const STEP_UP_WINDOW_MS = 10 * 60 * 1000;
const SECURITY_LOG_MAX = 120;

interface CachedIdentity {
  email: string;
  emailVerified: boolean;
  expiresAt: number;
}

interface AdminSession {
  id: string;
  email: string;
  csrfToken: string;
  createdAt: number;
  expiresAt: number;
  lastStepUpAt: number;
  mfaVerified: boolean;
  ip: string;
  authMethod: 'token' | 'firebase';
}

interface FailureBucket {
  count: number;
  lockedUntil: number;
  lastAt: number;
}

export interface SecurityAuditEvent {
  id: number;
  at: string;
  event: string;
  ip: string;
  path: string;
  outcome: 'allow' | 'deny' | 'info';
  reason?: string;
}

const idTokenCache = new Map<string, CachedIdentity>();
const sessions = new Map<string, AdminSession>();
const authFailures = new Map<string, FailureBucket>();
const securityEvents: SecurityAuditEvent[] = [];
let eventSeq = 1;
let cachedWebApiKey: string | null = null;
let tokenRotationVersion = 1;
let lastSeenTokenHash = '';

// Optional pluggable MFA hook for enterprise external deployments
export type MfaVerifierHook = (email: string, code: string) => Promise<boolean> | boolean;
let customMfaVerifier: MfaVerifierHook | null = null;

export function registerMfaVerifier(hook: MfaVerifierHook | null) {
  customMfaVerifier = hook;
}

function getClientIp(req: Request): string {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return (fwd || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

export function recordSecurityEvent(
  event: string,
  req: Request | null,
  outcome: SecurityAuditEvent['outcome'],
  reason?: string
) {
  const entry: SecurityAuditEvent = {
    id: eventSeq++,
    at: new Date().toISOString(),
    event: event.slice(0, 64),
    ip: req ? getClientIp(req) : 'server',
    path: req ? req.path.slice(0, 120) : 'internal',
    outcome,
    ...(reason ? { reason: reason.slice(0, 120) } : {}),
  };
  securityEvents.unshift(entry);
  if (securityEvents.length > SECURITY_LOG_MAX) securityEvents.pop();
}

export function getSecurityAuditEvents(): SecurityAuditEvent[] {
  return securityEvents.slice();
}

// ---------------------------------------------------------------------------
// Individual Pro (Heavy AI Only) — STRICTLY LOCKED BY DEFAULT
// Can ONLY be toggled via authenticated hardened /dev admin override flow.
// Never exposed as a client-side secret or public toggle.
// ---------------------------------------------------------------------------
export const HEAVY_AI_PRO_SCOPE = [
  'multi_doc_rag_synthesis',
  'contradiction_pinboards',
  'ocr_ink_to_structured_notes',
  'voice_to_structured_note_pipeline',
  'async_training_and_weight_imports',
  'optional_cloud_ai_escalation',
] as const;

let individualProState: {
  unlocked: boolean;
  unlockedBy?: string;
  unlockedAt?: string;
  note?: string;
} = {
  unlocked: false,
};

export function isIndividualProUnlocked(): boolean {
  return individualProState.unlocked === true;
}

export function getIndividualProStatus() {
  return {
    unlocked: individualProState.unlocked,
    mode: individualProState.unlocked ? 'dev_override_active' : 'locked_dev_unlock_only',
    unlockedBy: individualProState.unlockedBy || null,
    unlockedAt: individualProState.unlockedAt || null,
    note: individualProState.note || null,
    scope: [...HEAVY_AI_PRO_SCOPE],
  };
}

export function setIndividualProUnlock(
  enabled: boolean,
  actorEmail: string,
  req: Request | null,
  note?: string
) {
  individualProState = {
    unlocked: Boolean(enabled),
    unlockedBy: actorEmail.slice(0, 120),
    unlockedAt: new Date().toISOString(),
    note: note ? String(note).slice(0, 200) : undefined,
  };
  recordSecurityEvent(
    enabled ? 'individual_pro_unlocked' : 'individual_pro_locked',
    req,
    'allow',
    `actor=${actorEmail.slice(0, 64)}`
  );
  return getIndividualProStatus();
}

export function resetIndividualProStateForTests() {
  individualProState = { unlocked: false };
}

export function getCookiePosture(): {
  sameSite: 'Strict' | 'Lax' | 'None';
  secure: boolean;
  partitioned: boolean;
} {
  const raw = String(process.env.ZINK_COOKIE_SAMESITE || 'Strict').trim().toLowerCase();
  const isProd = process.env.NODE_ENV === 'production';
  const sameSite: 'Strict' | 'Lax' | 'None' =
    raw === 'none' ? 'None' : raw === 'lax' ? 'Lax' : 'Strict';
  // SameSite=None requires Secure; default Secure in prod or when forced
  const secure = sameSite === 'None' || isProd || process.env.ZINK_COOKIE_SECURE === 'true';
  return { sameSite, secure, partitioned: sameSite === 'None' };
}

function formatCookie(
  name: string,
  value: string,
  opts: { httpOnly: boolean; maxAgeSec: number }
): string {
  const posture = getCookiePosture();
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${opts.maxAgeSec}`,
    `SameSite=${posture.sameSite}`,
  ];
  if (opts.httpOnly) parts.push('HttpOnly');
  if (posture.secure) parts.push('Secure');
  if (posture.partitioned) parts.push('Partitioned');
  return parts.join('; ');
}

export function parseCookies(req: Request): Record<string, string> {
  const header = String(req.headers.cookie || '');
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function getFirebaseWebApiKey(): string | null {
  if (cachedWebApiKey !== null) return cachedWebApiKey || null;
  if (process.env.FIREBASE_WEB_API_KEY) {
    cachedWebApiKey = process.env.FIREBASE_WEB_API_KEY.trim();
    return cachedWebApiKey || null;
  }
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
      cachedWebApiKey = (parsed.apiKey || '').trim();
      return cachedWebApiKey || null;
    }
  } catch {
    // ignore read failure
  }
  cachedWebApiKey = '';
  return null;
}

export function getAdminEmail(): string {
  return (process.env.ZINK_ADMIN_EMAIL || '').trim().toLowerCase();
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) {
    // Perform dummy comparison to reduce length-timing leakage
    crypto.timingSafeEqual(ab, ab);
    return false;
  }
  return crypto.timingSafeEqual(ab, bb);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function isIpAllowed(ip: string): boolean {
  const rawList = (process.env.ZINK_ADMIN_IP_ALLOWLIST || '').trim();
  if (!rawList) return true;
  const normalized = ip.replace(/^::ffff:/i, '');
  const entries = rawList
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const entry of entries) {
    if (entry === '*' || entry === normalized) return true;
    const prefixMatch = entry.match(/^(\d+\.\d+\.\d+\.\d+)\/(\d+)$/);
    if (prefixMatch && /^\d+\.\d+\.\d+\.\d+$/.test(normalized)) {
      const bits = Number(prefixMatch[2]);
      if (bits < 0 || bits > 32) continue;
      const toInt = (addr: string) =>
        addr.split('.').reduce((acc, oct) => ((acc << 8) + Number(oct)) >>> 0, 0);
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      if ((toInt(normalized) & mask) === (toInt(prefixMatch[1]) & mask)) return true;
    }
  }
  return false;
}

function checkAndSyncTokenRotation() {
  const tok = (process.env.ZINK_ADMIN_TOKEN || '').trim();
  const h = tok ? hashToken(tok) : '';
  if (lastSeenTokenHash && h !== lastSeenTokenHash) {
    tokenRotationVersion += 1;
    // Invalidate token-based sessions upon rotation
    for (const [sid, sess] of sessions.entries()) {
      if (sess.authMethod === 'token') sessions.delete(sid);
    }
    recordSecurityEvent('token_rotated', null, 'info', `rev_${tokenRotationVersion}`);
  }
  lastSeenTokenHash = h;
}

export function isAuthLockedOut(ip: string): { locked: boolean; retryAfterSec: number } {
  const b = authFailures.get(ip);
  if (!b) return { locked: false, retryAfterSec: 0 };
  if (Date.now() < b.lockedUntil) {
    return { locked: true, retryAfterSec: Math.max(1, Math.ceil((b.lockedUntil - Date.now()) / 1000)) };
  }
  if (Date.now() - b.lastAt > 15 * 60_000) {
    authFailures.delete(ip);
  }
  return { locked: false, retryAfterSec: 0 };
}

export function registerAuthFailure(ip: string): void {
  const now = Date.now();
  const prev = authFailures.get(ip);
  const count = prev && now - prev.lastAt < 15 * 60_000 ? prev.count + 1 : 1;
  // Exponential backoff lockout after 5 failed attempts (15s, 30s, 60s, ..., max 15m)
  const lockMs = count >= 5 ? Math.min(15 * 60_000, 15_000 * Math.pow(2, count - 5)) : 0;
  authFailures.set(ip, { count, lockedUntil: now + lockMs, lastAt: now });
  if (authFailures.size > 2000) {
    const oldest = authFailures.keys().next().value;
    if (oldest) authFailures.delete(oldest);
  }
}

export function clearAuthFailures(ip: string): void {
  authFailures.delete(ip);
}

export function resetAuthStateForTests(): void {
  authFailures.clear();
  sessions.clear();
  idTokenCache.clear();
  securityEvents.length = 0;
}

export function createAdminSession(
  req: Request,
  res: Response,
  email: string,
  authMethod: 'token' | 'firebase',
  mfaVerified = false
): AdminSession {
  const id = crypto.randomBytes(32).toString('base64url');
  const csrfToken = crypto.randomBytes(24).toString('base64url');
  const now = Date.now();
  const sess: AdminSession = {
    id,
    email,
    csrfToken,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
    lastStepUpAt: now,
    mfaVerified,
    ip: getClientIp(req),
    authMethod,
  };
  sessions.set(id, sess);
  res.append('Set-Cookie', formatCookie(SESSION_COOKIE_NAME, id, { httpOnly: true, maxAgeSec: SESSION_TTL_MS / 1000 }));
  res.append('Set-Cookie', formatCookie(CSRF_COOKIE_NAME, csrfToken, { httpOnly: false, maxAgeSec: SESSION_TTL_MS / 1000 }));
  recordSecurityEvent('session_created', req, 'allow', authMethod);
  return sess;
}

export function destroyAdminSession(req: Request, res: Response): void {
  const cookies = parseCookies(req);
  const sid = cookies[SESSION_COOKIE_NAME];
  if (sid) sessions.delete(sid);
  res.append('Set-Cookie', formatCookie(SESSION_COOKIE_NAME, '', { httpOnly: true, maxAgeSec: 0 }));
  res.append('Set-Cookie', formatCookie(CSRF_COOKIE_NAME, '', { httpOnly: false, maxAgeSec: 0 }));
  recordSecurityEvent('session_logout', req, 'info');
}

export function getActiveSessionFromCookie(req: Request): AdminSession | null {
  const cookies = parseCookies(req);
  const sid = cookies[SESSION_COOKIE_NAME];
  if (!sid) return null;
  const sess = sessions.get(sid);
  if (!sess) return null;
  if (Date.now() > sess.expiresAt) {
    sessions.delete(sid);
    return null;
  }
  return sess;
}

export function verifyCsrfForSession(req: Request, sess: AdminSession): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  const headerTok = String(req.headers['x-csrf-token'] || '').trim();
  const cookies = parseCookies(req);
  const cookieTok = String(cookies[CSRF_COOKIE_NAME] || '').trim();
  if (!headerTok || !cookieTok) return false;
  return safeEqual(headerTok, sess.csrfToken) && safeEqual(cookieTok, sess.csrfToken);
}

export async function verifyMfaIfRequired(email: string, code?: string): Promise<boolean> {
  const requireMfa = process.env.ZINK_ADMIN_REQUIRE_MFA === 'true';
  if (!requireMfa && !customMfaVerifier) return true;
  if (customMfaVerifier) {
    return Boolean(await customMfaVerifier(email, String(code || '')));
  }
  const configuredCode = (process.env.ZINK_ADMIN_MFA_CODE || '').trim();
  if (!configuredCode || !code) return false;
  return safeEqual(String(code).trim(), configuredCode);
}

async function verifyFirebaseIdToken(idToken: string): Promise<{ email: string; emailVerified: boolean } | null> {
  if (!idToken || idToken.length < 40 || idToken.length > 4096) return null;
  const cacheKey = hashToken(idToken);
  const hit = idTokenCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return { email: hit.email, emailVerified: hit.emailVerified };
  }

  const webApiKey = getFirebaseWebApiKey();
  if (!webApiKey) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(webApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean; disabled?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u || !u.email || u.disabled) return null;
    const result = {
      email: u.email.trim().toLowerCase(),
      emailVerified: Boolean(u.emailVerified),
    };
    if (idTokenCache.size >= CACHE_MAX) {
      const oldestKey = idTokenCache.keys().next().value;
      if (oldestKey) idTokenCache.delete(oldestKey);
    }
    idTokenCache.set(cacheKey, { ...result, expiresAt: Date.now() + CACHE_TTL_MS });
    return result;
  } catch {
    return null;
  }
}

export async function authenticateAdminCredential(req: Request): Promise<{
  ok: boolean;
  status: number;
  email?: string;
  authMethod?: 'token' | 'firebase' | 'cookie';
  session?: AdminSession;
  error?: string;
}> {
  checkAndSyncTokenRotation();
  const ip = getClientIp(req);

  if (!isIpAllowed(ip)) {
    recordSecurityEvent('admin_auth', req, 'deny', 'ip_blocked');
    return { ok: false, status: 403, error: 'Forbidden.' };
  }

  const lock = isAuthLockedOut(ip);
  if (lock.locked) {
    recordSecurityEvent('admin_auth', req, 'deny', 'rate_limited');
    return { ok: false, status: 429, error: `Too many failed attempts. Retry in ${lock.retryAfterSec}s.` };
  }

  const configuredToken = (process.env.ZINK_ADMIN_TOKEN || '').trim();
  const authHeader = String(req.headers.authorization || '');
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const xTok = String(req.headers['x-admin-token'] || '').trim();

  // 1. Static timing-safe server token
  if (configuredToken && ((xTok && safeEqual(xTok, configuredToken)) || (bearer && safeEqual(bearer, configuredToken)))) {
    clearAuthFailures(ip);
    return { ok: true, status: 200, email: getAdminEmail(), authMethod: 'token' };
  }

  // 2. Cookie session + mandatory CSRF validation on state-changing requests
  const cookieSess = getActiveSessionFromCookie(req);
  if (cookieSess) {
    if (!verifyCsrfForSession(req, cookieSess)) {
      recordSecurityEvent('csrf_check', req, 'deny', 'missing_or_invalid_csrf');
      return { ok: false, status: 403, error: 'Forbidden.' };
    }
    return { ok: true, status: 200, email: cookieSess.email, authMethod: 'cookie', session: cookieSess };
  }

  // 3. Verified Firebase ID token
  if (bearer) {
    const identity = await verifyFirebaseIdToken(bearer);
    if (!identity) {
      registerAuthFailure(ip);
      recordSecurityEvent('admin_auth', req, 'deny', 'invalid_id_token');
      return { ok: false, status: 401, error: 'Unauthorized.' };
    }
    if (!identity.emailVerified || !safeEqual(identity.email, getAdminEmail())) {
      registerAuthFailure(ip);
      recordSecurityEvent('admin_auth', req, 'deny', 'email_mismatch');
      return { ok: false, status: 403, error: 'Forbidden.' };
    }
    clearAuthFailures(ip);
    return { ok: true, status: 200, email: identity.email, authMethod: 'firebase' };
  }

  if (xTok || authHeader) {
    registerAuthFailure(ip);
    recordSecurityEvent('admin_auth', req, 'deny', 'invalid_token');
  }
  return { ok: false, status: 401, error: 'Unauthorized.' };
}

export async function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  const result = await authenticateAdminCredential(req);
  if (!result.ok) {
    if (result.status === 429) {
      res.setHeader('Retry-After', '60');
    }
    return res.status(result.status).json({ error: result.error || 'Unauthorized.' });
  }
  (req as Request & { adminAuth?: { email?: string; method?: string; session?: AdminSession } }).adminAuth = {
    email: result.email,
    method: result.authMethod,
    session: result.session,
  };
  return next();
}

export function requireStepUpAuth(req: Request, res: Response, next: NextFunction) {
  const authInfo = (req as Request & { adminAuth?: { method?: string; session?: AdminSession } }).adminAuth;
  if (!authInfo) return res.status(401).json({ error: 'Unauthorized.' });
  // Bearer/static token requests are implicitly freshly authenticated; cookie sessions check step-up window
  if (authInfo.method === 'cookie' && authInfo.session) {
    if (Date.now() - authInfo.session.lastStepUpAt > STEP_UP_WINDOW_MS) {
      recordSecurityEvent('step_up_required', req, 'deny', 'stale_session');
      return res.status(403).json({ error: 'Step-up re-authentication required.', code: 'STEP_UP_REQUIRED' });
    }
  }
  return next();
}
