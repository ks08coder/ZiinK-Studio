/**
 * @zink/core-ai — Resilience Gateway
 * -----------------------------------
 * Bounded timeouts, exponential backoff + jitter on transient failures,
 * circuit breaker, schema validation, tenant/ACL-keyed LRU cache with
 * instant invalidation, /dev Pro gate, and redacted telemetry.
 */

import {
  buildScopeCachePrefix,
  fnv64Hex,
  type CoreAiErrorEnvelope,
  type TenantAclScope,
  type ZkErrorCode,
} from '../schemas/index.ts';

export interface GatewayTelemetryEvent {
  at: string;
  operation: string;
  outcome: 'ok' | 'cache_hit' | 'fallback' | 'aborted' | 'error' | 'circuit_open';
  latencyMs: number;
  code?: ZkErrorCode;
  tenantHash: string;
}

export interface RetryOptions {
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  signal?: AbortSignal;
  jitter?: boolean;
}

export class CircuitBreaker {
  private failures = 0;
  private openUntil = 0;
  private state: 'closed' | 'open' | 'half_open' = 'closed';

  constructor(
    private readonly failureThreshold = 3,
    private readonly cooldownMs = 15_000
  ) {}

  canPass(now = Date.now()): boolean {
    if (this.state === 'closed') return true;
    if (this.state === 'open' && now >= this.openUntil) {
      this.state = 'half_open';
      return true;
    }
    return this.state === 'half_open';
  }

  recordSuccess(): void {
    this.failures = 0;
    this.openUntil = 0;
    this.state = 'closed';
  }

  recordFailure(now = Date.now()): void {
    this.failures += 1;
    if (this.failures >= this.failureThreshold || this.state === 'half_open') {
      this.state = 'open';
      this.openUntil = now + this.cooldownMs;
    }
  }

  getState(): 'closed' | 'open' | 'half_open' {
    if (this.state === 'open' && Date.now() >= this.openUntil) return 'half_open';
    return this.state;
  }

  reset(): void {
    this.failures = 0;
    this.openUntil = 0;
    this.state = 'closed';
  }
}

export class ScopedLruCache<T> {
  private map = new Map<string, { at: number; value: T; docVersions: string[]; scopePrefix: string }>();

  constructor(
    private readonly maxEntries = 120,
    private readonly ttlMs = 5 * 60_000
  ) {}

  makeKey(scope: TenantAclScope, query: string, docVersions: string[], extra = ''): string {
    const scopePrefix = buildScopeCachePrefix(scope);
    const vSig = [...docVersions].sort().join('|');
    return `${fnv64Hex(scopePrefix)}:${fnv64Hex(query.toLowerCase())}:${fnv64Hex(vSig)}:${fnv64Hex(extra)}`;
  }

  get(key: string): T | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.at > this.ttlMs) {
      this.map.delete(key);
      return undefined;
    }
    // Refresh LRU order
    this.map.delete(key);
    this.map.set(key, entry);
    return entry.value;
  }

  set(key: string, scope: TenantAclScope, docVersions: string[], value: T): void {
    if (this.map.size >= this.maxEntries) {
      const oldest = this.map.keys().next().value;
      if (oldest) this.map.delete(oldest);
    }
    this.map.set(key, {
      at: Date.now(),
      value,
      docVersions: [...docVersions],
      scopePrefix: buildScopeCachePrefix(scope),
    });
  }

  /** Instant invalidation on note edit, doc version bump, or ACL revocation */
  invalidateByDocVersionPrefix(docId: string): number {
    let removed = 0;
    for (const [k, entry] of this.map.entries()) {
      if (entry.docVersions.some((v) => v.startsWith(`${docId}@`) || v === docId)) {
        this.map.delete(k);
        removed += 1;
      }
    }
    return removed;
  }

  invalidateByTenant(tenantId: string): number {
    let removed = 0;
    const marker = `t:${tenantId}|`;
    for (const [k, entry] of this.map.entries()) {
      if (entry.scopePrefix.includes(marker)) {
        this.map.delete(k);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    this.map.clear();
  }

  get size(): number {
    return this.map.size;
  }
}

export class RedactedTelemetryBuffer {
  private events: GatewayTelemetryEvent[] = [];

  constructor(private readonly maxSize = 80) {}

  record(evt: Omit<GatewayTelemetryEvent, 'at' | 'tenantHash'>, scope: TenantAclScope): void {
    this.events.unshift({
      ...evt,
      at: new Date().toISOString(),
      tenantHash: fnv64Hex(`${scope.tenantId}:${scope.orgId || 'solo'}`).slice(0, 8),
    });
    if (this.events.length > this.maxSize) this.events.pop();
  }

  list(): GatewayTelemetryEvent[] {
    return this.events.slice();
  }

  clear(): void {
    this.events = [];
  }
}

export function isTransientError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('rate limit') ||
    msg.includes('temporarily') ||
    msg.includes('econnreset') ||
    msg.includes('timeout')
  );
}

export function toCoreAiError(err: unknown, fallbackCode: ZkErrorCode = 'ZK-AI-PROVIDER-ERROR'): CoreAiErrorEnvelope {
  const name = (err as { name?: string })?.name || '';
  const msg = err instanceof Error ? err.message : String(err || 'Request failed');
  if (name === 'AbortError' || msg.includes('ZK-AI-STALE-ABORTED')) {
    return { ok: false, code: 'ZK-AI-STALE-ABORTED', message: 'Request cancelled because context changed.', retryable: false };
  }
  if (msg.toLowerCase().includes('timed out') || msg.toLowerCase().includes('timeout')) {
    return { ok: false, code: 'ZK-AI-TIMEOUT', message: 'AI request timed out. Falling back to local sovereign mode.', retryable: true };
  }
  if (msg.includes('ZK-AI-CIRCUIT-OPEN')) {
    return { ok: false, code: 'ZK-AI-CIRCUIT-OPEN', message: 'Cloud route paused briefly after repeated errors. Using local mode.', retryable: false };
  }
  if (msg.includes('ZK-AI-SCHEMA-INVALID')) {
    return { ok: false, code: 'ZK-AI-SCHEMA-INVALID', message: 'Provider response failed schema validation.', retryable: false };
  }
  if (/<!doctype\s+html|<html\b|text\/html/i.test(msg)) {
    return {
      ok: false,
      code: fallbackCode,
      message: 'Backend API route unavailable — this site appears to be running as a static frontend without the Express server.',
      retryable: false,
    };
  }
  const cleanMsg = msg
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/https?:\/\/\S+/g, '[endpoint]')
    .trim()
    .slice(0, 180);
  return {
    ok: false,
    code: fallbackCode,
    message: cleanMsg || 'Request failed.',
    retryable: isTransientError(err),
  };
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Object.assign(new Error('ZK-AI-STALE-ABORTED'), { name: 'AbortError' }));
    const t = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      cleanup();
      reject(Object.assign(new Error('ZK-AI-STALE-ABORTED'), { name: 'AbortError' }));
    };
    const cleanup = () => {
      clearTimeout(t);
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function executeWithResilience<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  opts: RetryOptions & {
    circuitBreaker?: CircuitBreaker;
    validate?: (val: unknown) => val is T;
  } = {}
): Promise<T> {
  const timeoutMs = opts.timeoutMs ?? 12_000;
  const maxRetries = opts.maxRetries ?? 2;
  const baseDelayMs = opts.baseDelayMs ?? 200;
  const maxDelayMs = opts.maxDelayMs ?? 2500;
  const jitter = opts.jitter !== false;

  if (opts.circuitBreaker && !opts.circuitBreaker.canPass()) {
    throw new Error('ZK-AI-CIRCUIT-OPEN: Circuit breaker open');
  }

  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (opts.signal?.aborted) {
      throw Object.assign(new Error('ZK-AI-STALE-ABORTED'), { name: 'AbortError' });
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const onOuterAbort = () => ctrl.abort();
    opts.signal?.addEventListener('abort', onOuterAbort, { once: true });

    try {
      const result = await fn(ctrl.signal);
      if (opts.validate && !opts.validate(result)) {
        throw new Error('ZK-AI-SCHEMA-INVALID: Response did not match expected schema.');
      }
      opts.circuitBreaker?.recordSuccess();
      return result;
    } catch (err) {
      lastErr = err;
      if (opts.signal?.aborted) {
        throw Object.assign(new Error('ZK-AI-STALE-ABORTED'), { name: 'AbortError' });
      }
      const isTimeout = (err as Error)?.name === 'AbortError';
      if (isTimeout) {
        lastErr = new Error('Request timed out');
      }
      const canRetry = attempt < maxRetries && (isTimeout || isTransientError(lastErr));
      if (!canRetry) {
        opts.circuitBreaker?.recordFailure();
        throw lastErr;
      }
      const exp = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt));
      const delay = jitter ? Math.round(exp * (0.5 + Math.random() * 0.5)) : exp;
      await sleepWithAbort(delay, opts.signal);
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onOuterAbort);
    }
  }
  throw lastErr;
}
