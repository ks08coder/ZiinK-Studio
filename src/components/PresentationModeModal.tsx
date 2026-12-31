import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Crosshair,
  Eye,
  EyeOff,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import type { NoteBlock, Page } from '../types/domain';
import { formatSciNumber, prettifyEquation, safeEvaluateMath } from '../services/scientific';

interface Slide {
  title: string;
  blocks: NoteBlock[];
}

interface PresentationModeModalProps {
  page: Page;
  initialRevealAnswers?: boolean;
  onClose: () => void;
}

export const PresentationModeModal: React.FC<PresentationModeModalProps> = ({
  page,
  initialRevealAnswers = true,
  onClose,
}) => {
  const slides = useMemo<Slide[]>(() => {
    const out: Slide[] = [];
    let current: Slide = { title: page.title || 'Overview', blocks: [] };
    for (const b of page.blocks) {
      if (b.type === 'h1' || b.type === 'h2') {
        if (current.blocks.length > 0 || out.length === 0) {
          out.push(current);
        }
        current = { title: b.content || 'Section', blocks: [] };
      } else if (b.type !== 'divider') {
        current.blocks.push(b);
      }
    }
    if (current.blocks.length > 0 || out.length === 0) {
      out.push(current);
    }
    return out.length > 0 ? out : [{ title: page.title, blocks: page.blocks }];
  }, [page]);

  const [idx, setIdx] = useState(0);
  const [fontScale, setFontScale] = useState(1);
  const [spotlightOn, setSpotlightOn] = useState(false);
  const [laserPos, setLaserPos] = useState({ x: 50, y: 50 });
  const [revealAnswers, setRevealAnswers] = useState(initialRevealAnswers);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [timerRunning, setTimerRunning] = useState(true);

  useEffect(() => {
    if (!timerRunning) return;
    const t = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [timerRunning]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        setIdx((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slides.length, onClose]);

  const current = slides[Math.min(idx, slides.length - 1)];
  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div
      onMouseMove={(e) => {
        if (!spotlightOn) return;
        setLaserPos({
          x: (e.clientX / Math.max(1, window.innerWidth)) * 100,
          y: (e.clientY / Math.max(1, window.innerHeight)) * 100,
        });
      }}
      className="fixed inset-0 z-[80] zk-paper flex flex-col select-none overflow-hidden"
    >
      {/* Spotlight Overlay when Teaching Pointer Active */}
      {spotlightOn && (
        <div
          style={{
            background: `radial-gradient(circle 130px at ${laserPos.x}% ${laserPos.y}%, transparent 0%, rgba(12,10,9,0.52) 100%)`,
          }}
          className="fixed inset-0 pointer-events-none z-20 transition-none"
        />
      )}

      {/* Top Presenter Bar */}
      <div className="relative z-30 flex items-center justify-between gap-3 px-5 py-3 border-b zk-border zk-chrome">
        <div className="flex items-center gap-3 min-w-0">
          <Maximize2 className="w-4 h-4 zk-accent-text shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">
              Teaching Mode · {page.icon ? `${page.icon} ` : ''}
              {page.title}
            </div>
            <div className="text-[10.5px] zk-muted tabular-nums">
              Slide {idx + 1} of {slides.length} · Use ← / → / Space · Esc to exit
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 text-xs">
          {/* Class Timer */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border zk-border zk-card font-mono tabular-nums">
            <Clock className="w-3.5 h-3.5 zk-accent-text" />
            <span>
              {mins}:{secs}
            </span>
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="p-0.5 rounded zk-hover"
              title={timerRunning ? 'Pause timer' : 'Resume timer'}
            >
              {timerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={() => setElapsedSec(0)}
              className="p-0.5 rounded zk-hover"
              title="Reset timer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setRevealAnswers((v) => !v)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium ${
              !revealAnswers ? 'zk-accent-soft zk-accent-text border-transparent' : 'zk-border zk-card zk-hover'
            }`}
          >
            {revealAnswers ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{revealAnswers ? 'Quiz Open' : 'Answers Hidden'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSpotlightOn((v) => !v)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium ${
              spotlightOn ? 'bg-red-600 text-white border-red-600' : 'zk-border zk-card zk-hover'
            }`}
            title="Toggle Spotlight Cursor"
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Spotlight</span>
          </button>

          <div className="flex items-center border zk-border rounded-lg zk-card overflow-hidden">
            <button
              type="button"
              onClick={() => setFontScale((s) => Math.max(0.8, Number((s - 0.1).toFixed(2))))}
              className="px-2 py-1 zk-hover font-semibold"
            >
              A−
            </button>
            <button
              type="button"
              onClick={() => setFontScale((s) => Math.min(1.6, Number((s + 0.1).toFixed(2))))}
              className="px-2 py-1 zk-hover font-semibold border-l zk-border"
            >
              A+
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg zk-muted zk-hover"
            title="Exit Teaching Mode"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Slide Stage */}
      <div className="flex-1 overflow-y-auto px-6 sm:px-14 py-10 flex items-center justify-center">
        <div
          style={{ fontSize: `${fontScale * 100}%` }}
          className="w-full max-w-4xl space-y-6 my-auto"
        >
          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight leading-tight border-b zk-border pb-4">
            {current.title}
          </h1>

          <div className="space-y-4">
            {current.blocks.map((b) => {
              if (b.type === 'h3') {
                return <h3 key={b.id} className="text-2xl font-semibold pt-2">{b.content}</h3>;
              }
              if (b.type === 'bullet') {
                return <p key={b.id} className="text-lg sm:text-xl pl-5 leading-relaxed">• {b.content}</p>;
              }
              if (b.type === 'numbered') {
                return <p key={b.id} className="text-lg sm:text-xl pl-5 leading-relaxed">→ {b.content}</p>;
              }
              if (b.type === 'todo') {
                return (
                  <p key={b.id} className={`text-lg sm:text-xl pl-2 ${b.checked ? 'line-through opacity-50' : ''}`}>
                    {b.checked ? '☑' : '☐'} {b.content}
                  </p>
                );
              }
              if (b.type === 'quote') {
                return (
                  <blockquote key={b.id} className="text-xl sm:text-2xl italic rounded-xl border zk-border-soft zk-card px-6 py-4">
                    {b.content}
                  </blockquote>
                );
              }
              if (b.type === 'callout') {
                const blur = !revealAnswers && b.meta?.calloutTone === 'definition';
                return (
                  <div
                    key={b.id}
                    className={`p-5 rounded-2xl border zk-border zk-card text-lg leading-relaxed transition-all ${
                      blur ? 'blur-md hover:blur-none cursor-pointer' : ''
                    }`}
                  >
                    {b.content}
                  </div>
                );
              }
              if (b.type === 'toggle') {
                return (
                  <div key={b.id} className="p-4 rounded-2xl border zk-border zk-card space-y-2">
                    <div className="text-lg font-semibold">▸ {b.content}</div>
                    {b.meta?.toggleBody && (
                      <div
                        className={`text-base zk-muted whitespace-pre-wrap transition-all ${
                          !revealAnswers ? 'blur-md hover:blur-none cursor-pointer' : ''
                        }`}
                      >
                        {b.meta.toggleBody}
                      </div>
                    )}
                  </div>
                );
              }
              if (b.type === 'equation') {
                const val = safeEvaluateMath(b.content);
                return (
                  <div key={b.id} className="p-5 rounded-2xl zk-card border zk-border font-mono text-2xl text-center">
                    {prettifyEquation(b.content)}
                    {val !== null && <span className="ml-4 zk-accent-text font-bold">= {formatSciNumber(val)}</span>}
                  </div>
                );
              }
              if (b.type === 'code') {
                return (
                  <pre key={b.id} className="p-4 rounded-xl bg-black/[0.06] dark:bg-neutral-900 font-mono text-sm whitespace-pre-wrap overflow-x-auto">
                    {b.content}
                  </pre>
                );
              }
              if (b.type === 'kpi' && b.meta?.kpis) {
                return (
                  <div key={b.id} className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    {b.meta.kpis.map((k, ki) => (
                      <div key={ki} className="p-5 rounded-2xl border zk-border zk-card text-center">
                        <div className="text-xs uppercase tracking-wider zk-muted">{k.label}</div>
                        <div className="text-3xl font-bold zk-accent-text mt-1">{k.value}</div>
                      </div>
                    ))}
                  </div>
                );
              }
              if (b.type === 'columns') {
                return (
                  <div key={b.id} className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-lg">
                    <div className="p-4 rounded-xl border zk-border zk-card whitespace-pre-wrap">{b.meta?.leftCol}</div>
                    <div className="p-4 rounded-xl border zk-border zk-card whitespace-pre-wrap">{b.meta?.rightCol}</div>
                  </div>
                );
              }
              if (b.type === 'table' && b.rows) {
                return (
                  <div key={b.id} className="overflow-x-auto rounded-xl border zk-border zk-card">
                    <table className="w-full text-base border-collapse">
                      <tbody>
                        {b.rows.map((r, ri) => (
                          <tr key={ri} className={ri === 0 ? 'zk-chrome font-bold' : ''}>
                            {r.map((c, ci) => (
                              <td key={ci} className="border zk-border-soft px-4 py-2.5">{c}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              }
              if (b.type === 'progress') {
                return (
                  <div key={b.id} className="space-y-1.5">
                    <div className="flex justify-between text-base font-medium">
                      <span>{b.content}</span>
                      <span className="zk-accent-text font-mono">{b.meta?.progress ?? 0}%</span>
                    </div>
                    <div className="h-3 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                      <div style={{ width: `${b.meta?.progress ?? 0}%` }} className="h-full bg-[#1F5673]" />
                    </div>
                  </div>
                );
              }
              return (
                <p key={b.id} className="text-lg sm:text-xl leading-relaxed whitespace-pre-wrap">
                  {b.content}
                </p>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Slide Progress & Controls */}
      <div className="relative z-30 flex items-center justify-between gap-4 px-6 py-3 border-t zk-border zk-chrome">
        <button
          type="button"
          disabled={idx === 0}
          onClick={() => setIdx((i) => Math.max(0, i - 1))}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border zk-border zk-card zk-hover text-xs font-medium disabled:opacity-35"
        >
          <ChevronLeft className="w-4 h-4" /> Previous
        </button>

        <div className="flex-1 max-w-md h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
          <div
            style={{ width: `${((idx + 1) / slides.length) * 100}%` }}
            className="h-full bg-[#1F5673] transition-all"
          />
        </div>

        <button
          type="button"
          disabled={idx >= slides.length - 1}
          onClick={() => setIdx((i) => Math.min(slides.length - 1, i + 1))}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl zk-accent-btn text-xs font-semibold disabled:opacity-35"
        >
          Next <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
