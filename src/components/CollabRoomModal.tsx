import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  CheckSquare,
  Copy,
  FilePlus2,
  Link2,
  Lock,
  LogOut,
  MessageSquare,
  Play,
  Plus,
  Send,
  Timer,
  Trash2,
  Unlock,
  Users,
  X,
  Youtube,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  formatFirebaseAuthError,
  onAuthStateChanged,
  OperationType,
  reportFirestoreError,
  resendEmailVerification,
  signInWithGoogle,
  type FirebaseUser,
} from '../services/firebase';
import { EmailPasswordAuthForm } from './EmailPasswordAuthForm';
import { useOnlineStatus } from '../hooks/usePWAInstall';

interface CollabRoom {
  id: string;
  ownerId: string;
  code: string;
  title: string;
  sharedNote: string;
  active: boolean;
  timerEndMs?: number | null;
  timerLabel?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

interface RoomMessage {
  id: string;
  roomId: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt?: Timestamp;
}

interface RoomTask {
  id: string;
  roomId: string;
  text: string;
  done: boolean;
  authorId: string;
  authorName: string;
  createdAt?: Timestamp;
}

interface RoomResource {
  id: string;
  roomId: string;
  title: string;
  url: string;
  kind: 'link' | 'youtube';
  authorId: string;
  authorName: string;
  createdAt?: Timestamp;
}

interface RoomPoll {
  id: string;
  roomId: string;
  question: string;
  options: string[];
  votes: Record<string, number>;
  authorId: string;
  createdAt?: Timestamp;
}

interface RoomMember {
  uid: string;
  roomId: string;
  displayName: string;
  role: 'owner' | 'member';
  joinedAt?: Timestamp;
}

interface CollabRoomModalProps {
  activePageTitle?: string;
  initialRoomCode?: string | null;
  onImportNote: (title: string, text: string) => void;
  onClose: () => void;
}

type RoomTab = 'room' | 'tasks' | 'resources' | 'polls';

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    for (const b of bytes) suffix += chars[b % chars.length];
  } else {
    for (let i = 0; i < 6; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `ROOM-${suffix}`;
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function extractYouTubeId(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace('/', '').slice(0, 11);
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (u.hostname.includes('youtube.com') || u.hostname.includes('youtube-nocookie.com')) {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (embedIdx >= 0 && parts[embedIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[embedIdx + 1])) {
        return parts[embedIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

function validateSafeUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
  } catch {
    return null;
  }
  return null;
}

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const CollabRoomModal: React.FC<CollabRoomModalProps> = ({
  activePageTitle,
  initialRoomCode,
  onImportNote,
  onClose,
}) => {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const [fbEmailVerified, setFbEmailVerified] = useState<boolean>(() => Boolean(auth.currentUser?.emailVerified));
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [roomCodeInput, setRoomCodeInput] = useState(initialRoomCode || '');
  const [roomTitleInput, setRoomTitleInput] = useState(
    activePageTitle ? `Study Session: ${activePageTitle.slice(0, 60)}` : 'Live Study Session'
  );
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<RoomTab>('room');
  const [room, setRoom] = useState<CollabRoom | null>(null);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [tasks, setTasks] = useState<RoomTask[]>([]);
  const [resources, setResources] = useState<RoomResource[]>([]);
  const [polls, setPolls] = useState<RoomPoll[]>([]);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [playingVideoId, setPlayingVideoId] = useState<string | null>(null);

  const [noteDraft, setNoteDraft] = useState('');
  const [dirtyNote, setDirtyNote] = useState(false);
  const dirtyNoteRef = useRef(false);
  dirtyNoteRef.current = dirtyNote;

  const [msgDraft, setMsgDraft] = useState('');
  const [taskDraft, setTaskDraft] = useState('');
  const [resTitleDraft, setResTitleDraft] = useState('');
  const [resUrlDraft, setResUrlDraft] = useState('');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionsText, setPollOptionsText] = useState('Review chapter notes\nPractice problems\nQuiz each other');

  const [busy, setBusy] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const isOnline = useOnlineStatus();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setFbEmailVerified(Boolean(u?.emailVerified));
    });
    return () => unsub();
  }, []);

  // Local tick only for rendering the synced timer countdown (zero Firestore writes per tick!)
  useEffect(() => {
    if (!room?.timerEndMs || room.timerEndMs <= Date.now()) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [room?.timerEndMs]);

  useEffect(() => {
    if (!activeRoomCode || !fbUser) return;
    setError(null);
    const roomRef = doc(db, 'collabRooms', activeRoomCode);

    const unsubRoom = onSnapshot(
      roomRef,
      (snap) => {
        if (!snap.exists()) {
          setError(`Study room "${activeRoomCode}" was not found or was deleted.`);
          setRoom(null);
          return;
        }
        const data = snap.data() as CollabRoom;
        setRoom(data);
        if (!dirtyNoteRef.current) setNoteDraft(data.sharedNote || '');
      },
      (err) => setError(reportFirestoreError(err, OperationType.GET, `collabRooms/${activeRoomCode}`))
    );

    const unsubMsgs = onSnapshot(
      query(collection(db, 'collabRooms', activeRoomCode, 'messages'), orderBy('createdAt', 'asc'), limit(60)),
      (snap) => setMessages(snap.docs.map((d) => d.data() as RoomMessage)),
      (err) => setError(reportFirestoreError(err, OperationType.LIST, `collabRooms/${activeRoomCode}/messages`))
    );

    const unsubTasks = onSnapshot(
      query(collection(db, 'collabRooms', activeRoomCode, 'tasks'), orderBy('createdAt', 'asc'), limit(50)),
      (snap) => setTasks(snap.docs.map((d) => d.data() as RoomTask)),
      (err) => {
        reportFirestoreError(err, OperationType.LIST, `collabRooms/${activeRoomCode}/tasks`);
      }
    );

    const unsubRes = onSnapshot(
      query(collection(db, 'collabRooms', activeRoomCode, 'resources'), orderBy('createdAt', 'desc'), limit(40)),
      (snap) => setResources(snap.docs.map((d) => d.data() as RoomResource)),
      (err) => {
        reportFirestoreError(err, OperationType.LIST, `collabRooms/${activeRoomCode}/resources`);
      }
    );

    const unsubPolls = onSnapshot(
      query(collection(db, 'collabRooms', activeRoomCode, 'polls'), orderBy('createdAt', 'desc'), limit(15)),
      (snap) => setPolls(snap.docs.map((d) => d.data() as RoomPoll)),
      (err) => {
        reportFirestoreError(err, OperationType.LIST, `collabRooms/${activeRoomCode}/polls`);
      }
    );

    const unsubMembers = onSnapshot(
      query(collection(db, 'collabRooms', activeRoomCode, 'members'), limit(30)),
      (snap) => setMembers(snap.docs.map((d) => d.data() as RoomMember)),
      (err) => {
        reportFirestoreError(err, OperationType.LIST, `collabRooms/${activeRoomCode}/members`);
      }
    );

    return () => {
      unsubRoom();
      unsubMsgs();
      unsubTasks();
      unsubRes();
      unsubPolls();
      unsubMembers();
    };
  }, [activeRoomCode, fbUser]);

  useEffect(() => {
    if (activeTab === 'room') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, activeTab]);

  const isOwner = Boolean(fbUser && room && room.ownerId === fbUser.uid);
  const authorName = (fbUser?.displayName || fbUser?.email?.split('@')[0] || 'Student').slice(0, 80);

  const timerRemainingMs = useMemo(() => {
    if (!room?.timerEndMs) return 0;
    return Math.max(0, room.timerEndMs - nowMs);
  }, [room?.timerEndMs, nowMs]);

  const completedTasksCount = useMemo(() => tasks.filter((t) => t.done).length, [tasks]);

  const handleSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (e) {
      setError(formatFirebaseAuthError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setVerifyBusy(true);
    setVerifyNotice(null);
    setError(null);
    try {
      await resendEmailVerification();
      setVerifyNotice('Verification email sent. Check your inbox and spam folder.');
    } catch (e) {
      setError(formatFirebaseAuthError(e));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (!auth.currentUser) return;
    setVerifyBusy(true);
    setVerifyNotice(null);
    setError(null);
    try {
      await auth.currentUser.reload();
      const verified = Boolean(auth.currentUser.emailVerified);
      if (verified) {
        await auth.currentUser.getIdToken(true);
      }
      setFbEmailVerified(verified);
      setFbUser(auth.currentUser);
      setVerifyNotice(verified ? 'Email verified! You can now create or join live study rooms.' : 'Not verified yet — click the link in your email first.');
    } catch (e) {
      setError(formatFirebaseAuthError(e));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleCreateRoom = async () => {
    if (!fbUser) return;
    setBusy(true);
    setError(null);
    const code = generateRoomCode();
    const title = roomTitleInput.trim().slice(0, 120) || 'Live Study Session';
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'collabRooms', code), {
        id: code,
        ownerId: fbUser.uid,
        code,
        title,
        sharedNote: `# ${title}\n\nShare code ${code} or the invite link so classmates can join and collaborate on notes, checklist goals, study links, polls, and synced Pomodoro sprints.`,
        active: true,
        timerEndMs: null,
        timerLabel: 'Focus Sprint',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'collabRooms', code, 'members', fbUser.uid), {
        uid: fbUser.uid,
        roomId: code,
        displayName: authorName,
        role: 'owner',
        joinedAt: serverTimestamp(),
      });
      await batch.commit();
      setDirtyNote(false);
      setActiveTab('room');
      setActiveRoomCode(code);
    } catch (e) {
      setError(reportFirestoreError(e, OperationType.CREATE, `collabRooms/${code}`));
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbUser) return;
    const code = roomCodeInput.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (code.length < 6 || code.length > 24) {
      setError('Enter a valid room code (e.g., ROOM-AB12CD).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const snap = await getDoc(doc(db, 'collabRooms', code));
      if (!snap.exists()) {
        setError(`No study room found for code "${code}".`);
        return;
      }
      const roomData = snap.data() as CollabRoom;
      const memberRef = doc(db, 'collabRooms', code, 'members', fbUser.uid);
      const memberSnap = await getDoc(memberRef);
      if (!memberSnap.exists()) {
        if (!roomData.active && roomData.ownerId !== fbUser.uid) {
          setError(`Study room "${code}" is currently locked and not accepting new members.`);
          return;
        }
        await setDoc(memberRef, {
          uid: fbUser.uid,
          roomId: code,
          displayName: authorName,
          role: roomData.ownerId === fbUser.uid ? 'owner' : 'member',
          joinedAt: serverTimestamp(),
        });
      }
      setDirtyNote(false);
      setActiveTab('room');
      setActiveRoomCode(code);
    } catch (err) {
      setError(reportFirestoreError(err, OperationType.WRITE, `collabRooms/${code}/members/${fbUser.uid}`));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (memberUid: string) => {
    if (!activeRoomCode || !isOwner || !fbUser || memberUid === fbUser.uid) return;
    try {
      await deleteDoc(doc(db, 'collabRooms', activeRoomCode, 'members', memberUid));
    } catch (err) {
      setError(reportFirestoreError(err, OperationType.DELETE, `collabRooms/${activeRoomCode}/members/${memberUid}`));
    }
  };

  const handleSaveNote = async () => {
    if (!activeRoomCode || !fbUser || (!room?.active && !isOwner)) return;
    setSavingNote(true);
    setError(null);
    try {
      await updateDoc(doc(db, 'collabRooms', activeRoomCode), {
        sharedNote: noteDraft.slice(0, 16000),
        updatedAt: serverTimestamp(),
      });
      setDirtyNote(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sync shared note.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleToggleRoomLock = async () => {
    if (!activeRoomCode || !isOwner || !room) return;
    try {
      await updateDoc(doc(db, 'collabRooms', activeRoomCode), {
        active: !room.active,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update room lock status.');
    }
  };

  const handleStartSyncedTimer = async (minutes: number, label: string) => {
    if (!activeRoomCode || !fbUser || !room?.active) return;
    try {
      const endMs = Date.now() + minutes * 60_000;
      setNowMs(Date.now());
      await updateDoc(doc(db, 'collabRooms', activeRoomCode), {
        timerEndMs: Math.round(endMs),
        timerLabel: label.slice(0, 80),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start synced timer.');
    }
  };

  const handleClearSyncedTimer = async () => {
    if (!activeRoomCode || !fbUser || !room?.active) return;
    try {
      await updateDoc(doc(db, 'collabRooms', activeRoomCode), {
        timerEndMs: null,
        timerLabel: 'Focus Sprint',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear timer.');
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoomCode || !fbUser || !msgDraft.trim() || !room?.active) return;
    const text = msgDraft.trim().slice(0, 2000);
    const id = generateId('msg');
    setMsgDraft('');
    setError(null);
    try {
      await setDoc(doc(db, 'collabRooms', activeRoomCode, 'messages', id), {
        id,
        roomId: activeRoomCode,
        authorId: fbUser.uid,
        authorName,
        text,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send message.');
    }
  };

  const postStudyCheckIn = async () => {
    if (!activeRoomCode || !fbUser || !room?.active) return;
    const doneCount = tasks.filter((t) => t.done).length;
    const id = generateId('msg');
    const summary = `Study Check-in: completed ${doneCount}/${tasks.length} group goals so far. Keep going!`;
    setError(null);
    try {
      await setDoc(doc(db, 'collabRooms', activeRoomCode, 'messages', id), {
        id,
        roomId: activeRoomCode,
        authorId: fbUser.uid,
        authorName,
        text: summary,
        createdAt: serverTimestamp(),
      });
      setActiveTab('room');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post check-in.');
    }
  };

  const handleDeleteMessage = async (id: string) => {
    if (!activeRoomCode) return;
    try {
      await deleteDoc(doc(db, 'collabRooms', activeRoomCode, 'messages', id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete message.');
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoomCode || !fbUser || !taskDraft.trim() || !room?.active) return;
    const id = generateId('task');
    const text = taskDraft.trim().slice(0, 200);
    setTaskDraft('');
    try {
      await setDoc(doc(db, 'collabRooms', activeRoomCode, 'tasks', id), {
        id,
        roomId: activeRoomCode,
        text,
        done: false,
        authorId: fbUser.uid,
        authorName,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add checklist goal.');
    }
  };

  const handleToggleTask = async (task: RoomTask) => {
    if (!activeRoomCode || !room?.active) return;
    try {
      await updateDoc(doc(db, 'collabRooms', activeRoomCode, 'tasks', task.id), {
        done: !task.done,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update task.');
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!activeRoomCode) return;
    try {
      await deleteDoc(doc(db, 'collabRooms', activeRoomCode, 'tasks', taskId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete task.');
    }
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoomCode || !fbUser || !room?.active) return;
    const safeUrl = validateSafeUrl(resUrlDraft);
    if (!safeUrl) {
      setError('Enter a valid http:// or https:// URL.');
      return;
    }
    const id = generateId('res');
    const ytId = extractYouTubeId(safeUrl);
    const title = (resTitleDraft.trim() || (ytId ? 'YouTube Study Video' : safeUrl)).slice(0, 120);
    setResTitleDraft('');
    setResUrlDraft('');
    setError(null);
    try {
      await setDoc(doc(db, 'collabRooms', activeRoomCode, 'resources', id), {
        id,
        roomId: activeRoomCode,
        title,
        url: safeUrl.slice(0, 500),
        kind: ytId ? 'youtube' : 'link',
        authorId: fbUser.uid,
        authorName,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not share link.');
    }
  };

  const handleDeleteResource = async (id: string) => {
    if (!activeRoomCode) return;
    try {
      await deleteDoc(doc(db, 'collabRooms', activeRoomCode, 'resources', id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove link.');
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoomCode || !fbUser || !room?.active) return;
    const question = pollQuestion.trim().slice(0, 200);
    const options = pollOptionsText
      .split('\n')
      .map((s) => s.trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, 6);
    if (!question || options.length < 2) {
      setError('Provide a question and at least 2 options (one per line).');
      return;
    }
    const id = generateId('poll');
    setPollQuestion('');
    setError(null);
    try {
      await setDoc(doc(db, 'collabRooms', activeRoomCode, 'polls', id), {
        id,
        roomId: activeRoomCode,
        question,
        options,
        votes: {},
        authorId: fbUser.uid,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create poll.');
    }
  };

  const handleVotePoll = async (poll: RoomPoll, optionIdx: number) => {
    if (!activeRoomCode || !fbUser || !room?.active) return;
    try {
      await updateDoc(doc(db, 'collabRooms', activeRoomCode, 'polls', poll.id), {
        [`votes.${fbUser.uid}`]: optionIdx,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record vote.');
    }
  };

  const handleDeletePoll = async (pollId: string) => {
    if (!activeRoomCode) return;
    try {
      await deleteDoc(doc(db, 'collabRooms', activeRoomCode, 'polls', pollId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete poll.');
    }
  };

  const copyCode = async () => {
    if (!activeRoomCode) return;
    try {
      await navigator.clipboard.writeText(activeRoomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const copyInviteLink = async () => {
    if (!activeRoomCode) return;
    try {
      const link = `${window.location.origin}/?room=${encodeURIComponent(activeRoomCode)}`;
      await navigator.clipboard.writeText(link);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-2 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="zink-collab-room-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[92dvh] flex flex-col rounded-2xl zk-paper border zk-border shadow-2xl overflow-hidden"
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b zk-border zk-chrome shrink-0 gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 zk-accent-text shrink-0" />
            <h2 id="zink-collab-room-title" className="font-display font-bold text-sm sm:text-base truncate">
              {room ? room.title : 'Live Study Groups'}
            </h2>
            {activeRoomCode && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={copyCode}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border zk-border zk-card text-[11px] font-mono font-semibold hover:opacity-85"
                  title="Copy room code"
                >
                  <span>{activeRoomCode}</span>
                  {copiedCode ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 zk-muted" />}
                </button>
                <button
                  type="button"
                  onClick={copyInviteLink}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border zk-border zk-hover text-[11px]"
                  title="Copy invite link"
                >
                  {copiedInvite ? <Check className="w-3 h-3 text-emerald-600" /> : <Link2 className="w-3 h-3 zk-muted" />}
                  <span className="hidden sm:inline">{copiedInvite ? 'Copied Link' : 'Invite Link'}</span>
                </button>
              </div>
            )}
            {activeRoomCode && (
              <span
                className="px-2 py-0.5 rounded-md border zk-border-soft zk-card text-[10px] font-medium zk-muted"
                title={members.map((m) => m.displayName).join(', ') || 'Room members'}
              >
                {members.length || 1} member{(members.length || 1) === 1 ? '' : 's'}
              </span>
            )}
            {room && !room.active && (
              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                Locked
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isOwner && activeRoomCode && (
              <button
                type="button"
                onClick={handleToggleRoomLock}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border zk-border zk-hover text-xs"
                title={room?.active ? 'Lock room (read-only)' : 'Reopen room'}
              >
                {room?.active ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{room?.active ? 'Lock' : 'Reopen'}</span>
              </button>
            )}
            {activeRoomCode && (
              <button
                type="button"
                onClick={() => {
                  setActiveRoomCode(null);
                  setRoom(null);
                  setMessages([]);
                  setTasks([]);
                  setResources([]);
                  setPolls([]);
                  setMembers([]);
                  setPlayingVideoId(null);
                  setDirtyNote(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border zk-border zk-hover text-xs"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Leave</span>
              </button>
            )}
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg zk-hover" aria-label="Close study group">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className={`px-4 py-1.5 border-b text-[11px] flex items-center justify-between gap-2 ${
          !isOnline
            ? 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
            : 'zk-border-soft zk-chrome/50 zk-muted'
        }`}>
          <span>
            {!isOnline
              ? 'Offline — Live Study Rooms pause until reconnected. Your local Personal Vault stays editable offline.'
              : 'Shared Cloud Room — Edits sync via Firestore and do not overwrite your private Personal Vault.'}
          </span>
        </div>

        {error && (
          <div className="px-4 py-2 bg-red-500/10 border-b border-red-500/30 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="text-[11px] underline shrink-0">
              Dismiss
            </button>
          </div>
        )}

        {fbUser && !fbEmailVerified && (
          <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/30 text-[11px] text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              {verifyNotice || 'Verify your email address to create, join, or post inside Live Study Groups.'}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={verifyBusy}
                onClick={handleResendVerification}
                className="px-2 py-0.5 rounded border border-amber-500/40 bg-white/70 dark:bg-neutral-900/60 font-medium hover:opacity-90 disabled:opacity-60"
              >
                Resend email
              </button>
              <button
                type="button"
                disabled={verifyBusy}
                onClick={handleRefreshVerification}
                className="px-2 py-0.5 rounded bg-amber-600 text-white font-medium hover:bg-amber-700 disabled:opacity-60"
              >
                Refresh
              </button>
            </div>
          </div>
        )}

        {!fbUser ? (
          <div className="flex-1 overflow-y-auto thin-scroll flex flex-col items-center justify-center p-6 sm:p-8 text-center">
            <div className="w-full max-w-sm space-y-4">
              <Users className="w-10 h-10 zk-accent-text opacity-80 mx-auto" />
              <div className="space-y-1">
                <h3 className="font-display font-bold text-base">Sign in for Live Study Groups</h3>
                <p className="text-xs zk-muted leading-relaxed">
                  Collaborate in real time with shared notes, group Pomodoro sprints, checklists, YouTube study links, and live polls.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleSignIn}
                className="w-full px-4 py-2 rounded-xl zk-accent-btn text-xs font-semibold disabled:opacity-60"
              >
                {busy ? 'Signing in…' : 'Sign in with Google'}
              </button>
              <div className="flex items-center gap-2 text-[10.5px] zk-muted">
                <span className="h-px flex-1 bg-current opacity-20" />
                <span>or continue with email</span>
                <span className="h-px flex-1 bg-current opacity-20" />
              </div>
              <EmailPasswordAuthForm
                compact
                onSuccess={(u) => {
                  setError(null);
                  setFbUser(u);
                  setFbEmailVerified(Boolean(u.emailVerified));
                }}
              />
            </div>
          </div>
        ) : !activeRoomCode ? (
          <div className="flex-1 overflow-y-auto thin-scroll p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-2xl border zk-border zk-card p-5 space-y-3">
              <div className="flex items-center gap-2 font-display font-bold text-sm">
                <Plus className="w-4 h-4 zk-accent-text" />
                <span>Create a Study Group Room</span>
              </div>
              <p className="zk-muted leading-relaxed">
                Launch a live room with a shared scratchpad, chat, checklist goals, synced Pomodoro timer, shared YouTube/web links, and group polls.
              </p>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium zk-muted">Room Title</span>
                <input
                  type="text"
                  maxLength={120}
                  value={roomTitleInput}
                  onChange={(e) => setRoomTitleInput(e.target.value)}
                  placeholder="e.g., PSAT Math Sprint Group"
                  className="w-full px-3 py-2 rounded-lg border zk-border zk-paper outline-none focus:border-[var(--zk-accent)]"
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={handleCreateRoom}
                className="w-full py-2 rounded-xl zk-accent-btn font-semibold disabled:opacity-60"
              >
                {busy ? 'Creating Room…' : 'Create Live Room'}
              </button>
            </div>

            <form onSubmit={handleJoinRoom} className="rounded-2xl border zk-border zk-card p-5 space-y-3">
              <div className="flex items-center gap-2 font-display font-bold text-sm">
                <MessageSquare className="w-4 h-4 zk-accent-text" />
                <span>Join by Room Code</span>
              </div>
              <p className="zk-muted leading-relaxed">
                Paste the room code shared by a classmate or open an invite link to join instantly.
              </p>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium zk-muted">Room Code</span>
                <input
                  type="text"
                  maxLength={24}
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                  placeholder="ROOM-AB12CD"
                  className="w-full px-3 py-2 rounded-lg border zk-border zk-paper font-mono uppercase outline-none focus:border-[var(--zk-accent)]"
                />
              </label>
              <button
                type="submit"
                disabled={busy || roomCodeInput.trim().length < 6}
                className="w-full py-2 rounded-xl border zk-border zk-hover font-semibold disabled:opacity-50"
              >
                {busy ? 'Joining…' : 'Join Study Group'}
              </button>
            </form>
          </div>
        ) : (
          <>
            {/* Sub-header: Synced Timer + Tabs */}
            <div className="px-4 py-2 border-b zk-border-soft zk-chrome/60 flex items-center justify-between gap-2 flex-wrap text-xs shrink-0">
              <div className="flex items-center gap-1 overflow-x-auto thin-scroll">
                {(
                  [
                    { id: 'room', label: 'Notes & Chat', icon: MessageSquare, count: messages.length },
                    { id: 'tasks', label: 'Goals', icon: CheckSquare, count: `${completedTasksCount}/${tasks.length}` },
                    { id: 'resources', label: 'Links & YT', icon: Youtube, count: resources.length },
                    { id: 'polls', label: 'Polls', icon: BarChart3, count: polls.length },
                  ] as Array<{ id: RoomTab; label: string; icon: React.ComponentType<{ className?: string }>; count: string | number }>
                ).map((t) => {
                  const Icon = t.icon;
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg whitespace-nowrap transition ${
                        active ? 'zk-accent-soft font-semibold' : 'zk-hover zk-muted'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                      <span className="text-[10px] opacity-75">({t.count})</span>
                    </button>
                  );
                })}
              </div>

              {/* Synced Group Pomodoro Timer */}
              <div className="flex items-center gap-1.5 shrink-0">
                <Timer className="w-3.5 h-3.5 zk-accent-text" />
                {timerRemainingMs > 0 ? (
                  <>
                    <span className="font-mono font-bold text-xs tabular-nums">
                      {formatRemaining(timerRemainingMs)}
                    </span>
                    <span className="text-[10px] zk-muted hidden sm:inline truncate max-w-[90px]">
                      {room?.timerLabel || 'Sprint'}
                    </span>
                    {room?.active && (
                      <button
                        type="button"
                        onClick={handleClearSyncedTimer}
                        className="px-1.5 py-0.5 rounded border zk-border zk-hover text-[10px]"
                      >
                        Stop
                      </button>
                    )}
                  </>
                ) : (
                  room?.active && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleStartSyncedTimer(25, 'Focus 25m')}
                        className="px-2 py-0.5 rounded-md border zk-border zk-hover text-[11px]"
                      >
                        25m
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartSyncedTimer(50, 'Deep 50m')}
                        className="px-2 py-0.5 rounded-md border zk-border zk-hover text-[11px]"
                      >
                        50m
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartSyncedTimer(5, 'Break 5m')}
                        className="px-2 py-0.5 rounded-md border zk-border zk-hover text-[11px]"
                      >
                        5m
                      </button>
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Tab Views */}
            {activeTab === 'room' && (
              <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-5 overflow-hidden text-xs">
                <div className="md:col-span-3 flex flex-col border-b md:border-b-0 md:border-r zk-border min-h-[220px]">
                  <div className="px-4 py-2 border-b zk-border-soft flex items-center justify-between gap-2">
                    <span className="font-semibold text-[11px] uppercase tracking-wider zk-muted">
                      Shared Scratchpad {dirtyNote ? '· Unsaved' : '· Synced'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onImportNote(room?.title || `Room ${activeRoomCode}`, noteDraft);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border zk-border zk-hover text-[11px]"
                      >
                        <FilePlus2 className="w-3 h-3" />
                        <span>Save to Notes</span>
                      </button>
                      <button
                        type="button"
                        disabled={!dirtyNote || savingNote || (!room?.active && !isOwner)}
                        onClick={handleSaveNote}
                        className="px-2.5 py-1 rounded-md zk-accent-btn font-semibold text-[11px] disabled:opacity-50"
                      >
                        {savingNote ? 'Syncing…' : 'Sync'}
                      </button>
                    </div>
                  </div>
                  <textarea
                    value={noteDraft}
                    onChange={(e) => {
                      setNoteDraft(e.target.value);
                      setDirtyNote(true);
                    }}
                    disabled={!room?.active && !isOwner}
                    maxLength={16000}
                    placeholder="Co-write study outlines, formulas, or exam notes together…"
                    className="flex-1 w-full p-4 bg-transparent resize-none outline-none font-mono text-xs leading-relaxed disabled:opacity-60"
                  />
                </div>

                <div className="md:col-span-2 flex flex-col min-h-[220px] overflow-hidden">
                  <div className="px-4 py-2 border-b zk-border-soft flex items-center justify-between gap-2">
                    <span className="font-semibold text-[11px] uppercase tracking-wider zk-muted">
                      Live Chat ({messages.length})
                    </span>
                    {members.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap justify-end">
                        {members.slice(0, 4).map((m) => (
                          <span
                            key={m.uid}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border zk-border-soft zk-card text-[10px] zk-muted"
                            title={m.role === 'owner' ? `${m.displayName} (Owner)` : m.displayName}
                          >
                            <span className="truncate max-w-[64px]">{m.displayName.split(' ')[0]}</span>
                            {isOwner && m.uid !== fbUser.uid && (
                              <button
                                type="button"
                                onClick={() => handleRemoveMember(m.uid)}
                                className="hover:text-red-600"
                                aria-label={`Remove ${m.displayName}`}
                                title={`Remove ${m.displayName}`}
                              >
                                ×
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 overflow-y-auto thin-scroll p-3 space-y-2">
                    {messages.length === 0 ? (
                      <p className="zk-muted text-center py-6 text-[11px]">No messages yet. Kick off the study session!</p>
                    ) : (
                      messages.map((m) => {
                        const isMe = m.authorId === fbUser.uid;
                        const canDelete = isMe || isOwner;
                        return (
                          <div
                            key={m.id}
                            className={`group rounded-xl px-3 py-2 max-w-[90%] ${
                              isMe ? 'ml-auto zk-accent-soft' : 'zk-card border zk-border'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-0.5">
                              <span className="text-[10px] font-semibold opacity-75">{m.authorName}</span>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMessage(m.id)}
                                  className="opacity-60 sm:opacity-0 sm:group-hover:opacity-100 hover:text-red-600 transition"
                                  title="Delete message"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                            <div className="whitespace-pre-wrap break-words leading-relaxed">{m.text}</div>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                  <form onSubmit={handleSendMessage} className="p-2.5 border-t zk-border-soft flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={2000}
                      disabled={!room?.active}
                      value={msgDraft}
                      onChange={(e) => setMsgDraft(e.target.value)}
                      placeholder={room?.active ? 'Write a message…' : 'Room is locked'}
                      className="flex-1 px-3 py-1.5 rounded-lg border zk-border zk-card outline-none focus:border-[var(--zk-accent)] disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={!msgDraft.trim() || !room?.active}
                      className="p-2 rounded-lg zk-accent-btn disabled:opacity-50"
                      aria-label="Send message"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              </div>
            )}

            {activeTab === 'tasks' && (
              <div className="flex-1 min-h-0 flex flex-col p-4 overflow-y-auto thin-scroll text-xs space-y-3">
                <form onSubmit={handleAddTask} className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={200}
                    disabled={!room?.active}
                    value={taskDraft}
                    onChange={(e) => setTaskDraft(e.target.value)}
                    placeholder="Add a shared study goal (e.g., Finish PSAT Practice Set 2)…"
                    className="flex-1 px-3 py-2 rounded-lg border zk-border zk-card outline-none focus:border-[var(--zk-accent)] disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={!taskDraft.trim() || !room?.active}
                    className="px-3.5 py-2 rounded-lg zk-accent-btn font-semibold disabled:opacity-50 shrink-0"
                  >
                    Add Goal
                  </button>
                </form>
                {/* Shared Group Progress & Accountability Standings (real Firestore task data) */}
                {tasks.length > 0 && (() => {
                  const completed = tasks.filter((t) => t.done).length;
                  const pct = Math.round((completed / tasks.length) * 100);
                  const byMember = new Map<string, { name: string; done: number; total: number }>();
                  for (const t of tasks) {
                    const entry = byMember.get(t.authorName) || { name: t.authorName, done: 0, total: 0 };
                    entry.total += 1;
                    if (t.done) entry.done += 1;
                    byMember.set(t.authorName, entry);
                  }
                  const standings = Array.from(byMember.values())
                    .sort((a, b) => b.done - a.done || b.total - a.total)
                    .slice(0, 4);
                  return (
                    <div className="rounded-xl border zk-border zk-card p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="font-semibold">Group Goal Progress</div>
                          <div className="text-[11px] zk-muted tabular-nums">
                            {completed}/{tasks.length} goals completed · {pct}%
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={postStudyCheckIn}
                          disabled={!room?.active}
                          className="px-2.5 py-1 rounded-md border zk-border zk-paper zk-hover text-[11px] font-medium disabled:opacity-50 whitespace-nowrap"
                        >
                          Post Check-In
                        </button>
                      </div>
                      <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                        <div style={{ width: `${pct}%` }} className="h-full bg-[var(--zk-accent)] transition-all" />
                      </div>
                      {standings.length > 0 && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] zk-muted tabular-nums">
                          {standings.map((m) => (
                            <span key={m.name}>
                              <strong className="font-semibold text-[var(--zk-ink)]">{m.name}</strong> {m.done}/{m.total}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
                {tasks.length === 0 ? (
                  <div className="py-10 text-center zk-muted">No shared goals yet. Add the first checklist item above.</div>
                ) : (
                  <div className="space-y-1.5">
                    {tasks.map((t) => (
                      <div key={t.id} className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border zk-border zk-card">
                        <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={t.done}
                            disabled={!room?.active}
                            onChange={() => handleToggleTask(t)}
                            className="accent-[var(--zk-accent)] shrink-0"
                          />
                          <span className={`truncate ${t.done ? 'line-through opacity-55' : ''}`}>{t.text}</span>
                        </label>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] zk-muted hidden sm:inline">{t.authorName}</span>
                          {(t.authorId === fbUser.uid || isOwner) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(t.id)}
                              className="p-1 rounded zk-hover text-red-600/80"
                              title="Remove goal"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'resources' && (
              <div className="flex-1 min-h-0 flex flex-col p-4 overflow-y-auto thin-scroll text-xs space-y-3">
                <form onSubmit={handleAddResource} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <input
                    type="text"
                    maxLength={120}
                    disabled={!room?.active}
                    value={resTitleDraft}
                    onChange={(e) => setResTitleDraft(e.target.value)}
                    placeholder="Title (e.g., Khan Academy Lecture)"
                    className="sm:col-span-2 px-3 py-2 rounded-lg border zk-border zk-card outline-none focus:border-[var(--zk-accent)] disabled:opacity-50"
                  />
                  <input
                    type="url"
                    maxLength={500}
                    disabled={!room?.active}
                    value={resUrlDraft}
                    onChange={(e) => setResUrlDraft(e.target.value)}
                    placeholder="https://youtube.com/watch?v=... or web URL"
                    className="sm:col-span-2 px-3 py-2 rounded-lg border zk-border zk-card outline-none focus:border-[var(--zk-accent)] disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={!resUrlDraft.trim() || !room?.active}
                    className="px-3 py-2 rounded-lg zk-accent-btn font-semibold disabled:opacity-50"
                  >
                    Share Link
                  </button>
                </form>

                {playingVideoId && (
                  <div className="rounded-xl overflow-hidden border zk-border bg-black">
                    <div className="flex items-center justify-between px-3 py-1.5 bg-neutral-900 text-neutral-200 text-[11px]">
                      <span>Playing shared YouTube video inside room</span>
                      <button type="button" onClick={() => setPlayingVideoId(null)} className="underline">
                        Close Player
                      </button>
                    </div>
                    <div className="aspect-video w-full">
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${playingVideoId}?autoplay=1&rel=0`}
                        title="Shared Study Video"
                        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                        allowFullScreen
                        className="w-full h-full border-0"
                      />
                    </div>
                  </div>
                )}

                {resources.length === 0 ? (
                  <div className="py-10 text-center zk-muted">No links shared yet. Paste a YouTube study video or reference link above.</div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {resources.map((r) => {
                      const ytId = extractYouTubeId(r.url);
                      return (
                        <div key={r.id} className="rounded-xl border zk-border zk-card p-3 flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="font-semibold truncate flex items-center gap-1.5">
                              {ytId ? <Youtube className="w-3.5 h-3.5 text-red-600 shrink-0" /> : <Link2 className="w-3.5 h-3.5 zk-accent-text shrink-0" />}
                              <span className="truncate">{r.title}</span>
                            </div>
                            <div className="text-[10px] zk-muted truncate">{r.url}</div>
                            <div className="flex items-center gap-2 pt-1">
                              {ytId && (
                                <button
                                  type="button"
                                  onClick={() => setPlayingVideoId(ytId)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md zk-accent-btn text-[10px] font-semibold"
                                >
                                  <Play className="w-3 h-3" />
                                  <span>Watch Here</span>
                                </button>
                              )}
                              <a
                                href={r.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[10px] underline zk-muted hover:opacity-80"
                              >
                                Open External
                              </a>
                              <span className="text-[10px] zk-muted">· {r.authorName}</span>
                            </div>
                          </div>
                          {(r.authorId === fbUser.uid || isOwner) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteResource(r.id)}
                              className="p-1 rounded zk-hover text-red-600/80 shrink-0"
                              title="Remove link"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'polls' && (
              <div className="flex-1 min-h-0 flex flex-col p-4 overflow-y-auto thin-scroll text-xs space-y-4">
                <form onSubmit={handleCreatePoll} className="rounded-xl border zk-border zk-card p-3 space-y-2">
                  <div className="font-semibold text-[11px] uppercase tracking-wider zk-muted">New Group Poll</div>
                  <input
                    type="text"
                    maxLength={200}
                    disabled={!room?.active}
                    value={pollQuestion}
                    onChange={(e) => setPollQuestion(e.target.value)}
                    placeholder="What should we focus on next?"
                    className="w-full px-3 py-1.5 rounded-lg border zk-border zk-paper outline-none focus:border-[var(--zk-accent)] disabled:opacity-50"
                  />
                  <textarea
                    rows={3}
                    disabled={!room?.active}
                    value={pollOptionsText}
                    onChange={(e) => setPollOptionsText(e.target.value)}
                    placeholder="One option per line (2–6 options)"
                    className="w-full px-3 py-1.5 rounded-lg border zk-border zk-paper outline-none focus:border-[var(--zk-accent)] disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={!pollQuestion.trim() || !room?.active}
                    className="px-3.5 py-1.5 rounded-lg zk-accent-btn font-semibold disabled:opacity-50"
                  >
                    Post Poll
                  </button>
                </form>

                {polls.length === 0 ? (
                  <div className="py-6 text-center zk-muted">No polls yet. Vote together on what topic to tackle next.</div>
                ) : (
                  <div className="space-y-3">
                    {polls.map((poll) => {
                      const voteValues = Object.values(poll.votes || {});
                      const totalVotes = voteValues.length;
                      const myVote = poll.votes?.[fbUser.uid];
                      return (
                        <div key={poll.id} className="rounded-xl border zk-border zk-card p-3.5 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-semibold text-sm">{poll.question}</div>
                            {(poll.authorId === fbUser.uid || isOwner) && (
                              <button
                                type="button"
                                onClick={() => handleDeletePoll(poll.id)}
                                className="p-1 rounded zk-hover text-red-600/80 shrink-0"
                                title="Delete poll"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="space-y-1.5">
                            {poll.options.map((opt, idx) => {
                              const count = voteValues.filter((v) => v === idx).length;
                              const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                              const selected = myVote === idx;
                              return (
                                <button
                                  key={`${poll.id}-${idx}`}
                                  type="button"
                                  disabled={!room?.active}
                                  onClick={() => handleVotePoll(poll, idx)}
                                  className={`w-full text-left rounded-lg border px-3 py-1.5 relative overflow-hidden transition ${
                                    selected ? 'border-[var(--zk-accent)] font-semibold' : 'zk-border zk-paper hover:opacity-90'
                                  }`}
                                >
                                  <div
                                    className="absolute inset-y-0 left-0 bg-[var(--zk-accent)]/15 transition-all"
                                    style={{ width: `${pct}%` }}
                                  />
                                  <div className="relative flex items-center justify-between gap-2">
                                    <span>{opt}</span>
                                    <span className="text-[10px] font-mono zk-muted">
                                      {count} ({pct}%)
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                          <div className="text-[10px] zk-muted">{totalVotes} total vote{totalVotes === 1 ? '' : 's'}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
