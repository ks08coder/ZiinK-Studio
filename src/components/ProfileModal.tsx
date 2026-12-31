import React, { useEffect, useState } from 'react';
import { Check, Cloud, LogIn, LogOut, MailWarning, Plus, RefreshCw, User as UserIcon, X } from 'lucide-react';
import type { User, WorkspaceState } from '../types/domain';
import { uid } from '../services/storage';
import {
  auth,
  formatFirebaseAuthError,
  onAuthStateChanged,
  resendEmailVerification,
  signInWithGoogle,
  signOutFirebase,
  type FirebaseUser,
} from '../services/firebase';
import { ensureUserDocs, syncWorkspaceSummaryToCloud } from '../services/cloudSync';
import { EmailPasswordAuthForm } from './EmailPasswordAuthForm';
import { ComingSoonAddonRow, PRO_LOCK_CODE } from './ComingSoonGate';

export interface ProfileEntry {
  key: string;
  user: User;
}

interface ProfileModalProps {
  activeKey: string;
  activeUser: User;
  profiles: ProfileEntry[];
  workspace?: WorkspaceState;
  onSwitchProfile: (key: string) => void;
  onCreateSignInProfile: (user: User, key: string) => void;
  onUpdateActiveUser: (patch: Partial<User>) => void;
  onSignOutToGuest: () => void;
  onNotify?: (msg: string, kind?: 'info' | 'error') => void;
  onClose: () => void;
}

const AVATAR_COLORS = ['#2563EB', '#059669', '#7C3AED', '#DC2626', '#D97706', '#0F172A'];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  activeKey,
  activeUser,
  profiles,
  workspace,
  onSwitchProfile,
  onCreateSignInProfile,
  onUpdateActiveUser,
  onSignOutToGuest,
  onNotify,
  onClose,
}) => {
  const [mode, setMode] = useState<'overview' | 'create'>('overview');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [color, setColor] = useState('#2563EB');
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(auth.currentUser);
  const [fbEmailVerified, setFbEmailVerified] = useState<boolean>(Boolean(auth.currentUser?.emailVerified));
  const [showEmailAuth, setShowEmailAuth] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setFbEmailVerified(Boolean(u?.emailVerified));
    });
  }, []);

  const handleCloudSignIn = async () => {
    setSyncBusy(true);
    setSyncMsg(null);
    try {
      const cred = await signInWithGoogle();
      const u = cred?.user;
      if (u) {
        if (u.emailVerified) {
          await ensureUserDocs(u);
        }
        setSyncMsg(`Connected as ${u.email || u.displayName}.`);
        onNotify?.(`Cloud signed in as ${u.displayName || u.email}.`);
      }
    } catch (e) {
      setSyncMsg(formatFirebaseAuthError(e));
    } finally {
      setSyncBusy(false);
    }
  };

  const handleEmailAuthSuccess = async (u: FirebaseUser, isNewUser: boolean) => {
    setFbUser(u);
    setFbEmailVerified(Boolean(u.emailVerified));
    if (u.emailVerified) {
      try {
        await ensureUserDocs(u);
      } catch {
        // non-blocking
      }
      setSyncMsg(`Connected as ${u.email || u.displayName}.`);
      onNotify?.(`Cloud signed in as ${u.displayName || u.email}.`);
    } else {
      setSyncMsg(
        isNewUser
          ? 'Account created! Check your inbox and click the verification link to unlock Cloud Sync.'
          : 'Please verify your email address to unlock Cloud Sync and Live Study Rooms.'
      );
    }
  };

  const handleResendVerification = async () => {
    setVerifyBusy(true);
    setSyncMsg(null);
    try {
      await resendEmailVerification();
      setSyncMsg('Verification email sent. Check your inbox and spam folder.');
    } catch (e) {
      setSyncMsg(formatFirebaseAuthError(e));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (!auth.currentUser) return;
    setVerifyBusy(true);
    setSyncMsg(null);
    try {
      await auth.currentUser.reload();
      const verified = Boolean(auth.currentUser.emailVerified);
      setFbEmailVerified(verified);
      setFbUser(auth.currentUser);
      if (verified) {
        await auth.currentUser.getIdToken(true);
        await ensureUserDocs(auth.currentUser);
        setSyncMsg('Email verified! Cloud Sync is now unlocked.');
        onNotify?.('Email verified!');
      } else {
        setSyncMsg('Email not verified yet. Open the link from your inbox, then click Refresh.');
      }
    } catch (e) {
      setSyncMsg(formatFirebaseAuthError(e));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleCloudSync = async () => {
    if (!workspace) return;
    setSyncBusy(true);
    setSyncMsg(null);
    try {
      const res = await syncWorkspaceSummaryToCloud(workspace);
      const msg = `Synced ${res.books} books, ${res.pages} pages, ${res.sources} sources.`;
      setSyncMsg(msg);
      onNotify?.(msg);
    } catch (e) {
      setSyncMsg(e instanceof Error ? e.message : 'Cloud sync failed.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleCloudSignOut = async () => {
    await signOutFirebase();
    setShowEmailAuth(false);
    setSyncMsg('Disconnected from Cloud.');
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    const key = `profile_${uid('u')}`;
    const newUser: User = {
      id: key,
      name: cleanName,
      email: email.trim() || `${cleanName.toLowerCase().replace(/\s+/g, '.')}@local.zink`,
      initials: getInitials(cleanName),
      isGuest: false,
      avatarColor: color,
      createdAt: new Date().toISOString(),
    };
    onCreateSignInProfile(newUser, key);
    setName('');
    setEmail('');
    setMode('overview');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-xl bg-white dark:bg-[#161B22] border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <h3 className="font-display text-base font-semibold text-neutral-900 dark:text-neutral-50">
            Account & Profiles
          </h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800">
            <X className="w-4 h-4 text-neutral-500" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-xs">
          {/* Active Profile Card */}
          <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-neutral-50 dark:bg-[#0E1117] border border-neutral-200 dark:border-neutral-800">
            <div
              className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold text-white shrink-0"
              style={{ backgroundColor: activeUser.avatarColor || '#2563EB' }}
            >
              {activeUser.initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                {activeUser.name}
              </div>
              <div className="text-[11px] text-neutral-500 truncate">
                {activeUser.isGuest ? 'Guest session · local device storage' : activeUser.email}
              </div>
            </div>
            {!activeUser.isGuest && (
              <button
                type="button"
                onClick={onSignOutToGuest}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Guest</span>
              </button>
            )}
          </div>

          {mode === 'overview' ? (
            <>
              {/* Quick Edit Display Name */}
              <div className="space-y-2">
                <label className="block font-medium text-neutral-700 dark:text-neutral-300">
                  Display name
                </label>
                <input
                  type="text"
                  value={activeUser.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateActiveUser({ name: val, initials: getInitials(val || 'G') });
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
                />
              </div>

              {/* Saved Local Profiles */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">
                    Switch workspace profile
                  </span>
                  <button
                    type="button"
                    onClick={() => setMode('create')}
                    className="flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New profile</span>
                  </button>
                </div>
                <div className="divide-y divide-neutral-100 dark:divide-neutral-800 rounded-lg border border-neutral-200 dark:border-neutral-800">
                  {profiles.map((p) => {
                    const isActive = p.key === activeKey;
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => {
                          onSwitchProfile(p.key);
                          onClose();
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/60"
                      >
                        <div
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0"
                          style={{ backgroundColor: p.user.avatarColor || '#2563EB' }}
                        >
                          {p.user.initials}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-neutral-900 dark:text-neutral-100 truncate">
                            {p.user.name}
                          </div>
                          <div className="text-[10px] text-neutral-500 truncate">
                            {p.user.isGuest ? 'Default Guest' : p.user.email}
                          </div>
                        </div>
                        {isActive && <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Cloud Account & Free-Tier Sync */}
              <div className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0E1117] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-neutral-800 dark:text-neutral-200">
                    <Cloud className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Cloud Account & Sync</span>
                  </div>
                  <span className="text-[10px] font-medium text-neutral-500">Free</span>
                </div>
                {fbUser ? (
                  <div className="space-y-2">
                    <div className="text-[11px] text-neutral-600 dark:text-neutral-400 truncate">
                      Signed in as <span className="font-medium text-neutral-900 dark:text-neutral-100">{fbUser.email || fbUser.displayName}</span>
                    </div>
                    {!fbEmailVerified && (
                      <div className="rounded-lg border border-amber-400/50 bg-amber-500/10 p-2.5 space-y-2 text-[11px] text-amber-900 dark:text-amber-200">
                        <div className="flex items-start gap-1.5">
                          <MailWarning className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span className="leading-snug">
                            Verify your email address to unlock Cloud Sync and Live Study Rooms.
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={verifyBusy}
                            onClick={handleResendVerification}
                            className="px-2 py-1 rounded-md border border-amber-500/40 bg-white/70 dark:bg-neutral-900/60 font-medium hover:opacity-90 disabled:opacity-60"
                          >
                            Resend email
                          </button>
                          <button
                            type="button"
                            disabled={verifyBusy}
                            onClick={handleRefreshVerification}
                            className="px-2 py-1 rounded-md bg-amber-600 text-white font-medium hover:bg-amber-700 disabled:opacity-60"
                          >
                            Refresh status
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {workspace && (
                        <button
                          type="button"
                          disabled={syncBusy || !fbEmailVerified}
                          onClick={handleCloudSync}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700 disabled:opacity-60"
                        >
                          <RefreshCw className={`w-3 h-3 ${syncBusy ? 'animate-spin' : ''}`} />
                          <span>{syncBusy ? 'Syncing…' : 'Sync Summary'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleCloudSignOut}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      >
                        <LogOut className="w-3 h-3" />
                        <span>Sign out</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-[11px] text-neutral-500 leading-relaxed">
                      Sign in with Google or Email &amp; Password to back up book summaries, study logs, and join live study groups.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={syncBusy}
                        onClick={handleCloudSignIn}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700 disabled:opacity-60"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>{syncBusy ? 'Connecting…' : 'Sign in with Google'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowEmailAuth((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      >
                        <span>{showEmailAuth ? 'Hide email form' : 'Email & Password'}</span>
                      </button>
                    </div>
                    {showEmailAuth && (
                      <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800">
                        <EmailPasswordAuthForm compact onSuccess={handleEmailAuthSuccess} />
                      </div>
                    )}
                  </div>
                )}
                {syncMsg && <p className="text-[10.5px] text-neutral-600 dark:text-neutral-400">{syncMsg}</p>}
                <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800">
                  <ComingSoonAddonRow
                    featureId="cloud_vault_backup"
                    title="Cloud Vault & Full Binary Sync"
                    description="Automatic encrypted cloud backups for PDFs, audio, and canvas media are not live yet. Free summary sync and offline JSON backups remain active."
                    tooltip={`Locked — Coming Soon (${PRO_LOCK_CODE}). Free summary sync stays unlocked.`}
                    compact
                    onNotify={onNotify}
                  />
                </div>
              </div>

              <p className="text-[11px] text-neutral-500 leading-relaxed">
                Each profile keeps its own private Books, Notes, Sources, and Handwriting Profile stored locally on this device. Export a JSON backup from the Data menu to move your workspace across devices.
              </p>
            </>
          ) : (
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                <UserIcon className="w-4 h-4 text-blue-600" />
                <span>Sign in / Create local profile</span>
              </div>
              <div>
                <label className="block font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Full name
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Alex Morgan"
                  className="w-full px-3 py-2 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Email (optional)
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@example.com"
                  className="w-full px-3 py-2 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700"
                />
              </div>
              <div>
                <label className="block font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Avatar color
                </label>
                <div className="flex items-center gap-2">
                  {AVATAR_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 rounded-full border-2 ${color === c ? 'border-neutral-900 dark:border-white scale-110' : 'border-transparent'}`}
                    />
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMode('overview')}
                  className="px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700"
                >
                  Create & switch
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
