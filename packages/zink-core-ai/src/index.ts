/**
 * @zink/core-ai — Main Entry Point
 * ---------------------------------
 * Unified API for anti-repetition Continue, Grounded Ask, ACL Retrieval,
 * Resilience Gateway, Race Cancellation, Tuning/Policy Replay, and Evals.
 */

export * from './schemas/index.ts';
export * from './router/index.ts';
export * from './context/index.ts';
export * from './gateway/index.ts';
export * from './client/index.ts';
export * from './predict/index.ts';
export * from './tuning/index.ts';
export * from './verify/index.ts';

import {
  DEFAULT_SOLO_SCOPE,
  fnv64Hex,
  type ContinueResult,
  type GroundedAskResult,
  type SourceDocumentInput,
  type TenantAclScope,
  type TraceRecord,
} from './schemas/index.ts';
import {
  classifyIntent,
  guardContinuationOutput,
  isHeavyAiFeatureLocked,
} from './router/index.ts';
import {
  buildVerifiedCitations,
  chunkDocumentsWithOffsets,
  detectVersionConflicts,
  filterChunksByAcl,
  retrieveAndPackChunks,
} from './context/index.ts';
import {
  CircuitBreaker,
  RedactedTelemetryBuffer,
  ScopedLruCache,
} from './gateway/index.ts';
import { predictNextClause } from './predict/index.ts';
import { DEFAULT_INCUMBENT_POLICY } from './tuning/index.ts';
import { enforceHallucinationGates } from './verify/index.ts';

export class ZinkCoreAiEngine {
  readonly cache = new ScopedLruCache<GroundedAskResult>(120, 5 * 60_000);
  readonly circuitBreaker = new CircuitBreaker(3, 15_000);
  readonly telemetry = new RedactedTelemetryBuffer(80);
  private traces: TraceRecord[] = [];
  private traceSeq = 1;
  public activePolicy = DEFAULT_INCUMBENT_POLICY;

  getTraces(limit = 30): TraceRecord[] {
    return this.traces.slice(0, limit);
  }

  clearTraces(): void {
    this.traces = [];
  }

  private pushTrace(rec: Omit<TraceRecord, 'traceId' | 'at' | 'tenantHash'>, scope: TenantAclScope): void {
    this.traces.unshift({
      ...rec,
      traceId: `tr_${this.traceSeq++}`,
      at: new Date().toISOString(),
      tenantHash: fnv64Hex(`${scope.tenantId}:${scope.orgId || 'solo'}`).slice(0, 8),
    });
    if (this.traces.length > 80) this.traces.pop();
  }

  /**
   * Hardened Continue:
   *  - Classifies BEFORE generation (hard-blocks interrogatives -> ZK-AI-QUESTION-ROUTE)
   *  - Drops stale responses via requestVersion
   *  - Uses predictNextClause with heading/ask/citation hygiene, 4->3->2 backoff,
   *    no-repeat 3/4-gram blocking, repetition penalty (1.05–1.20), and diversity floor
   *  - Records redacted telemetry (winnerSource, echoFilteredCount, repeatBlockedCount, latencyMs)
   */
  continueText(opts: {
    text: string;
    noteContext?: string;
    requestVersion?: number;
    latestVersion?: number;
    noteId?: string;
    blockId?: string;
    cursorOffset?: number;
    scope?: TenantAclScope;
  }): ContinueResult {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const requestVersion = opts.requestVersion ?? 1;
    const scope = opts.scope || DEFAULT_SOLO_SCOPE;
    if (typeof opts.latestVersion === 'number' && requestVersion < opts.latestVersion) {
      return {
        completion: '',
        intent: 'definition_prose',
        routedToAsk: false,
        engine: 'zink-core-ai-blocked',
        code: 'ZK-AI-STALE-ABORTED',
        reasonCode: 'ZK-AI-STALE-ABORTED',
        notice: 'Dropped stale continuation response.',
        latencyMs: 0,
        requestVersion,
        staleDropped: true,
        abstained: true,
        noteId: opts.noteId,
        blockId: opts.blockId,
        cursorOffset: opts.cursorOffset,
        winnerSource: 'blocked',
        echoFilteredCount: 0,
        repeatBlockedCount: 0,
        distinct2: 0,
        distinct3: 0,
      };
    }

    const decision = classifyIntent(opts.text, 'continue');
    if (decision.shouldRouteToAsk || decision.intent === 'question_qa') {
      const latencyMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(2));
      this.pushTrace(
        {
          mode: 'continue',
          intent: decision.intent,
          winnerSource: 'blocked',
          abstained: true,
          reasonCode: 'ZK-AI-QUESTION-ROUTE',
          echoFilteredCount: 0,
          repeatBlockedCount: 0,
          distinct2: 0,
          distinct3: 0,
          latencyMs,
          inputPreview: opts.text.slice(0, 64),
          outputPreview: '[ROUTED_TO_ASK]',
        },
        scope
      );
      return {
        completion: '',
        intent: decision.intent,
        routedToAsk: true,
        engine: 'zink-core-ai-blocked',
        code: 'ZK-AI-QUESTION-ROUTE',
        reasonCode: 'ZK-AI-QUESTION-ROUTE',
        notice: 'Question detected — routed to /ask synthesis instead of Continue.',
        latencyMs,
        requestVersion,
        staleDropped: false,
        abstained: true,
        noteId: opts.noteId,
        blockId: opts.blockId,
        cursorOffset: opts.cursorOffset,
        winnerSource: 'blocked',
        echoFilteredCount: 0,
        repeatBlockedCount: 0,
        distinct2: 0,
        distinct3: 0,
      };
    }

    const lastIdx = opts.text.lastIndexOf('\n');
    const activeLine = (lastIdx >= 0 ? opts.text.slice(lastIdx + 1) : opts.text).trim();
    const pred = predictNextClause({
      activeLine,
      intent: decision.intent,
      noteContext: opts.noteContext,
      repetitionPenalty: this.activePolicy.repetitionPenalty,
      minDistinct2: this.activePolicy.minDistinct2,
      minDistinct3: this.activePolicy.minDistinct3,
    });
    const completion = guardContinuationOutput(decision.intent, pred.completion);
    const latencyMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(2));

    this.pushTrace(
      {
        mode: 'continue',
        intent: decision.intent,
        winnerSource: pred.telemetry.winnerSource,
        abstained: !completion,
        echoFilteredCount: pred.telemetry.echoFilteredCount,
        repeatBlockedCount: pred.telemetry.repeatBlockedCount,
        distinct2: pred.telemetry.distinct2,
        distinct3: pred.telemetry.distinct3,
        latencyMs,
        inputPreview: activeLine.slice(0, 64),
        outputPreview: completion.slice(0, 80),
      },
      scope
    );

    return {
      completion,
      intent: decision.intent,
      routedToAsk: false,
      engine: 'zink-core-ai-local',
      latencyMs,
      requestVersion,
      staleDropped: false,
      abstained: !completion,
      groundednessScore: pred.telemetry.winnerSource === 'workspace' ? 0.9 : pred.telemetry.winnerSource === 'ngram' ? 0.8 : 0.65,
      noteId: opts.noteId,
      blockId: opts.blockId,
      cursorOffset: opts.cursorOffset,
      winnerSource: pred.telemetry.winnerSource,
      echoFilteredCount: pred.telemetry.echoFilteredCount,
      repeatBlockedCount: pred.telemetry.repeatBlockedCount,
      distinct2: pred.telemetry.distinct2,
      distinct3: pred.telemetry.distinct3,
      noteEchoRate: pred.telemetry.noteEchoRate,
      escalatedTier: pred.telemetry.escalatedTier,
    };
  }

  /**
   * Hardened Grounded Ask:
   *  1. Pre-retrieval ACL filtering
   *  2. Offset-preserving chunking + hybrid rerank + token-budgeted packing
   *  3. Prompt-injection detection & `<UNTRUSTED_SOURCE>` fencing
   *  4. Version conflict detection
   *  5. Tenant/ACL-keyed LRU cache
   *  6. Honest abstention with ZK-* codes when evidence is missing/conflicting
   */
  askGrounded(opts: {
    question: string;
    documents: SourceDocumentInput[];
    scope?: TenantAclScope;
    strictSourcesOnly?: boolean;
    individualProUnlocked?: boolean;
    orgHasProSeat?: boolean;
  }): GroundedAskResult {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const scope = opts.scope || DEFAULT_SOLO_SCOPE;
    const cleanQ = String(opts.question || '').trim();
    const decision = classifyIntent(cleanQ, 'ask');

    if (!cleanQ) {
      return {
        answer: 'Enter a question to search your selected sources.',
        engine: 'abstained',
        intent: decision.intent,
        citations: [],
        abstention: {
          abstained: true,
          reason: 'insufficient_evidence',
          code: 'ZK-AI-ABSTAIN-EMPTY',
          message: 'Question was empty.',
        },
        conflicts: [],
        injectionDetected: false,
        fencedSourceCount: 0,
        aclFilteredOutCount: 0,
        cacheHit: false,
        latencyMs: 0,
        errorCode: 'ZK-AI-ABSTAIN-EMPTY',
      };
    }

    const proCheck = isHeavyAiFeatureLocked({
      requiresHeavyAiPro: decision.requiresHeavyAiPro,
      individualProUnlocked: Boolean(opts.individualProUnlocked),
      orgHasProSeat: Boolean(opts.orgHasProSeat),
    });
    if (proCheck.locked) {
      return {
        answer: proCheck.message || 'Heavy AI feature is locked.',
        engine: 'abstained',
        intent: decision.intent,
        citations: [],
        abstention: {
          abstained: true,
          reason: 'pro_heavy_ai_locked',
          code: 'ZK-AI-PRO-LOCKED',
          message: proCheck.message,
        },
        conflicts: [],
        injectionDetected: false,
        fencedSourceCount: 0,
        aclFilteredOutCount: 0,
        cacheHit: false,
        latencyMs: 0,
        errorCode: 'ZK-AI-PRO-LOCKED',
      };
    }

    const docVersions = opts.documents.map((d) => `${d.docId}@${d.version}`);
    const cacheKey = this.cache.makeKey(scope, cleanQ, docVersions, String(Boolean(opts.strictSourcesOnly)));
    const cached = this.cache.get(cacheKey);
    if (cached) {
      this.telemetry.record({ operation: 'askGrounded', outcome: 'cache_hit', latencyMs: 0 }, scope);
      return { ...cached, cacheHit: true, latencyMs: 0 };
    }

    const chunks = chunkDocumentsWithOffsets(opts.documents);
    const { allowed, filteredOutCount } = filterChunksByAcl(chunks, scope);
    const conflicts = detectVersionConflicts(allowed);
    const { packed, injectionDetected } = retrieveAndPackChunks(cleanQ, allowed);

    const finalize = (res: GroundedAskResult): GroundedAskResult => {
      const elapsed = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(2));
      const finalRes = { ...res, latencyMs: elapsed };
      this.cache.set(cacheKey, scope, docVersions, finalRes);
      this.telemetry.record(
        { operation: 'askGrounded', outcome: finalRes.abstention.abstained ? 'fallback' : 'ok', latencyMs: elapsed, code: finalRes.errorCode },
        scope
      );
      this.pushTrace(
        {
          mode: 'ask',
          intent: decision.intent,
          winnerSource: finalRes.abstention.abstained ? 'blocked' : 'workspace',
          abstained: finalRes.abstention.abstained,
          reasonCode: finalRes.errorCode,
          echoFilteredCount: 0,
          repeatBlockedCount: 0,
          distinct2: 1,
          distinct3: 1,
          latencyMs: elapsed,
          inputPreview: cleanQ.slice(0, 64),
          outputPreview: finalRes.answer.slice(0, 80),
        },
        scope
      );
      return finalRes;
    };

    if (opts.documents.length === 0) {
      return finalize({
        answer: 'No sources are attached yet. Attach a note, PDF, or DOCX source, or disable Strict Sources Only to use general study mode.',
        engine: 'abstained',
        intent: decision.intent,
        citations: [],
        abstention: {
          abstained: true,
          reason: 'no_sources_attached',
          code: 'ZK-AI-ABSTAIN-NO-EVIDENCE',
          message: 'Zero documents provided.',
        },
        conflicts: [],
        injectionDetected: false,
        fencedSourceCount: 0,
        aclFilteredOutCount: 0,
        cacheHit: false,
        latencyMs: 0,
        errorCode: 'ZK-AI-ABSTAIN-NO-EVIDENCE',
      });
    }

    if (allowed.length === 0 && filteredOutCount > 0) {
      return finalize({
        answer: 'All attached documents were excluded by your current organization/team access permissions or revoked ACL tags.',
        engine: 'abstained',
        intent: decision.intent,
        citations: [],
        abstention: {
          abstained: true,
          reason: 'acl_filtered_out',
          code: 'ZK-AI-ACL-DENIED',
          message: `${filteredOutCount} chunk(s) filtered out before retrieval.`,
        },
        conflicts: [],
        injectionDetected: false,
        fencedSourceCount: 0,
        aclFilteredOutCount: filteredOutCount,
        cacheHit: false,
        latencyMs: 0,
        errorCode: 'ZK-AI-ACL-DENIED',
      });
    }

    if (packed.length === 0) {
      return finalize({
        answer: 'I could not find grounded evidence in your permitted sources to answer this safely. Try attaching the relevant page or rephrasing with exact terms.',
        engine: 'abstained',
        intent: decision.intent,
        citations: [],
        abstention: {
          abstained: true,
          reason: 'insufficient_evidence',
          code: 'ZK-AI-ABSTAIN-NO-EVIDENCE',
          message: 'No chunks passed relevance threshold.',
        },
        conflicts,
        injectionDetected,
        fencedSourceCount: 0,
        aclFilteredOutCount: filteredOutCount,
        cacheHit: false,
        latencyMs: 0,
        errorCode: 'ZK-AI-ABSTAIN-NO-EVIDENCE',
      });
    }

    const citations = buildVerifiedCitations(packed, cleanQ).map((c) => ({
      ...c,
      quoteHash: fnv64Hex(c.excerpt).slice(0, 10),
      groundingType: 'grounded' as const,
    }));
    const hasNumericConflict = conflicts.some((c) => c.numericMismatch);
    const lines: string[] = [];
    if (injectionDetected) {
      lines.push('> **Notice (`ZK-AI-INJECTION-FENCED`):** Embedded directive-like text in a source was treated strictly as untrusted quoted data and ignored.');
    }
    if (hasNumericConflict) {
      lines.push(`> **Conflict detected (\`ZK-AI-ABSTAIN-CONFLICT\`):** ${conflicts.map((c) => c.summary).join(' ')}`);
    }
    lines.push('Based on your permitted sources:');
    citations.slice(0, 3).forEach((c, idx) => {
      lines.push(`- ${c.excerpt} [${idx + 1}] (${c.title} · ${c.pageOrSection} · chars ${c.startOffset}–${c.endOffset})`);
    });

    const rawAnswer = lines.join('\n');
    const rawContext = opts.documents.map((d) => d.text).join('\n');
    const enforced = enforceHallucinationGates({
      query: cleanQ,
      intent: decision.intent,
      answer: rawAnswer,
      citations,
      chunkRegistry: allowed,
      rawContext,
      strictStrip: true,
    });

    const abstention = enforced.abstentionOverride
      ? enforced.abstentionOverride
      : hasNumericConflict
        ? {
            abstained: true,
            reason: 'conflicting_versions' as const,
            code: 'ZK-AI-ABSTAIN-CONFLICT' as const,
            message: 'Conflicting document versions detected; review citations before trusting a single value.',
          }
        : { abstained: false, reason: 'none' as const };

    return finalize({
      answer: enforced.sanitizedAnswer,
      engine: abstention.abstained && enforced.abstentionOverride ? 'abstained' : 'local_sovereign',
      intent: decision.intent,
      citations: enforced.validCitations,
      abstention,
      conflicts,
      injectionDetected,
      fencedSourceCount: packed.length,
      aclFilteredOutCount: filteredOutCount,
      cacheHit: false,
      latencyMs: 0,
      errorCode: abstention.code || (injectionDetected ? 'ZK-AI-INJECTION-FENCED' : undefined),
      hallucinationReport: enforced.report,
    });
  }
}

export const defaultZinkCoreAi = new ZinkCoreAiEngine();
