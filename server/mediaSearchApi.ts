import { Router, type Request, type Response } from 'express';
import { safeExternalFetchText } from './outboundGuard.ts';

export interface YouTubeSearchItem {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  views: string;
  thumbnail: string;
  url: string;
}

export interface WebSearchItem {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  source: 'web' | 'wikipedia';
}

const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const MAX_HTML_BYTES = 2_500_000;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '));
}

function safeHttpUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

function extractYtInitialData(html: string): Record<string, unknown> | null {
  const markers = ['var ytInitialData = ', 'window["ytInitialData"] = ', 'ytInitialData = '];
  for (const marker of markers) {
    const startIdx = html.indexOf(marker);
    if (startIdx < 0) continue;
    const jsonStart = html.indexOf('{', startIdx + marker.length - 1);
    if (jsonStart < 0) continue;
    let depth = 0;
    let inString = false;
    let escape = false;
    for (let i = jsonStart; i < html.length; i++) {
      const ch = html[i];
      if (inString) {
        if (escape) escape = false;
        else if (ch === '\\') escape = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          try {
            return JSON.parse(html.slice(jsonStart, i + 1)) as Record<string, unknown>;
          } catch {
            break;
          }
        }
      }
    }
  }
  return null;
}

function walkVideoRenderers(node: unknown, out: YouTubeSearchItem[], seen: Set<string>): void {
  if (!node || out.length >= 12) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      walkVideoRenderers(item, out, seen);
      if (out.length >= 12) return;
    }
    return;
  }
  if (typeof node !== 'object') return;
  const obj = node as Record<string, unknown>;
  const vr = obj.videoRenderer as Record<string, unknown> | undefined;
  if (vr && typeof vr.videoId === 'string' && YT_ID_RE.test(vr.videoId) && !seen.has(vr.videoId)) {
    seen.add(vr.videoId);
    const titleObj = vr.title as { runs?: Array<{ text?: string }>; simpleText?: string } | undefined;
    const title = titleObj?.runs?.map((r) => r.text || '').join('') || titleObj?.simpleText || `Video ${vr.videoId}`;
    const ownerObj = (vr.ownerText || vr.longBylineText) as { runs?: Array<{ text?: string }> } | undefined;
    const channel = ownerObj?.runs?.map((r) => r.text || '').join('') || 'YouTube';
    const lenObj = vr.lengthText as { simpleText?: string; accessibility?: { accessibilityData?: { label?: string } } } | undefined;
    const duration = lenObj?.simpleText || 'LIVE';
    const viewObj = vr.shortViewCountText as { simpleText?: string; runs?: Array<{ text?: string }> } | undefined;
    const views = viewObj?.simpleText || viewObj?.runs?.map((r) => r.text || '').join('') || '';
    const thumbObj = vr.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined;
    const rawThumb = thumbObj?.thumbnails?.[0]?.url || `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`;
    const thumbnail = safeHttpUrl(rawThumb) || `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`;
    out.push({
      videoId: vr.videoId,
      title: decodeHtmlEntities(title),
      channel: decodeHtmlEntities(channel),
      duration: decodeHtmlEntities(duration),
      views: decodeHtmlEntities(views),
      thumbnail,
      url: `https://www.youtube.com/watch?v=${vr.videoId}`,
    });
    return;
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      walkVideoRenderers(val, out, seen);
      if (out.length >= 12) return;
    }
  }
}

export function createMediaSearchRouter(): Router {
  const router = Router();

  // Live YouTube Search (no API key required)
  router.get('/youtube-search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim().slice(0, 140);
    if (!q) {
      res.status(400).json({ ok: false, error: 'Search query is required.', results: [] });
      return;
    }
    try {
      const target = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=en&gl=US`;
      const fetched = await safeExternalFetchText(target, {
        timeoutMs: 9000,
        maxBytes: MAX_HTML_BYTES,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
      if (fetched.status < 200 || fetched.status >= 300) {
        throw new Error(`YouTube search responded with HTTP ${fetched.status}.`);
      }
      const html = fetched.text;

      const data = extractYtInitialData(html);
      const results: YouTubeSearchItem[] = [];
      const seen = new Set<string>();
      if (data) walkVideoRenderers(data, results, seen);

      res.json({
        ok: true,
        query: q,
        results,
        ...(results.length === 0
          ? { error: 'No playable videos matched or YouTube limited this request. Try a different keyword or paste a video link.' }
          : {}),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'YouTube search failed.';
      res.status(502).json({ ok: false, error: message, results: [] });
    }
  });

  // Live In-View Web Search (DuckDuckGo HTML + Wikipedia OpenSearch)
  router.get('/web-search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim().slice(0, 180);
    if (!q) {
      res.status(400).json({ ok: false, error: 'Search query is required.', results: [] });
      return;
    }
    const results: WebSearchItem[] = [];
    const seenUrls = new Set<string>();
    const errors: string[] = [];

    // 1. DuckDuckGo HTML search
    try {
      const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`;
      const fetched = await safeExternalFetchText(ddgUrl, {
        timeoutMs: 8000,
        maxBytes: 900_000,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html',
        },
      });
      if (fetched.status < 200 || fetched.status >= 300) throw new Error(`HTTP ${fetched.status}`);
      const html = fetched.text;

      const blocks = html.split(/class="result\s/i).slice(1, 16);
      for (const blk of blocks) {
        const linkMatch = blk.match(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
        if (!linkMatch) continue;
        let rawHref = decodeHtmlEntities(linkMatch[1]);
        if (rawHref.startsWith('//')) rawHref = `https:${rawHref}`;
        try {
          const wrapped = new URL(rawHref);
          const uddg = wrapped.searchParams.get('uddg');
          if (uddg) rawHref = uddg;
        } catch {
          // keep rawHref
        }
        const cleanUrl = safeHttpUrl(rawHref);
        if (!cleanUrl || seenUrls.has(cleanUrl)) continue;
        seenUrls.add(cleanUrl);
        const title = stripTags(linkMatch[2]);
        const snipMatch = blk.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div)>/i);
        const snippet = snipMatch ? stripTags(snipMatch[1]) : '';
        let domain = '';
        try {
          domain = new URL(cleanUrl).hostname.replace(/^www\./, '');
        } catch {
          domain = '';
        }
        if (title) {
          results.push({ title, url: cleanUrl, domain, snippet, source: 'web' });
        }
        if (results.length >= 10) break;
      }
    } catch (e) {
      errors.push(e instanceof Error ? e.message : 'Web search failed.');
    }

    // 2. Wikipedia OpenSearch supplemental academic hits
    try {
      const wikiUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(q)}&limit=4&namespace=0&format=json`;
      const fetched = await safeExternalFetchText(wikiUrl, {
        timeoutMs: 5000,
        maxBytes: 300_000,
        headers: { 'User-Agent': 'ZiinKStudio/2.0 (Educational research app)' },
      });
      if (fetched.status >= 200 && fetched.status < 300) {
        const data = JSON.parse(fetched.text) as [string, string[], string[], string[]];
        const titles = Array.isArray(data[1]) ? data[1] : [];
        const descs = Array.isArray(data[2]) ? data[2] : [];
        const urls = Array.isArray(data[3]) ? data[3] : [];
        for (let i = 0; i < titles.length; i++) {
          const cleanUrl = safeHttpUrl(urls[i] || '');
          if (!cleanUrl || seenUrls.has(cleanUrl)) continue;
          seenUrls.add(cleanUrl);
          results.push({
            title: String(titles[i] || ''),
            url: cleanUrl,
            domain: 'en.wikipedia.org',
            snippet: String(descs[i] || 'Wikipedia article'),
            source: 'wikipedia',
          });
        }
      }
    } catch {
      // optional supplemental source
    }

    res.json({
      ok: results.length > 0 || errors.length === 0,
      query: q,
      results,
      ...(results.length === 0 && errors.length > 0 ? { error: errors.join('; ') } : {}),
    });
  });

  return router;
}
