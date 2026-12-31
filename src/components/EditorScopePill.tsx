import React from 'react';
import { HardDrive } from 'lucide-react';

interface EditorScopePillProps {
  className?: string;
}

/**
 * Quiet contextual storage indicator inside Block & Flow editors.
 * Confirms notes stay local in the free offline IndexedDB Personal Vault.
 */
export const EditorScopePill: React.FC<EditorScopePillProps> = ({ className = '' }) => (
  <span
    data-testid="editor-scope-pill"
    title="Personal Vault — saved locally in offline IndexedDB, free forever with no login required."
    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-800 dark:text-emerald-300 text-[10.5px] font-medium whitespace-nowrap select-none ${className}`}
  >
    <HardDrive className="w-2.5 h-2.5 shrink-0" />
    <span>Personal Vault · Local</span>
  </span>
);
