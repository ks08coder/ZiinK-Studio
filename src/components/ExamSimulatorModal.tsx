import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FilePlus,
  Flag,
  Play,
  RotateCcw,
  Trophy,
  X,
} from 'lucide-react';
import type { ExamHistoryEntry, FlashcardSet, Quiz, QuizQuestion } from '../types/domain';
import { uid } from '../services/storage';

const EXAM_HISTORY_KEY = 'zink_studio_exam_history_v1';

function loadExamHistory(): ExamHistoryEntry[] {
  try {
    const raw = localStorage.getItem(EXAM_HISTORY_KEY);
    return raw ? (JSON.parse(raw) as ExamHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function saveExamHistory(list: ExamHistoryEntry[]) {
  try {
    localStorage.setItem(EXAM_HISTORY_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // ignore
  }
}

interface ExamSimulatorModalProps {
  bookId: string;
  bookTitle: string;
  quizzes: Quiz[];
  flashcardSets: FlashcardSet[];
  onSaveReviewToNotes: (title: string, markdown: string) => void;
  onClose: () => void;
}

export const ExamSimulatorModal: React.FC<ExamSimulatorModalProps> = ({
  bookId,
  bookTitle,
  quizzes,
  flashcardSets,
  onSaveReviewToNotes,
  onClose,
}) => {
  const [phase, setPhase] = useState<'setup' | 'running' | 'results'>('setup');
  const [durationMin, setDurationMin] = useState(10);
  const [questionPoolSource, setQuestionPoolSource] = useState<'all' | string>('all');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [remainingSec, setRemainingSec] = useState(600);
  const [history, setHistory] = useState<ExamHistoryEntry[]>(() => loadExamHistory());

  const bookHistory = useMemo(() => history.filter((h) => h.bookId === bookId), [history, bookId]);

  const availableQuestions = useMemo<QuizQuestion[]>(() => {
    const pool: QuizQuestion[] = [];
    if (questionPoolSource === 'all') {
      for (const q of quizzes) pool.push(...q.questions);
      // Supplement with flashcard prompts as short-answer items
      for (const fs of flashcardSets) {
        for (const c of fs.cards) {
          pool.push({
            id: `fc_${c.id}`,
            type: 'short_answer',
            difficulty: c.difficulty,
            question: c.front,
            correctAnswer: c.back,
            explanation: c.citation ? `From ${c.citation.sourceTitle} (${c.citation.location})` : 'Derived from flashcard deck.',
            citation: c.citation,
          });
        }
      }
    } else {
      const target = quizzes.find((q) => q.id === questionPoolSource);
      if (target) pool.push(...target.questions);
    }
    return pool;
  }, [quizzes, flashcardSets, questionPoolSource]);

  const finishExam = () => {
    const graded = questions.map((q) => {
      const ua = (answers[q.id] || '').trim().toLowerCase();
      const ca = q.correctAnswer.trim().toLowerCase();
      const ok =
        q.type === 'mcq'
          ? ua === ca
          : ua.length >= 3 && (ca.includes(ua) || ua.split(/\s+/).filter((w) => w.length > 3 && ca.includes(w)).length >= Math.min(2, ca.split(/\s+/).length));
      return { q, ok };
    });
    const score = graded.filter((g) => g.ok).length;
    const weakTopics = Array.from(
      new Set(
        graded
          .filter((g) => !g.ok)
          .map((g) => g.q.citation?.sourceTitle || g.q.difficulty)
      )
    ).slice(0, 5);
    const entry: ExamHistoryEntry = {
      id: uid('ex'),
      bookId,
      title: `${bookTitle} Mock Exam`,
      score,
      total: Math.max(1, questions.length),
      durationSec: durationMin * 60 - remainingSec,
      weakTopics,
      completedAt: new Date().toISOString(),
    };
    const nextHist = [entry, ...history];
    setHistory(nextHist);
    saveExamHistory(nextHist);
    setPhase('results');
  };

  useEffect(() => {
    if (phase !== 'running') return;
    const timer = window.setInterval(() => {
      setRemainingSec((s) => {
        if (s <= 1) {
          window.clearInterval(timer);
          finishExam();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const startExam = () => {
    if (availableQuestions.length === 0) return;
    const shuffled = [...availableQuestions].sort(() => Math.random() - 0.5).slice(0, 15);
    setQuestions(shuffled);
    setAnswers({});
    setFlagged({});
    setCurrentIdx(0);
    setRemainingSec(durationMin * 60);
    setPhase('running');
  };

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const activeQ = questions[currentIdx];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-3 sm:p-5" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl zk-paper border zk-border shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b zk-border zk-chrome">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-600" />
            <h3 className="font-display text-sm font-bold">Exam Simulator · {bookTitle}</h3>
          </div>
          <div className="flex items-center gap-3">
            {phase === 'running' && (
              <div
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono text-xs font-bold tabular-nums ${
                  remainingSec < 60 ? 'bg-red-500/15 text-red-600' : 'zk-accent-soft zk-accent-text'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{formatTime(remainingSec)}</span>
              </div>
            )}
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg zk-hover">
              <X className="w-4 h-4 zk-muted" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto thin-scroll p-5">
          {phase === 'setup' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border zk-border zk-card space-y-2">
                  <label className="text-xs font-semibold">Question Bank</label>
                  <select
                    value={questionPoolSource}
                    onChange={(e) => setQuestionPoolSource(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg zk-paper border zk-border"
                  >
                    <option value="all">All Quizzes + Flashcards ({availableQuestions.length} items)</option>
                    {quizzes.map((q) => (
                      <option key={q.id} value={q.id}>{q.title} ({q.questions.length} Qs)</option>
                    ))}
                  </select>
                </div>
                <div className="p-4 rounded-xl border zk-border zk-card space-y-2">
                  <label className="text-xs font-semibold">Time Limit</label>
                  <div className="flex gap-1.5">
                    {[5, 10, 20, 30].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setDurationMin(m)}
                        className={`flex-1 py-2 text-xs rounded-lg border font-mono ${
                          durationMin === m ? 'zk-accent-soft zk-accent-text border-[var(--zk-accent)] font-bold' : 'zk-border zk-paper zk-hover'
                        }`}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {availableQuestions.length === 0 ? (
                <div className="p-6 rounded-xl border border-amber-300 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-200">
                  No quizzes or flashcards in this Book yet. Open <strong>Studio → Learn</strong> to generate flashcards or a quiz first, then launch a timed mock exam!
                </div>
              ) : (
                <button
                  type="button"
                  onClick={startExam}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl zk-accent-btn text-sm font-semibold"
                >
                  <Play className="w-4 h-4" />
                  <span>Start Timed Exam ({Math.min(15, availableQuestions.length)} Questions · {durationMin} min)</span>
                </button>
              )}

              {/* Score Trend History */}
              {bookHistory.length > 0 && (
                <div className="p-4 rounded-xl border zk-border zk-card space-y-3">
                  <div className="text-xs font-semibold">Score Trend ({bookHistory.length} attempt{bookHistory.length === 1 ? '' : 's'})</div>
                  <div className="flex items-end gap-2 h-24 pt-2">
                    {bookHistory
                      .slice(0, 10)
                      .reverse()
                      .map((h) => {
                        const pct = Math.round((h.score / Math.max(1, h.total)) * 100);
                        return (
                          <div key={h.id} className="flex-1 flex flex-col items-center gap-1">
                            <span className="text-[10px] font-mono tabular-nums zk-muted">{pct}%</span>
                            <div
                              style={{ height: `${Math.max(10, pct * 0.65)}px` }}
                              className={`w-full rounded-t-md ${pct >= 75 ? 'bg-emerald-500/75' : pct >= 50 ? 'bg-amber-500/75' : 'bg-red-500/75'}`}
                            />
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          )}

          {phase === 'running' && activeQ && (
            <div className="space-y-4">
              {/* Progress & Question Navigator */}
              <div className="flex items-center justify-between text-xs zk-muted">
                <span className="font-mono tabular-nums">
                  Question {currentIdx + 1} of {questions.length}
                </span>
                <button
                  type="button"
                  onClick={() => setFlagged((p) => ({ ...p, [activeQ.id]: !p[activeQ.id] }))}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] ${
                    flagged[activeQ.id] ? 'border-amber-400 bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'zk-border zk-hover'
                  }`}
                >
                  <Flag className="w-3 h-3" />
                  <span>{flagged[activeQ.id] ? 'Flagged' : 'Flag'}</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-1">
                {questions.map((q, i) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIdx(i)}
                    className={`w-7 h-7 rounded-md text-[11px] font-mono border ${
                      i === currentIdx
                        ? 'zk-accent-btn border-transparent font-bold'
                        : flagged[q.id]
                        ? 'border-amber-400 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : answers[q.id]
                        ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-700 dark:text-emerald-300'
                        : 'zk-border zk-card zk-muted'
                    }`}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>

              {/* Active Question Card */}
              <div className="p-5 rounded-xl border zk-border zk-card space-y-4">
                <div className="text-[10.5px] font-mono uppercase zk-muted">
                  {activeQ.difficulty} · {activeQ.type === 'mcq' ? 'Multiple Choice' : 'Short Answer'}
                </div>
                <p className="text-base font-medium leading-relaxed">{activeQ.question}</p>
                {activeQ.type === 'mcq' && activeQ.options ? (
                  <div className="space-y-2">
                    {activeQ.options.map((opt) => (
                      <label
                        key={opt}
                        className={`flex items-center gap-2.5 p-3 rounded-lg border cursor-pointer text-sm transition-colors ${
                          answers[activeQ.id] === opt ? 'zk-accent-soft border-[var(--zk-accent)] font-medium' : 'zk-border zk-paper zk-hover'
                        }`}
                      >
                        <input
                          type="radio"
                          name={activeQ.id}
                          checked={answers[activeQ.id] === opt}
                          onChange={() => setAnswers((p) => ({ ...p, [activeQ.id]: opt }))}
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <textarea
                    rows={4}
                    value={answers[activeQ.id] || ''}
                    onChange={(e) => setAnswers((p) => ({ ...p, [activeQ.id]: e.target.value }))}
                    placeholder="Write your concise answer..."
                    className="w-full p-3 rounded-lg zk-paper border zk-border text-sm focus:outline-none"
                  />
                )}
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="px-4 py-2 rounded-lg border zk-border text-xs font-medium disabled:opacity-40 zk-hover"
                >
                  ← Previous
                </button>
                {currentIdx < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                    className="px-4 py-2 rounded-lg zk-accent-btn text-xs font-medium"
                  >
                    Next →
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={finishExam}
                    className="px-5 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold"
                  >
                    Submit &amp; Grade Exam
                  </button>
                )}
              </div>
            </div>
          )}

          {phase === 'results' && (() => {
            const latest = bookHistory[0];
            const score = latest?.score ?? 0;
            const total = latest?.total ?? Math.max(1, questions.length);
            const pct = Math.round((score / total) * 100);
            return (
              <div className="space-y-4">
                <div className="p-5 rounded-xl border zk-border zk-card flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-mono uppercase zk-muted">Exam Complete</div>
                    <div className="font-display text-3xl font-bold tabular-nums mt-0.5">
                      {score} / {total} <span className="text-lg zk-accent-text">({pct}%)</span>
                    </div>
                    {latest && latest.weakTopics.length > 0 && (
                      <div className="text-xs zk-muted mt-1">
                        Weak spots to revisit: <strong>{latest.weakTopics.join(', ')}</strong>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const md = [
                          `> **Mock Exam Score:** ${score}/${total} (${pct}%)`,
                          '',
                          ...questions.map((q, i) => {
                            const ua = answers[q.id] || '(blank)';
                            return `### ${i + 1}. ${q.question}\n- **Your answer:** ${ua}\n- **Model answer:** ${q.correctAnswer}\n- _${q.explanation}_`;
                          }),
                        ].join('\n\n');
                        onSaveReviewToNotes(`Exam Review (${pct}%)`, md);
                        onClose();
                      }}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg zk-accent-btn text-xs font-medium"
                    >
                      <FilePlus className="w-3.5 h-3.5" />
                      <span>Save Review Sheet</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhase('setup')}
                      className="flex items-center gap-1 px-3 py-2 rounded-lg border zk-border zk-hover text-xs"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Retry</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {questions.map((q, i) => {
                    const ua = (answers[q.id] || '').trim().toLowerCase();
                    const ca = q.correctAnswer.trim().toLowerCase();
                    const ok = q.type === 'mcq' ? ua === ca : ua.length >= 3 && ca.includes(ua.split(/\s+/)[0]);
                    return (
                      <div
                        key={q.id}
                        className={`p-3 rounded-xl border text-xs space-y-1 ${
                          ok ? 'border-emerald-300/80 bg-emerald-50/35 dark:bg-emerald-950/15' : 'border-red-300/80 bg-red-50/35 dark:bg-red-950/15'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          {ok ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <AlertTriangle className="w-3.5 h-3.5 text-red-600" />}
                          <span>{i + 1}. {q.question}</span>
                        </div>
                        <div className="zk-muted">Your answer: {answers[q.id] || '—'} · Correct: <strong>{q.correctAnswer}</strong></div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
};
