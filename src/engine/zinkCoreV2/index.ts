/**
 * ZiinK Core v2 — Module 7: Unified 7-Module Sovereign AI Brain & Router
 * ---------------------------------------------------------------------
 * Orchestrates:
 *   1. ConceptOntology (120+ multi-domain synonym clusters)
 *   2. Hybrid BM25 + 192-dim Cosine Vector RAG with MMR
 *   3. TextRank Summarizer, Extractive QA & Contradiction Auditor
 *   4. Dual-Ensemble Classifier (MNB + L2 Averaged Perceptron)
 *   5. Self-Training & Evaluation Studio (stratified CV, F1, confusion matrix)
 *   6. Safe Offline Generators (Math/Units, Flashcards, Quiz, MindMap, Lecture, Autocomplete)
 *   7. Confidence-Gated Router (Local Sovereign vs Optional Cloud Escalation)
 *
 * Runs 100% locally in Browser or Node.js — zero external API required.
 */

import {
  DEFAULT_HYPERPARAMS,
  HyperParams,
  PredictionResult,
  SerializedEnsembleSnapshot,
  TaskEvaluation,
  TaskName,
  TopTokenWeight,
  ZinkEnsembleClassifier,
} from './classifier.ts';
import { BUILTIN_TRAINING_CORPUS, DOMAIN_LABELS, INTENT_LABELS, TrainingSample } from './dataset.ts';
import {
  evaluateMathOrUnit,
  generateOfflineFlashcards,
  generateOfflineMindMap,
  generateOfflineQuiz,
  looksLikeMathQuery,
  predictAutocomplete,
  structureLectureTranscript,
} from './generators.ts';
import { ConceptOntology, SynonymCluster, tokenizeV2 } from './ontology.ts';
import {
  V2AbstentionAction,
  V2Citation,
  V2CitationSpan,
  V2ContradictionReport,
  V2SearchHit,
  V2SourceChunk,
  auditContradictions,
  extractiveQa,
  hybridRetrieve,
  textRankSummarize,
} from './retrieval.ts';
import { computeSnapshotChecksum, verifySnapshotChecksum } from './pipeline50k.ts';

export type RoutingEngine = 'local_sovereign' | 'escalated_web' | 'escalated_cloud';

export interface RouteDecision {
  engine: RoutingEngine;
  reason: string;
  shouldEscalate: boolean;
  intent: PredictionResult;
  domain: PredictionResult;
  difficulty: PredictionResult;
  retrievalConfidence: number;
}

export interface AskV2Response {
  answer: string;
  engine: RoutingEngine;
  routingReason: string;
  confidence: number;
  intent: PredictionResult;
  domain: PredictionResult;
  difficulty: PredictionResult;
  citations: V2Citation[];
  citationSpans?: V2CitationSpan[];
  webCitations: Array<{ url: string; title?: string }>;
  followUps: string[];
  latencyMs: number;
  cacheHit: boolean;
  missingEvidence: boolean;
  abstentionActions?: V2AbstentionAction[];
  provenanceBadge?: 'grounded_sources' | 'extractive_local' | 'abstained' | 'cloud_escalated' | 'web_grounded';
  shouldEscalate?: boolean;
}

export class ZinkCoreV2Brain {
  readonly ontology: ConceptOntology;
  readonly classifier: ZinkEnsembleClassifier;
  private cache = new Map<string, { at: number; value: AskV2Response }>();
  private cacheMax = 120;
  private stats = {
    totalRequests: 0,
    localHandled: 0,
    escalatedRecommended: 0,
    cacheHits: 0,
    avgLatencyMs: 0,
  };

  constructor(opts?: {
    clusters?: SynonymCluster[];
    samples?: TrainingSample[];
    hyperParams?: Partial<HyperParams>;
    deferTrain?: boolean;
  }) {
    this.ontology = new ConceptOntology(opts?.clusters);
    this.classifier = new ZinkEnsembleClassifier(
      opts?.samples || BUILTIN_TRAINING_CORPUS,
      opts?.hyperParams,
      { deferTrain: opts?.deferTrain }
    );
  }

  getInfo() {
    const evals = this.classifier.getEvaluations();
    return {
      name: 'ZiinK Core v2',
      version: '2.0.0',
      architecture: '7-Module Local Sovereign AI Ensemble (Ontology + Hybrid BM25/192-d Vector RAG + TextRank + MNB/Averaged Perceptron + Safe Math/Generators + Confidence-Gated Router)',
      requiresExternalApi: false,
      modules: [
        'Module 1: Multi-Domain Concept Ontology (120+ synonym clusters)',
        'Module 2: Hybrid BM25 + 192-dim Cosine Vector RAG with MMR',
        'Module 3: TextRank Summarizer, Extractive QA & Contradiction Auditor',
        'Module 4: Dual-Ensemble Classifier (MNB + L2 Averaged Perceptron)',
        'Module 5: Self-Training Studio (Stratified Holdout CV, F1, Confusion Matrix)',
        'Module 6: Safe Offline Generators (Math/Units, Flashcards, Quiz, MindMap, Lecture, Autocomplete)',
        'Module 7: Confidence-Gated Escalation Router',
      ],
      intentClasses: [...INTENT_LABELS],
      domainClasses: [...DOMAIN_LABELS],
      ontologyClusters: this.ontology.getClusters().length,
      trainingSamples: this.classifier.getSamples().length,
      trainedAt: this.classifier.getTrainedAt(),
      hyperParams: this.classifier.getHyperParams(),
      metrics: {
        intentAccuracy: evals.intent.accuracy,
        intentMacroF1: evals.intent.macroF1,
        domainAccuracy: evals.domain.accuracy,
        domainMacroF1: evals.domain.macroF1,
        difficultyAccuracy: evals.difficulty.accuracy,
        difficultyMacroF1: evals.difficulty.macroF1,
      },
      stats: { ...this.stats },
    };
  }

  /**
   * Decide whether ZiinK Core v2 can answer authoritatively locally
   * or should escalate to external web/cloud API (only when permitted).
   */
  decideRoute(
    query: string,
    retrievalConfidence: number,
    missingEvidence: boolean,
    opts: { allowCloudEscalation?: boolean; allowWebSearch?: boolean } = {}
  ): RouteDecision {
    const cls = this.classifier.classify(query);
    const threshold = this.classifier.getHyperParams().confidenceThreshold;
    const isWebIntent =
      cls.intent.label === 'web_search' ||
      /\b(latest|today|2025|2026|current news|live weather|search the web|online|stock price|breaking news)\b/i.test(query);

    if (isWebIntent && opts.allowWebSearch) {
      return {
        engine: 'escalated_web',
        reason: 'Real-time external web lookup requested and permitted.',
        shouldEscalate: true,
        ...cls,
        retrievalConfidence,
      };
    }
    if (isWebIntent && !opts.allowWebSearch) {
      return {
        engine: 'local_sovereign',
        reason: 'Query looks web-dependent, but Web Search is OFF — answered locally with disclaimer.',
        shouldEscalate: false,
        ...cls,
        retrievalConfidence,
      };
    }
    if ((missingEvidence || retrievalConfidence < threshold) && opts.allowCloudEscalation) {
      return {
        engine: 'escalated_cloud',
        reason: `Local confidence (${Math.round(retrievalConfidence * 100)}%) is below threshold (${Math.round(threshold * 100)}%) — escalating to cloud model.`,
        shouldEscalate: true,
        ...cls,
        retrievalConfidence,
      };
    }
    return {
      engine: 'local_sovereign',
      reason: `Handled 100% locally (${Math.round(retrievalConfidence * 100)}% grounded confidence).`,
      shouldEscalate: false,
      ...cls,
      retrievalConfidence,
    };
  }

  private recordLatency(ms: number) {
    const n = this.stats.totalRequests;
    this.stats.avgLatencyMs = Number(((this.stats.avgLatencyMs * (n - 1) + ms) / Math.max(1, n)).toFixed(2));
  }

  ask(params: {
    question: string;
    sources?: V2SourceChunk[];
    noteContext?: string;
    allowCloudEscalation?: boolean;
    allowWebSearch?: boolean;
    strictSourcesOnly?: boolean;
    handwritingCorrections?: Array<{ recognizedText: string; correctedText: string }>;
  }): AskV2Response {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.stats.totalRequests += 1;

    const rawQ = String(params.question || '').trim();
    const question = this.ontology.applyOcrCorrections(rawQ, params.handwritingCorrections);
    const sources = params.sources || [];
    const noteContext = params.noteContext || '';
    const strict = Boolean(params.strictSourcesOnly);
    const digestStr = (str: string): string => {
      let h1 = 0x811c9dc5 >>> 0;
      let h2 = 0x01000193 >>> 0;
      for (let i = 0; i < str.length; i++) {
        const ch = str.charCodeAt(i);
        h1 ^= ch;
        h1 = Math.imul(h1, 0x01000193) >>> 0;
        h2 ^= ch + (i & 0xff);
        h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
      }
      return `${str.length}:${h1.toString(36)}:${h2.toString(36)}`;
    };
    const sourcesDigest = digestStr(
      sources.map((s) => `${s.sourceId}|${s.location}|${s.text}`).join('\u0001')
    );
    const noteDigest = digestStr(noteContext);
    const corrDigest = digestStr(
      (params.handwritingCorrections || []).map((c) => `${c.recognizedText}->${c.correctedText}`).join('|')
    );
    const cacheKey = `${question.toLowerCase()}::${sourcesDigest}::${noteDigest}::${corrDigest}::${strict}::${Boolean(params.allowCloudEscalation)}::${Boolean(params.allowWebSearch)}`;

    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.at < 45_000) {
      this.stats.cacheHits += 1;
      return { ...cached.value, cacheHit: true, latencyMs: 0 };
    }

    const cls = this.classifier.classify(question);
    const finish = (resp: Omit<AskV2Response, 'latencyMs' | 'cacheHit'>): AskV2Response => {
      const elapsed = Number((((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)).toFixed(2));
      const full: AskV2Response = { ...resp, latencyMs: elapsed, cacheHit: false };
      this.recordLatency(elapsed);
      if (this.cache.size >= this.cacheMax) {
        const firstKey = this.cache.keys().next().value;
        if (firstKey) this.cache.delete(firstKey);
      }
      this.cache.set(cacheKey, { at: Date.now(), value: full });
      return full;
    };

    // Fast path 1: Deterministic math / unit conversion
    if (cls.intent.label === 'math_calc' || looksLikeMathQuery(question)) {
      const math = evaluateMathOrUnit(question);
      if (math.ok) {
        this.stats.localHandled += 1;
        return finish({
          answer: `**${math.formatted}**\n\n- Expression: \`${math.expression}\`\n${(math.steps || []).map((s) => `- ${s}`).join('\n')}`,
          engine: 'local_sovereign',
          routingReason: 'Solved deterministically by safe recursive-descent math/unit engine.',
          confidence: 0.99,
          ...cls,
          citations: [],
          webCitations: [],
          followUps: ['Explain the formula behind this calculation', 'Convert the result to another unit'],
          missingEvidence: false,
          provenanceBadge: 'extractive_local',
          shouldEscalate: false,
        });
      }
    }

    // Fast path 2: Contradiction / Gap Audit
    if (cls.intent.label === 'contradiction_check' && sources.length > 0) {
      const report = auditContradictions(question, sources, this.ontology);
      this.stats.localHandled += 1;
      const lines = [
        report.overview,
        '',
        ...(report.contradictions.length > 0
          ? ['**Potential Tensions / Discrepancies:**', ...report.contradictions.map((c) => `- [${c.severity.toUpperCase()}] ${c.issue} (${c.sources.join(' vs ')})`), '']
          : []),
        ...(report.agreements.length > 0
          ? ['**Agreements:**', ...report.agreements.map((a) => `- ${a}`), '']
          : []),
        ...(report.gaps.length > 0 ? ['**Gaps:**', ...report.gaps.map((g) => `- ${g}`)] : []),
      ];
      return finish({
        answer: lines.join('\n'),
        engine: 'local_sovereign',
        routingReason: 'Local Cross-Source Contradiction & Gap Auditor completed.',
        confidence: report.confidence === 'high' ? 0.86 : report.confidence === 'medium' ? 0.68 : 0.45,
        ...cls,
        citations: sources.slice(0, 6).map((s) => ({
          sourceId: s.sourceId,
          sourceTitle: s.sourceTitle,
          location: s.location,
          excerpt: s.text.slice(0, 180),
          kind: s.kind,
        })),
        webCitations: [],
        followUps: report.followUpQueries,
        missingEvidence: false,
        provenanceBadge: 'grounded_sources',
        shouldEscalate: false,
      });
    }

    // Fast path 3: Local TextRank Summarization
    if (cls.intent.label === 'summarize') {
      const corpus = [noteContext, ...sources.slice(0, 6).map((s) => s.text)].filter(Boolean).join('\n\n').trim();
      if (corpus.length > 40) {
        const tr = textRankSummarize(corpus, { maxSentences: 4, queryHint: question });
        this.stats.localHandled += 1;
        return finish({
          answer: `**Key Summary (${cls.domain.label.replace('_', ' ')}):**\n\n${tr.keySentences.map((s) => `- ${s.text}`).join('\n')}\n\n**Core Terms:** ${tr.keyTerms.join(' · ')}`,
          engine: 'local_sovereign',
          routingReason: 'Summarized locally with graph-based TextRank.',
          confidence: 0.82,
          ...cls,
          citations: sources.slice(0, 3).map((s) => ({
            sourceId: s.sourceId,
            sourceTitle: s.sourceTitle,
            location: s.location,
            excerpt: s.text.slice(0, 180),
            kind: s.kind,
          })),
          webCitations: [],
          followUps: ['Generate 5 flashcards from this summary', 'Create a practice quiz', 'Check sources for contradictions'],
          missingEvidence: false,
          provenanceBadge: sources.length > 0 ? 'grounded_sources' : 'extractive_local',
          shouldEscalate: false,
        });
      }
      if (sources.length === 0 && noteContext.trim().length <= 40) {
        this.stats.localHandled += 1;
        return finish({
          answer: 'Add a paragraph to your open note or select a source first, and I will summarize the key sentences locally with zero API calls.',
          engine: 'local_sovereign',
          routingReason: 'Summarization requested with no substantial note or source text yet.',
          confidence: 0.5,
          ...cls,
          citations: [],
          webCitations: [],
          followUps: ['Upload a PDF or note source', 'Paste text into your active note'],
          missingEvidence: true,
          provenanceBadge: 'extractive_local',
          shouldEscalate: false,
        });
      }
    }

    // Fast path 4: Local Flashcards preview
    if (cls.intent.label === 'flashcards' && (noteContext.trim().length > 30 || sources.length > 0)) {
      const deck = generateOfflineFlashcards(sources, noteContext, 5);
      if (deck.cards.length > 0) {
        this.stats.localHandled += 1;
        return finish({
          answer: `Generated **${deck.cards.length} local flashcards** (zero API calls):\n\n${deck.cards
            .map((c, i) => `**${i + 1}. ${c.front}**\n> ${c.back}`)
            .join('\n\n')}`,
          engine: 'local_sovereign',
          routingReason: 'Generated deterministically by local Flashcard engine.',
          confidence: 0.84,
          ...cls,
          citations: deck.cards.map((c) => c.citation).filter(Boolean) as V2Citation[],
          webCitations: [],
          followUps: ['Generate a practice quiz instead', 'Summarize the underlying notes'],
          missingEvidence: false,
          provenanceBadge: sources.length > 0 ? 'grounded_sources' : 'extractive_local',
          shouldEscalate: false,
        });
      }
    }

    // Fast path 5: Lecture Transcript Structuring
    if (cls.intent.label === 'lecture_structure' && (noteContext.trim().length > 60 || question.length > 100)) {
      const rawText = question.length > 120 ? question : noteContext;
      const structured = structureLectureTranscript(rawText);
      this.stats.localHandled += 1;
      return finish({
        answer: structured.markdown,
        engine: 'local_sovereign',
        routingReason: 'Structured locally into headings, equations, and action items.',
        confidence: 0.83,
        ...cls,
        citations: [],
        webCitations: [],
        followUps: ['Turn action items into a checklist', 'Create flashcards from the key terms'],
        missingEvidence: false,
        provenanceBadge: 'extractive_local',
        shouldEscalate: false,
      });
    }

    // Default: Grounded Extractive Hybrid RAG QA + Confidence-Gated Routing
    const qa = extractiveQa(
      question,
      sources,
      noteContext,
      this.ontology,
      this.classifier.getHyperParams().bm25Weight,
      { strictSourcesOnly: strict }
    );
    const route = this.decideRoute(question, qa.confidence, qa.missingEvidence, {
      allowCloudEscalation: strict ? false : params.allowCloudEscalation,
      allowWebSearch: strict ? false : params.allowWebSearch,
    });

    if (route.shouldEscalate) this.stats.escalatedRecommended += 1;
    else this.stats.localHandled += 1;

    return finish({
      answer: qa.answer,
      engine: route.engine,
      routingReason: strict
        ? 'Strict Sources Only mode enforced — external/general fallback disabled.'
        : route.reason,
      confidence: qa.confidence,
      intent: route.intent,
      domain: route.domain,
      difficulty: route.difficulty,
      citations: qa.citations,
      citationSpans: qa.citationSpans,
      webCitations: [],
      followUps: qa.followUps,
      missingEvidence: qa.missingEvidence,
      abstentionActions: qa.abstentionActions,
      provenanceBadge: qa.provenanceBadge,
      shouldEscalate: route.shouldEscalate,
    });
  }

  search(query: string, sources: V2SourceChunk[], topK = 10): V2SearchHit[] {
    return hybridRetrieve(query, sources, this.ontology, {
      topK,
      bm25Weight: this.classifier.getHyperParams().bm25Weight,
    });
  }

  summarize(text: string, maxSentences = 4, queryHint?: string) {
    return textRankSummarize(text, { maxSentences, queryHint });
  }

  auditContradictions(query: string, sources: V2SourceChunk[]): V2ContradictionReport {
    return auditContradictions(query, sources, this.ontology);
  }

  flashcards(sources: V2SourceChunk[], noteContext = '', count = 8) {
    return generateOfflineFlashcards(sources, noteContext, count);
  }

  quiz(sources: V2SourceChunk[], noteContext = '', count = 6) {
    return generateOfflineQuiz(sources, noteContext, count);
  }

  mindmap(sources: V2SourceChunk[], noteContext = '', focusTopic = '') {
    return generateOfflineMindMap(sources, noteContext, focusTopic);
  }

  math(expression: string) {
    return evaluateMathOrUnit(expression);
  }

  autocomplete(prefix: string, corpusText: string, maxSuggestions = 5) {
    return predictAutocomplete(prefix, corpusText, maxSuggestions);
  }

  structureLecture(transcript: string) {
    return structureLectureTranscript(transcript);
  }

  /**
   * Auto-harvest training examples from the user's open Books, Pages & Sources
   * and assign weak-supervision domain/difficulty labels so the model adapts
   * specifically to the user's curriculum.
   */
  harvestWorkspaceSamples(items: Array<{ title: string; text: string }>): number {
    const newSamples: TrainingSample[] = [];
    for (const item of items.slice(0, 60)) {
      const combined = `${item.title}. ${item.text}`.trim();
      if (combined.length < 30) continue;
      const { matchedDomains } = this.ontology.expandQuery(combined.slice(0, 500));
      const domain = matchedDomains[0];
      if (!domain) continue;
      const tokens = tokenizeV2(combined, false);
      if (tokens.length < 5) continue;
      newSamples.push({
        id: `ws_${domain}_${Date.now()}_${newSamples.length}`,
        task: 'domain',
        label: domain,
        text: combined.slice(0, 260),
        source: 'workspace',
      });
    }
    return this.classifier.addSamples(newSamples);
  }

  invalidateCache() {
    this.cache.clear();
  }

  exportState(): {
    snapshot: SerializedEnsembleSnapshot;
    checksum: string;
    clusters: SynonymCluster[];
    samples: TrainingSample[];
  } {
    const snapshot = this.classifier.exportSnapshot();
    return {
      snapshot,
      checksum: computeSnapshotChecksum(snapshot),
      clusters: this.ontology.getClusters(),
      samples: this.classifier.getSamples(),
    };
  }

  importState(payload: {
    snapshot?: SerializedEnsembleSnapshot;
    checksum?: string;
    clusters?: SynonymCluster[];
    samples?: TrainingSample[];
  }): boolean {
    if (payload.snapshot && payload.checksum && !verifySnapshotChecksum(payload.snapshot, payload.checksum)) {
      return false;
    }
    let ok = false;
    if (Array.isArray(payload.clusters) && payload.clusters.length > 0) {
      for (const c of payload.clusters) this.ontology.upsertCluster(c);
      ok = true;
    }
    if (Array.isArray(payload.samples) && payload.samples.length > 0) {
      this.classifier.addSamples(payload.samples);
      ok = true;
    }
    if (payload.snapshot) {
      ok = this.classifier.importSnapshot(payload.snapshot) || ok;
    }
    this.invalidateCache();
    return ok;
  }

  getTopTokens(task: TaskName): TopTokenWeight[] {
    return this.classifier.getTopTokens(task);
  }

  getEvaluations(): Record<TaskName, TaskEvaluation> {
    return this.classifier.getEvaluations();
  }
}

// Re-export key types & defaults
export {
  BUILTIN_TRAINING_CORPUS,
  DEFAULT_HYPERPARAMS,
  DOMAIN_LABELS,
  INTENT_LABELS,
};
export type {
  HyperParams,
  SerializedEnsembleSnapshot,
  SynonymCluster,
  TaskEvaluation,
  TaskName,
  TopTokenWeight,
  TrainingSample,
  V2AbstentionAction,
  V2Citation,
  V2CitationSpan,
  V2ContradictionReport,
  V2SearchHit,
  V2SourceChunk,
};
