import React, { useRef, useState } from 'react';
import { Download, RotateCcw, Upload, X, CheckCircle2, Info } from 'lucide-react';
import type { WorkspaceState } from '../types/domain';
import { exportWorkspaceBackupSafe } from '../services/storage';
import { StorageHealthPanel } from './StorageHealthPanel';

interface BackupInfoModalProps {
  workspace: WorkspaceState;
  geminiConfigured: boolean | null;
  onImportWorkspace: (state: WorkspaceState) => void;
  onUpdateWorkspace?: (updater: (prev: WorkspaceState) => WorkspaceState) => void;
  onResetWorkspace: () => void;
  onClose: () => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}

export const BackupInfoModal: React.FC<BackupInfoModalProps> = ({
  workspace,
  geminiConfigured,
  onImportWorkspace,
  onUpdateWorkspace,
  onResetWorkspace,
  onClose,
  onNotify,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const exportBackup = (mode: 'full' | 'notes-only') => {
    const res = exportWorkspaceBackupSafe(workspace, mode);
    if (res.ok) {
      onNotify(
        mode === 'full'
          ? 'Full workspace JSON backup exported.'
          : 'Notes-only JSON backup exported.'
      );
    } else if (res.error) {
      onNotify(res.error, 'error');
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as WorkspaceState;
      if (!parsed || !Array.isArray(parsed.books) || !Array.isArray(parsed.pages)) {
        throw new Error('Invalid ZiinK Studio backup JSON file.');
      }
      onImportWorkspace(parsed);
      onClose();
      onNotify('Workspace backup restored successfully.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to import JSON.', 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl bg-white dark:bg-[#161B22] border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={handleImport} />

        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <h3 className="font-display text-base font-semibold text-neutral-900 dark:text-neutral-50">
            Backup, Storage Health &amp; Setup
          </h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800" aria-label="Close backup dialog">
            <X className="w-4 h-4 text-neutral-500" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto thin-scroll p-5 space-y-5 text-xs">
          {/* Storage Health & Quota Inspector */}
          <section className="rounded-xl border zk-border zk-card p-3.5">
            <StorageHealthPanel
              workspace={workspace}
              onUpdateWorkspace={onUpdateWorkspace}
              onNotify={onNotify}
            />
          </section>

          <section className="space-y-2.5">
            <h4 className="font-semibold text-neutral-800 dark:text-neutral-200">
              Workspace Backup &amp; Restore
            </h4>
            <p className="text-neutral-500 dark:text-neutral-400 leading-relaxed">
              Your Books, Notebooks, Notes, Pages, Canvas drawings, Highlight Clouds, Handwriting Profile, Sources, and generated study materials persist locally in IndexedDB (with heavy images and WAV audio isolated in a separate store so notes always save first).
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => exportBackup('full')}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export full JSON backup</span>
              </button>
              <button
                type="button"
                onClick={() => exportBackup('notes-only')}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Notes-only JSON</span>
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import JSON backup</span>
              </button>
              {confirmReset ? (
                <div className="flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 px-2.5 py-1.5">
                  <span className="text-[11px] text-red-700 dark:text-red-300 font-medium">Reset active profile?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                      onResetWorkspace();
                      onClose();
                    }}
                    className="px-2 py-0.5 rounded bg-red-600 text-white font-semibold hover:bg-red-700"
                  >
                    Yes, reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-2 py-0.5 rounded border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset starter data</span>
                </button>
              )}
            </div>
          </section>

          <section className="space-y-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
            <h4 className="font-semibold text-neutral-800 dark:text-neutral-200">
              Environment &amp; Capability Checklist
            </h4>
            <div className="space-y-1.5 text-neutral-600 dark:text-neutral-300">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  Gemini Server API: {geminiConfigured === null ? 'Checking...' : geminiConfigured ? 'Connected via Settings > Secrets' : 'Missing GEMINI_API_KEY in Settings > Secrets'}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                <span>Hierarchy (Book → Notebook → Note → Page), Infinite Canvas, Block Editor, PDF Page-Range Selector, DOCX/PPTX parsing, IndexedDB v2 split-blob persistence.</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                <span>Per-user Handwriting Profile, Drawn Star AI trigger, Highlight Clouds, 10 Studio Generators, Flashcards, Quizzes, Interactive Mind Maps, Audio Overview.</span>
              </div>
              <div className="flex items-start gap-2">
                <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                <span>Environment-dependent: Direct YouTube automated captions and JS-rendered websites may block server-side fetch; paste transcripts/text directly for full grounding.</span>
              </div>
              <div className="flex items-start gap-2">
                <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                <span>Future cloud deployment: Domain repositories in src/services/storage.ts map directly to PostgreSQL + pgvector + object storage.</span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
