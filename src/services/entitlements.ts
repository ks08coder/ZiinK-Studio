/**
 * ZiinK Studio — Entitlements & Power User Lock (ZK-PRO-LOCK-23)
 *
 * Product model:
 * - Every regular feature in ZiinK Studio is 100% free, offline-first, and unlocked.
 * - There is no Organization tier, no Premium tier, and no billing/checkout system.
 * - Only optional Power User add-ons (heavy compute / external workers / cloud vault)
 *   are planned as paid features, and they remain Locked — Coming Soon until launch.
 */

export const PRO_LOCK_CODE = 'ZK-PRO-LOCK-23' as const;

export type PowerFeatureId =
  | 'multi_doc_rag_synthesis'
  | 'contradiction_pinboards'
  | 'ocr_ink_to_structured_notes'
  | 'voice_to_structured_note_pipeline'
  | 'async_training_and_weight_imports'
  | 'optional_cloud_ai_escalation';

export interface PowerUserFeatureMeta {
  id: PowerFeatureId;
  label: string;
  description: string;
}

export const POWER_USER_FEATURES: readonly PowerUserFeatureMeta[] = [
  {
    id: 'multi_doc_rag_synthesis',
    label: 'Multi-doc RAG synthesis',
    description: 'Cross-notebook retrieval and long-context cloud synthesis across large source sets.',
  },
  {
    id: 'contradiction_pinboards',
    label: 'Contradiction & gap pinboards',
    description: 'Automated conflict detection boards across multi-version PDFs and lecture sets.',
  },
  {
    id: 'ocr_ink_to_structured_notes',
    label: 'OCR / ink-to-structured-notes',
    description: 'Batch handwritten page conversion into clean, structured markdown study guides.',
  },
  {
    id: 'voice_to_structured_note_pipeline',
    label: 'Voice-to-structured-note pipelines',
    description: 'Extended server-side lecture transcription with diarization and structured outlines.',
  },
  {
    id: 'async_training_and_weight_imports',
    label: 'Async training & weight imports',
    description: 'Custom fine-tuned adapters and private model weight hosting on dedicated workers.',
  },
  {
    id: 'optional_cloud_ai_escalation',
    label: 'Optional cloud AI escalation',
    description: 'Hybrid, Turbo, and Deep Audit cloud fallback for heavy reasoning prompts.',
  },
] as const;

export interface EntitlementCheckResult {
  allowed: boolean;
  code: 'OK' | 'ZK-PRO-LOCK-23';
  reason: string;
}

/**
 * Checks whether an optional Power User add-on is unlocked.
 * Unlocked strictly via explicit /dev owner override while Power User add-ons are Coming Soon.
 */
export function canUsePowerFeature(params: {
  feature: PowerFeatureId;
  devPowerUnlocked?: boolean;
}): EntitlementCheckResult {
  if (params.devPowerUnlocked) {
    return {
      allowed: true,
      code: 'OK',
      reason: 'Unlocked via /dev Power User override.',
    };
  }
  const meta = POWER_USER_FEATURES.find((f) => f.id === params.feature);
  const label = meta ? meta.label : params.feature;
  return {
    allowed: false,
    code: PRO_LOCK_CODE,
    reason: `${label} is a Power User add-on (Locked — Coming Soon). All core features in ZiinK Studio stay 100% free and offline. [${PRO_LOCK_CODE}]`,
  };
}

/**
 * Invariant check: the Personal Vault and all regular ZiinK features are always free,
 * local-first, unmetered, and unlocked without sign-in or payment.
 */
export function checkFreeVaultEntitlement(): {
  free: true;
  offlineReady: true;
  unmetered: true;
  loginRequired: false;
  locked: false;
} {
  return {
    free: true,
    offlineReady: true,
    unmetered: true,
    loginRequired: false,
    locked: false,
  };
}
