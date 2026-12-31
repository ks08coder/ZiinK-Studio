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
import { tokenizeV2 } from '../engine/zinkCoreV2/ontology';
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

async function postJson<T>(
  url: string,
  body: unknown,
  timeoutMs = 60_000,
  signal?: AbortSignal,
  maxRetries = 0
): Promise<T> {
  return executeWithResilience<T>(
    async (innerSignal) => {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: innerSignal,
      });
      const contentType = res.headers.get('content-type') || '';
      const rawText = await res.text();
      if (!contentType.includes('application/json')) {
        throw new Error(`Expected JSON from ${url} (${res.status}), got ${contentType || 'non-JSON'}: ${rawText.slice(0, 120)}`);
      }
      const data = rawText ? JSON.parse(rawText) : {};
      if (!res.ok) {
        const msg = (data as { error?: string })?.error || `Request failed (${res.status})`;
        throw new Error(msg);
      }
      return data as T;
    },
// async function postJson<T>(
//   url: string,
//   body: unknown,
//   timeoutMs = 18_000,
//   signal?: AbortSignal,
//   maxRetries = 1
// ): Promise<T> {
//   return executeWithResilience<T>(
//     async (innerSignal) => {
//       const res = await fetch(url, {
//         method: 'POST',
//         headers: { 'Content-Type': 'application/json' },
//         body: JSON.stringify(body),
//         signal: innerSignal,
//       });
//       const data = await res.json().catch(() => ({}));
//       if (!res.ok) {
//         const msg = (data as { error?: string })?.error || `Request failed (${res.status})`;
//         throw new Error(msg);
//       }
//       return data as T;
//     },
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
  const res = await fetch('/api/health');
  return res.json();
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
      45_000,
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
      45_000,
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
  return postJson('/api/ai/generate', {
    kind: params.kind,
    noteContext: params.noteContext,
    sources: flattenSelectedSources(params.sources),
    customFocus: params.customFocus,
  });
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
  try {
    return await postJson('/api/ai/flashcards', {
      count: params.count,
      difficulty: params.difficulty,
      noteContext: params.noteContext,
      sources: flattenSelectedSources(params.sources),
    });
  // } catch {
  //   const deck = getZinkCoreV2().flashcards(flattenSelectedSources(params.sources), params.noteContext || '', params.count);
  } catch (err) {
    console.warn('[ZiinK AI] /api/ai/flashcards failed, using local fallback:', err);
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
  try {
    return await postJson('/api/ai/quiz', {
      count: params.count,
      difficulty: params.difficulty,
      noteContext: params.noteContext,
      sources: flattenSelectedSources(params.sources),
    });
  } catch {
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
  }
}

export async function callGradeAnswer(params: {
  question: string;
  expectedAnswer: string;
  userAnswer: string;
}): Promise<{ isCorrect: boolean; feedback: string }> {
  try {
    return await postJson('/api/ai/grade-answer', params);
  } catch {
    return localGradeAnswer(params.expectedAnswer, params.userAnswer);
  }
}

export async function callGenerateMindMap(params: {
  focusTopic?: string;
  noteContext?: string;
  sources: Source[];
}): Promise<{ title: string; root: MindMapNode }> {
  try {
    return await postJson('/api/ai/mindmap', {
      focusTopic: params.focusTopic,
      noteContext: params.noteContext,
      sources: flattenSelectedSources(params.sources),
    });
  } catch {
    const mm = getZinkCoreV2().mindmap(flattenSelectedSources(params.sources), params.noteContext || '', params.focusTopic || '');
    return mm as { title: string; root: MindMapNode };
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
  return postJson('/api/ai/audio-overview', {
    length: params.length,
    audioStyle: params.audioStyle || 'deep_dive',
    synthesizeAudio: params.synthesizeAudio,
    noteContext: params.noteContext,
    sources: flattenSelectedSources(params.sources),
  });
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
  return postJson('/api/ai/read-document', params);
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

  return postJson('/api/ai/autocomplete', params, 4_500, params.signal, 0);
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
      45_000,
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
      45_000,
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
      35_000,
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

