import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { WorkspaceState } from '../types/domain';
import {
  analyzeWorkspaceStorage,
  exportWorkspaceBackupSafe,
  formatBytes,
  getStorageQuotaEstimate,
  reclaimUnreferencedMediaBlobs,
  requestPersistentStorage,
  type HeavyStorageItem,
  type StorageQuotaEstimate,
} from '../services/storage';
import { ComingSoonAddonRow, PRO_LOCK_CODE } from './ComingSoonGate';

interface StorageHealthPanelProps {
  workspace?: WorkspaceState | null;
  onUpdateWorkspace?: (updater: (prev: WorkspaceState) => WorkspaceState) => void;
  onNotify?: (msg: string, kind?: 'info' | 'error') => void;
  compact?: boolean;
}

const CATEGORY_LABEL: Record<HeavyStorageItem['category'], string> = {
  audio_wav: 'Audio WAV',
  canvas_image: 'Canvas Image / PDF',
  handwriting_sample: 'Handwriting Sample',
  page_cover: 'Page Cover',
  page_icon: 'Page Icon',
};

export const StorageHealthPanel: React.FC<StorageHealthPanelProps> = ({
  workspace,
  onUpdateWorkspace,
  onNotify,
  compact = false,
}) => {
  const [quota, setQuota] = useState<StorageQuotaEstimate | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reclaiming, setReclaiming] = useState(false);
  const [persistBusy, setPersistBusy] = useState(false);
  const [confirmItemId, setConfirmItemId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadQuota = useCallback(async () => {
    setRefreshing(true);
    try {
      const est = await getStorageQuotaEstimate();
      setQuota(est);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadQuota();
  }, [loadQuota]);

  const breakdown = useMemo(
    () => (workspace ? analyzeWorkspaceStorage(workspace) : null),
    [workspace]
  );

  const isNearQuota = Boolean(quota && quota.percentUsed >= 75);
  const isCriticalQuota = Boolean(quota && quota.percentUsed >= 90);

  const handleRequestPersist = async () => {
    setPersistBusy(true);
    setStatusMsg(null);
    try {
      const granted = await requestPersistentStorage();
      await loadQuota();
      const msg = granted
        ? 'Durable storage enabled — your browser will avoid evicting your Personal Vault.'
        : 'Browser kept standard storage mode. Export periodic JSON backups for extra safety.';
      setStatusMsg(msg);
      onNotify?.(msg, granted ? 'info' : 'error');
    } finally {
      setPersistBusy(false);
    }
  };

  const handleReclaimCache = async () => {
    setReclaiming(true);
    setStatusMsg(null);
    try {
      const res = await reclaimUnreferencedMediaBlobs(workspace);
      await loadQuota();
      const msg =
        res.removedCount > 0
          ? `Reclaimed ${res.removedCount} unused cached blob${res.removedCount === 1 ? '' : 's'} (${formatBytes(res.freedBytes)} freed). All active notes and media remain untouched.`
          : 'No unreferenced cached blobs found. Everything stored is actively referenced.';
      setStatusMsg(msg);
      onNotify?.(msg);
    } finally {
      setReclaiming(false);
    }
  };

  const handleExport = (mode: 'full' | 'notes-only') => {
    if (!workspace) return;
    const res = exportWorkspaceBackupSafe(workspace, mode);
    if (res.ok) {
      const msg =
        mode === 'full'
          ? `Full workspace JSON backup saved (${res.fileName}).`
          : `Notes-only JSON backup saved (${res.fileName}).`;
      setStatusMsg(msg);
      onNotify?.(msg);
    } else if (res.error) {
      setStatusMsg(res.error);
      onNotify?.(res.error, 'error');
    }
  };

  const handleRemoveHeavyItem = (item: HeavyStorageItem) => {
    if (!onUpdateWorkspace) return;
    onUpdateWorkspace((prev) => {
      if (item.category === 'audio_wav' && item.audioId) {
        return {
          ...prev,
          audioOverviews: prev.audioOverviews.map((a) =>
            a.id === item.audioId ? { ...a, wavBase64: undefined } : a
          ),
        };
      }
      if (item.category === 'canvas_image' && item.pageId && item.itemId) {
        return {
          ...prev,
          pages: prev.pages.map((p) =>
            p.id === item.pageId
              ? {
                  ...p,
                  canvas: {
                    ...p.canvas,
                    items: p.canvas.items.filter((it) => it.id !== item.itemId),
                  },
                }
              : p
          ),
        };
      }
      if (item.category === 'handwriting_sample' && item.sampleId) {
        return {
          ...prev,
          handwritingProfile: {
            ...prev.handwritingProfile,
            samples: prev.handwritingProfile.samples.map((s) =>
              s.id === item.sampleId ? { ...s, dataUrl: undefined } : s
            ),
          },
        };
      }
      if ((item.category === 'page_cover' || item.category === 'page_icon') && item.pageId && item.field) {
        return {
          ...prev,
          pages: prev.pages.map((p) =>
            p.id === item.pageId ? { ...p, [item.field!]: undefined } : p
          ),
        };
      }
      return prev;
    });
    setConfirmItemId(null);
    const msg =
      item.category === 'audio_wav'
        ? `Cleared WAV audio for "${item.label}". Transcript text kept safely.`
        : `Removed heavy media "${item.label}". Notes remain untouched.`;
    setStatusMsg(msg);
    onNotify?.(msg);
    window.setTimeout(() => void loadQuota(), 650);
  };

  return (
    <div className="space-y-2.5 text-xs">
      {/* Header + Usage Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold">
          <HardDrive className="w-3.5 h-3.5 zk-accent-text" />
          <span>Local Storage Quota Inspector</span>
          <span className="text-[10px] font-mono zk-muted font-normal">ZK-STG-QUOTA-04</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] zk-muted tabular-nums">
            {quota
              ? `${quota.usageMb} MB / ${quota.quotaMb} MB (${quota.percentUsed}%)`
              : 'Quota API unavailable'}
          </span>
          <button
            type="button"
            onClick={() => void loadQuota()}
            disabled={refreshing}
            className="p-1 rounded zk-hover zk-muted"
            title="Refresh storage usage"
            aria-label="Refresh storage usage"
          >
            <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {quota && quota.quotaBytes > 0 && (
        <div className="h-2 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
          <div
            className={`h-full transition-all ${
              isCriticalQuota
                ? 'bg-red-600'
                : isNearQuota
                ? 'bg-amber-500'
                : 'bg-[var(--zk-accent)]'
            }`}
            style={{ width: `${Math.min(100, Math.max(2, quota.percentUsed))}%` }}
          />
        </div>
      )}

      {isNearQuota && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-400/60 bg-amber-500/10 p-2.5 text-[11px] text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>
            {isCriticalQuota
              ? 'Browser storage is almost full. Export a backup now and remove any unused heavy media below. Your notes are saved first and never auto-deleted.'
              : 'Browser storage is above 75%. Heavy files are isolated in a separate media store so typed notes stay safe.'}
          </span>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-1.5">
        {quota && quota.persisted === true ? (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 text-[10.5px] font-medium text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="w-3 h-3" />
            <span>Durable Storage On</span>
          </span>
        ) : (
          <button
            type="button"
            disabled={persistBusy}
            onClick={handleRequestPersist}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border zk-border zk-paper zk-hover text-[11px] font-medium disabled:opacity-60"
          >
            <ShieldCheck className="w-3 h-3 zk-accent-text" />
            <span>{persistBusy ? 'Requesting…' : 'Enable Durable Storage'}</span>
          </button>
        )}

        <button
          type="button"
          disabled={reclaiming}
          onClick={handleReclaimCache}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border zk-border zk-paper zk-hover text-[11px] font-medium disabled:opacity-60"
          title="Removes only deduplicated blobs no longer referenced by any saved profile"
        >
          <Sparkles className="w-3 h-3" />
          <span>{reclaiming ? 'Scanning…' : 'Reclaim Unused Cache'}</span>
        </button>

        {workspace && (
          <>
            <button
              type="button"
              onClick={() => handleExport('full')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border zk-border zk-paper zk-hover text-[11px] font-medium"
            >
              <Download className="w-3 h-3" />
              <span>Export Full Backup</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('notes-only')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border zk-border zk-paper zk-hover text-[11px] font-medium"
            >
              <Download className="w-3 h-3" />
              <span>Notes-Only Backup</span>
            </button>
          </>
        )}
      </div>

      {/* Category Breakdown */}
      {breakdown && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1 text-[10.5px]">
          {[
            { label: 'Notes & Structure', bytes: breakdown.notesAndStructureBytes },
            { label: 'Sources Text', bytes: breakdown.sourcesBytes },
            { label: 'Canvas Images / PDFs', bytes: breakdown.canvasImagesBytes },
            { label: 'Audio WAV Payloads', bytes: breakdown.audioOverviewsBytes },
            { label: 'Handwriting Images', bytes: breakdown.handwritingSamplesBytes },
            { label: 'Covers & Icons', bytes: breakdown.pageMediaBytes },
          ].map((row) => (
            <div key={row.label} className="rounded-lg border zk-border-soft zk-paper px-2.5 py-1.5">
              <div className="zk-muted truncate">{row.label}</div>
              <div className="font-mono font-semibold tabular-nums">{formatBytes(row.bytes)}</div>
            </div>
          ))}
        </div>
      )}

      {/* Heaviest Removable Media Items (Manual, Inline-Confirmed Only) */}
      {!compact && breakdown && breakdown.heavyItems.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t zk-border-soft">
          <div className="text-[11px] font-semibold">
            Largest Embedded Media ({breakdown.heavyItems.length})
          </div>
          <p className="text-[10.5px] zk-muted">
            Export a backup before removing any item. Clearing an Audio WAV keeps its full written transcript.
          </p>
          <div className="divide-y zk-border-soft rounded-xl border zk-border zk-paper max-h-52 overflow-y-auto thin-scroll">
            {breakdown.heavyItems.slice(0, 15).map((item) => {
              const confirming = confirmItemId === item.id;
              return (
                <div key={item.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{item.label}</div>
                    <div className="text-[10px] zk-muted truncate">
                      {CATEGORY_LABEL[item.category]} · {item.location} ·{' '}
                      <span className="font-mono font-semibold">{formatBytes(item.bytes)}</span>
                    </div>
                  </div>
                  {onUpdateWorkspace && (
                    <div className="flex items-center gap-1 shrink-0">
                      {confirming ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRemoveHeavyItem(item)}
                            className="px-2 py-1 rounded-md bg-red-600 text-white font-semibold text-[10px] hover:bg-red-700"
                          >
                            {item.category === 'audio_wav' ? 'Clear WAV' : 'Remove'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmItemId(null)}
                            className="px-2 py-1 rounded-md border zk-border zk-hover text-[10px]"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmItemId(item.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border zk-border zk-hover text-[10px] text-red-600 dark:text-red-400"
                          title={item.category === 'audio_wav' ? 'Clear WAV audio (keep script)' : 'Remove media item'}
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{item.category === 'audio_wav' ? 'Clear WAV' : 'Remove'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {statusMsg && (
        <div className="rounded-lg border zk-border-soft zk-paper px-2.5 py-1.5 text-[10.5px] zk-muted">
          {statusMsg}
        </div>
      )}

      <div className="pt-1">
        <ComingSoonAddonRow
          featureId="cloud_vault_backup"
          title="Cloud Vault & Automated Encrypted Backups"
          description="Scheduled end-to-end encrypted cloud snapshots and multi-device binary sync are not live yet. Local IndexedDB v2 and JSON backups stay 100% free and unlocked."
          tooltip={`Locked — Coming Soon (${PRO_LOCK_CODE}). No upload is active.`}
          compact
          showDisabledAction
          disabledActionLabel="Not Live Yet"
          onNotify={onNotify}
        />
      </div>

      <div className="text-[10.5px] zk-muted leading-snug">
        Your Personal Vault stays 100% offline-first, free, and unlocked in IndexedDB. Heavy media is stored separately so notes always save first and are never auto-deleted.
      </div>
    </div>
  );
};
