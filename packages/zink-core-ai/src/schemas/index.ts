/**
 * @zink/core-ai — Schemas, Error Codes, Tenant Scope & Citation Contracts
 * ----------------------------------------------------------------------
 * Zero secrets, zero raw stack traces in user-facing responses.
 */

export type ZkErrorCode =
  | 'ZK-AI-QUESTION-ROUTE'
  | 'ZK-AI-ABSTAIN-EMPTY'
  | 'ZK-AI-ABSTAIN-NO-EVIDENCE'
  | 'ZK-AI-ABSTAIN-CONFLICT'
  | 'ZK-AI-INJECTION-FENCED'
  | 'ZK-AI-ACL-DENIED'
  | 'ZK-AI-STALE-ABORTED'
  | 'ZK-AI-TIMEOUT'
  | 'ZK-AI-CIRCUIT-OPEN'
  | 'ZK-AI-SCHEMA-INVALID'
  | 'ZK-AI-PRO-LOCKED'
  | 'ZK-AI-OFFLINE-FALLBACK'
  | 'ZK-AI-PROVIDER-ERROR'
  | 'ZK-AI-CITATION-INVALID'
  | 'ZK-AI-ABSTAIN-NON-SUBSTANTIVE'
  | 'ZK-AI-UNIT-UNVERIFIED'
  | 'ZK-AI-UNSUPPORTED-CLAIM';

export type IntentKind =
  | 'question_qa'
  | 'definition_prose'
  | 'sql'
  | 'code'
  | 'math_derivation'
  | 'checklist'
  | 'edit_transform';

export type ExecutionMode = 'continue' | 'ask' | 'answer' | 'math' | 'transform';

export interface TenantAclScope {
  tenantId: string;
  orgId: string | null;
  teamId: string | null;
  aclVersion: number;
  principalId: string;
  roles: string[];
  /** Explicit ACL tags granted to the caller (e.g. ['solo:local', 'org:a:member']). */
  grantedTags: string[];
  /** Optional revoked tags that immediately block retrieval and invalidate caches. */
  revokedTags?: string[];
}

export const DEFAULT_SOLO_SCOPE: TenantAclScope = {
  tenantId: 'solo_local',
  orgId: null,
  teamId: null,
  aclVersion: 1,
  principalId: 'solo_user',
  roles: ['owner'],
  grantedTags: ['solo:local', 'public'],
  revokedTags: [],
};

export interface SourceDocumentInput {
  docId: string;
  title: string;
  version: string;
  pageOrSection: string;
  text: string;
  aclTags: string[];
  updatedAt?: string;
}

export interface IndexedChunk {
  chunkId: string;
  docId: string;
  title: string;
  version: string;
  pageOrSection: string;
  startOffset: number;
  endOffset: number;
  text: string;
  aclTags: string[];
  tokens: string[];
  injectionRisk: boolean;
}

export interface SpanCitation {
  chunkId: string;
  docId: string;
  title: string;
  version: string;
  pageOrSection: string;
  startOffset: number;
  endOffset: number;
  excerpt: string;
  score: number;
  quoteHash?: string;
  groundingType?: 'grounded' | 'general_knowledge';
}

export type WinnerSource = 'workspace' | 'ngram' | 'neural' | 'fallback' | 'blocked';

export interface PredictionTelemetry {
  winnerSource: WinnerSource;
  echoFilteredCount: number;
  repeatBlockedCount: number;
  distinct2: number;
  distinct3: number;
  repetitionPenalty: number;
  latencyMs: number;
  noteEchoRate?: number;
  noteBiasCapped?: boolean;
  escalatedTier?: 'local' | 'stronger';
}

export type ExecutionRealityLabel =
  | 'local_runner'
  | 'queued_export_only'
  | 'external_gpu_required';

export interface QualityBand {
  stage: 'router' | 'formatter' | 'grounder' | 'responder';
  minScore: number;
  maxLatencyMs: number;
}

export interface PolicyVersion {
  versionId: string;
  parentHash: string;
  label: string;
  principles: string[];
  abstentionThreshold: number;
  repetitionPenalty: number;
  noRepeatNgramSize: 3 | 4;
  minDistinct2: number;
  minDistinct3: number;
  modeGates: {
    blockInterrogativeContinue: boolean;
    strictSourcesDefault: boolean;
    fenceUntrustedSources: boolean;
    allowCloudEscalation: boolean;
  };
  qualityBands: QualityBand[];
  promotedBy: string;
  promotedAt: string;
  rollbackTarget?: string;
}

export interface CheckpointManifest {
  versionId: string;
  parentHash: string;
  checksum: string;
  sampleCount: number;
  groupLeakageCount: number;
  executionReality: ExecutionRealityLabel;
  fullFitExecuted: boolean;
  rollbackTarget?: string;
  promotedBy: string;
  promotedAt: string;
  notes: string;
}

export interface ModelTierConfig {
  tier: 'local' | 'fast' | 'balanced' | 'reasoning' | 'embed' | 'rerank';
  provider: string;
  timeoutMs: number;
  maxTokens: number;
  enabled: boolean;
  fallbackTier?: 'local' | 'fast' | 'balanced' | 'reasoning';
  costPer1kTokensPaise: number;
}

export interface TraceRecord {
  traceId: string;
  at: string;
  mode: ExecutionMode;
  intent: IntentKind;
  winnerSource: WinnerSource;
  abstained: boolean;
  reasonCode?: ZkErrorCode;
  echoFilteredCount: number;
  repeatBlockedCount: number;
  distinct2: number;
  distinct3: number;
  latencyMs: number;
  tenantHash: string;
  inputPreview: string;
  outputPreview: string;
}

export type AbstentionReason =
  | 'none'
  | 'no_sources_attached'
  | 'insufficient_evidence'
  | 'non_substantive_context'
  | 'invalid_citation'
  | 'unit_unverified'
  | 'conflicting_versions'
  | 'acl_filtered_out'
  | 'question_routed_from_continue'
  | 'pro_heavy_ai_locked';

export interface AbstentionState {
  abstained: boolean;
  reason: AbstentionReason;
  code?: ZkErrorCode;
  message?: string;
}

export interface VersionConflict {
  docId: string;
  title: string;
  versions: string[];
  summary: string;
  numericMismatch?: boolean;
}

export interface RouteDecision {
  intent: IntentKind;
  executionMode: ExecutionMode;
  confidence: number;
  blockedFromContinue: boolean;
  shouldRouteToAsk: boolean;
  requiresHeavyAiPro: boolean;
  reason: string;
  errorCode?: ZkErrorCode;
}

export interface HallucinationGateCheck {
  gate: 'factual_domain' | 'faithfulness_grounding' | 'citation_registry' | 'reasoning_unit';
  passed: boolean;
  code?: ZkErrorCode;
  detail: string;
}

export interface HallucinationReport {
  gatesPassed: boolean;
  citationResolvableRate: number;
  unsupportedClaimRate: number;
  noteEchoRate: number;
  strippedClaimCount: number;
  unverifiedClaimCount: number;
  invalidCitationCount: number;
  checks: HallucinationGateCheck[];
}

export interface ContinueResult {
  completion: string;
  intent: IntentKind;
  routedToAsk: boolean;
  engine: 'zink-core-ai-local' | 'zink-core-ai-blocked' | 'zink-core-ai-cloud';
  code?: ZkErrorCode;
  notice?: string;
  latencyMs: number;
  requestVersion: number;
  staleDropped: boolean;
  noteId?: string;
  blockId?: string;
  cursorOffset?: number;
  abstained?: boolean;
  reasonCode?: ZkErrorCode;
  groundednessScore?: number;
  winnerSource?: WinnerSource;
  echoFilteredCount?: number;
  repeatBlockedCount?: number;
  distinct2?: number;
  distinct3?: number;
  noteEchoRate?: number;
  escalatedTier?: 'local' | 'stronger';
}

export interface GroundedAskResult {
  answer: string;
  engine: 'local_sovereign' | 'escalated_cloud' | 'abstained';
  intent: IntentKind;
  citations: SpanCitation[];
  abstention: AbstentionState;
  conflicts: VersionConflict[];
  injectionDetected: boolean;
  fencedSourceCount: number;
  aclFilteredOutCount: number;
  cacheHit: boolean;
  latencyMs: number;
  errorCode?: ZkErrorCode;
  hallucinationReport?: HallucinationReport;
}

export interface CoreAiErrorEnvelope {
  ok: false;
  code: ZkErrorCode;
  message: string;
  retryable: boolean;
}

export function buildScopeCachePrefix(scope: TenantAclScope): string {
  const revoked = [...(scope.revokedTags || [])].sort().join(',');
  const granted = [...scope.grantedTags].sort().join(',');
  return `t:${scope.tenantId}|o:${scope.orgId || 'solo'}|m:${scope.teamId || 'none'}|v:${scope.aclVersion}|g:${granted}|r:${revoked}`;
}

export function fnv64Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((h1 >>> 0) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function isValidGroundedAskResult(value: unknown): value is GroundedAskResult {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.answer === 'string' &&
    (v.engine === 'local_sovereign' || v.engine === 'escalated_cloud' || v.engine === 'abstained') &&
    Array.isArray(v.citations) &&
    Boolean(v.abstention && typeof v.abstention === 'object')
  );
}
