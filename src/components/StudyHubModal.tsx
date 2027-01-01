import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Clock,
  GripHorizontal,
  Headphones,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Youtube,
} from 'lucide-react';
import { fetchStudyLogsCloud, logStudySessionCloud, type CloudStudyLog } from '../services/cloudSync';
import { uid } from '../services/storage';
import { auth as firebaseAuth } from '../services/firebase';

const STUDY_LOGS_KEY = 'zink_study_logs_v1';
const YT_BOOKMARKS_KEY = 'zink_yt_study_bookmarks_v1';

export type TimerPreset = 'pomodoro' | 'deep' | 'sprint' | 'review' | 'custom';

interface YtBookmark {
  id: string;
  title: string;
  videoId: string;
}

const DEFAULT_YT_BOOKMARKS: YtBookmark[] = [
  { id: 'yt-lofi', title: 'Lofi Beats — Focus Stream', videoId: 'jfKfPfyJRdk' },
  { id: 'yt-rain', title: 'Calm Rain Ambience', videoId: 'mPZkdNFkNps' },
];

export function extractYoutubeId(raw: string): string | null {
  const input = raw.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(input)) return input;
  try {
    const u = new URL(input);
    if (u.hostname.includes('youtu.be')) {
      const seg = u.pathname.replace('/', '').slice(0, 11);
      return /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
    }
    const v = u.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const match = u.pathname.match(/\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})/);
    if (match) return match[1];
  } catch {
    return null;
  }
  return null;
}

function playFocusChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + i * 0.14 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.14 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.14);
      osc.stop(ctx.currentTime + i * 0.14 + 0.6);
    });
  } catch {
    // Audio unavailable
  }
}

function loadLocalLogs(): CloudStudyLog[] {
  try {
    const raw = localStorage.getItem(STUDY_LOGS_KEY);
    return raw ? (JSON.parse(raw) as CloudStudyLog[]) : [];
  } catch {
    return [];
  }
}

function loadYtBookmarks(): YtBookmark[] {
  try {
    const raw = localStorage.getItem(YT_BOOKMARKS_KEY);
    return raw ? (JSON.parse(raw) as YtBookmark[]) : DEFAULT_YT_BOOKMARKS;
  } catch {
    return DEFAULT_YT_BOOKMARKS;
  }
}

interface StudyHubModalProps {
  activeBookId: string | null;
  activeBookTitle?: string;
  minimized?: boolean;
  onMinimizeChange?: (minimized: boolean) => void;
  onInsertTimestampNote?: (text: string) => void;
  onClose: () => void;
}

export const StudyHubModal: React.FC<StudyHubModalProps> = ({
  activeBookId,
  activeBookTitle,
  minimized = false,
  onMinimizeChange,
  onInsertTimestampNote,
  onClose,
}) => {
  const [tab, setTab] = useState<'timer' | 'music' | 'youtube' | 'logs'>('timer');
  const [localMinimized, setLocalMinimized] = useState(minimized);
  const isMinimized = onMinimizeChange ? minimized : localMinimized;
  const setMinimized = (val: boolean) => {
    setLocalMinimized(val);
    onMinimizeChange?.(val);
  };

  // Floating hover dock position & drag state
  const [floatPos, setFloatPos] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== 'undefined' ? Math.max(12, window.innerWidth - 310) : 24,
    y: typeof window !== 'undefined' ? Math.max(80, window.innerHeight - 130) : 480,
  }));
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const [showFloatMixer, setShowFloatMixer] = useState(false);
  const [ytKeepPlaying, setYtKeepPlaying] = useState(false);
  const [ytFloatExpanded, setYtFloatExpanded] = useState(true);
  const ytModalSlotRef = useRef<HTMLDivElement | null>(null);
  const ytFloatSlotRef = useRef<HTMLDivElement | null>(null);
  const modalBodyRef = useRef<HTMLDivElement | null>(null);
  const [ytRect, setYtRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    clipTop: number;
    clipBottom: number;
    borderRadius: string;
  } | null>(null);

  // Timer state
  const [preset, setPreset] = useState<TimerPreset>('pomodoro');
  const [customMin, setCustomMin] = useState(30);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [sessionNote, setSessionNote] = useState('');
  const [logs, setLogs] = useState<CloudStudyLog[]>(() => loadLocalLogs());

  // Manual log entry
  const [manualMin, setManualMin] = useState(25);
  const [manualNote, setManualNote] = useState('');

  // Ambient / Lo-Fi Web Audio synth state
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainsRef = useRef<{ rain?: GainNode; brown?: GainNode; lofi?: GainNode; alpha?: GainNode }>({});
  const [audioOn, setAudioOn] = useState(false);
  const [rainVol, setRainVol] = useState(0.35);
  const [brownVol, setBrownVol] = useState(0.2);
  const [lofiVol, setLofiVol] = useState(0.28);
  const [alphaVol, setAlphaVol] = useState(0.0);

  // YouTube state + live YouTube search
  const [ytInput, setYtInput] = useState('');
  const [ytTitleInput, setYtTitleInput] = useState('');
  const [bookmarks, setBookmarks] = useState<YtBookmark[]>(() => loadYtBookmarks());
  const [activeVideoId, setActiveVideoId] = useState<string>(DEFAULT_YT_BOOKMARKS[0].videoId);
  const [ytSearchQuery, setYtSearchQuery] = useState('');
  const [ytSearchBusy, setYtSearchBusy] = useState(false);
  const [ytSearchErr, setYtSearchErr] = useState<string | null>(null);
  const [ytSearchResults, setYtSearchResults] = useState<
    Array<{ videoId: string; title: string; channel: string; duration: string; thumbnail: string }>
  >([]);

  const runYoutubeSearch = async (rawQuery?: string) => {
    const q = (rawQuery ?? ytSearchQuery).trim();
    if (!q) return;
    setYtSearchQuery(q);
    setYtSearchBusy(true);
    setYtSearchErr(null);
    try {
      const resp = await fetch(`/api/media/youtube-search?q=${encodeURIComponent(q)}`);
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setYtSearchResults([]);
        setYtSearchErr('YouTube search requires the ZiinK Express server (unavailable on static hosting).');
        return;
      }
      const data = await resp.json();
      setYtSearchResults(Array.isArray(data.results) ? data.results : []);
      if (data.error) setYtSearchErr(data.error);
    } catch (err) {
      setYtSearchErr(err instanceof Error ? err.message : 'YouTube search failed.');
    } finally {
      setYtSearchBusy(false);
    }
  };

  const playAndSaveVideo = (videoId: string, title: string) => {
    setActiveVideoId(videoId);
    setYtKeepPlaying(true);
    const bm: YtBookmark = {
      id: `yt_${uid()}`,
      title: title.trim().slice(0, 90) || `Study Video (${videoId})`,
      videoId,
    };
    setBookmarks((prev) => {
      const next = [bm, ...prev.filter((b) => b.videoId !== videoId)].slice(0, 12);
      try {
        localStorage.setItem(YT_BOOKMARKS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const presetMinutes: Record<TimerPreset, number> = {
    pomodoro: 25,
    deep: 50,
    sprint: 15,
    review: 20,
    custom: Math.max(1, Math.min(180, customMin)),
  };

  // Hydrate cloud logs when signed in
  useEffect(() => {
    if (!firebaseAuth.currentUser) return;
    fetchStudyLogsCloud()
      .then((cloud) => {
        if (cloud.length === 0) return;
        setLogs((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          const merged = [...prev, ...cloud.filter((c) => !seen.has(c.id))];
          merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          localStorage.setItem(STUDY_LOGS_KEY, JSON.stringify(merged.slice(0, 100)));
          return merged.slice(0, 100);
        });
      })
      .catch(() => {
        // stay on local logs
      });
  }, []);

  const recordLog = (durationMin: number, noteText: string, mode: CloudStudyLog['mode']) => {
    const entry: CloudStudyLog = {
      id: `sl_${uid()}`,
      bookId: activeBookId || undefined,
      bookTitle: activeBookTitle || 'General Study',
      mode,
      durationMin: Math.max(1, Math.min(600, Math.round(durationMin))),
      note: noteText.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    setLogs((prev) => {
      const next = [entry, ...prev].slice(0, 100);
      localStorage.setItem(STUDY_LOGS_KEY, JSON.stringify(next));
      return next;
    });
    if (firebaseAuth.currentUser) {
      void logStudySessionCloud(entry).catch(() => {
        // graceful offline fallback
      });
    }
  };

  // Countdown tick
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          playFocusChime();
          recordLog(presetMinutes[preset], sessionNote || `Completed ${preset} focus block`, preset === 'custom' ? 'custom' : preset);
          setSessionNote('');
          return presetMinutes[preset] * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, preset, customMin, sessionNote]);

  // Ambient synthesizer lifecycle
  const stopAudio = () => {
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
      gainsRef.current = {};
    }
    setAudioOn(false);
  };

  const startAudio = () => {
    stopAudio();
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const makeNoiseBuffer = (brown: boolean) => {
        const len = ctx.sampleRate * 3;
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          if (brown) {
            data[i] = (last + 0.02 * white) / 1.02;
            last = data[i];
            data[i] *= 2.4;
          } else {
            data[i] = white * 0.45;
          }
        }
        return buf;
      };

      // Rain channel (bandpass white noise)
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = makeNoiseBuffer(false);
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1400;
      const rainGain = ctx.createGain();
      rainGain.gain.value = rainVol * 0.35;
      rainSrc.connect(rainFilter).connect(rainGain).connect(ctx.destination);
      rainSrc.start();

      // Brown noise channel (warm library rumble)
      const brownSrc = ctx.createBufferSource();
      brownSrc.buffer = makeNoiseBuffer(true);
      brownSrc.loop = true;
      const brownFilter = ctx.createBiquadFilter();
      brownFilter.type = 'lowpass';
      brownFilter.frequency.value = 340;
      const brownGain = ctx.createGain();
      brownGain.gain.value = brownVol * 0.4;
      brownSrc.connect(brownFilter).connect(brownGain).connect(ctx.destination);
      brownSrc.start();

      // Lo-Fi warm chord pad (Fmaj7 drone)
      const lofiGain = ctx.createGain();
      lofiGain.gain.value = lofiVol * 0.07;
      const lofiLp = ctx.createBiquadFilter();
      lofiLp.type = 'lowpass';
      lofiLp.frequency.value = 520;
      lofiLp.connect(lofiGain).connect(ctx.destination);
      [174.61, 220.0, 261.63, 329.63].forEach((freq) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        osc.connect(lofiLp);
        osc.start();
      });

      // Binaural Alpha Focus Tone (200Hz / 210Hz)
      const alphaGain = ctx.createGain();
      alphaGain.gain.value = alphaVol * 0.08;
      const left = ctx.createOscillator();
      left.frequency.value = 200;
      const right = ctx.createOscillator();
      right.frequency.value = 210;
      left.connect(alphaGain);
      right.connect(alphaGain);
      alphaGain.connect(ctx.destination);
      left.start();
      right.start();

      gainsRef.current = { rain: rainGain, brown: brownGain, lofi: lofiGain, alpha: alphaGain };
      setAudioOn(true);
    } catch {
      setAudioOn(false);
    }
  };

  useEffect(() => {
    const g = gainsRef.current;
    if (g.rain) g.rain.gain.value = rainVol * 0.35;
    if (g.brown) g.brown.gain.value = brownVol * 0.4;
    if (g.lofi) g.lofi.gain.value = lofiVol * 0.07;
    if (g.alpha) g.alpha.gain.value = alphaVol * 0.08;
  }, [rainVol, brownVol, lofiVol, alphaVol]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => undefined);
      }
    };
  }, []);

  const stats = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const todayMin = logs
      .filter((l) => l.createdAt.slice(0, 10) === todayKey)
      .reduce((sum, l) => sum + l.durationMin, 0);
    const totalMin = logs.reduce((sum, l) => sum + l.durationMin, 0);

    const last7: Array<{ day: string; mins: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      const mins = logs
        .filter((l) => l.createdAt.slice(0, 10) === key)
        .reduce((sum, l) => sum + l.durationMin, 0);
      last7.push({ day: d.toLocaleDateString(undefined, { weekday: 'short' }), mins });
    }
    const maxMin = Math.max(30, ...last7.map((x) => x.mins));

    // Streak
    let streak = 0;
    for (let i = 0; i < 30; i++) {
      const key = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      if (logs.some((l) => l.createdAt.slice(0, 10) === key)) streak += 1;
      else if (i > 0) break;
    }

    return { todayMin, totalMin, last7, maxMin, streak };
  }, [logs]);

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const totalPresetSec = presetMinutes[preset] * 60;
  const elapsedPct = Math.max(0, Math.min(100, Math.round(((totalPresetSec - secondsLeft) / Math.max(1, totalPresetSec)) * 100)));
  const timerPausedMidway = !running && secondsLeft > 0 && secondsLeft < totalPresetSec;
  const hasActiveFloatSession = running || timerPausedMidway || audioOn || ytKeepPlaying;
  const activeVideoTitle = bookmarks.find((b) => b.videoId === activeVideoId)?.title || 'YouTube Study Music';

  // Keep browser tab title synced with running focus timer
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (running) {
      document.title = `(${mm}:${ss}) ZiinK Studio`;
    } else {
      document.title = 'ZiinK Studio';
    }
    return () => {
      document.title = 'ZiinK Studio';
    };
  }, [running, mm, ss]);

  // Clamp floating dock inside viewport on resize
  useEffect(() => {
    if (!isMinimized) return;
    const clamp = () => {
      const dockW = Math.min(264, Math.max(200, window.innerWidth - 20));
      setFloatPos((p) => ({
        x: Math.max(8, Math.min(window.innerWidth - dockW - 8, p.x)),
        y: Math.max(8, Math.min(window.innerHeight - 80, p.y)),
      }));
    };
    clamp();
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
  }, [isMinimized]);

  // Escape minimizes if a session is active, otherwise closes cleanly
  useEffect(() => {
    if (isMinimized) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (hasActiveFloatSession) setMinimized(true);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMinimized, hasActiveFloatSession]);

  const handleRequestDismiss = () => {
    if (hasActiveFloatSession) {
      setMinimized(true);
    } else {
      onClose();
    }
  };

  const handleHardClose = () => {
    stopAudio();
    setRunning(false);
    setYtKeepPlaying(false);
    setShowFloatMixer(false);
    setMinimized(false);
    onClose();
  };

  const handleDragPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: floatPos.x, oy: floatPos.y };
  };

  const handleDragPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.sx;
    const dy = e.clientY - dragRef.current.sy;
    const dockW = typeof window !== 'undefined' ? Math.min(264, Math.max(200, window.innerWidth - 20)) : 264;
    const maxW = typeof window !== 'undefined' ? Math.max(8, window.innerWidth - dockW - 8) : 900;
    const maxH = typeof window !== 'undefined' ? Math.max(8, window.innerHeight - 72) : 600;
    setFloatPos({
      x: Math.max(8, Math.min(maxW, dragRef.current.ox + dx)),
      y: Math.max(8, Math.min(maxH, dragRef.current.oy + dy)),
    });
  };

  const handleDragPointerUp = () => {
    dragRef.current = null;
  };

  // Single persistent YouTube iframe mounted in a fixed overlay that tracks whichever slot is active
  // (full modal YouTube tab or minimized floating mini-player) so playback never reloads when toggling.
  const shouldMountYtIframe = ytKeepPlaying || (!isMinimized && tab === 'youtube');
  const ytSlotVisible = (isMinimized && ytKeepPlaying) || (!isMinimized && tab === 'youtube');

  useEffect(() => {
    if (!shouldMountYtIframe || !ytSlotVisible) {
      setYtRect(null);
      return;
    }

    const updateRect = () => {
      const slot = isMinimized ? ytFloatSlotRef.current : ytModalSlotRef.current;
      if (!slot) {
        setYtRect(null);
        return;
      }
      const r = slot.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        setYtRect(null);
        return;
      }
      let clipTop = 0;
      let clipBottom = 0;
      if (!isMinimized && modalBodyRef.current) {
        const container = modalBodyRef.current.getBoundingClientRect();
        clipTop = Math.max(0, container.top - r.top);
        clipBottom = Math.max(0, r.bottom - container.bottom);
      }
      setYtRect({
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
        clipTop,
        clipBottom,
        borderRadius: isMinimized ? '0px' : '12px',
      });
    };

    const rafId = window.requestAnimationFrame(updateRect);
    const slot = isMinimized ? ytFloatSlotRef.current : ytModalSlotRef.current;
    const ro = typeof ResizeObserver !== 'undefined' && slot ? new ResizeObserver(updateRect) : null;
    if (ro && slot) ro.observe(slot);
    window.addEventListener('resize', updateRect);
    window.addEventListener('scroll', updateRect, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('scroll', updateRect, true);
    };
  }, [shouldMountYtIframe, ytSlotVisible, isMinimized, ytFloatExpanded, floatPos, showFloatMixer, tab]);

  const ytHiddenOffslot = !ytRect || ytRect.clipTop + ytRect.clipBottom >= ytRect.height - 2;

  return (
    <>
      {shouldMountYtIframe && (
        <div
          style={
            ytRect
              ? {
                  position: 'fixed',
                  left: ytRect.left,
                  top: ytRect.top,
                  width: ytRect.width,
                  height: ytRect.height,
                  borderRadius: ytRect.borderRadius,
                  overflow: 'hidden',
                  clipPath:
                    ytRect.clipTop > 0 || ytRect.clipBottom > 0
                      ? `inset(${ytRect.clipTop}px 0px ${ytRect.clipBottom}px 0px)`
                      : undefined,
                  opacity: ytHiddenOffslot ? 0 : isMinimized && !ytFloatExpanded ? 0.9 : 1,
                  pointerEvents: ytHiddenOffslot ? 'none' : 'auto',
                  zIndex: isMinimized ? 45 : 55,
                }
              : {
                  position: 'fixed',
                  left: -9999,
                  top: -9999,
                  width: 1,
                  height: 1,
                  opacity: 0,
                  pointerEvents: 'none',
                  overflow: 'hidden',
                }
          }
          className="bg-black"
        >
          <iframe
            key="study-hub-persistent-yt"
            title="YouTube Study Player"
            src={`https://www.youtube-nocookie.com/embed/${activeVideoId}?rel=0`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0"
          />
        </div>
      )}
    <div
      className={
        isMinimized
          ? 'fixed z-40 select-none pointer-events-none'
          : 'fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-2 sm:p-4'
      }
      style={isMinimized ? { left: floatPos.x, top: floatPos.y } : undefined}
      onClick={!isMinimized ? handleRequestDismiss : undefined}
    >
      {/* Floating Minimized Hover Dock */}
      {isMinimized && (
        <div className="pointer-events-auto flex flex-col items-end gap-2 w-[min(264px,calc(100vw-20px))]">
          {/* Quick Ambient Mixer Popover */}
          {showFloatMixer && (
            <div className="w-full rounded-2xl zk-paper/95 backdrop-blur-md border zk-border shadow-xl p-3 space-y-2 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Ambient Sound Mix</span>
                <button
                  type="button"
                  onClick={() => (audioOn ? stopAudio() : startAudio())}
                  className={`px-2 py-0.5 rounded-md font-semibold text-[10px] ${
                    audioOn ? 'bg-red-600 text-white' : 'zk-accent-btn'
                  }`}
                >
                  {audioOn ? 'Stop' : 'Play'}
                </button>
              </div>
              {[
                { label: 'Rain', val: rainVol, set: setRainVol },
                { label: 'Brown', val: brownVol, set: setBrownVol },
                { label: 'Lo-Fi', val: lofiVol, set: setLofiVol },
                { label: 'Alpha', val: alphaVol, set: setAlphaVol },
              ].map((ch) => (
                <label key={ch.label} className="flex items-center gap-2">
                  <span className="w-11 zk-muted">{ch.label}</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={ch.val}
                    onChange={(e) => ch.set(Number(e.target.value))}
                    className="flex-1 accent-[var(--zk-accent)]"
                  />
                  <span className="w-7 text-right font-mono tabular-nums text-[10px] zk-muted">
                    {Math.round(ch.val * 100)}
                  </span>
                </label>
              ))}
            </div>
          )}

          {/* Persistent Floating YouTube Study Music Mini-Player */}
          {ytKeepPlaying && (
            <div className="w-full rounded-2xl overflow-hidden border zk-border bg-neutral-950 shadow-xl text-white">
              <div
                onPointerDown={handleDragPointerDown}
                onPointerMove={handleDragPointerMove}
                onPointerUp={handleDragPointerUp}
                className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-neutral-900 cursor-grab active:cursor-grabbing text-[10.5px]"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <Youtube className="w-3.5 h-3.5 text-red-500 shrink-0" />
                  <span className="truncate font-medium">{activeVideoTitle}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setYtFloatExpanded((v) => !v)}
                    className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9.5px]"
                    title={ytFloatExpanded ? 'Shrink video preview' : 'Show video preview'}
                  >
                    {ytFloatExpanded ? 'Compact' : 'Video'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setYtKeepPlaying(false)}
                    className="p-0.5 rounded hover:bg-white/15"
                    title="Stop floating player"
                    aria-label="Stop floating player"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <div
                ref={ytFloatSlotRef}
                className={ytFloatExpanded ? 'aspect-video w-full bg-black' : 'w-full h-12 bg-black overflow-hidden opacity-90'}
              />
            </div>
          )}

          {/* Main Compact Floating Hover Pill (Timer + Music controls) */}
          <div className="relative w-full rounded-2xl zk-paper/95 backdrop-blur-md border zk-border shadow-xl overflow-hidden">
            <div className="flex items-center justify-between gap-1.5 px-2.5 py-2">
              <div
                onPointerDown={handleDragPointerDown}
                onPointerMove={handleDragPointerMove}
                onPointerUp={handleDragPointerUp}
                className="flex items-center gap-1.5 min-w-0 cursor-grab active:cursor-grabbing"
                title="Drag to reposition"
              >
                <GripHorizontal className="w-3.5 h-3.5 zk-muted shrink-0" />
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    running ? 'bg-emerald-500 animate-pulse' : timerPausedMidway ? 'bg-amber-500' : 'bg-[var(--zk-accent)]'
                  }`}
                />
                <span className="font-mono font-bold text-sm tabular-nums tracking-tight">
                  {mm}:{ss}
                </span>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setRunning((r) => !r)}
                  className="p-1.5 rounded-lg zk-hover"
                  title={running ? 'Pause timer' : 'Start timer'}
                  aria-label={running ? 'Pause timer' : 'Start timer'}
                >
                  {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                </button>
                {timerPausedMidway && (
                  <button
                    type="button"
                    onClick={() => {
                      setRunning(false);
                      setSecondsLeft(presetMinutes[preset] * 60);
                    }}
                    className="p-1.5 rounded-lg zk-hover"
                    title="Reset timer"
                    aria-label="Reset timer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowFloatMixer((v) => !v)}
                  className={`p-1.5 rounded-lg transition-colors ${
                    audioOn ? 'zk-accent-soft zk-accent-text' : 'zk-hover zk-muted'
                  }`}
                  title={audioOn ? 'Ambient mixer playing — click to adjust' : 'Open quick ambient mixer'}
                  aria-label="Toggle ambient mixer controls"
                >
                  {audioOn ? <Volume2 className="w-3.5 h-3.5" /> : <SlidersHorizontal className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowFloatMixer(false);
                    setMinimized(false);
                  }}
                  className="p-1.5 rounded-lg zk-hover"
                  title="Expand Study Hub"
                  aria-label="Expand Study Hub"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleHardClose}
                  className="p-1.5 rounded-lg zk-hover text-red-600/80"
                  title="Stop & close Study Hub"
                  aria-label="Stop & close Study Hub"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {(running || timerPausedMidway) && (
              <div className="h-0.5 w-full bg-black/10 dark:bg-white/10">
                <div
                  className="h-full bg-[var(--zk-accent)] transition-all duration-500"
                  style={{ width: `${elapsedPct}%` }}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full Modal View (hidden smoothly via class when minimized — never unmounts state) */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={
          isMinimized
            ? 'hidden'
            : 'w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-2xl zk-paper border zk-border shadow-2xl overflow-hidden'
        }
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b zk-border zk-chrome shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-4 h-4 zk-accent-text shrink-0" />
            <h3 className="font-display text-sm font-bold truncate">Study Hub · Focus, Audio & Logs</h3>
            <span className="hidden sm:inline font-mono text-[11px] zk-muted tabular-nums">
              {mm}:{ss} {running ? '• LIVE' : ''}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setMinimized(true)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border zk-border zk-hover text-[11px] font-medium"
              title="Minimize to floating timer & music widget"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Float</span>
            </button>
            <button
              type="button"
              onClick={handleRequestDismiss}
              className="p-1.5 rounded-lg zk-hover"
              title={hasActiveFloatSession ? 'Minimize to floating widget' : 'Close'}
              aria-label={hasActiveFloatSession ? 'Minimize to floating widget' : 'Close'}
            >
              <X className="w-4 h-4 zk-muted" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-3 sm:px-5 border-b zk-border zk-paper overflow-x-auto thin-scroll shrink-0">
          {(
            [
              { id: 'timer', label: 'Focus Timer', icon: Clock },
              { id: 'music', label: 'Ambient Music', icon: Headphones },
              { id: 'youtube', label: 'YouTube Study', icon: Youtube },
              { id: 'logs', label: `Study Logs (${logs.length})`, icon: BarChart3 },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-3 py-2.5 border-b-2 text-xs font-medium whitespace-nowrap transition-colors ${
                tab === t.id ? 'border-[var(--zk-accent)] zk-accent-text' : 'border-transparent zk-muted hover:text-current'
              }`}
            >
              <t.icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div ref={modalBodyRef} className="flex-1 overflow-y-auto thin-scroll p-4 sm:p-6 space-y-5 text-xs">
          {tab === 'timer' && (
            <div className="flex flex-col items-center text-center space-y-5">
              <div className="flex flex-wrap justify-center gap-1.5">
                {(
                  [
                    { id: 'pomodoro', label: 'Pomodoro 25m' },
                    { id: 'deep', label: 'Deep Work 50m' },
                    { id: 'sprint', label: 'Sprint 15m' },
                    { id: 'review', label: 'Review 20m' },
                    { id: 'custom', label: 'Custom' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setRunning(false);
                      setPreset(p.id);
                      setSecondsLeft((p.id === 'custom' ? customMin : presetMinutes[p.id]) * 60);
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${
                      preset === p.id ? 'zk-accent-soft zk-accent-text border-[var(--zk-accent)]' : 'zk-border zk-card zk-hover'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {preset === 'custom' && (
                <div className="flex items-center gap-2">
                  <span className="zk-muted">Minutes:</span>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={customMin}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(180, Number(e.target.value) || 25));
                      setCustomMin(val);
                      if (!running) setSecondsLeft(val * 60);
                    }}
                    className="w-20 rounded-lg border zk-border zk-card px-2 py-1 text-center font-mono"
                  />
                </div>
              )}

              <div className="font-display text-6xl sm:text-7xl font-bold tracking-tight tabular-nums py-2">
                {mm}:{ss}
              </div>

              <input
                type="text"
                value={sessionNote}
                onChange={(e) => setSessionNote(e.target.value)}
                placeholder={`What are you focusing on? (${activeBookTitle || 'General Study'})`}
                className="w-full max-w-md rounded-xl border zk-border zk-card px-3.5 py-2 text-xs text-center outline-none"
              />

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setRunning((r) => !r)}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-xl zk-accent-btn font-semibold text-sm shadow-sm"
                >
                  {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {running ? 'Pause' : 'Start Focus'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRunning(false);
                    setSecondsLeft(presetMinutes[preset] * 60);
                  }}
                  title="Reset timer"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border zk-border zk-card zk-hover"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3 w-full max-w-md pt-3 border-t zk-border-soft">
                <div className="rounded-xl border zk-border zk-card p-3">
                  <div className="text-[10.5px] zk-muted">Today</div>
                  <div className="font-display text-lg font-bold tabular-nums">{stats.todayMin}m</div>
                </div>
                <div className="rounded-xl border zk-border zk-card p-3">
                  <div className="text-[10.5px] zk-muted">Total Logged</div>
                  <div className="font-display text-lg font-bold tabular-nums">{stats.totalMin}m</div>
                </div>
                <div className="rounded-xl border zk-border zk-card p-3">
                  <div className="text-[10.5px] zk-muted">Day Streak</div>
                  <div className="font-display text-lg font-bold tabular-nums">{stats.streak}d</div>
                </div>
              </div>
            </div>
          )}

          {tab === 'music' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-xl border zk-border zk-card p-4">
                <div>
                  <div className="font-semibold text-sm">Offline Ambient & Lo-Fi Mixer</div>
                  <p className="zk-muted mt-0.5">Synthesized live in your browser via Web Audio — zero ads, zero external tracking.</p>
                </div>
                <button
                  type="button"
                  onClick={() => (audioOn ? stopAudio() : startAudio())}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold shrink-0 ${
                    audioOn ? 'bg-red-600 text-white' : 'zk-accent-btn'
                  }`}
                >
                  {audioOn ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  {audioOn ? 'Stop Mixer' : 'Play Mix'}
                </button>
              </div>

              <div className="space-y-3">
                {[
                  { label: 'Soft Rain Window', val: rainVol, set: setRainVol },
                  { label: 'Warm Library Brown Noise', val: brownVol, set: setBrownVol },
                  { label: 'Lo-Fi Warm Chord Pad (Fmaj7)', val: lofiVol, set: setLofiVol },
                  { label: 'Alpha Focus Beat (10Hz gentle)', val: alphaVol, set: setAlphaVol },
                ].map((ch) => (
                  <label key={ch.label} className="block rounded-xl border zk-border zk-card p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{ch.label}</span>
                      <span className="font-mono zk-muted tabular-nums">{Math.round(ch.val * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={ch.val}
                      onChange={(e) => ch.set(Number(e.target.value))}
                      className="w-full accent-[var(--zk-accent)]"
                    />
                  </label>
                ))}
              </div>
              {/* Built-in YouTube Music Search */}
              <div className="rounded-xl border zk-border zk-card p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold text-sm flex items-center gap-1.5">
                    <Youtube className="w-4 h-4 text-red-600" />
                    <span>Search YouTube Study Music</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('youtube')}
                    className="text-[11px] font-medium zk-accent-text hover:underline"
                  >
                    Open full player →
                  </button>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runYoutubeSearch();
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={ytSearchQuery}
                    onChange={(e) => setYtSearchQuery(e.target.value)}
                    placeholder="Search lo-fi, piano, rain, classical focus music…"
                    className="flex-1 min-w-0 rounded-lg border zk-border zk-paper px-3 py-1.5 text-xs outline-none"
                  />
                  <button
                    type="submit"
                    disabled={ytSearchBusy || !ytSearchQuery.trim()}
                    className="px-3 py-1.5 rounded-lg zk-accent-btn text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    {ytSearchBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                    <span>Search</span>
                  </button>
                </form>
                <div className="flex flex-wrap gap-1.5">
                  {['lofi hip hop study beats', 'classical piano for studying', 'ambient brown noise focus', 'ghibli study music'].map((presetQ) => (
                    <button
                      key={presetQ}
                      type="button"
                      onClick={() => runYoutubeSearch(presetQ)}
                      className="px-2 py-1 rounded-md border zk-border zk-paper zk-hover text-[10.5px]"
                    >
                      {presetQ}
                    </button>
                  ))}
                </div>
                {ytSearchErr && <div className="text-[11px] text-amber-700 dark:text-amber-300">{ytSearchErr}</div>}
                {ytSearchResults.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto thin-scroll pr-1">
                    {ytSearchResults.map((v) => (
                      <button
                        key={v.videoId}
                        type="button"
                        onClick={() => {
                          playAndSaveVideo(v.videoId, v.title);
                          setTab('youtube');
                        }}
                        className="flex items-center gap-2 rounded-lg border zk-border zk-paper zk-hover p-1.5 text-left"
                      >
                        <img src={v.thumbnail} alt="" className="w-16 h-10 rounded object-cover shrink-0 bg-black" loading="lazy" />
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold line-clamp-2 leading-tight">{v.title}</div>
                          <div className="text-[10px] zk-muted truncate">{v.channel} · {v.duration}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'youtube' && (
            <div className="space-y-4">
              <div
                ref={ytModalSlotRef}
                className="aspect-video w-full rounded-xl overflow-hidden border zk-border bg-black"
              />
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <label className="inline-flex items-center gap-2 cursor-pointer zk-muted">
                  <input
                    type="checkbox"
                    checked={ytKeepPlaying}
                    onChange={(e) => setYtKeepPlaying(e.target.checked)}
                    className="accent-[var(--zk-accent)]"
                  />
                  <span>Keep playing as floating mini-player when minimized</span>
                </label>
                {ytKeepPlaying && (
                  <button
                    type="button"
                    onClick={() => setMinimized(true)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border zk-border zk-hover font-medium"
                  >
                    <Minimize2 className="w-3 h-3" />
                    <span>Pop out float</span>
                  </button>
                )}
              </div>

              {/* Live YouTube Search inside Study Hub */}
              <div className="space-y-2 rounded-xl border zk-border zk-card p-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runYoutubeSearch();
                  }}
                  className="flex flex-wrap gap-2"
                >
                  <div className="flex-1 min-w-[180px] flex items-center gap-2 rounded-lg border zk-border zk-paper px-3 py-1.5">
                    <Search className="w-3.5 h-3.5 zk-muted shrink-0" />
                    <input
                      type="text"
                      value={ytSearchQuery}
                      onChange={(e) => setYtSearchQuery(e.target.value)}
                      placeholder="Search YouTube lectures, study-with-me, music…"
                      className="w-full bg-transparent text-xs outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={ytSearchBusy || !ytSearchQuery.trim()}
                    className="px-3.5 py-1.5 rounded-lg zk-accent-btn text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {ytSearchBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                    <span>Search YT</span>
                  </button>
                </form>
                <div className="flex flex-wrap gap-1.5">
                  {['lofi study beats', 'calculus crash course', 'organic chemistry review', 'pomodoro study with me'].map((qChip) => (
                    <button
                      key={qChip}
                      type="button"
                      onClick={() => runYoutubeSearch(qChip)}
                      className="px-2 py-0.5 rounded-md border zk-border zk-paper zk-hover text-[10.5px]"
                    >
                      {qChip}
                    </button>
                  ))}
                </div>
                {ytSearchErr && <div className="text-[11px] text-amber-700 dark:text-amber-300">{ytSearchErr}</div>}
                {ytSearchResults.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto thin-scroll pt-1">
                    {ytSearchResults.map((v) => (
                      <button
                        key={v.videoId}
                        type="button"
                        onClick={() => playAndSaveVideo(v.videoId, v.title)}
                        className={`flex items-center gap-2 rounded-lg border p-1.5 text-left transition-colors ${
                          activeVideoId === v.videoId ? 'zk-accent-soft border-[var(--zk-accent)]' : 'zk-border zk-paper zk-hover'
                        }`}
                      >
                        <img src={v.thumbnail} alt="" className="w-20 h-12 rounded object-cover shrink-0 bg-black" loading="lazy" />
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold line-clamp-2 leading-tight">{v.title}</div>
                          <div className="text-[10px] zk-muted truncate">{v.channel} · {v.duration}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={ytInput}
                  onChange={(e) => setYtInput(e.target.value)}
                  placeholder="Paste YouTube URL or video ID (lecture, lo-fi, study-with-me)…"
                  className="flex-1 min-w-[200px] rounded-xl border zk-border zk-card px-3 py-2 outline-none"
                />
                <input
                  type="text"
                  value={ytTitleInput}
                  onChange={(e) => setYtTitleInput(e.target.value)}
                  placeholder="Bookmark label (optional)"
                  className="w-40 rounded-xl border zk-border zk-card px-3 py-2 outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const id = extractYoutubeId(ytInput);
                    if (!id) return;
                    setActiveVideoId(id);
                    setYtKeepPlaying(true);
                    const bm: YtBookmark = {
                      id: `yt_${uid()}`,
                      title: ytTitleInput.trim() || `Study Video (${id})`,
                      videoId: id,
                    };
                    setBookmarks((prev) => {
                      const next = [bm, ...prev.filter((b) => b.videoId !== id)].slice(0, 12);
                      localStorage.setItem(YT_BOOKMARKS_KEY, JSON.stringify(next));
                      return next;
                    });
                    setYtInput('');
                    setYtTitleInput('');
                  }}
                  className="px-3.5 py-2 rounded-xl zk-accent-btn font-semibold shrink-0"
                >
                  Load
                </button>
              </div>

              {onInsertTimestampNote && (
                <button
                  type="button"
                  onClick={() => onInsertTimestampNote(`📺 Study Video Note (https://youtu.be/${activeVideoId}) — ${new Date().toLocaleTimeString()}: `)}
                  className="text-xs font-medium zk-accent-text hover:underline"
                >
                  + Drop video reference into current note
                </button>
              )}

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold zk-muted">Saved Study Streams</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {bookmarks.map((bm) => (
                    <div
                      key={bm.id}
                      onClick={() => setActiveVideoId(bm.videoId)}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 cursor-pointer ${
                        activeVideoId === bm.videoId ? 'zk-accent-soft border-[var(--zk-accent)]' : 'zk-border zk-card zk-hover'
                      }`}
                    >
                      <span className="truncate font-medium">{bm.title}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setBookmarks((prev) => {
                            const next = prev.filter((x) => x.id !== bm.id);
                            localStorage.setItem(YT_BOOKMARKS_KEY, JSON.stringify(next));
                            return next;
                          });
                        }}
                        className="p-1 rounded zk-muted hover:text-red-600"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'logs' && (
            <div className="space-y-4">
              {/* 7-day bar chart */}
              <div className="rounded-xl border zk-border zk-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Last 7 Days Focus Minutes</span>
                  <span className="zk-muted font-mono">{firebaseAuth.currentUser ? 'Synced with Cloud' : 'Saved locally'}</span>
                </div>
                <div className="flex items-end justify-between gap-2 h-24 pt-2">
                  {stats.last7.map((d) => (
                    <div key={d.day} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                      <span className="text-[10px] font-mono zk-muted tabular-nums">{d.mins > 0 ? d.mins : ''}</span>
                      <div
                        style={{ height: `${Math.max(6, Math.round((d.mins / stats.maxMin) * 100))}%` }}
                        className="w-full max-w-[32px] rounded-t-md bg-[var(--zk-accent)]/85 transition-all"
                      />
                      <span className="text-[10px] zk-muted">{d.day}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Manual Log */}
              <div className="flex flex-wrap items-center gap-2 rounded-xl border zk-border zk-card p-3">
                <input
                  type="number"
                  min={1}
                  max={600}
                  value={manualMin}
                  onChange={(e) => setManualMin(Number(e.target.value) || 25)}
                  className="w-16 rounded-lg border zk-border zk-paper px-2 py-1.5 text-center font-mono"
                />
                <span className="zk-muted">min</span>
                <input
                  type="text"
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="Manual session note…"
                  className="flex-1 min-w-[140px] rounded-lg border zk-border zk-paper px-2.5 py-1.5 outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    recordLog(manualMin, manualNote || 'Logged study session', 'custom');
                    setManualNote('');
                  }}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg zk-accent-btn font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> Log
                </button>
              </div>

              <div className="rounded-xl border zk-border zk-card overflow-hidden">
                {logs.length === 0 ? (
                  <div className="p-6 text-center zk-muted">No study sessions logged yet. Start a timer or log one above.</div>
                ) : (
                  <div className="divide-y zk-border-soft max-h-60 overflow-y-auto thin-scroll">
                    {logs.map((l) => (
                      <div key={l.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-medium truncate">{l.note || `${l.mode} focus session`}</div>
                          <div className="text-[10.5px] zk-muted truncate">
                            {l.bookTitle || 'General'} · {new Date(l.createdAt).toLocaleString()}
                          </div>
                        </div>
                        <span className="font-mono font-semibold text-[var(--zk-accent)] shrink-0">{l.durationMin}m</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
    </>
  );
};
