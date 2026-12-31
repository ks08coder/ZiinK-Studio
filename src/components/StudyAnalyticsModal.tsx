import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Flame,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import type { Book, FlashcardSet, Quiz } from '../types/domain';

const WEEKLY_GOAL_KEY = 'zink_analytics_weekly_goal_v1';
const STUDY_LOGS_KEY = 'zink_study_logs_v1';

interface WeeklyGoal {
  cardsTarget: number;
  minutesTarget: number;
}

interface StudyLogEntry {
  id: string;
  minutes: number;
  at: string;
}

function loadWeeklyGoal(): WeeklyGoal {
  try {
    const raw = localStorage.getItem(WEEKLY_GOAL_KEY);
    if (raw) return JSON.parse(raw) as WeeklyGoal;
  } catch {
    // ignore
  }
  return { cardsTarget: 30, minutesTarget: 180 };
}

function loadStudyLogs(): StudyLogEntry[] {
  try {
    const raw = localStorage.getItem(STUDY_LOGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Array<{ id?: string; minutes?: number; durationMin?: number; at?: string; completedAt?: string }>;
      if (Array.isArray(parsed)) {
        return parsed.map((p, i) => ({
          id: p.id || `log_${i}`,
          minutes: Number(p.minutes ?? p.durationMin ?? 0) || 0,
          at: p.at || p.completedAt || new Date().toISOString(),
        }));
      }
    }
  } catch {
    // ignore
  }
  return [];
}

interface StudyAnalyticsModalProps {
  books: Book[];
  flashcardSets: FlashcardSet[];
  quizzes: Quiz[];
  onGenerateDrillDeck: (bookId: string, topicSummary: string, missedTerms: string[]) => void;
  onClose: () => void;
}

export const StudyAnalyticsModal: React.FC<StudyAnalyticsModalProps> = ({
  books,
  flashcardSets,
  quizzes,
  onGenerateDrillDeck,
  onClose,
}) => {
  const [tab, setTab] = useState<'overview' | 'compare' | 'badges'>('overview');
  const [goal, setGoal] = useState<WeeklyGoal>(() => loadWeeklyGoal());
  const [editingGoal, setEditingGoal] = useState(false);

  const studyLogs = useMemo(() => loadStudyLogs(), []);

  const stats = useMemo(() => {
    let totalCards = 0;
    let mastered = 0;
    let learning = 0;
    let newCards = 0;
    const missedItems: Array<{ bookId: string; front: string; back: string }> = [];
    const byBook = new Map<string, { title: string; mastered: number; total: number; quizSum: number; quizCount: number }>();

    for (const b of books) {
      byBook.set(b.id, { title: b.title, mastered: 0, total: 0, quizSum: 0, quizCount: 0 });
    }

    for (const fs of flashcardSets) {
      const bk = byBook.get(fs.bookId) || { title: 'Book', mastered: 0, total: 0, quizSum: 0, quizCount: 0 };
      for (const c of fs.cards) {
        totalCards += 1;
        bk.total += 1;
        if (c.mastery === 'mastered') {
          mastered += 1;
          bk.mastered += 1;
        } else if (c.mastery === 'learning') {
          learning += 1;
          missedItems.push({ bookId: fs.bookId, front: c.front, back: c.back });
        } else {
          newCards += 1;
          missedItems.push({ bookId: fs.bookId, front: c.front, back: c.back });
        }
      }
      byBook.set(fs.bookId, bk);
    }

    const now = Date.now();
    const weekMs = 7 * 86_400_000;
    let thisWeekQuizSum = 0;
    let thisWeekQuizN = 0;
    let lastWeekQuizSum = 0;
    let lastWeekQuizN = 0;
    let personalBestQuiz: number | null = null;
    let totalQuizAttempts = 0;
    let perfectQuizzes = 0;

    // 7-day activity buckets
    const days: Array<{ label: string; iso: string; count: number; minutes: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now - i * 86_400_000);
      days.push({
        label: d.toLocaleDateString([], { weekday: 'short' }),
        iso: d.toISOString().slice(0, 10),
        count: 0,
        minutes: 0,
      });
    }
    const dayMap = new Map(days.map((d) => [d.iso, d]));
    const activeDates = new Set<string>();

    let thisWeekMinutes = 0;
    let lastWeekMinutes = 0;
    const thisWeekActiveDays = new Set<string>();
    const lastWeekActiveDays = new Set<string>();
    for (const log of studyLogs) {
      const ts = Date.parse(log.at);
      if (Number.isNaN(ts)) continue;
      const iso = new Date(ts).toISOString().slice(0, 10);
      activeDates.add(iso);
      const bucket = dayMap.get(iso);
      if (bucket) {
        bucket.minutes += log.minutes;
        bucket.count += 1;
      }
      if (now - ts <= weekMs) {
        thisWeekMinutes += log.minutes;
        thisWeekActiveDays.add(iso);
      } else if (now - ts <= weekMs * 2) {
        lastWeekMinutes += log.minutes;
        lastWeekActiveDays.add(iso);
      }
    }

    const quizResults = quizzes.map((q) => {
      const attempts = q.attempts || [];
      totalQuizAttempts += attempts.length;
      for (const att of attempts) {
        const pct = att.total > 0 ? Math.round((att.score / att.total) * 100) : 0;
        if (personalBestQuiz === null || pct > personalBestQuiz) personalBestQuiz = pct;
        if (pct === 100 && att.total >= 3) perfectQuizzes += 1;
        const ts = Date.parse(att.completedAt);
        if (!Number.isNaN(ts)) {
          const iso = new Date(ts).toISOString().slice(0, 10);
          activeDates.add(iso);
          const bucket = dayMap.get(iso);
          if (bucket) bucket.count += 1;
          if (now - ts <= weekMs) {
            thisWeekQuizSum += pct;
            thisWeekQuizN += 1;
            thisWeekActiveDays.add(iso);
          } else if (now - ts <= weekMs * 2) {
            lastWeekQuizSum += pct;
            lastWeekQuizN += 1;
            lastWeekActiveDays.add(iso);
          }
        }
      }
      const latest = attempts.length > 0 ? attempts[attempts.length - 1] : null;
      const prev = attempts.length > 1 ? attempts[attempts.length - 2] : null;
      const pct = latest && latest.total > 0 ? Math.round((latest.score / latest.total) * 100) : null;
      const prevPct = prev && prev.total > 0 ? Math.round((prev.score / prev.total) * 100) : null;
      const delta = pct !== null && prevPct !== null ? pct - prevPct : null;

      if (pct !== null) {
        const bk = byBook.get(q.bookId);
        if (bk) {
          bk.quizSum += pct;
          bk.quizCount += 1;
        }
      }

      const wrongQuestions = latest
        ? q.questions
            .filter((qu) => {
              const given = (latest.answers[qu.id] || '').trim().toLowerCase();
              const expected = qu.correctAnswer.trim().toLowerCase();
              return !given || given !== expected;
            })
            .map((qu) => qu.question)
        : [];
      return {
        id: q.id,
        bookId: q.bookId,
        bookTitle: books.find((b) => b.id === q.bookId)?.title || 'Book',
        title: q.title,
        total: q.questions.length,
        answered: latest ? latest.total : 0,
        correct: latest ? latest.score : 0,
        attemptCount: attempts.length,
        wrongQuestions,
        pct,
        delta,
      };
    });

    // Streak calculation (consecutive days ending today or yesterday)
    let streak = 0;
    for (let i = 0; i < 60; i++) {
      const iso = new Date(now - i * 86_400_000).toISOString().slice(0, 10);
      if (activeDates.has(iso)) streak += 1;
      else if (i > 0) break;
    }

    const masteryPct = totalCards > 0 ? Math.round((mastered / totalCards) * 100) : 0;
    const graded = quizResults.filter((r) => r.pct !== null);
    const avgQuizPct =
      graded.length > 0 ? Math.round(graded.reduce((s, r) => s + (r.pct || 0), 0) / graded.length) : null;
    const thisWeekAvg = thisWeekQuizN > 0 ? Math.round(thisWeekQuizSum / thisWeekQuizN) : null;
    const lastWeekAvg = lastWeekQuizN > 0 ? Math.round(lastWeekQuizSum / lastWeekQuizN) : null;
    const weekQuizDelta =
      thisWeekAvg !== null && lastWeekAvg !== null ? thisWeekAvg - lastWeekAvg : null;

    // Gamified XP & Level
    const totalXp = mastered * 20 + learning * 8 + totalQuizAttempts * 50 + Math.round(thisWeekMinutes * 2) + streak * 35;
    const level = Math.floor(totalXp / 250) + 1;
    const levelProgressPct = Math.round(((totalXp % 250) / 250) * 100);

    const bookComparison = Array.from(byBook.entries())
      .map(([id, b]) => ({
        id,
        title: b.title,
        masteryPct: b.total > 0 ? Math.round((b.mastered / b.total) * 100) : 0,
        totalCards: b.total,
        quizAvg: b.quizCount > 0 ? Math.round(b.quizSum / b.quizCount) : null,
      }))
      .sort((a, b) => (b.quizAvg ?? b.masteryPct) - (a.quizAvg ?? a.masteryPct));

    const maxDayScore = Math.max(1, ...days.map((d) => d.minutes + d.count * 15));

    const badges = [
      { id: 'start', title: 'First Steps', desc: 'Complete your first quiz or study card', unlocked: totalCards > 0 || totalQuizAttempts > 0 },
      { id: 'cards25', title: 'Memory Builder', desc: 'Master 25+ flashcards', unlocked: mastered >= 25 },
      { id: 'ace', title: 'Quiz Ace', desc: 'Score 90% or higher on any quiz', unlocked: (personalBestQuiz ?? 0) >= 90 },
      { id: 'perfect', title: 'Perfectionist', desc: 'Score 100% on a quiz (3+ questions)', unlocked: perfectQuizzes > 0 },
      { id: 'streak3', title: 'Momentum', desc: 'Reach a 3-day study streak', unlocked: streak >= 3 },
      { id: 'polymath', title: 'Multi-Book Scholar', desc: 'Organize 3+ separate study books', unlocked: books.length >= 3 },
    ];

    return {
      totalCards,
      mastered,
      learning,
      newCards,
      masteryPct,
      avgQuizPct,
      personalBestQuiz,
      totalQuizAttempts,
      thisWeekAvg,
      lastWeekAvg,
      weekQuizDelta,
      thisWeekMinutes,
      lastWeekMinutes,
      thisWeekDays: thisWeekActiveDays.size,
      lastWeekDays: lastWeekActiveDays.size,
      streak,
      totalXp,
      level,
      levelProgressPct,
      days,
      maxDayScore,
      bookComparison,
      badges,
      quizResults,
      missedItems: missedItems.slice(0, 12),
    };
  }, [books, flashcardSets, quizzes, studyLogs]);

  const saveGoal = (next: WeeklyGoal) => {
    const clean = {
      cardsTarget: Math.max(5, Math.min(500, next.cardsTarget || 30)),
      minutesTarget: Math.max(15, Math.min(2000, next.minutesTarget || 180)),
    };
    setGoal(clean);
    setEditingGoal(false);
    try {
      localStorage.setItem(WEEKLY_GOAL_KEY, JSON.stringify(clean));
    } catch {
      // ignore
    }
  };

  const weakestBookId =
    stats.quizResults.find((q) => q.wrongQuestions.length > 0)?.bookId ||
    stats.missedItems[0]?.bookId ||
    books[0]?.id;
  const drillTerms = [
    ...stats.quizResults.flatMap((q) => q.wrongQuestions.slice(0, 4)),
    ...stats.missedItems.map((m) => `${m.front}: ${m.back}`),
  ].slice(0, 8);

  const unlockedBadges = stats.badges.filter((b) => b.unlocked).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-2 sm:p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-2xl zk-paper border zk-border shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b zk-border zk-chrome shrink-0 gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 zk-accent-text" />
            <h2 className="font-display font-bold text-sm sm:text-base">Study Analytics & Self-Comparison</h2>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-lg border zk-border zk-card p-0.5 text-[11px]">
              {(
                [
                  { id: 'overview', label: 'Overview' },
                  { id: 'compare', label: 'Self-Compare' },
                  { id: 'badges', label: `Badges (${unlockedBadges})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`px-2.5 py-1 rounded-md ${
                    tab === t.id ? 'zk-accent-soft zk-accent-text font-semibold' : 'zk-muted'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg zk-hover" aria-label="Close analytics">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Gamified XP & Streak Banner */}
        <div className="px-4 sm:px-5 py-2.5 border-b zk-border-soft zk-accent-soft/45 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3">
            <div className="inline-flex items-center gap-1.5 font-bold">
              <Zap className="w-4 h-4 text-amber-500" />
              <span>Level {stats.level}</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-24 sm:w-32 h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div style={{ width: `${stats.levelProgressPct}%` }} className="h-full bg-[var(--zk-accent)] transition-all" />
              </div>
              <span className="text-[10.5px] zk-muted tabular-nums">{stats.totalXp} XP</span>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
            <Flame className="w-4 h-4" />
            <span>{stats.streak}-day streak</span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto thin-scroll p-4 sm:p-5 space-y-5 text-xs">
          {tab === 'overview' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border zk-border zk-card p-3">
                  <div className="text-[10.5px] zk-muted">Mastery</div>
                  <div className="font-display text-2xl font-bold zk-accent-text tabular-nums">{stats.masteryPct}%</div>
                  <div className="text-[10px] zk-muted tabular-nums">{stats.mastered}/{stats.totalCards} cards</div>
                </div>
                <div className="rounded-xl border zk-border zk-card p-3">
                  <div className="text-[10.5px] zk-muted">Avg Quiz</div>
                  <div className="font-display text-2xl font-bold tabular-nums">{stats.avgQuizPct === null ? '—' : `${stats.avgQuizPct}%`}</div>
                  <div className="text-[10px] zk-muted tabular-nums">{stats.totalQuizAttempts} attempts</div>
                </div>
                <div className="rounded-xl border zk-border zk-card p-3">
                  <div className="text-[10.5px] zk-muted">Personal Best</div>
                  <div className="font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {stats.personalBestQuiz === null ? '—' : `${stats.personalBestQuiz}%`}
                  </div>
                  <div className="text-[10px] zk-muted">best quiz score</div>
                </div>
                <div className="rounded-xl border zk-border zk-card p-3">
                  <div className="text-[10.5px] zk-muted">This Week</div>
                  <div className="font-display text-2xl font-bold tabular-nums">{stats.thisWeekMinutes}m</div>
                  <div className="text-[10px] zk-muted tabular-nums">goal {goal.minutesTarget}m</div>
                </div>
              </div>

              {/* 7-Day Activity Chart */}
              <div className="rounded-xl border zk-border zk-card p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">7-Day Study Activity</span>
                  <button
                    type="button"
                    onClick={() => setEditingGoal((v) => !v)}
                    className="text-[10.5px] underline zk-muted hover:text-current"
                  >
                    {editingGoal ? 'Cancel' : 'Edit Weekly Goals'}
                  </button>
                </div>
                {editingGoal && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pb-2 border-b zk-border-soft">
                    <label className="space-y-1">
                      <span className="text-[10px] zk-muted">Cards Target</span>
                      <input
                        type="number"
                        value={goal.cardsTarget}
                        onChange={(e) => setGoal({ ...goal, cardsTarget: Number(e.target.value) })}
                        className="w-full px-2 py-1 rounded border zk-border zk-paper text-[11px]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] zk-muted">Minutes Target</span>
                      <input
                        type="number"
                        value={goal.minutesTarget}
                        onChange={(e) => setGoal({ ...goal, minutesTarget: Number(e.target.value) })}
                        className="w-full px-2 py-1 rounded border zk-border zk-paper text-[11px]"
                      />
                    </label>
                    <div className="flex items-end">
                      <button type="button" onClick={() => saveGoal(goal)} className="w-full py-1 rounded zk-accent-btn font-semibold">
                        Save Goal
                      </button>
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-7 gap-2 items-end h-24 pt-2">
                  {stats.days.map((d) => {
                    const hPct = Math.max(8, Math.round(((d.minutes + d.count * 15) / stats.maxDayScore) * 100));
                    const hasActivity = d.minutes > 0 || d.count > 0;
                    return (
                      <div key={d.iso} className="flex flex-col items-center gap-1 h-full justify-end">
                        <div
                          title={`${d.iso}: ${d.minutes}m · ${d.count} activities`}
                          style={{ height: `${hPct}%` }}
                          className={`w-full max-w-[34px] rounded-t-md transition-all ${
                            hasActivity ? 'bg-[var(--zk-accent)]' : 'bg-black/10 dark:bg-white/10'
                          }`}
                        />
                        <span className="text-[10px] zk-muted">{d.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Quiz Accuracy with Attempt Deltas */}
              <div className="space-y-2">
                <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
                  <Target className="w-4 h-4 zk-accent-text" />
                  <span>Quiz Scores & Progress</span>
                </h3>
                {stats.quizResults.length === 0 ? (
                  <p className="zk-muted rounded-xl border border-dashed zk-border p-4 text-center">
                    Complete a quiz inside Studio to track your improvement over time.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {stats.quizResults.map((q) => (
                      <div key={q.id} className="rounded-xl border zk-border zk-card p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold truncate">{q.title}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {q.delta !== null && q.delta !== 0 && (
                              <span
                                className={`inline-flex items-center gap-0.5 text-[10.5px] font-semibold ${
                                  q.delta > 0 ? 'text-emerald-600' : 'text-red-500'
                                }`}
                              >
                                {q.delta > 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                                {q.delta > 0 ? `+${q.delta}%` : `${q.delta}%`}
                              </span>
                            )}
                            <span className="font-bold">
                              {q.pct === null ? 'Not graded' : `${q.pct}% (${q.correct}/${q.answered})`}
                            </span>
                          </div>
                        </div>
                        <div className="text-[10.5px] zk-muted">{q.bookTitle} · {q.attemptCount} attempt{q.attemptCount === 1 ? '' : 's'}</div>
                        {q.pct !== null && (
                          <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                            <div
                              style={{ width: `${q.pct}%` }}
                              className={`h-full ${q.pct >= 80 ? 'bg-emerald-500' : q.pct >= 60 ? 'bg-amber-500' : 'bg-red-500'}`}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'compare' && (
            <div className="space-y-4">
              <div className="rounded-xl border zk-border zk-card p-4 space-y-3">
                <h3 className="font-display font-bold text-sm">You This Week vs Last Week</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border zk-border-soft zk-paper p-3 space-y-1">
                    <div className="text-[10.5px] zk-muted">Quiz Average Trend</div>
                    <div className="flex items-baseline gap-2">
                      <span className="font-display text-2xl font-bold">
                        {stats.thisWeekAvg === null ? '—' : `${stats.thisWeekAvg}%`}
                      </span>
                      {stats.weekQuizDelta !== null && (
                        <span className={`text-xs font-semibold ${stats.weekQuizDelta >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                          {stats.weekQuizDelta >= 0 ? `+${stats.weekQuizDelta}%` : `${stats.weekQuizDelta}%`} vs last wk
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] zk-muted">Last week: {stats.lastWeekAvg === null ? 'No attempts' : `${stats.lastWeekAvg}%`}</div>
                  </div>

                  <div className="rounded-xl border zk-border-soft zk-paper p-3 space-y-1">
                    <div className="text-[10.5px] zk-muted">Study Focus Minutes</div>
                    <div className="flex items-baseline gap-2">
                      <span className="font-display text-2xl font-bold">{stats.thisWeekMinutes}m</span>
                      <span className={`text-xs font-semibold ${stats.thisWeekMinutes >= stats.lastWeekMinutes ? 'text-emerald-600' : 'text-amber-600'}`}>
                        {stats.thisWeekMinutes >= stats.lastWeekMinutes
                          ? `+${stats.thisWeekMinutes - stats.lastWeekMinutes}m`
                          : `${stats.thisWeekMinutes - stats.lastWeekMinutes}m`} vs last wk
                      </span>
                    </div>
                    <div className="text-[10.5px] zk-muted">Last week: {stats.lastWeekMinutes}m · Target: {goal.minutesTarget}m</div>
                  </div>
                </div>
                <div className="overflow-x-auto no-scrollbar border-t zk-border-soft pt-2">
                  <table className="w-full text-[11px] border-collapse">
                    <thead>
                      <tr className="zk-muted text-left border-b zk-border-soft">
                        <th className="py-1.5 font-medium">Metric</th>
                        <th className="py-1.5 font-medium text-right">Last Week</th>
                        <th className="py-1.5 font-medium text-right">This Week</th>
                        <th className="py-1.5 font-medium text-right">Delta</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      <tr className="border-b zk-border-soft">
                        <td className="py-2 font-medium">Focus Minutes</td>
                        <td className="py-2 text-right zk-muted">{stats.lastWeekMinutes}m</td>
                        <td className="py-2 text-right font-semibold">{stats.thisWeekMinutes}m</td>
                        <td className={`py-2 text-right font-semibold ${stats.thisWeekMinutes >= stats.lastWeekMinutes ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                          {stats.thisWeekMinutes >= stats.lastWeekMinutes ? `+${stats.thisWeekMinutes - stats.lastWeekMinutes}m` : `${stats.thisWeekMinutes - stats.lastWeekMinutes}m`}
                        </td>
                      </tr>
                      <tr className="border-b zk-border-soft">
                        <td className="py-2 font-medium">Active Study Days</td>
                        <td className="py-2 text-right zk-muted">{stats.lastWeekDays}d</td>
                        <td className="py-2 text-right font-semibold">{stats.thisWeekDays}d</td>
                        <td className={`py-2 text-right font-semibold ${stats.thisWeekDays >= stats.lastWeekDays ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                          {stats.thisWeekDays >= stats.lastWeekDays ? `+${stats.thisWeekDays - stats.lastWeekDays}d` : `${stats.thisWeekDays - stats.lastWeekDays}d`}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2 font-medium">Quiz Average</td>
                        <td className="py-2 text-right zk-muted">{stats.lastWeekAvg === null ? '—' : `${stats.lastWeekAvg}%`}</td>
                        <td className="py-2 text-right font-semibold">{stats.thisWeekAvg === null ? '—' : `${stats.thisWeekAvg}%`}</td>
                        <td className={`py-2 text-right font-semibold ${(stats.weekQuizDelta ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}`}>
                          {stats.weekQuizDelta === null ? '—' : stats.weekQuizDelta >= 0 ? `+${stats.weekQuizDelta}%` : `${stats.weekQuizDelta}%`}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-xl border zk-border zk-card p-4 space-y-3">
                <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 zk-accent-text" />
                  <span>Subject-by-Subject Comparison</span>
                </h3>
                {stats.bookComparison.length === 0 ? (
                  <p className="zk-muted text-center py-4">Add books and flashcards to compare subjects side by side.</p>
                ) : (
                  <div className="space-y-3">
                    {stats.bookComparison.map((bk) => {
                      const bookMissed = stats.missedItems
                        .filter((m) => m.bookId === bk.id)
                        .map((m) => `${m.front}: ${m.back}`)
                        .slice(0, 8);
                      return (
                        <div key={bk.id} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[11.5px]">
                            <span className="font-semibold truncate">{bk.title}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="zk-muted tabular-nums">
                                {bk.masteryPct}% mastery{bk.quizAvg !== null ? ` · ${bk.quizAvg}% quiz` : ''}
                              </span>
                              {bookMissed.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onGenerateDrillDeck(bk.id, `${bk.title} Drill`, bookMissed);
                                    onClose();
                                  }}
                                  className="px-2 py-0.5 rounded-md border zk-border zk-paper zk-hover text-[10.5px] font-medium whitespace-nowrap"
                                >
                                  Drill
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                            <div style={{ width: `${bk.masteryPct}%` }} className="h-full bg-[var(--zk-accent)] transition-all" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'badges' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {stats.badges.map((b) => (
                <div
                  key={b.id}
                  className={`rounded-xl border p-3.5 flex items-start gap-3 transition ${
                    b.unlocked ? 'zk-accent-soft border-[var(--zk-accent)]/50' : 'zk-border zk-card opacity-60'
                  }`}
                >
                  <div className={`p-2 rounded-lg shrink-0 ${b.unlocked ? 'bg-[var(--zk-accent)] text-white' : 'bg-black/10 dark:bg-white/10 zk-muted'}`}>
                    {b.id === 'ace' || b.id === 'perfect' ? <Trophy className="w-4 h-4" /> : <Award className="w-4 h-4" />}
                  </div>
                  <div>
                    <div className="font-semibold flex items-center gap-1.5">
                      <span>{b.title}</span>
                      {b.unlocked && <span className="text-[10.5px] font-medium text-emerald-700 dark:text-emerald-300">· Unlocked</span>}
                    </div>
                    <div className="text-[11px] zk-muted mt-0.5">{b.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Targeted Drill Deck Action */}
          {weakestBookId && drillTerms.length > 0 && (
            <div className="rounded-2xl border border-[var(--zk-accent)]/40 zk-accent-soft p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 max-w-md">
                <div className="font-display font-bold text-sm">Auto-Build Targeted Drill Deck</div>
                <p className="text-[11px] zk-muted">
                  Turn your {drillTerms.length} missed or unmastered concepts into a focused review deck inside your weakest book.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onGenerateDrillDeck(weakestBookId, 'Adaptive Weak-Area Drill', drillTerms);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl zk-accent-btn font-semibold shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Create Drill Deck</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
