import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Check, Lock } from 'lucide-react';

export const PRO_LOCK_CODE = 'ZK-PRO-LOCK-23' as const;

const INTEREST_STORAGE_KEY = 'zink_coming_soon_interest_v1';

export type PowerAddonCategory = 'ai' | 'pdf_worker' | 'storage_sync';

export interface PowerAddonEntry {
  id: string;
  title: string;
  category: PowerAddonCategory;
  shortDesc: string;
  tooltip: string;
}

export const POWER_ADDON_CATALOG: readonly PowerAddonEntry[] = [
  {
    id: 'multi_doc_rag_synthesis',
    title: 'Multi-doc RAG synthesis',
    category: 'ai',
    shortDesc: 'Cross-notebook retrieval and long-context cloud synthesis across large source sets.',
    tooltip: `Not live yet — optional Power User add-on (${PRO_LOCK_CODE}). Use local ZiinK Core v2 for free today.`,
  },
  {
    id: 'contradiction_pinboards',
    title: 'Contradiction & gap pinboards',
    category: 'ai',
    shortDesc: 'Automated conflict detection boards across multi-version PDFs and lecture sets.',
    tooltip: `Not live yet — Power User add-on locked until launch (${PRO_LOCK_CODE}). Local note grounding stays free and unlocked.`,
  },
  {
    id: 'ocr_ink_to_structured_notes',
    title: 'OCR / ink-to-structured-notes',
    category: 'ai',
    shortDesc: 'Batch handwritten page conversion into clean, structured markdown study guides.',
    tooltip: `Not live yet — optional Power User compute add-on (${PRO_LOCK_CODE}). Smart Ink canvas & local notes stay 100% free.`,
  },
  {
    id: 'voice_to_structured_note_pipeline',
    title: 'Voice-to-structured-note pipelines',
    category: 'ai',
    shortDesc: 'Extended server-side lecture transcription with diarization and structured outlines.',
    tooltip: `Not live yet — Power User add-on locked until launch (${PRO_LOCK_CODE}). Browser dictation & local Audio Overview remain unlocked.`,
  },
  {
    id: 'async_training_and_weight_imports',
    title: 'Async training & weight imports',
    category: 'ai',
    shortDesc: 'Custom fine-tuned adapters and private model weight hosting on dedicated workers.',
    tooltip: `Not live yet — optional Power User worker add-on (${PRO_LOCK_CODE}).`,
  },
  {
    id: 'optional_cloud_ai_escalation',
    title: 'Optional cloud AI escalation',
    category: 'ai',
    shortDesc: 'Hybrid, Turbo, and Deep Audit cloud fallback for heavy reasoning prompts.',
    tooltip: `Not live yet — Power User add-on locked by default (${PRO_LOCK_CODE}). Sovereign Local AI runs offline for free.`,
  },
  {
    id: 'pdf_aes_crypto',
    title: 'AES-256 Encrypt & Password Unlock',
    category: 'pdf_worker',
    shortDesc: 'Standards-compliant PDF encryption, decryption, and print/copy permission locks.',
    tooltip: `Not live yet — Power User worker add-on requiring qpdf-wasm/crypto (${PRO_LOCK_CODE}). ZiinK will never fake weak encryption.`,
  },
  {
    id: 'pdf_standalone_ocr',
    title: 'Standalone Multi-Language OCR',
    category: 'pdf_worker',
    shortDesc: 'Full-document searchable-text PDF rebuilds across scanned multi-language decks.',
    tooltip: `Not live yet — Power User OCR worker add-on (${PRO_LOCK_CODE}). All 37 local PDF tools remain free and unlocked.`,
  },
  {
    id: 'pdf_pki_compliance',
    title: 'PKI Signatures, Repair & PDF/A',
    category: 'pdf_worker',
    shortDesc: 'CA digital signatures, Ghostscript deep repair, and formal PDF/A, X, UA validation.',
    tooltip: `Not live yet — Power User HSM/veraPDF/Ghostscript worker add-on (${PRO_LOCK_CODE}).`,
  },
  {
    id: 'cloud_vault_backup',
    title: 'Cloud Vault & Auto-Encrypted Backup',
    category: 'storage_sync',
    shortDesc: 'Scheduled end-to-end encrypted cloud snapshots and multi-device binary sync.',
    tooltip: `Not live yet — Power User add-on locked until launch (${PRO_LOCK_CODE}). Local IndexedDB v2 and JSON backups stay 100% free.`,
  },
];

function readInterestIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(INTEREST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function writeInterestIds(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INTEREST_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota / privacy mode failures; keep in-memory state responsive.
  }
}

export function useComingSoonInterest() {
  const [interestedIds, setInterestedIds] = useState<string[]>(() => readInterestIds());

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === INTEREST_STORAGE_KEY) {
        setInterestedIds(readInterestIds());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const isInterested = useCallback(
    (featureId: string) => interestedIds.includes(featureId),
    [interestedIds]
  );

  const toggleInterest = useCallback((featureId: string): boolean => {
    const exists = interestedIds.includes(featureId);
    const next = exists ? interestedIds.filter((id) => id !== featureId) : [...interestedIds, featureId];
    writeInterestIds(next);
    setInterestedIds(next);
    return !exists;
  }, [interestedIds]);

  return { interestedIds, isInterested, toggleInterest };
}

interface ComingSoonBadgeProps {
  tooltip?: string;
  compact?: boolean;
  code?: string;
}

export const ComingSoonBadge: React.FC<ComingSoonBadgeProps> = ({
  tooltip = `Locked — Coming Soon. This feature is not live yet (${PRO_LOCK_CODE}).`,
  compact = false,
  code,
}) => (
  <span
    title={tooltip}
    className={`inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 font-medium whitespace-nowrap ${
      compact ? 'px-1.5 py-0.5 text-[9.5px]' : 'px-2 py-0.5 text-[10px]'
    }`}
  >
    <Lock className="w-2.5 h-2.5 shrink-0" />
    <span>{compact ? 'Locked · Soon' : 'Locked — Coming Soon'}</span>
    {code && <span className="font-mono opacity-80">{code}</span>}
  </span>
);

interface NotifyInterestButtonProps {
  featureId: string;
  label?: string;
  interestedLabel?: string;
  tooltip?: string;
  compact?: boolean;
  onNotify?: (msg: string, kind?: 'info' | 'error') => void;
}

export const NotifyInterestButton: React.FC<NotifyInterestButtonProps> = ({
  featureId,
  label = 'Notify me',
  interestedLabel = 'Saved interest',
  tooltip = `Saves your interest locally on this device (${PRO_LOCK_CODE}).`,
  compact = false,
  onNotify,
}) => {
  const { isInterested, toggleInterest } = useComingSoonInterest();
  const active = isInterested(featureId);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        const added = toggleInterest(featureId);
        onNotify?.(
          added
            ? `Saved local interest for this Coming Soon Power User add-on (${PRO_LOCK_CODE}).`
            : 'Removed from your local Coming Soon interest list.'
        );
      }}
      title={active ? 'Click to clear saved interest on this device' : tooltip}
      className={`inline-flex items-center gap-1 rounded-md border font-medium transition-colors whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[10.5px]'
      } ${
        active
          ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
          : 'zk-border zk-card zk-hover'
      }`}
    >
      {active ? <Check className="w-3 h-3 shrink-0" /> : <Bell className="w-3 h-3 shrink-0" />}
      <span>{active ? interestedLabel : label}</span>
    </button>
  );
};

interface ComingSoonAddonRowProps {
  featureId: string;
  title: string;
  description: string;
  tooltip?: string;
  compact?: boolean;
  showDisabledAction?: boolean;
  disabledActionLabel?: string;
  onNotify?: (msg: string, kind?: 'info' | 'error') => void;
}

export const ComingSoonAddonRow: React.FC<ComingSoonAddonRowProps> = ({
  featureId,
  title,
  description,
  tooltip,
  compact = false,
  showDisabledAction = false,
  disabledActionLabel = 'Unavailable',
  onNotify,
}) => {
  const effectiveTooltip =
    tooltip || `Not live yet — Power User add-on locked until launch (${PRO_LOCK_CODE}). Personal Vault stays free offline.`;

  return (
    <div
      title={effectiveTooltip}
      className={`rounded-xl border border-amber-500/35 bg-amber-500/[0.04] flex flex-col gap-2 ${
        compact ? 'p-2.5' : 'p-3'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-xs">
            <Lock className="w-3 h-3 text-amber-700 dark:text-amber-300 shrink-0" />
            <span>{title}</span>
            <span className="font-mono text-[9.5px] font-normal zk-muted">{PRO_LOCK_CODE}</span>
          </div>
          <p className="text-[10.5px] zk-muted leading-snug">{description}</p>
        </div>
        <ComingSoonBadge compact tooltip={effectiveTooltip} />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <NotifyInterestButton
          featureId={featureId}
          compact
          onNotify={onNotify}
        />
        {showDisabledAction && (
          <button
            type="button"
            disabled
            title={effectiveTooltip}
            className="px-2 py-0.5 rounded-md border zk-border text-[10px] zk-muted opacity-60 cursor-not-allowed"
          >
            {disabledActionLabel}
          </button>
        )}
      </div>
    </div>
  );
};

interface PowerAddonsComingSoonGridProps {
  onNotify?: (msg: string, kind?: 'info' | 'error') => void;
  filterCategory?: PowerAddonCategory;
}

const CATEGORY_LABELS: Record<PowerAddonCategory, string> = {
  ai: 'Heavy Cloud AI & Pipelines',
  pdf_worker: 'External PDF Workers',
  storage_sync: 'Cloud Vault & Sync',
};

export const PowerAddonsComingSoonGrid: React.FC<PowerAddonsComingSoonGridProps> = ({
  onNotify,
  filterCategory,
}) => {
  const categories: PowerAddonCategory[] = filterCategory
    ? [filterCategory]
    : ['ai', 'pdf_worker', 'storage_sync'];

  return (
    <div className="space-y-4">
      {categories.map((cat) => {
        const items = POWER_ADDON_CATALOG.filter((item) => item.category === cat);
        if (items.length === 0) return null;
        return (
          <div key={cat} className="space-y-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider zk-muted">
              {CATEGORY_LABELS[cat]}
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {items.map((item) => (
                <ComingSoonAddonRow
                  key={item.id}
                  featureId={item.id}
                  title={item.title}
                  description={item.shortDesc}
                  tooltip={item.tooltip}
                  compact
                  showDisabledAction
                  disabledActionLabel="Locked"
                  onNotify={onNotify}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};
