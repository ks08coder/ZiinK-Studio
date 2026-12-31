import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Download, HelpCircle, Lock, Palette, Pin, RotateCcw, Sparkles, X } from 'lucide-react';
import type { WorkspaceState } from '../types/domain';
import { StorageHealthPanel } from './StorageHealthPanel';
import { ComingSoonBadge, NotifyInterestButton, PRO_LOCK_CODE } from './ComingSoonGate';

export type ThemePreference = 'light' | 'dark' | 'system' | 'high-contrast';

export type PinnableToolbarActionId =
  | 'study_hub'
  | 'toolkit'
  | 'teach'
  | 'templates'
  | 'voice'
  | 'graph'
  | 'exam'
  | 'share';

export const PINNABLE_ACTION_META: Record<
  PinnableToolbarActionId,
  { label: string; shortLabel: string; desc: string }
> = {
  study_hub: { label: 'Study Hub (Timer & Music)', shortLabel: 'Study', desc: 'Focus timer, logs, Lo-Fi & YouTube' },
  toolkit: { label: 'Formula Toolkit (Σ)', shortLabel: 'Σ', desc: 'Equations, constants & symbols' },
  teach: { label: 'Faculty Whiteboard', shortLabel: 'Teach', desc: 'Classroom slides & tools' },
  templates: { label: 'Template Gallery', shortLabel: 'Templates', desc: 'Notion & study layouts' },
  voice: { label: 'Voice Lecture Mode', shortLabel: 'Voice', desc: 'Dictate notes & equations' },
  graph: { label: 'Knowledge Graph', shortLabel: 'Graph', desc: 'Wikilinks & citations' },
  exam: { label: 'Exam Simulator', shortLabel: 'Exam', desc: 'Timed mock tests' },
  share: { label: 'Share & Classroom', shortLabel: 'Share', desc: 'Share codes & LMS export' },
};

export const MAX_PINNED_TOOLBAR_ACTIONS = 3;

export interface WorkspacePrefs {
  themePref: ThemePreference;
  accentId: 'teal' | 'burgundy' | 'sage' | 'cobalt' | 'ochre' | 'charcoal';
  paperId: 'beige' | 'ivory' | 'parchment' | 'white' | 'sage_paper';
  density: 'compact' | 'comfortable' | 'spacious';
  defaultAiEngine: 'sovereign' | 'hybrid' | 'turbo' | 'core';
  pinnedToolbarActions: PinnableToolbarActionId[];
  // Extended explanatory UX options
  reducedMotion?: boolean;
  autoAutocomplete?: boolean;
  autoDailyGoalMin?: number;
  spellcheckNotes?: boolean;
  showReadingTips?: boolean;
  airGappedMode?: boolean;
  strictSourcesDefault?: boolean;
  showGuides?: boolean;
}

export const DEFAULT_WORKSPACE_PREFS: WorkspacePrefs = {
  themePref: 'light',
  accentId: 'teal',
  paperId: 'beige',
  density: 'comfortable',
  defaultAiEngine: 'sovereign',
  pinnedToolbarActions: ['study_hub'],
  reducedMotion: false,
  autoAutocomplete: true,
  autoDailyGoalMin: 45,
  spellcheckNotes: true,
  showReadingTips: true,
  airGappedMode: false,
  strictSourcesDefault: true,
  showGuides: true,
};

export const PREFS_STORAGE_KEY = 'zink_studio_customization_v2';

export const ACCENT_PRESETS: Record<WorkspacePrefs['accentId'], { label: string; color: string; hover: string; soft: string }> = {
  teal: { label: 'Ink Teal', color: '#1f5673', hover: '#18445c', soft: '#e1ebf0' },
  burgundy: { label: 'Burgundy', color: '#7c2d3f', hover: '#622231', soft: '#f4e3e7' },
  sage: { label: 'Forest Sage', color: '#2f6f4e', hover: '#24583d', soft: '#e2efe8' },
  cobalt: { label: 'Cobalt', color: '#2563eb', hover: '#1d4ed8', soft: '#e0eaff' },
  ochre: { label: 'Warm Ochre', color: '#9a5b13', hover: '#7c480d', soft: '#f6ead9' },
  charcoal: { label: 'Charcoal', color: '#334155', hover: '#1e293b', soft: '#e2e8f0' },
};

export const PAPER_PRESETS: Record<
  WorkspacePrefs['paperId'],
  { label: string; app: string; chrome: string; sidebar: string; paper: string; card: string; border: string; borderSoft: string; hover: string }
> = {
  beige: {
    label: 'Archival Beige',
    app: '#efe7da',
    chrome: '#e9e0d0',
    sidebar: '#f2ebe0',
    paper: '#fbf7f0',
    card: '#fdfaf4',
    border: '#d9ccb6',
    borderSoft: '#e4d9c6',
    hover: '#e5dac7',
  },
  ivory: {
    label: 'Ivory Cream',
    app: '#f2ede4',
    chrome: '#ece6db',
    sidebar: '#f5f1e9',
    paper: '#fffdf9',
    card: '#ffffff',
    border: '#ddd4c4',
    borderSoft: '#ebe4d8',
    hover: '#ebe3d5',
  },
  parchment: {
    label: 'Warm Parchment',
    app: '#e6dcc8',
    chrome: '#dfd3bc',
    sidebar: '#ebe2d0',
    paper: '#f5eedf',
    card: '#f8f2e6',
    border: '#cbbba0',
    borderSoft: '#d8cbb4',
    hover: '#dcd0b8',
  },
  white: {
    label: 'Crisp Paper',
    app: '#f4f4f2',
    chrome: '#ecece9',
    sidebar: '#f7f7f5',
    paper: '#ffffff',
    card: '#ffffff',
    border: '#deded9',
    borderSoft: '#ecece8',
    hover: '#eaeae6',
  },
  sage_paper: {
    label: 'Soft Sage',
    app: '#e6ece5',
    chrome: '#dde5dc',
    sidebar: '#eaf0e9',
    paper: '#f5f8f4',
    card: '#f9fbf8',
    border: '#c7d3c5',
    borderSoft: '#dae3d8',
    hover: '#d7e1d5',
  },
};

export function resolveIsDark(pref: ThemePreference): boolean {
  if (pref === 'dark' || pref === 'high-contrast') return true;
  if (pref === 'system' && typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

export function loadWorkspacePrefs(): WorkspacePrefs {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY) || localStorage.getItem('zink_studio_customization_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkspacePrefs>;
      return {
        ...DEFAULT_WORKSPACE_PREFS,
        ...parsed,
        pinnedToolbarActions: Array.isArray(parsed.pinnedToolbarActions)
          ? parsed.pinnedToolbarActions.slice(0, MAX_PINNED_TOOLBAR_ACTIONS)
          : DEFAULT_WORKSPACE_PREFS.pinnedToolbarActions,
      };
    }
  } catch {
    // ignore
  }
  return DEFAULT_WORKSPACE_PREFS;
}

export function applyWorkspacePrefsToDom(prefs: WorkspacePrefs, fallbackDark: boolean) {
  const root = document.documentElement;
  const isHC = prefs.themePref === 'high-contrast';
  const isDark = isHC
    ? true
    : prefs.themePref === 'system'
    ? resolveIsDark('system')
    : prefs.themePref === 'dark' || (fallbackDark && prefs.themePref !== 'light');

  root.classList.toggle('dark', isDark);
  root.classList.toggle('high-contrast', isHC);
  root.classList.toggle('reduce-motion', Boolean(prefs.reducedMotion));

  if (isHC) {
    ['--zk-app', '--zk-chrome', '--zk-sidebar', '--zk-paper', '--zk-card', '--zk-border', '--zk-border-soft', '--zk-hover', '--zk-accent', '--zk-accent-hover', '--zk-accent-soft'].forEach((k) =>
      root.style.removeProperty(k)
    );
  } else {
    const accent = ACCENT_PRESETS[prefs.accentId] || ACCENT_PRESETS.teal;
    root.style.setProperty('--zk-accent', accent.color);
    root.style.setProperty('--zk-accent-hover', accent.hover);
    root.style.setProperty('--zk-accent-soft', isDark ? `${accent.color}2e` : accent.soft);

    if (!isDark) {
      const paper = PAPER_PRESETS[prefs.paperId] || PAPER_PRESETS.beige;
      root.style.setProperty('--zk-app', paper.app);
      root.style.setProperty('--zk-chrome', paper.chrome);
      root.style.setProperty('--zk-sidebar', paper.sidebar);
      root.style.setProperty('--zk-paper', paper.paper);
      root.style.setProperty('--zk-card', paper.card);
      root.style.setProperty('--zk-border', paper.border);
      root.style.setProperty('--zk-border-soft', paper.borderSoft);
      root.style.setProperty('--zk-hover', paper.hover);
    } else {
      ['--zk-app', '--zk-chrome', '--zk-sidebar', '--zk-paper', '--zk-card', '--zk-border', '--zk-border-soft', '--zk-hover'].forEach((k) =>
        root.style.removeProperty(k)
      );
    }
  }
  root.dataset.density = prefs.density;
}

const QUICK_PRESETS: Array<{ id: string; label: string; desc: string; patch: Partial<WorkspacePrefs> }> = [
  {
    id: 'focus',
    label: 'Deep Focus',
    desc: 'Archival beige, calm spacing, zero distractions',
    patch: { themePref: 'light', paperId: 'beige', accentId: 'teal', density: 'spacious', reducedMotion: true },
  },
  {
    id: 'night',
    label: 'Late Night',
    desc: 'Soft dark ink surface easy on eyes after sunset',
    patch: { themePref: 'dark', accentId: 'cobalt', density: 'comfortable', reducedMotion: false },
  },
  {
    id: 'academic',
    label: 'Scholar Desk',
    desc: 'Warm parchment paper with burgundy ink',
    patch: { themePref: 'light', paperId: 'parchment', accentId: 'burgundy', density: 'compact' },
  },
];

interface CustomizationModalProps {
  prefs: WorkspacePrefs;
  workspace?: WorkspaceState | null;
  onUpdateWorkspace?: (updater: (prev: WorkspaceState) => WorkspaceState) => void;
  onNotify?: (msg: string, kind?: 'info' | 'error') => void;
  onChange: (next: WorkspacePrefs) => void;
  onClose: () => void;
}

export const CustomizationModal: React.FC<CustomizationModalProps> = ({
  prefs,
  workspace,
  onUpdateWorkspace,
  onNotify,
  onChange,
  onClose,
}) => {
  const pinned = prefs.pinnedToolbarActions;
  const [lockedAiNotice, setLockedAiNotice] = useState<string | null>(null);

  const togglePin = (id: PinnableToolbarActionId) => {
    if (pinned.includes(id)) {
      onChange({ ...prefs, pinnedToolbarActions: pinned.filter((x) => x !== id) });
    } else if (pinned.length < MAX_PINNED_TOOLBAR_ACTIONS) {
      onChange({ ...prefs, pinnedToolbarActions: [...pinned, id] });
    }
  };

  const movePin = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= pinned.length) return;
    const copy = [...pinned];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    onChange({ ...prefs, pinnedToolbarActions: copy });
  };

  const exportSettings = () => {
    const blob = new Blob([JSON.stringify(prefs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'zink-settings.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-2 sm:p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-2xl zk-paper border zk-border shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b zk-border zk-chrome shrink-0">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 zk-accent-text" />
            <h3 className="font-display text-sm font-bold">Settings & Workspace Customization</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg zk-hover" aria-label="Close settings">
            <X className="w-4 h-4 zk-muted" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto thin-scroll p-5 space-y-5 text-xs">
          {/* One-Click Mood Presets */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 font-semibold">
              <Sparkles className="w-3.5 h-3.5 zk-accent-text" />
              <span>One-Click Workspace Presets</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {QUICK_PRESETS.map((pr) => (
                <button
                  key={pr.id}
                  type="button"
                  onClick={() => onChange({ ...prefs, ...pr.patch })}
                  className="p-2.5 rounded-xl border zk-border zk-card zk-hover text-left space-y-0.5"
                >
                  <div className="font-semibold">{pr.label}</div>
                  <div className="text-[10.5px] zk-muted leading-snug">{pr.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Theme Mode */}
          <div className="space-y-1.5">
            <div className="font-semibold">Theme Mode</div>
            <p className="text-[10.5px] zk-muted">Choose how ZiinK Studio renders backgrounds and text. “System” tracks your OS dark-mode schedule automatically.</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {(
                [
                  { id: 'light', label: 'Light' },
                  { id: 'dark', label: 'Dark' },
                  { id: 'system', label: 'System' },
                  { id: 'high-contrast', label: 'High Contrast' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChange({ ...prefs, themePref: t.id })}
                  className={`py-2 px-2 rounded-xl border font-medium ${
                    prefs.themePref === t.id
                      ? 'zk-accent-soft zk-accent-text border-[var(--zk-accent)] font-semibold'
                      : 'zk-border zk-card zk-hover'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Toolbar Button Placement */}
          <div className="space-y-2.5 p-3.5 rounded-xl border zk-border zk-card">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold">
                <Pin className="w-3.5 h-3.5 zk-accent-text" />
                <span>Top Bar Pinned Buttons ({pinned.length}/{MAX_PINNED_TOOLBAR_ACTIONS})</span>
              </div>
              <span className="text-[10.5px] zk-muted">Unpinned stay inside ⋯</span>
            </div>
            <p className="text-[10.5px] zk-muted">Keep the top bar clean by pinning only your 3 most-used tools. Use the arrows to reorder them.</p>

            {pinned.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pb-2 border-b zk-border-soft">
                <span className="text-[10.5px] zk-muted mr-1">Order:</span>
                {pinned.map((id, idx) => (
                  <div
                    key={id}
                    className="flex items-center gap-1 rounded-lg border zk-border zk-accent-soft px-2 py-1 text-[11px] font-medium"
                  >
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => movePin(idx, -1)}
                      aria-label={`Move ${PINNABLE_ACTION_META[id].shortLabel} left`}
                      className="p-0.5 rounded hover:bg-black/10 disabled:opacity-25"
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>
                    <span>{PINNABLE_ACTION_META[id].shortLabel}</span>
                    <button
                      type="button"
                      disabled={idx === pinned.length - 1}
                      onClick={() => movePin(idx, 1)}
                      aria-label={`Move ${PINNABLE_ACTION_META[id].shortLabel} right`}
                      className="p-0.5 rounded hover:bg-black/10 disabled:opacity-25"
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {(Object.keys(PINNABLE_ACTION_META) as PinnableToolbarActionId[]).map((id) => {
                const isPinned = pinned.includes(id);
                const disabled = !isPinned && pinned.length >= MAX_PINNED_TOOLBAR_ACTIONS;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={disabled}
                    onClick={() => togglePin(id)}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left transition-colors ${
                      isPinned
                        ? 'zk-accent-soft border-[var(--zk-accent)]'
                        : 'zk-border zk-paper zk-hover disabled:opacity-40'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">{PINNABLE_ACTION_META[id].label}</div>
                      <div className="text-[10.5px] zk-muted truncate">{PINNABLE_ACTION_META[id].desc}</div>
                    </div>
                    <span className="text-[10px] font-mono shrink-0">{isPinned ? 'PINNED' : 'PIN'}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Writing & Comfort Toggles (with plain-English explanations) */}
          <div className="space-y-2 p-3.5 rounded-xl border zk-border zk-card">
            <div className="font-semibold flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5 zk-accent-text" />
              <span>Writing, Comfort & Accessibility</span>
            </div>
            {(
              [
                {
                  key: 'autoAutocomplete',
                  title: 'Conversational & Smart Autocomplete',
                  desc: 'Suggests everyday chat continuations, essay transitions, macros (;email, ;hi), math, and unit conversions while typing.',
                  value: prefs.autoAutocomplete !== false,
                },
                {
                  key: 'spellcheckNotes',
                  title: 'Browser Spellcheck in Notes',
                  desc: 'Highlights typos directly inside block paragraphs using your device dictionary (works fully offline).',
                  value: prefs.spellcheckNotes !== false,
                },
                {
                  key: 'reducedMotion',
                  title: 'Reduced Motion Mode',
                  desc: 'Minimizes transitions and animations for calmer focus or motion sensitivity.',
                  value: Boolean(prefs.reducedMotion),
                },
                {
                  key: 'showReadingTips',
                  title: 'Inline Writing & Keyboard Tips',
                  desc: 'Displays subtle shortcut hints (such as Tab to accept autocomplete or / for blocks).',
                  value: prefs.showReadingTips !== false,
                },
                {
                  key: 'showGuides',
                  title: 'Show Launch Strip Guides',
                  desc: 'Shows the compact 3-tile quick-launch strip (Blank Note, Import PDF/DOCX, Scratchpad) on empty views.',
                  value: prefs.showGuides !== false,
                },
                {
                  key: 'strictSourcesDefault',
                  title: 'Strict Sources Only (Default)',
                  desc: 'Grounds AI answers strictly in attached sources and abstains instead of guessing.',
                  value: prefs.strictSourcesDefault !== false,
                },
                {
                  key: 'airGappedMode',
                  title: 'Air-Gapped Local Mode',
                  desc: 'Blocks outbound cloud AI calls and external embeds so ZiinK stays 100% client/local.',
                  value: Boolean(prefs.airGappedMode),
                },
              ] as const
            ).map((opt) => (
              <label key={opt.key} className="flex items-start justify-between gap-3 py-2 border-t zk-border-soft first:border-t-0 cursor-pointer">
                <div className="space-y-0.5">
                  <div className="font-medium">{opt.title}</div>
                  <div className="text-[10.5px] zk-muted leading-snug">{opt.desc}</div>
                </div>
                <input
                  type="checkbox"
                  checked={opt.value}
                  onChange={(e) => onChange({ ...prefs, [opt.key]: e.target.checked })}
                  className="mt-1 accent-[var(--zk-accent)] shrink-0"
                />
              </label>
            ))}

            <div className="pt-2 border-t zk-border-soft flex items-center justify-between gap-3">
              <div>
                <div className="font-medium">Daily Study Target (minutes)</div>
                <div className="text-[10.5px] zk-muted">Used to pace Study Hub timers and weekly Analytics progress bars.</div>
              </div>
              <input
                type="number"
                min={10}
                max={480}
                step={5}
                value={prefs.autoDailyGoalMin ?? 45}
                onChange={(e) => onChange({ ...prefs, autoDailyGoalMin: Math.max(10, Math.min(480, Number(e.target.value) || 45)) })}
                className="w-20 px-2 py-1 rounded-lg border zk-border zk-paper text-center font-mono text-[11px]"
              />
            </div>

            {/* Real Browser Storage Quota Inspector */}
            <div className="pt-2 border-t zk-border-soft">
              <StorageHealthPanel
                workspace={workspace}
                onUpdateWorkspace={onUpdateWorkspace}
                onNotify={onNotify}
                compact
              />
            </div>
          </div>

          {/* Accent Colors */}
          <div className="space-y-2">
            <div className="font-semibold">Accent Color</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(Object.keys(ACCENT_PRESETS) as WorkspacePrefs['accentId'][]).map((id) => {
                const p = ACCENT_PRESETS[id];
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChange({ ...prefs, accentId: id })}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left ${
                      prefs.accentId === id ? 'border-[var(--zk-accent)] zk-accent-soft font-semibold' : 'zk-border zk-card zk-hover'
                    }`}
                  >
                    <span style={{ backgroundColor: p.color }} className="w-3.5 h-3.5 rounded-full shrink-0" />
                    <span className="truncate">{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Paper Tone */}
          <div className="space-y-2">
            <div className="font-semibold">Paper Tone <span className="font-normal zk-muted">(Light Mode)</span></div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(Object.keys(PAPER_PRESETS) as WorkspacePrefs['paperId'][]).map((id) => {
                const p = PAPER_PRESETS[id];
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChange({ ...prefs, paperId: id })}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left ${
                      prefs.paperId === id ? 'border-[var(--zk-accent)] ring-1 ring-[var(--zk-accent)] font-semibold' : 'zk-border zk-hover'
                    }`}
                    style={{ backgroundColor: p.paper, color: '#2a221b' }}
                  >
                    <span style={{ backgroundColor: p.app }} className="w-3.5 h-3.5 rounded border border-black/15 shrink-0" />
                    <span className="truncate text-[11px]">{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Reading Density */}
          <div className="space-y-2">
            <div className="font-semibold">Reading Density</div>
            <p className="text-[10.5px] zk-muted">Controls padding and spacing between rows so you can fit more content or breathe more easily.</p>
            <div className="grid grid-cols-3 gap-2">
              {(['compact', 'comfortable', 'spacious'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChange({ ...prefs, density: d })}
                  className={`py-2 px-1 rounded-xl border capitalize text-[11px] sm:text-xs ${
                    prefs.density === d ? 'zk-accent-soft zk-accent-text border-[var(--zk-accent)] font-semibold' : 'zk-border zk-card zk-hover'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          {/* Default AI Engine */}
          <div className="space-y-1.5">
            <div className="font-semibold">Default AI Engine</div>
            <p className="text-[10.5px] zk-muted">Sovereign (Local) runs 100% offline using ZiinK Core v2 (free, no API key needed). Cloud modes are locked until launch.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {(
                [
                  { id: 'sovereign', title: 'Sovereign (Local)', desc: '100% offline ZiinK Core v2 · Free', locked: false },
                  { id: 'hybrid', title: 'Auto-Hybrid', desc: 'Local-first, escalates low-confidence queries to cloud', locked: true },
                  { id: 'turbo', title: 'v1.1 Turbo', desc: 'Cached low-latency cloud synthesis add-on', locked: true },
                  { id: 'core', title: 'Deep Audit', desc: 'Full contradiction, gap & citation trace add-on', locked: true },
                ] as const
              ).map((opt) => {
                const isSelected = !opt.locked;
                const tip = opt.locked
                  ? `Locked — Coming Soon: ${opt.title} is not live yet (${PRO_LOCK_CODE}). Sovereign (Local) stays unlocked.`
                  : opt.desc;
                return (
                  <div
                    key={opt.id}
                    title={tip}
                    onClick={() => {
                      if (opt.locked) {
                        setLockedAiNotice(`${opt.title} is Locked — Coming Soon (${PRO_LOCK_CODE}). Keeping Sovereign (Local) active.`);
                        return;
                      }
                      setLockedAiNotice(null);
                      onChange({ ...prefs, defaultAiEngine: opt.id });
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (opt.locked) {
                          setLockedAiNotice(`${opt.title} is Locked — Coming Soon (${PRO_LOCK_CODE}). Keeping Sovereign (Local) active.`);
                          return;
                        }
                        setLockedAiNotice(null);
                        onChange({ ...prefs, defaultAiEngine: opt.id });
                      }
                    }}
                    className={`p-3 rounded-xl border text-left space-y-1.5 cursor-pointer transition-colors ${
                      opt.locked
                        ? 'border-amber-500/35 bg-amber-500/[0.04]'
                        : isSelected
                        ? 'zk-accent-soft border-[var(--zk-accent)]'
                        : 'zk-border zk-card zk-hover'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="font-semibold flex items-center gap-1">
                        {opt.locked && <Lock className="w-3 h-3 text-amber-700 dark:text-amber-300 shrink-0" />}
                        <span>{opt.title}</span>
                      </div>
                      {opt.locked ? (
                        <ComingSoonBadge compact tooltip={tip} />
                      ) : (
                        <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200">
                          Unlocked
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] zk-muted">{opt.desc}</div>
                    {opt.locked && (
                      <div className="pt-0.5">
                        <NotifyInterestButton featureId="optional_cloud_ai_escalation" compact onNotify={onNotify} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {lockedAiNotice && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[10.5px] text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
                <span>{lockedAiNotice}</span>
                <button type="button" onClick={() => setLockedAiNotice(null)} className="shrink-0 p-0.5 rounded hover:bg-black/10" aria-label="Dismiss notice">
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t zk-border-soft">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onChange(DEFAULT_WORKSPACE_PREFS)}
                className="flex items-center gap-1.5 text-xs zk-muted hover:text-current"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset defaults</span>
              </button>
              <button
                type="button"
                onClick={exportSettings}
                className="flex items-center gap-1.5 text-xs zk-muted hover:text-current"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export settings</span>
              </button>
            </div>
            <button type="button" onClick={onClose} className="px-4 py-1.5 rounded-lg zk-accent-btn font-medium">
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
