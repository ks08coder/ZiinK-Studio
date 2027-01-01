import type {
  AudioTurn,
  CitationRef,
  Flashcard,
  GeneratorKind,
  HandwritingProfile,
  MindMapNode,
  QuizQuestion,
  Source,
  SourceChunk,
  WebCitationRef,
} from '../types/domain';
import { evaluateMathOrUnit } from '../engine/zinkCoreV2/generators';
import { getZinkCoreV2 } from './zinkCoreV2Client';
import { generateWithBrowserLlm, isBrowserLlmReady } from './browserLlm';
import { stripMarkdownForProse, tokenizeV2 } from '../engine/zinkCoreV2/ontology';
import {
  CircuitBreaker,
  DEFAULT_SOLO_SCOPE,
  ScopedLruCache,
  classifyIntent,
  defaultZinkCoreAi,
  executeWithResilience,
  sanitizeForFence,
  toCoreAiError,
  type TenantAclScope,
} from '@zink/core-ai';
export interface LocalWorkspaceScope {
  mode: 'solo';
  tenantId: 'local_solo';
  aclVersion: number;
}

const LOCAL_SOLO_SCOPE: LocalWorkspaceScope = {
  mode: 'solo',
  tenantId: 'local_solo',
  aclVersion: 1,
};

const aiGatewayBreaker = new CircuitBreaker(3, 15_000);
const scopedAskCache = new ScopedLruCache<unknown>(120, 5 * 60_000);
let serverHealthState: { ok: boolean; geminiConfigured: boolean; checkedAt: number } | null = null;
const HEALTH_TTL_MS = 60_000;

function canTryCloudAi(): boolean {
  if (!serverHealthState) return true;
  if (Date.now() - serverHealthState.checkedAt > HEALTH_TTL_MS) return true;
  return serverHealthState.ok && serverHealthState.geminiConfigured;
}

export function buildScopedAiKey(scope: LocalWorkspaceScope, docId: string): string {
  return `${scope.tenantId}:v${Math.max(1, scope.aclVersion || 1)}:${docId}`;
}

export function resolveTenantScopeFromWorkspace(_scope?: LocalWorkspaceScope | null): TenantAclScope {
  return DEFAULT_SOLO_SCOPE;
}

/** Always returns the local free Personal Vault scope on access denial. */
export function fallbackScopeOnAccessDenied(_statusOrCode?: number | string): LocalWorkspaceScope {
  return LOCAL_SOLO_SCOPE;
}

export function invalidateAiClientCacheByDoc(docId: string): number {
  return scopedAskCache.invalidateByDocVersionPrefix(docId);
}

export function invalidateAiClientCacheByTenant(tenantId: string): number {
  return scopedAskCache.invalidateByTenant(tenantId);
}

export function clearAiClientCache(): void {
  scopedAskCache.clear();
  aiGatewayBreaker.reset();
  serverHealthState = null;
}

export function getAiGatewayStatus(): { circuitState: string; cacheEntries: number } {
  return { circuitState: aiGatewayBreaker.getState(), cacheEntries: scopedAskCache.size };
}

function hashCachePart(input: string): string {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return `${input.length}:${h.toString(36)}`;
}

function stripStylePrefix(raw: string): string {
  return String(raw || '').replace(/^\s*\[Style:[^\]]*\]\s*/i, '').trim();
}

function localGradeAnswer(expected: string, user: string): { isCorrect: boolean; feedback: string } {
  const expToks = Array.from(new Set(tokenizeV2(expected, false)));
  const usrToks = new Set(tokenizeV2(user, false));
  if (expToks.length === 0) {
    const exact = expected.trim().toLowerCase() === user.trim().toLowerCase();
    return { isCorrect: exact, feedback: exact ? 'Exact match (graded locally).' : 'Compare your response with the expected answer.' };
  }
  const matched = expToks.filter((t) => usrToks.has(t));
  const ratio = matched.length / expToks.length;
  const isCorrect = ratio >= 0.55 || expected.trim().toLowerCase() === user.trim().toLowerCase();
  const missing = expToks.filter((t) => !usrToks.has(t)).slice(0, 4);
  return {
    isCorrect,
    feedback: isCorrect
      ? `Strong answer — covered ${Math.round(ratio * 100)}% of key concepts (graded locally).`
      : `Partial match (${Math.round(ratio * 100)}% of key concepts). Consider mentioning: ${missing.join(', ')}.`,
  };
}

export type SplitCommandMode = 'continue' | 'ask' | 'answer' | 'math' | 'transform';

export interface SplitCommandDispatch {
  mode: SplitCommandMode;
  cleanedInput: string;
  trigger: string;
}

/**
 * Splits user intent unambiguously so Continue never steals questions or equations.
 */
export function parseSplitAiCommand(raw: string): SplitCommandDispatch {
  const input = String(raw || '').trim();
  if (/^\/ask\b/i.test(input)) return { mode: 'ask', cleanedInput: input.replace(/^\/ask\s*/i, '').trim(), trigger: '/ask' };
  if (/^\/answer\b/i.test(input)) return { mode: 'answer', cleanedInput: input.replace(/^\/answer\s*/i, '').trim(), trigger: '/answer' };
  if (/^\?\?/.test(input)) return { mode: 'ask', cleanedInput: input.replace(/^\?\?\s*/, '').trim(), trigger: '??' };
  if (/^=\s*/.test(input)) return { mode: 'math', cleanedInput: input.replace(/^=\s*/, '').trim(), trigger: '=' };
  if (/^->\s*ai\b/i.test(input)) return { mode: 'transform', cleanedInput: input.replace(/^->\s*ai\s*/i, '').trim(), trigger: '-> ai' };
  if (/^::\s*/.test(input)) return { mode: 'transform', cleanedInput: input.replace(/^::\s*/, '').trim(), trigger: '::' };
  const decision = classifyIntent(input, 'continue');
  if (decision.shouldRouteToAsk || decision.intent === 'question_qa') {
    return { mode: 'ask', cleanedInput: input, trigger: 'interrogative' };
  }
  return { mode: 'continue', cleanedInput: input, trigger: 'continue' };
}

export function evaluateInlineMathCommand(raw: string): { ok: boolean; formatted?: string; error?: string } {
  const res = evaluateMathOrUnit(raw.replace(/^=\s*/, '').trim());
  return { ok: res.ok, formatted: res.formatted, error: res.error };
}

const OUTBOX_STORAGE_KEY = 'zink_sync_outbox_v1';

export interface OutboxMutation {
  idempotencyKey: string;
  endpoint: string;
  payload: unknown;
  queuedAt: string;
  attempts: number;
}

export function enqueueOutboxMutation(endpoint: string, payload: unknown, idempotencyKey?: string): OutboxMutation {
  const key = idempotencyKey || `obx_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const entry: OutboxMutation = {
    idempotencyKey: key,
    endpoint,
    payload,
    queuedAt: new Date().toISOString(),
    attempts: 0,
  };
  try {
    const raw = localStorage.getItem(OUTBOX_STORAGE_KEY);
    const list: OutboxMutation[] = raw ? JSON.parse(raw) : [];
    if (!list.some((it) => it.idempotencyKey === key)) {
      list.push(entry);
      localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(list.slice(-100)));
    }
  } catch {
    // ignore storage quota error
  }
  return entry;
}

export function getOutboxMutations(): OutboxMutation[] {
  try {
    const raw = localStorage.getItem(OUTBOX_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as OutboxMutation[]) : [];
  } catch {
    return [];
  }
}

export async function replayOutboxMutations(opts: { airGapped?: boolean } = {}): Promise<{ replayed: number; remaining: number }> {
  if (opts.airGapped || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { replayed: 0, remaining: getOutboxMutations().length };
  }
  const list = getOutboxMutations();
  const kept: OutboxMutation[] = [];
  let replayed = 0;
  for (const item of list) {
    try {
      const resp = await fetch(item.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': item.idempotencyKey },
        body: JSON.stringify(item.payload),
      });
      if (resp.ok) {
        replayed += 1;
      } else {
        kept.push({ ...item, attempts: item.attempts + 1 });
      }
    } catch {
      kept.push({ ...item, attempts: item.attempts + 1 });
    }
  }
  try {
    localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(kept));
  } catch {
    // ignore
  }
  return { replayed, remaining: kept.length };
}

// Tenant/ACL-keyed cache handled by @zink/core-ai `scopedAskCache`

export interface SerializedSourceChunk {
  sourceId: string;
  sourceTitle: string;
  location: string;
  text: string;
}

export function flattenSelectedSources(sources: Source[]): SerializedSourceChunk[] {
  const result: SerializedSourceChunk[] = [];
  for (const src of sources) {
    if (!src.selected || src.status === 'error') continue;
    if (src.chunks && src.chunks.length > 0) {
      for (const ch of src.chunks) {
        if (ch.text.trim()) {
          result.push({
            sourceId: src.id,
            sourceTitle: src.title,
            location: ch.label,
            text: ch.text,
          });
        }
      }
    } else if (src.rawText.trim()) {
      result.push({
        sourceId: src.id,
        sourceTitle: src.title,
        location: 'Full Text',
        text: src.rawText,
      });
    }
  }
  return result;
}

function extractSafeErrorMessage(raw: string, status: number): string {
  if (/<!doctype\s+html|<html\b/i.test(raw)) {
    return `Backend API route unavailable (${status}) — this feature requires the ZiinK Express server.`;
  }
  const stripped = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return stripped.slice(0, 180) || `Request failed (${status})`;
}

async function postJson<T>(
  url: string,
  body: unknown,
  timeoutMs = 18_000,
  signal?: AbortSignal,
  maxRetries = 1
): Promise<T> {
  return executeWithResilience<T>(
    async (innerSignal) => {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: innerSignal,
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      const isJson = contentType.includes('application/json') || contentType.includes('+json');

      if (!isJson) {
        if (!res.ok) {
          throw new Error(
            `Backend API route unavailable (${res.status}) — this feature requires the ZiinK Express server.`
          );
        }
        throw new Error(
          'Backend API route unavailable on static hosting — this feature requires the ZiinK Express server.'
        );
      }

      const rawText = await res.text();
      let data: unknown = null;
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        throw new Error(
          res.ok
            ? 'Invalid JSON response from backend server.'
            : extractSafeErrorMessage(rawText, res.status)
        );
      }

      if (!res.ok) {
        const errField =
          data && typeof data === 'object' && 'error' in data
            ? String((data as { error?: unknown }).error || '')
            : '';
        throw new Error(extractSafeErrorMessage(errField || `Request failed (${res.status})`, res.status));
      }
      return data as T;
    },
    {
      timeoutMs,
      maxRetries,
      baseDelayMs: 220,
      maxDelayMs: 1800,
      jitter: true,
      signal,
      circuitBreaker: aiGatewayBreaker,
    }
  ).catch((err) => {
    const env = toCoreAiError(err);
    const wrapped = new Error(`${env.message} [${env.code}]`);
    if (env.code === 'ZK-AI-STALE-ABORTED') wrapped.name = 'AbortError';
    throw wrapped;
  });
}

export async function checkServerHealth(): Promise<{
  ok: boolean;
  geminiConfigured: boolean;
  models: { text: string; tts: string; transcribe: string };
}> {
  try {
    const res = await fetch('/api/health');
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !contentType.includes('application/json')) {
      serverHealthState = { ok: false, geminiConfigured: false, checkedAt: Date.now() };
      return {
        ok: false,
        geminiConfigured: false,
        models: { text: 'local', tts: 'browser-speech', transcribe: 'unavailable' },
      };
    }
    const parsed = (await res.json()) as {
      ok: boolean;
      geminiConfigured: boolean;
      models: { text: string; tts: string; transcribe: string };
    };
    serverHealthState = {
      ok: Boolean(parsed?.ok),
      geminiConfigured: Boolean(parsed?.geminiConfigured),
      checkedAt: Date.now(),
    };
    return parsed;
  } catch {
    serverHealthState = { ok: false, geminiConfigured: false, checkedAt: Date.now() };
    return {
      ok: false,
      geminiConfigured: false,
      models: { text: 'local', tts: 'browser-speech', transcribe: 'unavailable' },
    };
  }
}

export async function fetchUrlSource(url: string): Promise<{
  kind: 'url' | 'youtube';
  title: string;
  status: 'ready' | 'warning';
  text: string;
  errorMessage?: string;
  chunks: SourceChunk[];
}> {
  return postJson('/api/sources/fetch-url', { url });
}

export async function callCanvasAssist(params: {
  prompt: string;
  canvasTextContext?: string;
  noteTextContext?: string;
  imageDataUrl?: string;
  sources: Source[];
  handwritingProfile: HandwritingProfile;
  outputStyle: 'clean' | 'handwritten';
  allowWebSearch?: boolean;
}): Promise<{
  answer: string;
  recognizedHandwriting: string;
  notFoundInSources: boolean;
  citations: CitationRef[];
  webCitations?: WebCitationRef[];
}> {
  try {
    return await postJson('/api/ai/canvas-assist', {
      prompt: params.prompt,
      canvasTextContext: params.canvasTextContext,
      noteTextContext: params.noteTextContext,
      imageDataUrl: params.imageDataUrl,
      sources: flattenSelectedSources(params.sources),
      handwritingProfile: {
        styleSummary: params.handwritingProfile.styleSummary,
        corrections: params.handwritingProfile.corrections,
      },
      outputStyle: params.outputStyle,
      allowWebSearch: Boolean(params.allowWebSearch),
    });
  } catch {
    const brain = getZinkCoreV2();
    const res = brain.ask({
      question: stripStylePrefix(params.prompt),
      sources: flattenSelectedSources(params.sources),
      noteContext: [params.noteTextContext, params.canvasTextContext].filter(Boolean).join('\n'),
      allowCloudEscalation: false,
      allowWebSearch: false,
      handwritingCorrections: params.handwritingProfile.corrections,
    });
    return {
      answer: res.answer,
      recognizedHandwriting: '',
      notFoundInSources: res.missingEvidence,
      citations: res.citations as CitationRef[],
      webCitations: [],
    };
  }
}

export async function callZinkChat(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  sources: Source[];
  noteContext?: string;
  canvasContext?: string;
  allowWebSearch?: boolean;
  responseMode?: string;
  signal?: AbortSignal;
}): Promise<{
  reply: string;
  citations: CitationRef[];
  webCitations: WebCitationRef[];
  usedWebSearch: boolean;
}> {
  try {
    return await postJson(
      '/api/ai/chat',
      {
        message: params.message,
        history: params.history,
        sources: flattenSelectedSources(params.sources).map((s) => ({ ...s, text: sanitizeForFence(s.text) })),
        noteContext: params.noteContext,
        canvasContext: params.canvasContext,
        allowWebSearch: Boolean(params.allowWebSearch),
        responseMode: params.responseMode,
      },
      18_000,
      params.signal
    );
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' || String(err).includes('ZK-AI-STALE-ABORTED')) throw err;
    const brain = getZinkCoreV2();
    const res = brain.ask({
      question: stripStylePrefix(params.message),
      sources: flattenSelectedSources(params.sources),
      noteContext: [params.noteContext, params.canvasContext].filter(Boolean).join('\n'),
      allowCloudEscalation: false,
      allowWebSearch: false,
    });
    return {
      reply: `${res.answer}\n\n> **Local Sovereign Fallback (\`ZK-AI-OFFLINE-FALLBACK\`)** · Answered offline via ZiinK Core v2.`,
      citations: res.citations as CitationRef[],
      webCitations: [],
      usedWebSearch: false,
    };
  }
}

export async function callHandwritingOCR(params: {
  imageDataUrl: string;
  handwritingProfile: HandwritingProfile;
}): Promise<{ text: string; confidenceNotes: string }> {
  return postJson('/api/ai/handwriting-ocr', {
    imageDataUrl: params.imageDataUrl,
    handwritingProfile: {
      styleSummary: params.handwritingProfile.styleSummary,
      corrections: params.handwritingProfile.corrections,
    },
  });
}

export type BlockAiAction =
  | 'summarize'
  | 'expand'
  | 'cite'
  | 'clarity'
  | 'continue'
  | 'fix_grammar'
  | 'make_shorter'
  | 'make_longer'
  | 'action_items'
  | 'explain'
  | 'quiz_me'
  | 'translate';

export async function callBlockAction(params: {
  action: BlockAiAction;
  blockText: string;
  noteContext?: string;
  sources: Source[];
  signal?: AbortSignal;
}): Promise<{ result: string; notFoundInSources: boolean; citations: CitationRef[] }> {
  if (params.action === 'continue') {
    const res = defaultZinkCoreAi.continueText({ text: params.blockText, noteContext: params.noteContext || '' });
    return { result: res.routedToAsk ? '' : res.completion, notFoundInSources: false, citations: [] };
  }
  try {
    return await postJson(
      '/api/ai/block-action',
      {
        action: params.action,
        blockText: params.blockText,
        noteContext: params.noteContext,
        sources: flattenSelectedSources(params.sources).map((s) => ({ ...s, text: sanitizeForFence(s.text) })),
      },
      18_000,
      params.signal
    );
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' || String(err).includes('ZK-AI-STALE-ABORTED')) throw err;
    const brain = getZinkCoreV2();
    const flat = flattenSelectedSources(params.sources);
    if (params.action === 'summarize' || params.action === 'make_shorter') {
      const tr = brain.summarize(params.blockText || params.noteContext || '', params.action === 'make_shorter' ? 2 : 4);
      return { result: tr.summary || params.blockText, notFoundInSources: false, citations: [] };
    }
    if (params.action === 'action_items') {
      const lec = brain.structureLecture(params.blockText);
      const items = lec.actionItems.length > 0 ? lec.actionItems : lec.sections.flatMap((s) => s.bullets).slice(0, 4);
      return { result: items.map((x) => `- [ ] ${x}`).join('\n'), notFoundInSources: false, citations: [] };
    }
    if (params.action === 'quiz_me') {
      const qz = brain.quiz(flat, params.blockText, 3);
      return {
        result: qz.questions.map((q, i) => `${i + 1}. ${q.question}\n   - Answer: ${q.correctAnswer}`).join('\n\n') || 'Add a few more sentences for local quiz questions.',
        notFoundInSources: qz.questions.length === 0,
        citations: [],
      };
    }
    const qa = brain.ask({
      question: `${params.action.replace('_', ' ')}: ${params.blockText}`,
      sources: flat,
      noteContext: params.noteContext || params.blockText,
      allowCloudEscalation: false,
      allowWebSearch: false,
    });
    return { result: qa.answer, notFoundInSources: qa.missingEvidence, citations: qa.citations as CitationRef[] };
  }
}

const ARTIFACT_LABELS: Record<GeneratorKind, string> = {
  study_guide: 'Study Guide',
  summary: 'Executive Summary',
  briefing: 'Briefing Doc',
  research_report: 'Research Report',
  faq: 'FAQ',
  timeline: 'Timeline',
  key_takeaways: 'Key Takeaways',
  structured_notes: 'Structured Notes',
  comparison_table: 'Comparison Table',
  glossary: 'Glossary',
  blog_post: 'Blog Draft',
  slide_deck: 'Slide Deck Outline',
  infographic_spec: 'Infographic Spec',
  video_script: 'Video Script',
  custom_report: 'Custom Report',
};

function localGenerateArtifact(params: {
  kind: GeneratorKind;
  noteContext?: string;
  sources: Source[];
  customFocus?: string;
}): {
  title: string;
  contentMarkdown: string;
  notFoundNotes?: string;
  citations: CitationRef[];
} {
  const brain = getZinkCoreV2();
  const flat = flattenSelectedSources(params.sources);
  const focus = (params.customFocus || '').trim();
  const rawCorpus = [params.noteContext || '', ...flat.map((s) => s.text)]
    .map((s) => s.trim())
    .filter(Boolean)
    .join('\n\n');
  const corpus = params.kind === 'comparison_table' || params.kind === 'structured_notes'
    ? rawCorpus.replace(/\[FORMAT:[^\]]*\]/gi, '').trim()
    : stripMarkdownForProse(rawCorpus);
  const label = ARTIFACT_LABELS[params.kind] || 'Generated Report';

  const citations: CitationRef[] = flat.slice(0, 6).map((s) => ({
    sourceId: s.sourceId,
    sourceTitle: s.sourceTitle,
    location: s.location,
    excerpt: stripMarkdownForProse(s.text).slice(0, 180) || s.text.slice(0, 180),
  }));

  if (!corpus) {
    return {
      title: `${label} (No Source Content)`,
      contentMarkdown:
        'Add text to your active note or select at least one source, then try generating again.',
      notFoundNotes: 'No selected sources or note text found for local generation.',
      citations: [],
    };
  }

  const firstHeading = rawCorpus.match(/^\s*#{1,3}\s+([^\n]+)/m)?.[1]?.trim();
  const tr = brain.summarize(corpus, params.kind === 'summary' ? 6 : 8, focus || undefined);
  const keySentences = tr.keySentences.map((s) => s.text.trim()).filter(Boolean);
  const keyTerms = tr.keyTerms.slice(0, 12);
  const lecture = brain.structureLecture(rawCorpus);
  const topicTitle =
    focus ||
    (firstHeading && firstHeading.length >= 3 && firstHeading.length <= 64 ? firstHeading : '') ||
    (flat[0]?.sourceTitle ? flat[0].sourceTitle.replace(/\.(pdf|docx?|pptx?|txt|md)$/i, '') : '') ||
    (keyTerms[0] ? keyTerms[0].charAt(0).toUpperCase() + keyTerms[0].slice(1) : 'Workspace Notes');
  const title = `${label}: ${topicTitle.slice(0, 60)}`;
  const footer =
    '\n\n---\n> *Generated locally by **ZiinK Core v2** (offline extractive summary — connect a backend Gemini API key for full generative synthesis).*';

  const fallbackLines = keySentences.length > 0 ? keySentences : [stripMarkdownForProse(rawCorpus).slice(0, 320)];
  let body = '';

  switch (params.kind) {
    case 'summary':
      body = `## Summary\n\n${fallbackLines.slice(0, 5).map((s) => `- ${s}`).join('\n')}\n\n### Core Terms\n${keyTerms.join(' · ') || '—'}`;
      break;
    case 'key_takeaways':
      body = `## Key Takeaways\n\n${fallbackLines.slice(0, 7).map((s, i) => `${i + 1}. ${s}`).join('\n')}`;
      break;
    case 'study_guide': {
      const deck = brain.flashcards(flat, params.noteContext || corpus, 5);
      const reviewQs = deck.cards.map((c, i) => `${i + 1}. **${c.front}**\n   - *Key point:* ${c.back}`).join('\n');
      body = `## Overview\n\n${fallbackLines.slice(0, 4).map((s) => `- ${s}`).join('\n')}\n\n## Key Concepts\n${keyTerms.map((t) => `- **${t}**`).join('\n') || '- Review highlighted terms in your notes.'}\n\n## Review Questions\n${reviewQs || '1. Summarize the main ideas in your own words.'}`;
      break;
    }
    case 'briefing':
      body = `## Executive Brief\n\n${fallbackLines.slice(0, 3).join(' ')}\n\n## Highlights\n${fallbackLines.slice(0, 6).map((s) => `- ${s}`).join('\n')}\n\n## Recommended Next Steps\n${(lecture.actionItems.length ? lecture.actionItems : ['Verify supporting figures across sources.', 'Expand open questions into dedicated notes.']).map((a) => `- [ ] ${a}`).join('\n')}`;
      break;
    case 'faq': {
      const deck = brain.flashcards(flat, params.noteContext || corpus, 6);
      body = deck.cards.length
        ? deck.cards.map((c) => `### Q: ${c.front}\n${c.back}`).join('\n\n')
        : fallbackLines.slice(0, 4).map((s, i) => `### Q${i + 1}: What should I remember about ${keyTerms[i] || 'this topic'}?\n${s}`).join('\n\n');
      break;
    }
    case 'timeline': {
      const dated = corpus
        .split(/(?<=[.!?])\s+|\n+/)
        .map((line) => line.trim())
        .filter((line) => /\b(1[89]\d{2}|20\d{2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|step\s*\d+|phase\s*\d+)\b/i.test(line))
        .slice(0, 10);
      const items = dated.length > 0 ? dated : fallbackLines.slice(0, 6);
      body = `## Chronology / Sequence\n\n${items.map((item, i) => `- **Stage ${i + 1}:** ${item}`).join('\n')}`;
      break;
    }
    case 'structured_notes':
      body = lecture.markdown || `## Structured Notes\n\n${fallbackLines.map((s) => `- ${s}`).join('\n')}`;
      break;
    case 'comparison_table': {
      const audit = brain.auditContradictions(focus || 'key differences', flat.length ? flat : [{ sourceId: 'note', sourceTitle: 'Active Note', location: 'Note', text: corpus }]);
      const rows = flat.slice(0, 5).map((s) => {
        const snippet = s.text.replace(/\|/g, ' ').replace(/\s+/g, ' ').slice(0, 120);
        return `| ${s.sourceTitle.replace(/\|/g, ' ')} | ${s.location.replace(/\|/g, ' ')} | ${snippet}... |`;
      });
      body = rows.length
        ? `## Source Comparison\n\n| Source | Section | Key Excerpt |\n| --- | --- | --- |\n${rows.join('\n')}\n\n### Cross-Source Notes\n${audit.overview}`
        : `## Concept Breakdown\n\n| Term | Summary |\n| --- | --- |\n${keyTerms.slice(0, 6).map((t, i) => `| ${t} | ${(fallbackLines[i] || fallbackLines[0] || '').replace(/\|/g, ' ').slice(0, 110)} |`).join('\n')}`;
      break;
    }
    case 'glossary': {
      const deck = brain.flashcards(flat, params.noteContext || corpus, 8);
      const entries = keyTerms.slice(0, 10).map((term, i) => {
        const match = fallbackLines.find((l) => l.toLowerCase().includes(term.toLowerCase())) || deck.cards[i]?.back || fallbackLines[i % fallbackLines.length];
        return `- **${term}:** ${match}`;
      });
      body = `## Glossary\n\n${entries.join('\n') || fallbackLines.map((s) => `- ${s}`).join('\n')}`;
      break;
    }
    case 'slide_deck':
      body = `## Slide 1: ${topicTitle}\n- Key theme: ${fallbackLines[0] || ''}\n\n` +
        fallbackLines.slice(1, 6).map((s, i) => `## Slide ${i + 2}: ${keyTerms[i] || `Point ${i + 1}`}\n- ${s}`).join('\n\n') +
        `\n\n## Final Slide: Takeaways\n${keyTerms.slice(0, 4).map((t) => `- ${t}`).join('\n')}`;
      break;
    case 'infographic_spec':
      body = `## Visual Concept\n- **Title:** ${topicTitle}\n- **Core Keywords:** ${keyTerms.slice(0, 6).join(', ')}\n\n## Sections\n${fallbackLines.slice(0, 5).map((s, i) => `${i + 1}. **Block ${i + 1}:** ${s}`).join('\n')}`;
      break;
    case 'video_script':
      body = `## Hook\n> "${fallbackLines[0] || topicTitle}"\n\n## Main Beats\n${fallbackLines.slice(1, 6).map((s, i) => `### Scene ${i + 1}\n${s}`).join('\n\n')}\n\n## Outro\nWrap up by highlighting: ${keyTerms.slice(0, 4).join(', ')}.`;
      break;
    case 'blog_post':
      body = `# ${topicTitle}\n\n${fallbackLines[0] || ''}\n\n## Key Ideas\n\n${fallbackLines.slice(1, 6).map((s) => `${s}\n`).join('\n')}\n## Wrapping Up\n\nCore concepts to revisit: ${keyTerms.slice(0, 5).join(', ') || topicTitle}.`;
      break;
    case 'research_report':
    case 'custom_report':
    default: {
      const audit = flat.length >= 2
        ? brain.auditContradictions(focus || topicTitle, flat)
        : null;
      body = `## Objective${focus ? `\n${focus}\n` : `\nSynthesize insights around **${topicTitle}**.`}\n\n## Findings\n${fallbackLines.map((s) => `- ${s}`).join('\n')}\n\n## Key Terms\n${keyTerms.join(' · ') || '—'}` +
        (audit ? `\n\n## Cross-Source Audit\n${audit.overview}` : '');
      break;
    }
  }

  return {
    title,
    contentMarkdown: `${body}${footer}`,
    notFoundNotes: 'Generated locally via ZiinK Core v2 while the Express AI backend is unavailable.',
    citations,
  };
}

export async function callGenerateArtifact(params: {
  kind: GeneratorKind;
  noteContext?: string;
  sources: Source[];
  customFocus?: string;
}): Promise<{
  title: string;
  contentMarkdown: string;
  notFoundNotes?: string;
  citations: CitationRef[];
}> {
  const tryBrowserLlmArtifact = async () => {
    const flat = flattenSelectedSources(params.sources);
    const contextParts = [
      params.noteContext?.trim() ? `[Active Note]\n${stripMarkdownForProse(params.noteContext).slice(0, 3000)}` : '',
      ...flat.slice(0, 6).map((s, i) => `[${i + 1}] ${s.sourceTitle} (${s.location})\n${stripMarkdownForProse(s.text).slice(0, 900)}`),
    ].filter(Boolean);
    if (contextParts.length === 0) return null;
    const label = ARTIFACT_LABELS[params.kind] || 'Study Report';
    const focusLine = params.customFocus?.trim() ? `\nFocus specifically on: ${params.customFocus.trim()}` : '';
    const content = await generateWithBrowserLlm({
      systemPrompt:
        'You are ZiinK Studio, a crisp research writing assistant. Write clear, natural, well-structured Markdown grounded strictly in the provided context. Do not invent facts or echo raw tables or metadata tags. Include bracketed source numbers like [1] when referencing sources.',
      userPrompt: `Create a high-quality ${label} based on the material below.${focusLine}\n\n${contextParts.join('\n\n')}`,
      maxTokens: 900,
      temperature: 0.35,
    });
    const citations: CitationRef[] = flat.slice(0, 6).map((s) => ({
      sourceId: s.sourceId,
      sourceTitle: s.sourceTitle,
      location: s.location,
      excerpt: stripMarkdownForProse(s.text).slice(0, 180) || s.text.slice(0, 180),
    }));
    const heading = content.match(/^#{1,2}\s+([^\n]+)/m)?.[1]?.trim();
    return {
      title: heading ? `${label}: ${heading.slice(0, 60)}` : `${label} (In-Browser AI)`,
      contentMarkdown: `${content.trim()}\n\n---\n> *Generated locally on your GPU by **WebGPU LLM** (zero API keys).*`,
      citations,
    };
  };

  if (isBrowserLlmReady()) {
    try {
      const generated = await tryBrowserLlmArtifact();
      if (generated) return generated;
    } catch {
      // fall through cleanly to cloud or local extractive engine
    }
  }
  if (!canTryCloudAi()) return localGenerateArtifact(params);
  try {
    const res = await postJson<{
      title: string;
      contentMarkdown: string;
      notFoundNotes?: string;
      citations: CitationRef[];
    }>(
      '/api/ai/generate',
      {
        kind: params.kind,
        noteContext: params.noteContext,
        sources: flattenSelectedSources(params.sources),
        customFocus: params.customFocus,
      },
      15_000,
      undefined,
      0
    );
    if (!res?.contentMarkdown?.trim()) return localGenerateArtifact(params);
    return res;
  } catch {
    return localGenerateArtifact(params);
  }
}

export async function callGenerateFlashcards(params: {
  count: number;
  difficulty: 'easy' | 'medium' | 'hard';
  noteContext?: string;
  sources: Source[];
}): Promise<{
  title: string;
  cards: Array<Omit<Flashcard, 'id' | 'mastery'>>;
}> {
  const localDeck = () => {
    const deck = getZinkCoreV2().flashcards(flattenSelectedSources(params.sources), params.noteContext || '', params.count);
    return {
      title: deck.title,
      cards: deck.cards.map((c) => ({
        front: c.front,
        back: c.back,
        difficulty: c.difficulty,
        citation: c.citation
          ? { sourceId: c.citation.sourceId, sourceTitle: c.citation.sourceTitle, location: c.citation.location, excerpt: c.citation.excerpt }
          : undefined,
      })),
    };
  };
  if (!canTryCloudAi()) return localDeck();
  try {
    const res = await postJson<{ title: string; cards: Array<Omit<Flashcard, 'id' | 'mastery'>> }>(
      '/api/ai/flashcards',
      {
        count: params.count,
        difficulty: params.difficulty,
        noteContext: params.noteContext,
        sources: flattenSelectedSources(params.sources),
      },
      15_000,
      undefined,
      0
    );
    if (!Array.isArray(res?.cards) || res.cards.length === 0) return localDeck();
    return res;
  } catch {
    return localDeck();
  }
}

export async function callGenerateQuiz(params: {
  count: number;
  difficulty: 'easy' | 'medium' | 'hard' | 'mixed';
  noteContext?: string;
  sources: Source[];
}): Promise<{
  title: string;
  questions: Array<Omit<QuizQuestion, 'id'>>;
}> {
  const localQuiz = () => {
    const quiz = getZinkCoreV2().quiz(flattenSelectedSources(params.sources), params.noteContext || '', params.count);
    return {
      title: quiz.title,
      questions: quiz.questions.map((q) => ({
        type: q.type,
        difficulty: q.difficulty,
        question: q.question,
        options: q.options,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
        citation: q.citation
          ? { sourceId: q.citation.sourceId, sourceTitle: q.citation.sourceTitle, location: q.citation.location, excerpt: q.citation.excerpt }
          : undefined,
      })),
    };
  };
  if (!canTryCloudAi()) return localQuiz();
  try {
    const res = await postJson<{ title: string; questions: Array<Omit<QuizQuestion, 'id'>> }>(
      '/api/ai/quiz',
      {
        count: params.count,
        difficulty: params.difficulty,
        noteContext: params.noteContext,
        sources: flattenSelectedSources(params.sources),
      },
      15_000,
      undefined,
      0
    );
    if (!Array.isArray(res?.questions) || res.questions.length === 0) return localQuiz();
    return res;
  } catch {
    return localQuiz();
  }
}

export async function callGradeAnswer(params: {
  question: string;
  expectedAnswer: string;
  userAnswer: string;
}): Promise<{ isCorrect: boolean; feedback: string }> {
  if (!canTryCloudAi()) return localGradeAnswer(params.expectedAnswer, params.userAnswer);
  try {
    return await postJson('/api/ai/grade-answer', params, 10_000, undefined, 0);
  } catch {
    return localGradeAnswer(params.expectedAnswer, params.userAnswer);
  }
}

export async function callGenerateMindMap(params: {
  focusTopic?: string;
  noteContext?: string;
  sources: Source[];
}): Promise<{ title: string; root: MindMapNode }> {
  const localMap = () => {
    const mm = getZinkCoreV2().mindmap(flattenSelectedSources(params.sources), params.noteContext || '', params.focusTopic || '');
    return mm as { title: string; root: MindMapNode };
  };
  if (!canTryCloudAi()) return localMap();
  try {
    const res = await postJson<{ title: string; root: MindMapNode }>(
      '/api/ai/mindmap',
      {
        focusTopic: params.focusTopic,
        noteContext: params.noteContext,
        sources: flattenSelectedSources(params.sources),
      },
      15_000,
      undefined,
      0
    );
    if (!res?.root?.label) return localMap();
    return res;
  } catch {
    return localMap();
  }
}

export async function callGenerateAudioOverview(params: {
  length: 'short' | 'medium' | 'deep';
  audioStyle?: 'deep_dive' | 'brief' | 'critique' | 'debate';
  synthesizeAudio: boolean;
  noteContext?: string;
  sources: Source[];
}): Promise<{
  title: string;
  turns: AudioTurn[];
  scriptMarkdown: string;
  wavBase64?: string;
  audioEngine: 'gemini-tts' | 'browser-speech';
  audioNotice?: string;
}> {
  const localAudio = () => {
    const brain = getZinkCoreV2();
    const flat = flattenSelectedSources(params.sources);
    const rawCombined = [params.noteContext || '', ...flat.map((s) => s.text)]
      .filter((s) => s && s.trim())
      .join('\n\n');
    const cleanCorpus = stripMarkdownForProse(rawCombined);
    const maxTurns = params.length === 'short' ? 4 : params.length === 'deep' ? 8 : 6;
    const style = params.audioStyle || 'deep_dive';

    const firstHeading = rawCombined.match(/^\s*#{1,3}\s+([^\n]+)/m)?.[1]?.trim();
    const summary = brain.summarize(cleanCorpus, Math.max(4, maxTurns));
    const sentences = summary.keySentences
      .map((s) => s.text.replace(/\s+/g, ' ').trim())
      .filter((s) => s.length >= 24 && !s.includes('|') && !/\[FORMAT:/i.test(s))
      .map((s) => (/[.!?]$/.test(s) ? s : `${s}.`));

    const cleanSourceName = flat[0]?.sourceTitle?.replace(/\.(pdf|docx?|pptx?|txt|md)$/i, '').trim();
    const topicRaw =
      (firstHeading && firstHeading.length >= 3 && firstHeading.length <= 60 ? firstHeading : '') ||
      cleanSourceName ||
      summary.keyTerms.slice(0, 2).join(' and ') ||
      'your notes';
    const topic = topicRaw.replace(/^#+\s*/, '').replace(/[*_`]/g, '').trim();

    if (sentences.length === 0) {
      const emptyTurns: AudioTurn[] = [
        { speaker: 'Alex', text: `There is not enough prose in ${topic} yet for a spoken walkthrough.` },
        { speaker: 'Sam', text: 'Add a few full sentences to your open note or attach a text-based PDF, then generate again.' },
      ];
      return {
        title: `Audio Overview: ${topic}`,
        turns: emptyTurns,
        scriptMarkdown: emptyTurns.map((t) => `**${t.speaker}:** ${t.text}`).join('\n\n'),
        audioEngine: 'browser-speech' as const,
        audioNotice: 'Add prose paragraphs (tables and formatting tags are skipped for spoken scripts).',
      };
    }

    const openers: Record<typeof style, string> = {
      deep_dive: `Welcome back. Today we are unpacking ${topic}, focusing on the core ideas directly from your notes and sources.`,
      brief: `Here is your quick briefing on ${topic}. Let us jump straight to what matters most.`,
      critique: `Today we are stress-testing ${topic} and checking what is well-supported versus what still needs evidence.`,
      debate: `Welcome to a quick debate on ${topic}. We will look at the main claims and weigh the trade-offs.`,
    };
    const leadIns: Record<typeof style, string[]> = {
      deep_dive: ['Starting with the main idea:', 'Building on that,', 'Another point worth flagging is:', 'And to round out the picture,', 'One more detail that stands out:', 'Tying this back together,'],
      brief: ['Point one:', 'Next up:', 'Also key:', 'Finally to note:', 'Adding one more highlight:', 'In short,'],
      critique: ['The core claim here is:', 'Worth questioning though —', 'A second assumption to check:', 'On the other hand,', 'What still feels thin is:', 'Before relying on this,'],
      debate: ['One side of the argument is:', 'Push back on that with this point:', 'Still, supporters point out:', 'Counterpoint to keep in mind:', 'Looking closer at the evidence:', 'Putting both views side by side,'],
    };
    const closers: Record<typeof style, string> = {
      deep_dive: `That wraps our walkthrough of ${topic}. Use your notes or flashcards to lock in the details.`,
      brief: `That is the bottom line on ${topic}.`,
      critique: `Keep those open questions in mind when you review ${topic} against primary sources.`,
      debate: `Both angles on ${topic} matter depending on your goal—revisit the cited notes to decide where you land.`,
    };

    const bodyLimit = Math.max(1, maxTurns - 2);
    const chosen = sentences.slice(0, bodyLimit);
    const turns: AudioTurn[] = [
      { speaker: 'Alex', text: openers[style] },
      ...chosen.map((line, i): AudioTurn => ({
        speaker: i % 2 === 0 ? 'Sam' : 'Alex',
        text: `${leadIns[style][i % leadIns[style].length]} ${line}`,
      })),
      { speaker: chosen.length % 2 === 0 ? 'Sam' : 'Alex', text: closers[style] },
    ];
    const scriptMarkdown = turns.map((t) => `**${t.speaker}:** ${t.text}`).join('\n\n');
    return {
      title: `Audio Overview: ${topic}`,
      turns,
      scriptMarkdown,
      audioEngine: 'browser-speech' as const,
      audioNotice: 'Script assembled locally from your notes & sources (played via browser speech).',
    };
  };
  if (isBrowserLlmReady()) {
    try {
      const flat = flattenSelectedSources(params.sources);
      const rawCombined = [params.noteContext || '', ...flat.map((s) => s.text)].filter(Boolean).join('\n\n');
      const cleanCorpus = stripMarkdownForProse(rawCombined).slice(0, 4200);
      if (cleanCorpus.length >= 40) {
        const turnCount = params.length === 'short' ? 6 : params.length === 'deep' ? 12 : 8;
        const styleDesc =
          params.audioStyle === 'debate'
            ? 'Hosts Alex and Sam politely debate opposing angles and trade-offs.'
            : params.audioStyle === 'critique'
            ? 'Sam plays constructive skeptic, questioning assumptions while Alex defends with evidence.'
            : params.audioStyle === 'brief'
            ? 'Fast, punchy executive briefing with crisp takeaways.'
            : 'Warm, curious deep-dive conversation like a great study podcast.';
        const rawScript = await generateWithBrowserLlm({
          systemPrompt:
            `Write a natural spoken podcast script between two hosts, Alex and Sam. ${styleDesc} Output ONLY dialogue lines in the exact format:\nAlex: ...\nSam: ...\nRules: conversational natural English, NO markdown tables, NO pipes, NO headings, NO bullet points, NO [FORMAT:] tags, grounded strictly in the provided notes.`,
          userPrompt: `Write about ${turnCount} short natural spoken turns covering the key ideas below:\n\n${cleanCorpus}`,
          maxTokens: 900,
          temperature: 0.65,
        });
        const turns: AudioTurn[] = rawScript
          .split(/\r?\n/)
          .map((line) => line.replace(/^\*\*|\*\*$/g, '').trim())
          .map((line) => {
            const m = line.match(/^\*{0,2}(Alex|Sam)\*{0,2}:\s*(.+)$/i);
            if (!m) return null;
            const speaker = m[1].toLowerCase() === 'sam' ? 'Sam' : 'Alex';
            const text = m[2].replace(/[*_`[\]|]/g, '').replace(/\s+/g, ' ').trim();
            return text.length >= 6 ? { speaker, text } : null;
          })
          .filter((t): t is AudioTurn => Boolean(t));
        if (turns.length >= 3) {
          const heading = rawCombined.match(/^\s*#{1,3}\s+([^\n]+)/m)?.[1]?.trim();
          const title = `Audio Overview: ${(heading || flat[0]?.sourceTitle?.replace(/\.(pdf|docx?|pptx?|txt|md)$/i, '') || 'Your Notes').slice(0, 56)}`;
          return {
            title,
            turns,
            scriptMarkdown: turns.map((t) => `**${t.speaker}:** ${t.text}`).join('\n\n'),
            audioEngine: 'browser-speech' as const,
            audioNotice: 'Script generated by your free in-browser WebGPU LLM (played via browser speech).',
          };
        }
      }
    } catch {
      // fall through cleanly to cloud or localAudio
    }
  }
  if (!canTryCloudAi()) return localAudio();
  try {
    const res = await postJson<{
      title: string;
      turns: AudioTurn[];
      scriptMarkdown: string;
      wavBase64?: string;
      audioEngine: 'gemini-tts' | 'browser-speech';
      audioNotice?: string;
    }>(
      '/api/ai/audio-overview',
      {
        length: params.length,
        audioStyle: params.audioStyle || 'deep_dive',
        synthesizeAudio: params.synthesizeAudio,
        noteContext: params.noteContext,
        sources: flattenSelectedSources(params.sources),
      },
      18_000,
      undefined,
      0
    );
    if (!Array.isArray(res?.turns) || res.turns.length === 0) return localAudio();
    return res;
  } catch {
    return localAudio();
  }
}

export async function callTranscribeMedia(params: {
  base64Data: string;
  mimeType: string;
  fileName: string;
}): Promise<{ transcript: string }> {
  return postJson('/api/ai/transcribe', params);
}

export type DocReadMode = 'full_ocr' | 'tables' | 'formulas' | 'diagram' | 'summary' | 'qa' | 'custom';

export async function callReadDocument(params: {
  imageDataUrl?: string;
  extractedText?: string;
  mode: DocReadMode;
  question?: string;
  pageLabel?: string;
}): Promise<{
  markdown: string;
  extractedText: string;
  keyPoints: string[];
  equations: string[];
}> {
  try {
    return await postJson('/api/ai/read-document', params);
  } catch (err) {
    const text = (params.extractedText || '').trim();
    if (!text) {
      throw err instanceof Error
        ? err
        : new Error('Image OCR requires the ZiinK Express server. On static hosting, try a text-based PDF page.');
    }
    const brain = getZinkCoreV2();
    const lec = brain.structureLecture(text);
    const sum = brain.summarize(text, 5, params.question);
    const keyPoints = sum.keySentences.map((s) => s.text.trim()).filter(Boolean);
    const equations = lec.equations || [];
    let markdown = '';
    if (params.mode === 'qa' && params.question) {
      const qa = brain.ask({
        question: params.question,
        sources: [{ sourceId: 'doc_page', sourceTitle: params.pageLabel || 'Document Page', location: 'Current Page', text }],
        allowCloudEscalation: false,
        allowWebSearch: false,
      });
      markdown = `${qa.answer}\n\n> *Answered locally via ZiinK Core v2.*`;
    } else if (params.mode === 'formulas') {
      markdown = equations.length
        ? `## Detected Formulas\n\n${equations.map((eq) => `- \`${eq}\``).join('\n')}`
        : 'No explicit formulas detected in extracted page text (backend vision OCR unavailable).';
    } else {
      markdown = `## ${params.pageLabel || 'Document Page'} (Local Read)\n\n${keyPoints.map((p) => `- ${p}`).join('\n') || text.slice(0, 600)}\n\n> *Extracted locally from PDF text via ZiinK Core v2.*`;
    }
    return {
      markdown,
      extractedText: text,
      keyPoints,
      equations,
    };
  }
}

export async function callAiAutocomplete(params: {
  prefix: string;
  noteContext?: string;
  surface?: 'notes' | 'canvas';
  mode?: 'instant' | 'cloud';
  noteId?: string;
  blockId?: string;
  cursorOffset?: number;
  signal?: AbortSignal;
}): Promise<{
  completion: string;
  engine?: string;
  latencyMs?: number;
  winnerSource?: 'workspace' | 'ngram' | 'neural' | 'fallback' | 'blocked';
  echoFilteredCount?: number;
  repeatBlockedCount?: number;
  distinct2?: number;
  distinct3?: number;
  noteEchoRate?: number;
  escalatedTier?: 'local' | 'stronger';
  routedToAsk?: boolean;
  reasonCode?: string;
}> {
  const cleanPrefix = String(params.prefix || '').trim();
  if (!cleanPrefix) return { completion: '', engine: 'zink-core-ai-local', latencyMs: 0, winnerSource: 'blocked' };

  if (params.mode !== 'cloud') {
    const res = defaultZinkCoreAi.continueText({
      text: cleanPrefix,
      noteContext: params.noteContext || '',
      noteId: params.noteId,
      blockId: params.blockId,
      cursorOffset: params.cursorOffset,
    });
    return {
      completion: res.routedToAsk ? '' : res.completion,
      engine: res.engine,
      latencyMs: res.latencyMs,
      winnerSource: res.winnerSource,
      echoFilteredCount: res.echoFilteredCount,
      repeatBlockedCount: res.repeatBlockedCount,
      distinct2: res.distinct2,
      distinct3: res.distinct3,
      noteEchoRate: res.noteEchoRate,
      escalatedTier: res.escalatedTier,
      routedToAsk: res.routedToAsk,
      reasonCode: res.reasonCode,
    };
  }

  try {
    return await postJson('/api/ai/autocomplete', params, 4_500, params.signal, 0);
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' || String(err).includes('ZK-AI-STALE-ABORTED')) throw err;
    const res = defaultZinkCoreAi.continueText({
      text: cleanPrefix,
      noteContext: params.noteContext || '',
      noteId: params.noteId,
      blockId: params.blockId,
      cursorOffset: params.cursorOffset,
    });
    return {
      completion: res.routedToAsk ? '' : res.completion,
      engine: res.engine,
      latencyMs: res.latencyMs,
      winnerSource: res.winnerSource,
      echoFilteredCount: res.echoFilteredCount,
      repeatBlockedCount: res.repeatBlockedCount,
      distinct2: res.distinct2,
      distinct3: res.distinct3,
      noteEchoRate: res.noteEchoRate,
      escalatedTier: 'local',
      routedToAsk: res.routedToAsk,
      reasonCode: res.reasonCode,
    };
  }
}

export interface ZinkCoreSynthesisResult {
  engine: string;
  overview: string;
  confidence: 'high' | 'medium' | 'low';
  clusters: Array<{ topic: string; synthesis: string; refs: string[] }>;
  agreements: string[];
  contradictions: Array<{ issue: string; sources: string[]; severity: 'high' | 'medium' | 'low' }>;
  gaps: string[];
  followUpQueries: string[];
}

export async function callZinkCoreSynthesize(params: {
  query: string;
  expandedTerms: string[];
  passages: Array<{ sourceId?: string; title: string; location?: string; kind: string; snippet: string }>;
}): Promise<ZinkCoreSynthesisResult> {
  try {
    return await postJson('/api/ai/zink-core/synthesize', params);
  } catch {
    const report = getZinkCoreV2().auditContradictions(
      params.query,
      params.passages.map((p, idx) => ({
        sourceId: p.sourceId || `p_${idx}`,
        sourceTitle: p.title,
        location: p.location || p.kind,
        text: p.snippet,
        kind: p.kind,
      }))
    );
    return { engine: 'zink-core-v2-local', ...report };
  }
}

export interface LectureStructureResult {
  engine: string;
  title: string;
  summary: string;
  sections: Array<{ heading: string; bullets: string[] }>;
  actionItems: string[];
  equations: string[];
  conceptNodes: string[];
}

export async function callZinkCoreLectureStructure(params: {
  transcript: string;
  pageTitle?: string;
}): Promise<LectureStructureResult> {
  try {
    return await postJson('/api/ai/zink-core/lecture-structure', params);
  } catch {
    const s = getZinkCoreV2().structureLecture(params.transcript);
    const sum = getZinkCoreV2().summarize(params.transcript, 2).summary;
    return {
      engine: 'zink-core-v2-local',
      title: params.pageTitle || s.title,
      summary: sum,
      sections: s.sections,
      actionItems: s.actionItems,
      equations: s.equations,
      conceptNodes: s.keyTerms,
    };
  }
}

export async function callZinkCoreAsk(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  sources: Source[];
  noteContext?: string;
  canvasContext?: string;
  allowWebSearch?: boolean;
  responseMode?: string;
  signal?: AbortSignal;
}): Promise<{
  engine: string;
  reply: string;
  confidence: 'high' | 'medium' | 'low';
  reasoningSummary: string;
  contradictionsNoted: string[];
  citations: CitationRef[];
  webCitations: WebCitationRef[];
  usedWebSearch: boolean;
}> {
  try {
    return await postJson(
      '/api/ai/zink-core/ask',
      {
        message: params.message,
        history: params.history,
        sources: flattenSelectedSources(params.sources).map((s) => ({ ...s, text: sanitizeForFence(s.text) })),
        noteContext: params.noteContext,
        canvasContext: params.canvasContext,
        allowWebSearch: Boolean(params.allowWebSearch),
        responseMode: params.responseMode,
      },
      18_000,
      params.signal
    );
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' || String(err).includes('ZK-AI-STALE-ABORTED')) throw err;
    const flat = flattenSelectedSources(params.sources);
    const brain = getZinkCoreV2();
    const res = brain.ask({
      question: stripStylePrefix(params.message),
      sources: flat,
      noteContext: [params.noteContext, params.canvasContext].filter(Boolean).join('\n'),
      allowCloudEscalation: false,
      allowWebSearch: false,
    });
    const contra = flat.length >= 2 ? brain.auditContradictions(stripStylePrefix(params.message), flat).contradictions.map((c) => c.issue) : [];
    return {
      engine: 'zink-core-v2-local',
      reply: res.answer,
      confidence: res.confidence >= 0.72 ? 'high' : res.confidence >= 0.45 ? 'medium' : 'low',
      reasoningSummary: res.routingReason,
      contradictionsNoted: contra,
      citations: res.citations as CitationRef[],
      webCitations: [],
      usedWebSearch: false,
    };
  }
}

export async function callZinkCoreFastChat(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  sources: Source[];
  noteContext?: string;
  canvasContext?: string;
  allowWebSearch?: boolean;
  signal?: AbortSignal;
  userMemory?: {
    domainFocus?: string;
    stylePreference?: string;
    ocrCorrections?: Array<{ recognizedText: string; correctedText: string }>;
  };
}): Promise<{
  engine: string;
  reply: string;
  confidence: 'high' | 'medium' | 'low';
  citations: CitationRef[];
  webCitations: WebCitationRef[];
  followUps: string[];
  usedWebSearch: boolean;
  cached: boolean;
  latencyMs: number;
}> {
  try {
    return await postJson(
      '/api/ai/zink-core/fast-chat',
      {
        message: params.message,
        history: params.history,
        sources: flattenSelectedSources(params.sources).map((s) => ({ ...s, text: sanitizeForFence(s.text) })),
        noteContext: params.noteContext,
        canvasContext: params.canvasContext,
        allowWebSearch: Boolean(params.allowWebSearch),
        userMemory: params.userMemory,
      },
      18_000,
      params.signal
    );
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' || String(err).includes('ZK-AI-STALE-ABORTED')) throw err;
    const brain = getZinkCoreV2();
    const res = brain.ask({
      question: stripStylePrefix(params.message),
      sources: flattenSelectedSources(params.sources),
      noteContext: [params.noteContext, params.canvasContext].filter(Boolean).join('\n'),
      allowCloudEscalation: false,
      allowWebSearch: false,
      handwritingCorrections: params.userMemory?.ocrCorrections,
    });
    return {
      engine: 'zink-core-v2-local',
      reply: res.answer,
      confidence: res.confidence >= 0.72 ? 'high' : res.confidence >= 0.45 ? 'medium' : 'low',
      citations: res.citations as CitationRef[],
      webCitations: [],
      followUps: res.followUps,
      usedWebSearch: false,
      cached: res.cacheHit,
      latencyMs: res.latencyMs,
    };
  }
}

export async function callZinkCoreV2Ask(params: {
  question: string;
  sources: Source[];
  noteContext?: string;
  allowCloudEscalation?: boolean;
  allowWebSearch?: boolean;
  strictSourcesOnly?: boolean;
  responseMode?: string;
  scope?: TenantAclScope;
  signal?: AbortSignal;
}): Promise<{
  answer: string;
  engine: 'local_sovereign' | 'escalated_web' | 'escalated_cloud';
  routingReason: string;
  confidence: number;
  intent: { label: string; confidence: number };
  domain: { label: string; confidence: number };
  difficulty: { label: string; confidence: number };
  citations: CitationRef[];
  webCitations: WebCitationRef[];
  followUps: string[];
  latencyMs: number;
  cacheHit: boolean;
}> {
  const flat = flattenSelectedSources(params.sources);
  const cleanQ = stripStylePrefix(params.question);
  const scope = params.scope || DEFAULT_SOLO_SCOPE;
  const docVersions = flat.map((s) => `${s.sourceId}@${hashCachePart(s.text)}`);
  const noteSig = hashCachePart(params.noteContext || '');
  const extra = `${noteSig}|${Boolean(params.strictSourcesOnly)}|${Boolean(params.allowWebSearch)}|${Boolean(params.allowCloudEscalation)}|${params.responseMode || ''}`;
  const key = scopedAskCache.makeKey(scope, cleanQ, docVersions, extra);
  const hit = scopedAskCache.get(key);
  if (hit) {
    return { ...(hit as Awaited<ReturnType<typeof callZinkCoreV2Ask>>), cacheHit: true, latencyMs: 0 };
  }
  let resp: Awaited<ReturnType<typeof callZinkCoreV2Ask>>;
  try {
    resp = await postJson<Awaited<ReturnType<typeof callZinkCoreV2Ask>>>(
      '/api/v1/zink-core/ask',
      {
        question: cleanQ,
        sources: flat.map((s) => ({ ...s, text: sanitizeForFence(s.text) })),
        noteContext: params.noteContext,
        strictSourcesOnly: Boolean(params.strictSourcesOnly),
        allowCloudEscalation: Boolean(params.allowCloudEscalation),
        allowWebSearch: Boolean(params.allowWebSearch),
        responseMode: params.responseMode,
      },
      12_000,
      params.signal
    );
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' || String(err).includes('ZK-AI-STALE-ABORTED')) throw err;
    const local = getZinkCoreV2().ask({
      question: cleanQ,
      sources: flat,
      noteContext: params.noteContext,
      strictSourcesOnly: Boolean(params.strictSourcesOnly),
      allowCloudEscalation: false,
      allowWebSearch: false,
    });
    resp = {
      answer: local.answer,
      engine: 'local_sovereign',
      routingReason: `${local.routingReason} (Local browser fallback [ZK-AI-OFFLINE-FALLBACK] — server/cloud unavailable.)`,
      confidence: local.confidence,
      intent: local.intent,
      domain: local.domain,
      difficulty: local.difficulty,
      citations: local.citations as CitationRef[],
      webCitations: [],
      followUps: local.followUps,
      latencyMs: local.latencyMs,
      cacheHit: local.cacheHit,
    };
  }
  scopedAskCache.set(key, scope, docVersions, resp);
  return resp;
}

