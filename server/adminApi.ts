/**
 * ZiinK Studio — Backend & AI Admin Panel API (`/api/admin/*`)
 * -----------------------------------------------------------
 * Provides real server diagnostics, live sanitized API request ring buffer,
 * boolean environment configuration checks (NEVER exposes secret values),
 * session/CSRF/step-up/MFA endpoints, security audit events, cache management,
 * and ZiinK Core v2 lifecycle controls.
 */

import os from 'os';
import express, { NextFunction, Request, Response } from 'express';
import {
  authenticateAdminCredential,
  createAdminSession,
  destroyAdminSession,
  getCookiePosture,
  getIndividualProStatus,
  getSecurityAuditEvents,
  recordSecurityEvent,
  requireAdminAuth,
  requireStepUpAuth,
  setIndividualProUnlock,
  verifyMfaIfRequired,
} from './adminAuth.ts';

export interface ApiAuditEntry {
  id: number;
  at: string;
  method: string;
  path: string;
  status: number;
  latencyMs: number;
}

export interface AdminApiHooks {
  getAiInfo: () => Record<string, unknown>;
  retrainAi: () => Record<string, unknown>;
  resetAi: () => Record<string, unknown>;
  clearAiCaches: () => void;
  setAiThreshold: (threshold: number) => number;
  getServerMeta: () => { textModel: string; ttsModel: string; transcribeModel: string };
}

const LOG_MAX = 100;
const auditRing: ApiAuditEntry[] = [];
let seqId = 1;
let totalApiRequests = 0;
let totalApiErrors = 0;
const serverBootAt = Date.now();

export function apiTelemetryMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!req.path.startsWith('/api/')) return next();
  if (
    req.path === '/api/admin/logs' ||
    req.path === '/api/admin/overview' ||
    req.path === '/api/admin/security-events'
  ) {
    return next();
  }
  const t0 = Date.now();
  res.on('finish', () => {
    totalApiRequests += 1;
    if (res.statusCode >= 400) totalApiErrors += 1;
    const entry: ApiAuditEntry = {
      id: seqId++,
      at: new Date().toISOString(),
      method: req.method,
      path: req.path.slice(0, 120),
      status: res.statusCode,
      latencyMs: Math.max(0, Date.now() - t0),
    };
    auditRing.unshift(entry);
    if (auditRing.length > LOG_MAX) auditRing.pop();
  });
  next();
}

export function createAdminRouter(hooks: AdminApiHooks) {
  const router = express.Router();

  // ---- Session Login / Logout (Pre-auth endpoints, fail-closed) ----
  router.post('/auth/session', async (req: Request, res: Response) => {
    const authResult = await authenticateAdminCredential(req);
    if (!authResult.ok || !authResult.email) {
      return res.status(authResult.status).json({ error: authResult.error || 'Unauthorized.' });
    }
    const mfaCode = typeof req.body?.mfaCode === 'string' ? req.body.mfaCode : undefined;
    const mfaOk = await verifyMfaIfRequired(authResult.email, mfaCode);
    if (!mfaOk) {
      recordSecurityEvent('mfa_verify', req, 'deny', 'invalid_mfa');
      return res.status(403).json({ error: 'MFA verification failed.', code: 'MFA_REQUIRED' });
    }
    const method = authResult.authMethod === 'firebase' ? 'firebase' : 'token';
    const sess = createAdminSession(req, res, authResult.email, method, true);
    return res.json({
      ok: true,
      email: sess.email,
      csrfToken: sess.csrfToken,
      expiresAt: new Date(sess.expiresAt).toISOString(),
      cookiePosture: getCookiePosture(),
    });
  });

  router.post('/auth/logout', (req: Request, res: Response) => {
    destroyAdminSession(req, res);
    res.json({ ok: true });
  });

  // ---- All remaining /api/admin/* endpoints are strictly authenticated ----
  router.use(requireAdminAuth);

  router.post('/auth/step-up', async (req: Request, res: Response) => {
    const authInfo = (req as Request & {
      adminAuth?: { email?: string; session?: { lastStepUpAt: number; mfaVerified: boolean } };
    }).adminAuth;
    const mfaCode = typeof req.body?.mfaCode === 'string' ? req.body.mfaCode : undefined;
    const mfaOk = await verifyMfaIfRequired(authInfo?.email || '', mfaCode);
    if (!mfaOk) {
      recordSecurityEvent('step_up', req, 'deny', 'invalid_mfa');
      return res.status(403).json({ error: 'Step-up verification failed.' });
    }
    if (authInfo?.session) {
      authInfo.session.lastStepUpAt = Date.now();
      authInfo.session.mfaVerified = true;
    }
    recordSecurityEvent('step_up', req, 'allow');
    res.json({ ok: true, verifiedAt: new Date().toISOString() });
  });

  router.get('/overview', (_req: Request, res: Response) => {
    const mem = process.memoryUsage();
    const geminiSet = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
    const zinkKeySet = Boolean((process.env.ZINK_CORE_API_KEY || '').trim());
    const adminTokSet = Boolean((process.env.ZINK_ADMIN_TOKEN || '').trim());
    const ipAllowSet = Boolean((process.env.ZINK_ADMIN_IP_ALLOWLIST || '').trim());
    const mfaRequired = process.env.ZINK_ADMIN_REQUIRE_MFA === 'true';
    const airGapped = process.env.ZINK_AIR_GAPPED_MODE === 'true';
    const aiInfo = hooks.getAiInfo();

    res.json({
      server: {
        status: 'healthy',
        uptimeSec: Math.round((Date.now() - serverBootAt) / 1000),
        nodeVersion: process.version,
        platform: `${os.platform()} (${os.arch()})`,
        env: process.env.NODE_ENV || 'development',
        memoryMb: {
          rss: Math.round(mem.rss / 1048576),
          heapUsed: Math.round(mem.heapUsed / 1048576),
          heapTotal: Math.round(mem.heapTotal / 1048576),
        },
        cpuLoad1m: Number((os.loadavg()[0] || 0).toFixed(2)),
        models: hooks.getServerMeta(),
      },
      traffic: {
        totalApiRequests,
        totalApiErrors,
        errorRatePct: totalApiRequests > 0 ? Number(((totalApiErrors / totalApiRequests) * 100).toFixed(1)) : 0,
        recentLogCount: auditRing.length,
      },
      security: {
        geminiApiKeyConfigured: geminiSet,
        zinkCoreApiKeyConfigured: zinkKeySet,
        adminTokenConfigured: adminTokSet,
        ipAllowlistConfigured: ipAllowSet,
        mfaRequired,
        airGappedMode: airGapped,
        cookiePosture: getCookiePosture(),
        ssrfShieldEnabled: true,
        ssrfRedirectReverifyEnabled: true,
        rateLimitBackoffEnabled: true,
        csrfProtectionEnabled: true,
        stepUpHookEnabled: true,
        promptInjectionShieldEnabled: true,
        constantTimeAuthEnabled: true,
        safeMathParserEnabled: true,
      },
      powerUsers: {
        freeCoreInvariant: true,
        individualPro: getIndividualProStatus(),
      },
      aiEngine: aiInfo,
      logs: auditRing.slice(0, 40),
    });
  });

  // ---- Power User Add-Ons — /dev Admin Override Gate (no billing/checkout) ----
  router.get('/entitlements/individual-pro', (_req: Request, res: Response) => {
    res.json(getIndividualProStatus());
  });

  router.post('/entitlements/individual-pro', requireStepUpAuth, (req: Request, res: Response) => {
    const authInfo = (req as Request & { adminAuth?: { email?: string } }).adminAuth;
    const enabled = Boolean(req.body?.unlocked);
    const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
    const status = setIndividualProUnlock(enabled, authInfo?.email || 'admin', req, note);
    res.json({ ok: true, individualPro: status });
  });

  router.get('/logs', (_req: Request, res: Response) => {
    res.json({ logs: auditRing });
  });

  router.get('/security-events', (_req: Request, res: Response) => {
    res.json({ events: getSecurityAuditEvents() });
  });

  router.post('/logs/clear', requireStepUpAuth, (req: Request, res: Response) => {
    auditRing.length = 0;
    recordSecurityEvent('logs_cleared', req, 'info');
    res.json({ ok: true });
  });

  router.post('/cache/clear', (req: Request, res: Response) => {
    hooks.clearAiCaches();
    recordSecurityEvent('cache_cleared', req, 'info');
    res.json({ ok: true, message: 'Server AI LRU caches cleared.' });
  });

  router.post('/ai/retrain', requireStepUpAuth, (req: Request, res: Response) => {
    const result = hooks.retrainAi();
    recordSecurityEvent('ai_retrain', req, 'info');
    res.json({ ok: true, ...result });
  });

  router.post('/ai/reset', requireStepUpAuth, (req: Request, res: Response) => {
    const result = hooks.resetAi();
    recordSecurityEvent('ai_reset', req, 'info');
    res.json({ ok: true, ...result });
  });

  router.post('/ai/threshold', (req: Request, res: Response) => {
    const raw = Number(req.body?.confidenceThreshold);
    if (!Number.isFinite(raw)) {
      return res.status(400).json({ error: 'confidenceThreshold must be a number between 0.2 and 0.85.' });
    }
    const clamped = hooks.setAiThreshold(Math.min(0.85, Math.max(0.2, raw)));
    recordSecurityEvent('ai_threshold_updated', req, 'info', String(clamped));
    res.json({ ok: true, confidenceThreshold: clamped });
  });

  return router;
}
