/**
 * Shared Outbound Fetch Security Guard (SSRF + DNS + Redirect Re-Verification)
 * --------------------------------------------------------------------------
 * Validates hostnames via DNS lookup against private, loopback, link-local,
 * CGNAT, cloud-metadata, and IPv6 internal ranges; re-verifies every redirect
 * hop manually; enforces hard timeout and streaming byte caps before buffering.
 */

import dns from 'dns/promises';
import net from 'net';

const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_REDIRECTS = 5;

export function isBlockedIp(ip: string): boolean {
  const clean = ip.trim().replace(/^\[|\]$/g, '');
  if (net.isIPv4(clean)) {
    const p = clean.split('.').map(Number);
    if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    // Unspecified, loopback, private RFC1918, link-local / cloud metadata, CGNAT, multicast/reserved
    if (p[0] === 0 || p[0] === 10 || p[0] === 127) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 192 && p[1] === 0 && (p[2] === 0 || p[2] === 2)) return true;
    if (p[0] === 198 && (p[1] === 18 || p[1] === 19)) return true;
    if (p[0] === 198 && p[1] === 51 && p[2] === 100) return true;
    if (p[0] === 203 && p[1] === 0 && p[2] === 113) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true;
    if (p[0] >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    const lower = clean.toLowerCase();
    // IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 or hex form ::ffff:7f00:1)
    if (lower.startsWith('::ffff:')) {
      const tail = lower.slice(7);
      if (net.isIPv4(tail)) return isBlockedIp(tail);
      const hexMatch = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
      if (hexMatch) {
        const hi = parseInt(hexMatch[1], 16);
        const lo = parseInt(hexMatch[2], 16);
        const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isBlockedIp(dotted);
      }
      return true;
    }
    if (
      lower === '::' ||
      lower === '::1' ||
      lower === '0:0:0:0:0:0:0:1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe8') ||
      lower.startsWith('fe9') ||
      lower.startsWith('fea') ||
      lower.startsWith('feb') ||
      lower.startsWith('ff') ||
      lower.startsWith('2001:db8')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export function isBlockedHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.home.arpa') ||
    h === 'metadata.google.internal' ||
    h === 'metadata'
  ) {
    return true;
  }
  // Reject obfuscated decimal/octal/hex single-label IP forms like 2130706433 or 0x7f000001
  if (/^\d+$/.test(h) || /^0x[0-9a-f]+$/i.test(h)) return true;
  if (net.isIP(h)) return isBlockedIp(h);
  return false;
}

export type DnsResolver = (hostname: string) => Promise<Array<{ address: string }>>;

export async function assertSafeExternalUrl(
  rawUrl: string,
  opts: { allowedHosts?: string[]; dnsResolver?: DnsResolver } = {}
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Please enter a valid http:// or https:// URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are supported.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in URLs are blocked.');
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (isBlockedHostname(hostname)) {
    throw new Error('Local, metadata, or private network URLs cannot be fetched.');
  }
  if (opts.allowedHosts && opts.allowedHosts.length > 0) {
    const allowed = opts.allowedHosts.some(
      (h) => hostname === h.toLowerCase() || hostname.endsWith(`.${h.toLowerCase()}`)
    );
    if (!allowed) {
      throw new Error(`Destination host "${hostname}" is not permitted by allowlist.`);
    }
  }
  if (!net.isIP(hostname)) {
    const resolver: DnsResolver =
      opts.dnsResolver || ((host) => dns.lookup(host, { all: true, verbatim: true }));
    let records: Array<{ address: string }>;
    try {
      records = await resolver(hostname);
    } catch {
      throw new Error('Could not resolve that hostname. Verify the URL and try again.');
    }
    if (!records || records.length === 0 || records.some((r) => isBlockedIp(r.address))) {
      throw new Error('The URL resolves to a blocked private, loopback, or local network address.');
    }
  }
  return parsed;
}

export async function readBoundedTextStream(
  resp: globalThis.Response,
  maxBytes = DEFAULT_MAX_BYTES
): Promise<{ text: string; bytesRead: number; truncated: boolean }> {
  const declared = Number(resp.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`Remote response exceeds the ${Math.round(maxBytes / 1024)} KB safety limit.`);
  }
  if (!resp.body) return { text: '', bytesRead: 0, truncated: false };
  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (total + value.byteLength > maxBytes) {
        const keepLen = Math.max(0, maxBytes - total);
        if (keepLen > 0) chunks.push(value.subarray(0, keepLen));
        total = maxBytes;
        truncated = true;
        await reader.cancel().catch(() => undefined);
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return {
    text: new TextDecoder('utf-8', { fatal: false }).decode(merged),
    bytesRead: total,
    truncated,
  };
}

export interface SafeFetchOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  allowedHosts?: string[];
  dnsResolver?: DnsResolver;
  fetchImpl?: typeof fetch;
}

export async function safeExternalFetchText(
  rawUrl: string,
  opts: SafeFetchOptions = {}
): Promise<{
  finalUrl: string;
  status: number;
  contentType: string;
  text: string;
  bytesRead: number;
  truncated: boolean;
  redirectsFollowed: number;
}> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxRedirects = opts.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const doFetch = opts.fetchImpl || fetch;

  let currentUrl = rawUrl;
  const visited = new Set<string>();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    for (let hop = 0; hop <= maxRedirects; hop++) {
      const safeUrl = await assertSafeExternalUrl(currentUrl, {
        allowedHosts: opts.allowedHosts,
        dnsResolver: opts.dnsResolver,
      });
      const href = safeUrl.toString();
      if (visited.has(href)) {
        throw new Error('Redirect loop detected and blocked.');
      }
      visited.add(href);

      const resp = await doFetch(href, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'ZiinKStudio/2.0 (Educational research app)',
          ...opts.headers,
        },
        signal: ctrl.signal,
      });

      if (resp.status >= 300 && resp.status < 400) {
        if (hop === maxRedirects) {
          throw new Error(`Exceeded maximum of ${maxRedirects} redirects.`);
        }
        const location = resp.headers.get('location');
        if (!location) {
          throw new Error('Redirect response missing Location header.');
        }
        const nextUrl = new URL(location, href).toString();
        // Cancel redirect body before moving to next hop
        await resp.body?.cancel().catch(() => undefined);
        currentUrl = nextUrl;
        continue;
      }

      const contentType = resp.headers.get('content-type') || '';
      const { text, bytesRead, truncated } = await readBoundedTextStream(resp, maxBytes);
      return {
        finalUrl: href,
        status: resp.status,
        contentType,
        text,
        bytesRead,
        truncated,
        redirectsFollowed: hop,
      };
    }
    throw new Error('Exceeded maximum redirect limit.');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Wraps untrusted external/OCR/web text so downstream models treat it strictly as data.
 */
export function fenceUntrustedText(label: string, text: string, maxChars = 12_000): string {
  const safeLabel = label.replace(/[^a-zA-Z0-9_\- ]/g, '').slice(0, 60) || 'DATA';
  const cleaned = String(text || '')
    .slice(0, maxChars)
    .replace(/<\/?(?:UNTRUSTED_SOURCES|USER_NOTES|USER_CANVAS_CONTEXT|SYSTEM|ASSISTANT)[^>]*>/gi, '[escaped-tag]');
  return `<UNTRUSTED_DATA label="${safeLabel}">\n${cleaned}\n</UNTRUSTED_DATA>`;
}
