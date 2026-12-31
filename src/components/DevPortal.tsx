import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Check,
  Copy,
  Cpu,
  Database,
  KeyRound,
  LogIn,
  LogOut,
  Plus,
  Server,
  ShieldCheck,
  Sliders,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  auth,
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  onAuthStateChanged,
  signInWithGoogle,
  signOutFirebase,
  type FirebaseUser,
} from '../services/firebase';
import {
  createApiTokenCloud,
  deleteApiTokenCloud,
  ensureUserDocs,
  listApiTokensCloud,
  revokeApiTokenCloud,
  saveTrainingSampleCloud,
  type ApiTokenView,
} from '../services/cloudSync';
import {
  FIRESTORE_INDEX_SUMMARY,
  PRODUCTION_FIRESTORE_COLLECTIONS,
  bootstrapProductionDatabase,
  inspectFirestoreHealth,
  isVerifiedAdminUser,
  type FirestoreHealthReport,
} from '../services/firestoreSchemaService';
import { AdminPanelModal } from './AdminPanelModal';
import { AiTuningWorkbench } from './AiTuningWorkbench';
import { DevOpsWorkbench } from './DevOpsWorkbench';
import { ZinkCoreLabModal } from './ZinkCoreLabModal';
import {
  POWER_USER_FEATURES,
  checkFreeVaultEntitlement,
} from '../services/entitlements';
import type { WorkspaceState } from '../types/domain';

interface DevPortalProps {
  workspace: WorkspaceState;
  onExitDev: () => void;
}

const FIRESTORE_COLLECTIONS = PRODUCTION_FIRESTORE_COLLECTIONS;

export const DevPortal: React.FC<DevPortalProps> = ({ workspace, onExitDev }) => {
  const [tab, setTab] = useState<'admin' | 'tuning' | 'ops' | 'qa' | 'tokens' | 'schema' | 'docs'>('admin');
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(auth.currentUser);
  const [tokens, setTokens] = useState<ApiTokenView[]>([]);
  const [tokenLabel, setTokenLabel] = useState('CLI / External App');
  const [newPlainToken, setNewPlainToken] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [showLabModal, setShowLabModal] = useState(false);

  // Hardened /dev Power User Add-Ons Override state (zero billing/checkout)
  const [proAdminToken, setProAdminToken] = useState('');
  const [proNote, setProNote] = useState('');
  const [proStatus, setProStatus] = useState<{
    unlocked: boolean;
    updatedAt?: string;
    updatedBy?: string;
    note?: string;
    scope?: string[];
  } | null>(null);
  const [proBusy, setProBusy] = useState(false);

  // Quick training sample uploader to Firestore
  const [dsText, setDsText] = useState('');
  const [dsIntent, setDsIntent] = useState('explain');
  const [dbHealth, setDbHealth] = useState<FirestoreHealthReport | null>(null);
  const [dbBusy, setDbBusy] = useState(false);
  const [dsDomain, setDsDomain] = useState('computer_science');
  const [dsDiff, setDsDiff] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');

  const getAdminHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (proAdminToken.trim()) {
      h['X-Admin-Token'] = proAdminToken.trim();
    } else if (auth.currentUser) {
      const idToken = await auth.currentUser.getIdToken();
      h['Authorization'] = `Bearer ${idToken}`;
    }
    return h;
  }, [proAdminToken]);

  const loadIndividualProStatus = useCallback(async () => {
    setProBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/entitlements/individual-pro', {
        headers: await getAdminHeaders(),
        credentials: 'same-origin',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json?.error || `Admin auth required (HTTP ${res.status}).`);
        return;
      }
      setProStatus(json);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Could not fetch Power User override status.');
    } finally {
      setProBusy(false);
    }
  }, [getAdminHeaders]);

  const toggleIndividualPro = useCallback(
    async (unlocked: boolean) => {
      setProBusy(true);
      setErrorMsg(null);
      setStatusMsg(null);
      try {
        const res = await fetch('/api/admin/entitlements/individual-pro', {
          method: 'POST',
          headers: await getAdminHeaders(),
          credentials: 'same-origin',
          body: JSON.stringify({ unlocked, note: proNote.trim() || undefined }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorMsg(json?.error || `Override update denied (HTTP ${res.status}).`);
          return;
        }
        setProStatus(json.individualPro || { unlocked });
        setProNote('');
        setStatusMsg(
          unlocked
            ? 'Power User add-ons unlocked via /dev override.'
            : 'Power User add-ons locked back to Coming Soon default.'
        );
      } catch (e) {
        setErrorMsg(e instanceof Error ? e.message : 'Could not update Power User override.');
      } finally {
        setProBusy(false);
      }
    },
    [getAdminHeaders, proNote]
  );

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setFbUser(u);
    });
  }, []);

  const loadTokens = useCallback(async () => {
    if (!auth.currentUser) {
      setTokens([]);
      return;
    }
    try {
      const list = await listApiTokensCloud();
      setTokens(list);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Could not load tokens.');
    }
  }, []);

  useEffect(() => {
    if (fbUser && tab === 'tokens') {
      void loadTokens();
    }
  }, [fbUser, tab, loadTokens]);

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      setErrorMsg('Clipboard unavailable.');
    }
  };

  const handleCreateToken = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await createApiTokenCloud(tokenLabel, ['zink_core:ask', 'zink_core:search', 'zink_core:summarize']);
      setNewPlainToken(res.token);
      setTokens((prev) => [res.view, ...prev]);
      setStatusMsg('Token created. Copy it now — only its SHA-256 hash is stored in Firestore.');
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Token creation failed.');
    }
  };

  const handlePushSample = async () => {
    if (!dsText.trim()) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await saveTrainingSampleCloud({
        text: dsText.trim(),
        intent: dsIntent,
        domain: dsDomain,
        difficulty: dsDiff,
      });
      setDsText('');
      setStatusMsg('Saved labeled sample to Firestore aiDatasets collection.');
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Saving training sample failed (admin account required).');
    }
  };

  const isOwnerAdmin = Boolean(
    ADMIN_EMAIL &&
      fbUser?.emailVerified &&
      fbUser?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  // Hard client-side gate (paired with fail-closed server-side Firebase ID token verification on /api/admin/* and mutating /api/v1/zink-core/*)
  if (!isOwnerAdmin) {
    return (
      <div className="h-[100dvh] w-full flex flex-col items-center justify-center p-4 zk-app">
        <div className="w-full max-w-md rounded-2xl border zk-border zk-card shadow-xl p-6 space-y-4 text-center">
          <div className="mx-auto w-11 h-11 rounded-xl flex items-center justify-center zk-accent-soft text-[var(--zk-accent)]">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-lg font-bold">
              {fbUser ? 'Access Denied' : 'Administrator Sign-In Required'}
            </h1>
            <p className="text-xs zk-muted leading-relaxed">
              {fbUser
                ? `Signed in as ${fbUser.email || 'unknown account'}. This portal is restricted to the verified ZiinK Studio administrator.`
                : 'The ZiinK Developer Portal (/dev) is locked. Sign in with the verified administrator Google account to manage backend services, API keys, and AI training.'}
            </p>
          </div>
          {errorMsg && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {fbUser ? (
              <button
                type="button"
                onClick={() => void signOutFirebase()}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl border zk-border zk-hover text-xs font-medium"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  setErrorMsg(null);
                  try {
                    const cred = await signInWithGoogle();
                    await ensureUserDocs(cred.user);
                  } catch (e) {
                    setErrorMsg(e instanceof Error ? e.message : 'Sign-in cancelled.');
                  }
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl zk-accent-btn text-xs font-semibold"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign in with Google</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExitDev}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl border zk-border zk-hover text-xs font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to App</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-full flex flex-col zk-app overflow-hidden">
      {/* Dedicated Developer Portal Header — completely separated from user app */}
      <header className="h-12 shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 border-b zk-border zk-chrome">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onExitDev}
            className="flex h-8 items-center gap-1.5 px-2.5 rounded-lg border zk-border zk-hover text-xs font-medium shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Back to App</span>
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <Terminal className="w-4 h-4 text-[var(--zk-accent)] shrink-0" />
            <h1 className="font-display text-sm font-bold truncate">ZiinK Developer Portal</h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {fbUser ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="hidden md:inline zk-muted truncate max-w-[190px]">
                {fbUser.email} {isOwnerAdmin ? '(Admin)' : '(User)'}
              </span>
              <button
                type="button"
                onClick={() => void signOutFirebase()}
                className="flex h-8 items-center gap-1 px-2.5 rounded-lg border zk-border zk-hover text-xs"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={async () => {
                try {
                  const cred = await signInWithGoogle();
                  await ensureUserDocs(cred.user);
                  setStatusMsg('Signed in with Google.');
                } catch (e) {
                  setErrorMsg(e instanceof Error ? e.message : 'Sign-in cancelled.');
                }
              }}
              className="flex h-8 items-center gap-1.5 px-3 rounded-lg zk-accent-btn text-xs font-semibold"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Admin Sign-In</span>
            </button>
          )}
        </div>
      </header>

      {/* Portal Tabs */}
      <nav className="flex items-center gap-1 px-3 sm:px-5 border-b zk-border zk-paper overflow-x-auto thin-scroll shrink-0">
        {(
          [
            { id: 'admin', label: 'Backend & AI Lab', icon: Server },
            { id: 'tuning', label: 'AI Tuning Lab', icon: Sliders },
            { id: 'ops', label: 'Employee Ops', icon: Wrench },
            { id: 'qa', label: 'QA & Evals', icon: Activity },
            { id: 'tokens', label: 'API Token Vault', icon: KeyRound },
            { id: 'schema', label: 'Production Database', icon: Database },
            { id: 'docs', label: 'Dev Setup & API Docs', icon: Terminal },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 px-3 py-2.5 border-b-2 text-xs font-medium whitespace-nowrap transition-colors ${
              tab === t.id
                ? 'border-[var(--zk-accent)] zk-accent-text'
                : 'border-transparent zk-muted hover:text-current'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto thin-scroll p-4 sm:p-6">
        <div className="max-w-5xl mx-auto space-y-5">
          {statusMsg && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {tab === 'tuning' && (
            <AiTuningWorkbench
              onStatus={(msg) => {
                setErrorMsg(null);
                setStatusMsg(msg);
              }}
            />
          )}

          {(tab === 'ops' || tab === 'qa') && (
            <DevOpsWorkbench
              mode={tab}
              workspace={workspace}
              onStatus={(msg) => {
                setErrorMsg(null);
                setStatusMsg(msg);
              }}
            />
          )}

          {tab === 'admin' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border zk-border zk-card p-5 space-y-3">
                <div className="flex items-center gap-2 font-display font-bold text-base">
                  <Server className="w-5 h-5 text-[var(--zk-accent)]" />
                  Backend & AI Admin Console
                </div>
                <p className="text-xs zk-muted leading-relaxed">
                  Monitor Express server health, memory, uptime, sanitized API audit logs, clear LRU caches, tune the confidence escalation threshold, retrain or reset ZiinK Core v2, and run live endpoint probes.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAdminModal(true)}
                  className="px-4 py-2 rounded-xl zk-accent-btn text-xs font-semibold"
                >
                  Open Admin Console
                </button>
              </div>

              <div className="rounded-2xl border zk-border zk-card p-5 space-y-3">
                <div className="flex items-center gap-2 font-display font-bold text-base">
                  <Cpu className="w-5 h-5 text-[var(--zk-accent)]" />
                  AI Model Trainer (ZiinK Core v2 Lab)
                </div>
                <p className="text-xs zk-muted leading-relaxed">
                  Test the standalone `/api/v1/zink-core/*` inference endpoints, add labeled samples, auto-harvest workspace notes, view holdout F1 & confusion matrices, edit the 155+ ontology clusters, and export ChatML/Alpaca JSONL + QLoRA scripts.
                </p>
                <button
                  type="button"
                  onClick={() => setShowLabModal(true)}
                  className="px-4 py-2 rounded-xl zk-accent-btn text-xs font-semibold"
                >
                  Launch AI Model Trainer
                </button>
              </div>

              {/* Push Curated Sample to Firestore aiDatasets */}
              <div className="md:col-span-2 rounded-2xl border zk-border zk-card p-5 space-y-3">
                <div className="font-display font-semibold text-sm">
                  Persist Training Example to Firestore (<code className="font-mono text-xs">aiDatasets</code>)
                </div>
                <p className="text-xs zk-muted">
                  Admin-only collection enforced by Firestore security rules.{' '}
                  {ADMIN_EMAIL ? (
                    <>Requires signing in as <code>{ADMIN_EMAIL}</code>.</>
                  ) : (
                    <>Set <code>VITE_ADMIN_EMAIL</code> in your environment to enable admin access.</>
                  )}
                </p>
                <textarea
                  value={dsText}
                  onChange={(e) => setDsText(e.target.value)}
                  placeholder="Enter a realistic user prompt to label for ZiinK Core v2..."
                  rows={2}
                  className="w-full rounded-xl border zk-border zk-paper px-3 py-2 text-xs outline-none"
                />
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select value={dsIntent} onChange={(e) => setDsIntent(e.target.value)} className="rounded-lg border zk-border zk-paper px-2.5 py-1.5">
                    {['summarize', 'explain', 'quiz', 'flashcards', 'compare', 'math_calc', 'cite_verify', 'contradiction_check', 'web_search', 'lecture_structure'].map((x) => (
                      <option key={x} value={x}>{x}</option>
                    ))}
                  </select>
                  <select value={dsDomain} onChange={(e) => setDsDomain(e.target.value)} className="rounded-lg border zk-border zk-paper px-2.5 py-1.5">
                    {['mathematics', 'physics', 'chemistry', 'biology', 'medicine', 'computer_science', 'engineering', 'literature', 'history', 'economics', 'law', 'education'].map((x) => (
                      <option key={x} value={x}>{x}</option>
                    ))}
                  </select>
                  <select value={dsDiff} onChange={(e) => setDsDiff(e.target.value as 'beginner' | 'intermediate' | 'advanced')} className="rounded-lg border zk-border zk-paper px-2.5 py-1.5">
                    <option value="beginner">beginner</option>
                    <option value="intermediate">intermediate</option>
                    <option value="advanced">advanced</option>
                  </select>
                  <button
                    type="button"
                    onClick={handlePushSample}
                    disabled={!dsText.trim() || !fbUser}
                    className="ml-auto px-3.5 py-1.5 rounded-lg zk-accent-btn font-medium disabled:opacity-50"
                  >
                    Save to Firestore
                  </button>
                </div>
              </div>
              {/* Power User Add-Ons — /dev Override Control (moved here after removing Org & Billing) */}
              <div className="md:col-span-2 rounded-2xl border border-amber-500/40 zk-card p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-display font-bold text-sm flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-amber-600" />
                      Power User Add-Ons — /dev Override (ZK-PRO-LOCK-23)
                    </div>
                    <p className="text-[11px] zk-muted mt-0.5">
                      Every regular feature in ZiinK Studio is free forever (<code>free: {String(checkFreeVaultEntitlement().free)}</code>). Optional Power User add-ons stay locked as Coming Soon unless unlocked here with verified admin auth.
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg font-mono text-[10.5px] font-semibold ${
                      proStatus?.unlocked
                        ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200'
                        : 'bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200'
                    }`}
                  >
                    {proStatus ? (proStatus.unlocked ? 'UNLOCKED (/dev)' : 'LOCKED (Coming Soon)') : 'Status Not Loaded'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 text-[10.5px]">
                  {POWER_USER_FEATURES.map((f) => (
                    <div key={f.id} className="rounded-lg border zk-border-soft zk-paper px-2.5 py-1.5">
                      {f.label}
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="password"
                    value={proAdminToken}
                    onChange={(e) => setProAdminToken(e.target.value)}
                    placeholder="Admin token (or sign in as admin)"
                    className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border zk-border zk-paper font-mono text-[11px]"
                  />
                  <input
                    type="text"
                    value={proNote}
                    onChange={(e) => setProNote(e.target.value)}
                    placeholder="Audit note (optional)"
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border zk-border zk-paper text-[11px]"
                  />
                  <button
                    type="button"
                    disabled={proBusy}
                    onClick={() => void loadIndividualProStatus()}
                    className="px-3 py-1.5 rounded-lg border zk-border zk-paper zk-hover font-medium disabled:opacity-50"
                  >
                    Check Status
                  </button>
                  <button
                    type="button"
                    disabled={proBusy}
                    onClick={() => void toggleIndividualPro(true)}
                    className="px-3 py-1.5 rounded-lg zk-accent-btn font-medium disabled:opacity-50"
                  >
                    Unlock via /dev
                  </button>
                  <button
                    type="button"
                    disabled={proBusy}
                    onClick={() => void toggleIndividualPro(false)}
                    className="px-3 py-1.5 rounded-lg border border-amber-400 text-amber-900 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/30 font-medium disabled:opacity-50"
                  >
                    Lock Default
                  </button>
                </div>
                {proStatus?.updatedAt && (
                  <div className="text-[10px] font-mono zk-muted">
                    Last updated by {proStatus.updatedBy || 'admin'} at {proStatus.updatedAt}
                    {proStatus.note ? ` · ${proStatus.note}` : ''}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'tokens' && (
            <div className="space-y-4">
              <div className="rounded-2xl border zk-border zk-card p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h2 className="font-display font-bold text-sm">API Token Vault (Hashed in Firestore)</h2>
                    <p className="text-xs zk-muted mt-0.5">
                      Plaintext tokens are shown once on creation. Only the SHA-256 hash and safe prefix are saved in <code>/apiTokens</code>.
                    </p>
                  </div>
                </div>
                {!fbUser ? (
                  <p className="text-xs zk-muted">Click <strong>Admin Sign-In</strong> in the header to create and manage API tokens.</p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={tokenLabel}
                      onChange={(e) => setTokenLabel(e.target.value)}
                      placeholder="Token label"
                      className="flex-1 min-w-[200px] rounded-xl border zk-border zk-paper px-3 py-2 text-xs outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleCreateToken}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl zk-accent-btn text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" /> Mint Token
                    </button>
                  </div>
                )}

                {newPlainToken && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2">
                    <code className="text-xs font-mono break-all">{newPlainToken}</code>
                    <button
                      type="button"
                      onClick={() => copyText('new-tok', newPlainToken)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg border zk-border zk-card text-xs"
                    >
                      {copiedId === 'new-tok' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      Copy Once
                    </button>
                  </div>
                )}
              </div>

              {fbUser && (
                <div className="rounded-2xl border zk-border zk-card overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="zk-chrome border-b zk-border text-[11px] uppercase zk-muted">
                        <tr>
                          <th className="px-4 py-2.5">Label</th>
                          <th className="px-4 py-2.5">Prefix</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y zk-border-soft">
                        {tokens.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-6 text-center zk-muted">No API tokens created yet.</td>
                          </tr>
                        ) : (
                          tokens.map((tk) => (
                            <tr key={tk.id}>
                              <td className="px-4 py-2.5 font-medium">{tk.label}</td>
                              <td className="px-4 py-2.5 font-mono zk-muted">{tk.prefix}…</td>
                              <td className="px-4 py-2.5">
                                <span className={tk.revoked ? 'text-red-600' : 'text-emerald-600'}>
                                  {tk.revoked ? 'Revoked' : 'Active'}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-right space-x-2">
                                {!tk.revoked && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await revokeApiTokenCloud(tk.id);
                                      void loadTokens();
                                    }}
                                    className="text-amber-600 hover:underline"
                                  >
                                    Revoke
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await deleteApiTokenCloud(tk.id);
                                    void loadTokens();
                                  }}
                                  className="text-red-600 hover:underline inline-flex items-center gap-0.5"
                                >
                                  <Trash2 className="w-3 h-3" /> Delete
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'schema' && (
            <div className="space-y-4">
              <div className="rounded-2xl border zk-border zk-card p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-display font-bold text-sm">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    Production Firestore Database ({FIRESTORE_COLLECTIONS.length} Collections)
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={dbBusy}
                      onClick={async () => {
                        setDbBusy(true);
                        setErrorMsg(null);
                        try {
                          const report = await inspectFirestoreHealth();
                          setDbHealth(report);
                          setStatusMsg(`Health check OK (${report.latencyMs}ms) · userRoot=${report.userRootExists ? 'exists' : 'not created'}`);
                        } catch (err) {
                          setErrorMsg(err instanceof Error ? err.message : 'Health check failed.');
                        } finally {
                          setDbBusy(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg border zk-border zk-paper zk-hover font-medium disabled:opacity-50"
                    >
                      Check Health
                    </button>
                    <button
                      type="button"
                      disabled={dbBusy || !fbUser}
                      onClick={async () => {
                        if (!fbUser) return;
                        setDbBusy(true);
                        setErrorMsg(null);
                        try {
                          const res = await bootstrapProductionDatabase(fbUser);
                          const report = await inspectFirestoreHealth();
                          setDbHealth(report);
                          setStatusMsg(
                            `User root initialized · userRoot=${res.userRootCreated ? 'created' : 'exists'}`
                          );
                        } catch (err) {
                          setErrorMsg(err instanceof Error ? err.message : 'Bootstrap failed.');
                        } finally {
                          setDbBusy(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg zk-accent-btn font-medium disabled:opacity-50"
                      title={
                        isVerifiedAdminUser(fbUser)
                          ? 'Initialize your /users/{uid} root document in Firestore'
                          : 'Sign in first to initialize your user root document'
                      }
                    >
                      Initialize User Root
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 zk-muted">
                  <div>Project ID: <code className="text-current font-mono">{FIREBASE_PROJECT_ID}</code></div>
                  <div>Database ID: <code className="text-current font-mono">{FIRESTORE_DATABASE_ID}</code></div>
                  <div>Free Cap: <strong>50k reads / 40k writes / 50k updates daily</strong></div>
                  <div>Rules: <strong>Hardened (`firestore.rules` · default deny)</strong></div>
                </div>
                {dbHealth && (
                  <div className="rounded-lg border zk-border zk-paper px-3 py-2 flex flex-wrap items-center gap-4 text-[11px] font-mono">
                    <span>Status: <strong>{dbHealth.online ? 'ONLINE' : 'OFFLINE'}</strong></span>
                    <span>Latency: <strong>{dbHealth.latencyMs}ms</strong></span>
                    <span>User root doc: <strong>{dbHealth.userRootExists ? 'EXISTS' : 'NOT YET CREATED'}</strong></span>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border zk-border zk-card overflow-hidden">
                <div className="px-4 py-3 border-b zk-border zk-chrome font-semibold text-xs">
                  Deployed Collections (`firebase-blueprint.json` + `firestore.rules`)
                </div>
                <div className="divide-y zk-border-soft text-xs">
                  {FIRESTORE_COLLECTIONS.map((c) => (
                    <div key={c.path} className="px-4 py-3 space-y-1">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <code className="font-mono font-semibold text-[var(--zk-accent)]">{c.path}</code>
                        <span className="text-[11px] zk-muted">{c.group} · {c.access}</span>
                      </div>
                      <div className="zk-muted">{c.desc}</div>
                      <div className="text-[10px] font-mono zk-muted">Fields: {c.fields}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border zk-border zk-card overflow-hidden">
                <div className="px-4 py-3 border-b zk-border zk-chrome font-semibold text-xs">
                  Composite Indexes (`firestore.indexes.json` · {FIRESTORE_INDEX_SUMMARY.length} indexes)
                </div>
                <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-1.5 font-mono text-[11px] zk-muted">
                  {FIRESTORE_INDEX_SUMMARY.map((idx) => (
                    <div key={idx} className="rounded border zk-border-soft zk-paper px-2.5 py-1.5">{idx}</div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'docs' && (
            <div className="space-y-4 text-xs">
              <div className="rounded-2xl border zk-border zk-card p-5 space-y-3">
                <h2 className="font-display font-bold text-sm">Developer Environment Setup</h2>
                <p className="zk-muted leading-relaxed">
                  Regular users only see the clean study workspace at <code>/</code>. This portal lives separately at <code>/dev</code> (or <code>#/dev</code>). Set these optional secrets in your hosting environment before launching publicly:
                </p>
                <pre className="rounded-xl border zk-border zk-paper p-3 overflow-x-auto font-mono text-[11px]">{`GEMINI_API_KEY=""          # Optional external LLM fallback & web grounding
ZINK_CORE_API_KEY=""       # Protects /api/v1/zink-core/* via Bearer or x-api-key
ZINK_ADMIN_TOKEN=""        # Protects /api/admin/* via Bearer or x-admin-token`}</pre>
              </div>

              <div className="rounded-2xl border zk-border zk-card p-5 space-y-3">
                <h2 className="font-display font-bold text-sm">Quick REST API Calls (`curl`)</h2>
                {[
                  { id: 'info', label: 'Engine Info', cmd: `curl ${window.location.origin}/api/v1/zink-core/info` },
                  {
                    id: 'ask',
                    label: 'Local Inference (Zero External API)',
                    cmd: `curl -X POST ${window.location.origin}/api/v1/zink-core/ask -H "Content-Type: application/json" -H "x-api-key: $ZINK_CORE_API_KEY" -d '{"question":"Explain spaced repetition SM-2"}'`,
                  },
                  {
                    id: 'admin',
                    label: 'Admin Health Overview',
                    cmd: `curl ${window.location.origin}/api/admin/overview -H "x-admin-token: $ZINK_ADMIN_TOKEN"`,
                  },
                ].map((snip) => (
                  <div key={snip.id} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{snip.label}</span>
                      <button
                        type="button"
                        onClick={() => copyText(snip.id, snip.cmd)}
                        className="flex items-center gap-1 text-[11px] zk-muted hover:text-current"
                      >
                        {copiedId === snip.id ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        Copy
                      </button>
                    </div>
                    <pre className="rounded-lg border zk-border zk-paper p-2.5 overflow-x-auto font-mono text-[11px]">{snip.cmd}</pre>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      <AdminPanelModal
        open={showAdminModal}
        onClose={() => setShowAdminModal(false)}
        onOpenAiLab={() => {
          setShowAdminModal(false);
          setShowLabModal(true);
        }}
        onNotify={(msg, kind) => (kind === 'error' ? setErrorMsg(msg) : setStatusMsg(msg))}
      />

      <ZinkCoreLabModal
        open={showLabModal}
        onClose={() => setShowLabModal(false)}
        workspaceSources={workspace.sources
          .filter((s) => s.selected && s.status !== 'error')
          .flatMap((s) =>
            (s.chunks && s.chunks.length > 0
              ? s.chunks.map((c) => ({ sourceId: s.id, sourceTitle: s.title, location: c.label, text: c.text }))
              : [{ sourceId: s.id, sourceTitle: s.title, location: 'Full Text', text: s.rawText }])
          )}
        workspaceHarvestItems={workspace.pages.map((p) => ({
          title: p.title,
          text: `${p.blocks.map((b) => b.content).join(' ')} ${p.recognizedTextIndex || ''}`.trim(),
        }))}
        noteContext={workspace.pages
          .find((p) => p.id === workspace.activePageId)
          ?.blocks.map((b) => b.content)
          .join('\n') || ''}
      />
    </div>
  );
};
