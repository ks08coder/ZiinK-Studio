import React, { useEffect, useRef, useState } from 'react';
import { FilePlus, Layers, Loader2, Mic, MicOff, Sparkles, X } from 'lucide-react';
import { callZinkCoreLectureStructure, type LectureStructureResult } from '../services/aiClient';

interface VoiceLectureModalProps {
  pageTitle?: string;
  onInsertNotes: (result: LectureStructureResult) => void;
  onInsertCanvas: (result: LectureStructureResult) => void;
  onClose: () => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}

interface SpeechRecLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const VoiceLectureModal: React.FC<VoiceLectureModalProps> = ({
  pageTitle,
  onInsertNotes,
  onInsertCanvas,
  onClose,
  onNotify,
}) => {
  const [listening, setListening] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [busy, setBusy] = useState(false);
  const [structured, setStructured] = useState<LectureStructureResult | null>(null);
  const recRef = useRef<SpeechRecLike | null>(null);

  const SpeechCtor =
    typeof window !== 'undefined'
      ? ((window as unknown as Record<string, new () => SpeechRecLike>).SpeechRecognition ||
        (window as unknown as Record<string, new () => SpeechRecLike>).webkitSpeechRecognition)
      : undefined;

  useEffect(() => {
    if (!listening) return;
    const t = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [listening]);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const toggleMic = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      setInterim('');
      return;
    }
    if (!SpeechCtor) {
      onNotify('Live microphone dictation is unavailable in this browser — paste or type your lecture transcript below.', 'error');
      return;
    }
    try {
      const rec = new SpeechCtor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';
      rec.onresult = (event) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = 0; i < event.results.length; i++) {
          const r = event.results[i];
          if (r.isFinal) finalChunk += `${r[0].transcript} `;
          else interimChunk += r[0].transcript;
        }
        if (finalChunk.trim()) setTranscript((prev) => `${prev.trim()} ${finalChunk.trim()}`.trim());
        setInterim(interimChunk);
      };
      rec.onerror = () => {
        setListening(false);
      };
      rec.onend = () => setListening(false);
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      onNotify('Could not start microphone capture.', 'error');
    }
  };

  const handleStructure = async () => {
    const full = `${transcript} ${interim}`.trim();
    if (full.length < 10 || busy) return;
    if (listening) {
      recRef.current?.stop();
      setListening(false);
    }
    setBusy(true);
    try {
      const res = await callZinkCoreLectureStructure({ transcript: full, pageTitle });
      setStructured(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lecture structuring failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const wordCount = transcript.trim() ? transcript.trim().split(/\s+/).length : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-3 sm:p-5" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[90dvh] flex flex-col rounded-2xl zk-paper border zk-border shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b zk-border zk-chrome">
          <div className="flex items-center gap-2">
            <Mic className={`w-4 h-4 ${listening ? 'text-red-500 animate-pulse' : 'zk-accent-text'}`} />
            <h3 className="font-display text-sm font-bold">Voice-to-Canvas &amp; Lecture Mode</h3>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono zk-muted">
            <span>{fmt(elapsedSec)}</span>
            <span>· {wordCount} words</span>
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg zk-hover">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto thin-scroll p-5 space-y-4">
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={toggleMic}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                listening ? 'bg-red-600 text-white hover:bg-red-700' : 'zk-accent-btn'
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{listening ? 'Stop Dictation' : 'Start Live Dictation'}</span>
            </button>
            <button
              type="button"
              disabled={busy || `${transcript} ${interim}`.trim().length < 10}
              onClick={handleStructure}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl border zk-border zk-card zk-hover text-xs font-semibold disabled:opacity-45"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 zk-accent-text" />}
              <span>Structure with ZiinK Core</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <textarea
              rows={6}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Speak into your mic or paste a raw lecture transcript here — ZiinK Core will extract headings, bullets, action items, equations, and canvas concept nodes..."
              className="w-full p-3.5 rounded-xl zk-card border zk-border text-sm leading-relaxed focus:outline-none"
            />
            {interim && <p className="text-xs italic zk-muted px-1">Hearing: {interim}</p>}
          </div>

          {structured && (
            <div className="rounded-xl border zk-border zk-card p-4 space-y-3">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <div className="text-[10px] font-mono uppercase zk-accent-text font-bold">ZiinK Core v1 Structured Output</div>
                  <h4 className="font-display font-bold text-base">{structured.title}</h4>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onInsertNotes(structured);
                      onClose();
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg zk-accent-btn text-xs font-medium"
                  >
                    <FilePlus className="w-3.5 h-3.5" />
                    <span>Add to Notes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onInsertCanvas(structured);
                      onClose();
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg border zk-border zk-paper zk-hover text-xs font-medium"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Drop on Canvas</span>
                  </button>
                </div>
              </div>

              <p className="text-xs zk-muted leading-relaxed">{structured.summary}</p>

              {structured.sections.map((sec, i) => (
                <div key={i} className="space-y-1 text-xs">
                  <div className="font-semibold">{sec.heading}</div>
                  <ul className="list-disc pl-4 space-y-0.5 zk-muted">
                    {sec.bullets.map((b, bi) => <li key={bi}>{b}</li>)}
                  </ul>
                </div>
              ))}

              {structured.equations.length > 0 && (
                <div className="space-y-1 text-xs">
                  <div className="font-semibold">Equations</div>
                  <div className="flex flex-wrap gap-1.5">
                    {structured.equations.map((eq, i) => (
                      <code key={i} className="px-2 py-1 rounded zk-paper border zk-border font-mono text-[11px]">{eq}</code>
                    ))}
                  </div>
                </div>
              )}

              {structured.actionItems.length > 0 && (
                <div className="space-y-1 text-xs">
                  <div className="font-semibold">Action Items</div>
                  <ul className="space-y-0.5 zk-muted">
                    {structured.actionItems.map((a, i) => <li key={i}>☐ {a}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
