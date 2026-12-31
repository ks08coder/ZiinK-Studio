import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Download,
  Flame,
  List,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { uid } from '../services/storage';
import type { Book, FlashcardSet } from '../types/domain';

const EVENTS_KEY = 'zink_calendar_events_v2';
const LEGACY_EXAMS_KEY = 'zink_exam_countdowns_v1';
const STUDY_LOGS_KEY = 'zink_study_logs_v1';

type EventKind = 'exam' | 'study' | 'assignment' | 'review';
type Recurrence = 'none' | 'daily' | 'weekly';

function appendStudyLogFromCalendar(item: CalendarItem) {
  try {
    const raw = localStorage.getItem(STUDY_LOGS_KEY);
    const list = raw ? (JSON.parse(raw) as Array<Record<string, unknown>>) : [];
    const safeList = Array.isArray(list) ? list : [];
    safeList.unshift({
      id: `cal_log_${item.id}_${Date.now()}`,
      bookId: item.bookId || null,
      mode: item.kind === 'review' ? 'review' : 'custom',
      minutes: Math.max(5, item.durationMin || 45),
      durationMin: Math.max(5, item.durationMin || 45),
      note: `Completed calendar: ${item.title}`,
      at: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    });
    localStorage.setItem(STUDY_LOGS_KEY, JSON.stringify(safeList.slice(0, 300)));
  } catch {
    // ignore storage quota errors
  }
}

interface CalendarItem {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:MM
  durationMin?: number;
  kind: EventKind;
  bookId?: string;
  done?: boolean;
  notes?: string;
}

const KIND_META: Record<EventKind, { label: string; dot: string; badge: string }> = {
  exam: {
    label: 'Exam',
    dot: 'bg-red-500',
    badge: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
  },
  study: {
    label: 'Study Session',
    dot: 'bg-sky-500',
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  },
  assignment: {
    label: 'Assignment',
    dot: 'bg-amber-500',
    badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
  },
  review: {
    label: 'Review',
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
};

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function loadItems(): CalendarItem[] {
  try {
    const raw = localStorage.getItem(EVENTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CalendarItem[];
      if (Array.isArray(parsed)) return parsed;
    }
    // Migrate legacy exam countdowns smoothly
    const legacy = localStorage.getItem(LEGACY_EXAMS_KEY);
    if (legacy) {
      const exams = JSON.parse(legacy) as Array<{ id: string; title: string; date: string; bookId?: string }>;
      return exams.map((e) => ({ ...e, kind: 'exam' as EventKind, done: false }));
    }
  } catch {
    // ignore
  }
  return [];
}

function saveItems(list: CalendarItem[]) {
  try {
    localStorage.setItem(EVENTS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

function downloadIcs(items: CalendarItem[]) {
  const esc = (s: string) => s.replace(/[\r\n]+/g, ' ').replace(/([,;\\])/g, '\\$1');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ZiinK Studio//Study Calendar//EN',
    'CALSCALE:GREGORIAN',
  ];
  for (const it of items) {
    const ymd = it.date.replace(/-/g, '');
    const startTime = it.time ? it.time.replace(':', '') + '00' : '090000';
    const dur = Math.max(15, it.durationMin || 60);
    const startDate = new Date(`${it.date}T${it.time || '09:00'}:00`);
    const endDate = new Date(startDate.getTime() + dur * 60_000);
    const endYmd = toIsoDate(endDate).replace(/-/g, '');
    const endTime = `${String(endDate.getHours()).padStart(2, '0')}${String(endDate.getMinutes()).padStart(2, '0')}00`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${it.id}@ziink.studio`,
      `DTSTART:${ymd}T${startTime}`,
      `DTEND:${endYmd}T${endTime}`,
      `SUMMARY:${esc(`[${KIND_META[it.kind].label}] ${it.title}`)}`,
      it.notes ? `DESCRIPTION:${esc(it.notes)}` : '',
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.filter(Boolean).join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'zink-study-calendar.ics';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

interface StudyCalendarModalProps {
  books: Book[];
  flashcardSets: FlashcardSet[];
  onOpenBookFlashcards: (bookId: string) => void;
  onClose: () => void;
}

export const StudyCalendarModal: React.FC<StudyCalendarModalProps> = ({
  books,
  flashcardSets,
  onOpenBookFlashcards,
  onClose,
}) => {
  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const [items, setItems] = useState<CalendarItem[]>(() => loadItems());
  const [view, setView] = useState<'month' | 'week' | 'agenda'>('month');
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [selectedIso, setSelectedIso] = useState<string>(todayIso);
  const [dragEventId, setDragEventId] = useState<string | null>(null);
  const [dragOverIso, setDragOverIso] = useState<string | null>(null);
  const [calToast, setCalToast] = useState<string>('');

  const [title, setTitle] = useState('');
  const [time, setTime] = useState('16:00');
  const [durationMin, setDurationMin] = useState(45);
  const [kind, setKind] = useState<EventKind>('study');
  const [recurrence, setRecurrence] = useState<Recurrence>('none');
  const [bookId, setBookId] = useState<string>(books[0]?.id || '');

  const showCalToast = (msg: string) => {
    setCalToast(msg);
    window.setTimeout(() => setCalToast((cur) => (cur === msg ? '' : cur)), 2400);
  };

  const persist = (next: CalendarItem[]) => {
    const sorted = [...next].sort((a, b) => `${a.date} ${a.time || ''}`.localeCompare(`${b.date} ${b.time || ''}`));
    setItems(sorted);
    saveItems(sorted);
  };

  const addItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !selectedIso) return;
    const baseDate = new Date(`${selectedIso}T12:00:00`);
    const count = recurrence === 'daily' ? 7 : recurrence === 'weekly' ? 4 : 1;
    const stepDays = recurrence === 'weekly' ? 7 : 1;
    const created: CalendarItem[] = [];
    for (let i = 0; i < count; i++) {
      const d = new Date(baseDate.getTime());
      d.setDate(d.getDate() + i * stepDays);
      created.push({
        id: uid('cal'),
        title: title.trim().slice(0, 120),
        date: toIsoDate(d),
        time: time || undefined,
        durationMin,
        kind,
        bookId: bookId || undefined,
        done: false,
      });
    }
    persist([...items, ...created]);
    setTitle('');
    if (count > 1) showCalToast(`Scheduled ${count} recurring sessions.`);
    setRecurrence('none');
  };

  const moveToDate = (id: string, targetIso: string) => {
    persist(items.map((it) => (it.id === id ? { ...it, date: targetIso } : it)));
    showCalToast(`Moved session to ${targetIso}.`);
  };

  const toggleDone = (id: string) => {
    const target = items.find((it) => it.id === id);
    const nextDone = target ? !target.done : false;
    persist(items.map((it) => (it.id === id ? { ...it, done: nextDone } : it)));
    if (target && nextDone) {
      appendStudyLogFromCalendar(target);
      showCalToast(`Logged ${target.durationMin || 45}m to Study Analytics.`);
    }
  };

  const moveByDays = (id: string, delta: number) => {
    persist(
      items.map((it) => {
        if (it.id !== id) return it;
        const d = new Date(`${it.date}T12:00:00`);
        d.setDate(d.getDate() + delta);
        return { ...it, date: toIsoDate(d) };
      })
    );
  };

  const removeItem = (id: string) => persist(items.filter((it) => it.id !== id));

  const reviewQueue = useMemo(() => {
    const groups: Array<{
      bookId: string;
      bookTitle: string;
      setTitle: string;
      dueNow: number;
      mastered: number;
    }> = [];
    for (const fs of flashcardSets) {
      let dueNow = 0;
      let mastered = 0;
      for (const c of fs.cards) {
        if (c.mastery === 'mastered') mastered += 1;
        else dueNow += 1;
      }
      const bk = books.find((b) => b.id === fs.bookId);
      groups.push({ bookId: fs.bookId, bookTitle: bk?.title || 'Book', setTitle: fs.title, dueNow, mastered });
    }
    return groups.sort((a, b) => b.dueNow - a.dueNow);
  }, [books, flashcardSets]);

  const totalDue = reviewQueue.reduce((s, g) => s + g.dueNow, 0);

  const daysUntil = (iso: string) => {
    const today = new Date(`${todayIso}T00:00:00`);
    const target = new Date(`${iso}T00:00:00`);
    return Math.ceil((target.getTime() - today.getTime()) / 86_400_000);
  };

  const nextExam = useMemo(
    () => items.filter((it) => it.kind === 'exam' && !it.done && daysUntil(it.date) >= 0)[0] || null,
    [items, todayIso]
  );

  const pacePerDay = nextExam ? Math.ceil(totalDue / Math.max(1, daysUntil(nextExam.date))) : null;

  // Build Month Grid cells (42 cells = 6 weeks)
  const monthLabel = new Date(cursor.year, cursor.month, 1).toLocaleString([], { month: 'long', year: 'numeric' });
  const monthCells = useMemo(() => {
    const firstDay = new Date(cursor.year, cursor.month, 1);
    const startOffset = firstDay.getDay();
    const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(cursor.year, cursor.month, 1 - startOffset + i);
      cells.push({ iso: toIsoDate(d), day: d.getDate(), inMonth: d.getMonth() === cursor.month });
    }
    return cells;
  }, [cursor]);

  // Build 7-day Week view centered around selectedIso
  const weekCells = useMemo(() => {
    const base = new Date(`${selectedIso}T12:00:00`);
    const dayOfWeek = base.getDay();
    const start = new Date(base.getTime());
    start.setDate(start.getDate() - dayOfWeek);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start.getTime());
      d.setDate(d.getDate() + i);
      return {
        iso: toIsoDate(d),
        dayName: d.toLocaleDateString([], { weekday: 'short' }),
        dayNum: d.getDate(),
        monthShort: d.toLocaleDateString([], { month: 'short' }),
      };
    });
  }, [selectedIso]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const it of items) {
      const list = map.get(it.date) || [];
      list.push(it);
      map.set(it.date, list);
    }
    return map;
  }, [items]);

  const selectedDayItems = itemsByDate.get(selectedIso) || [];
  const upcomingItems = useMemo(
    () => items.filter((it) => daysUntil(it.date) >= -1).slice(0, 30),
    [items, todayIso]
  );

  const shiftMonth = (delta: number) => {
    setCursor((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-2 sm:p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl zk-paper border zk-border shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b zk-border zk-chrome shrink-0 gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <Calendar className="w-4 h-4 zk-accent-text shrink-0" />
            <h2 className="font-display font-bold text-sm sm:text-base truncate">Interactive Study Calendar</h2>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="flex items-center rounded-lg border zk-border zk-card p-0.5 text-[11px]">
              {(
                [
                  { id: 'month', label: 'Month', icon: Calendar },
                  { id: 'week', label: 'Week', icon: Clock },
                  { id: 'agenda', label: 'Agenda', icon: List },
                ] as const
              ).map((v) => {
                const Icon = v.icon;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setView(v.id)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md whitespace-nowrap shrink-0 transition-colors ${
                      view === v.id ? 'zk-accent-soft zk-accent-text font-semibold' : 'zk-muted zk-hover'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{v.label}</span>
                  </button>
                );
              })}
            </div>
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => downloadIcs(items)}
                title="Export to Google / Apple / Outlook Calendar (.ics)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border zk-border zk-hover text-[11px]"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Export .ics</span>
              </button>
            )}
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg zk-hover" aria-label="Close calendar">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Smart Study Pace Strip */}
        {(nextExam || totalDue > 0) && (
          <div className="px-4 sm:px-5 py-2 border-b zk-border-soft zk-accent-soft/50 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2">
              <Flame className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              {nextExam ? (
                <span>
                  Next exam: <strong>{nextExam.title}</strong> ({daysUntil(nextExam.date) === 0 ? 'Today!' : `${daysUntil(nextExam.date)}d left`})
                  {totalDue > 0 && pacePerDay ? ` · Study ~${pacePerDay} cards/day to finish on time` : ''}
                </span>
              ) : (
                <span><strong>{totalDue}</strong> flashcards due across your books</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedIso(todayIso);
                setKind('review');
                setTitle(`Review ${Math.min(30, totalDue || 20)} flashcards`);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border zk-border zk-card zk-hover font-medium"
            >
              <CalendarPlus className="w-3 h-3" />
              <span>Schedule Today</span>
            </button>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-5 gap-4 text-xs">
          {/* Left: Month Grid OR Agenda */}
          <div className="lg:col-span-3 space-y-3">
            {view === 'month' ? (
              <div className="rounded-xl border zk-border zk-card p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <button type="button" onClick={() => shiftMonth(-1)} className="p-1 rounded-lg zk-hover" aria-label="Previous month">
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="flex items-center gap-2">
                    <span className="font-display font-bold text-sm">{monthLabel}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const d = new Date();
                        setCursor({ year: d.getFullYear(), month: d.getMonth() });
                        setSelectedIso(todayIso);
                      }}
                      className="px-1.5 py-0.5 rounded border zk-border zk-hover text-[10px]"
                    >
                      Today
                    </button>
                  </div>
                  <button type="button" onClick={() => shiftMonth(1)} className="p-1 rounded-lg zk-hover" aria-label="Next month">
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold zk-muted">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                    <div key={d} className="py-1">{d}</div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {monthCells.map((cell) => {
                    const dayItems = itemsByDate.get(cell.iso) || [];
                    const isToday = cell.iso === todayIso;
                    const isSelected = cell.iso === selectedIso;
                    const isDropTarget = dragOverIso === cell.iso;
                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        onClick={() => setSelectedIso(cell.iso)}
                        onDragOver={(e) => {
                          if (!dragEventId) return;
                          e.preventDefault();
                          setDragOverIso(cell.iso);
                        }}
                        onDragLeave={() => {
                          if (dragOverIso === cell.iso) setDragOverIso(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const droppedId = dragEventId || e.dataTransfer.getData('text/plain');
                          setDragEventId(null);
                          setDragOverIso(null);
                          if (droppedId) moveToDate(droppedId, cell.iso);
                        }}
                        className={`min-h-[48px] sm:min-h-[56px] rounded-lg border p-1 flex flex-col items-start justify-between transition text-left ${
                          isDropTarget
                            ? 'border-[var(--zk-accent)] border-dashed zk-accent-soft'
                            : isSelected
                            ? 'border-[var(--zk-accent)] zk-accent-soft font-semibold'
                            : isToday
                            ? 'border-[var(--zk-accent)]/50 zk-paper'
                            : 'zk-border-soft zk-paper/60 zk-hover'
                        } ${cell.inMonth ? '' : 'opacity-40'}`}
                      >
                        <span className={`text-[11px] leading-none tabular-nums ${isToday ? 'zk-accent-text font-bold' : ''}`}>
                          {cell.day}
                        </span>
                        {dayItems.length > 0 && (
                          <div className="flex flex-wrap gap-0.5 w-full">
                            {dayItems.slice(0, 4).map((ev) => (
                              <span key={ev.id} className={`w-1.5 h-1.5 rounded-full ${ev.done ? 'bg-neutral-400' : KIND_META[ev.kind].dot}`} />
                            ))}
                            {dayItems.length > 4 && <span className="text-[8px] zk-muted leading-none tabular-nums">+{dayItems.length - 4}</span>}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] zk-muted">
                  <div className="flex flex-wrap items-center gap-3">
                    {(Object.keys(KIND_META) as EventKind[]).map((k) => (
                      <span key={k} className="inline-flex items-center gap-1">
                        <span className={`w-2 h-2 rounded-full ${KIND_META[k].dot}`} />
                        {KIND_META[k].label}
                      </span>
                    ))}
                  </div>
                  <span className="hidden sm:inline opacity-75">Tip: drag sessions onto any day to reschedule</span>
                </div>
              </div>
            ) : view === 'week' ? (
              <div className="rounded-xl border zk-border zk-card p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date(`${selectedIso}T12:00:00`);
                      d.setDate(d.getDate() - 7);
                      setSelectedIso(toIsoDate(d));
                    }}
                    className="p-1 rounded-lg zk-hover"
                    aria-label="Previous week"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="font-display font-bold text-sm tabular-nums">
                    {weekCells[0].monthShort} {weekCells[0].dayNum} – {weekCells[6].monthShort} {weekCells[6].dayNum}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date(`${selectedIso}T12:00:00`);
                      d.setDate(d.getDate() + 7);
                      setSelectedIso(toIsoDate(d));
                    }}
                    className="p-1 rounded-lg zk-hover"
                    aria-label="Next week"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-7 gap-1.5">
                  {weekCells.map((wc) => {
                    const dayItems = itemsByDate.get(wc.iso) || [];
                    const isSelected = wc.iso === selectedIso;
                    const isToday = wc.iso === todayIso;
                    const isDrop = dragOverIso === wc.iso;
                    return (
                      <div
                        key={wc.iso}
                        onClick={() => setSelectedIso(wc.iso)}
                        onDragOver={(e) => {
                          if (!dragEventId) return;
                          e.preventDefault();
                          setDragOverIso(wc.iso);
                        }}
                        onDragLeave={() => {
                          if (dragOverIso === wc.iso) setDragOverIso(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const droppedId = dragEventId || e.dataTransfer.getData('text/plain');
                          setDragEventId(null);
                          setDragOverIso(null);
                          if (droppedId) moveToDate(droppedId, wc.iso);
                        }}
                        className={`min-h-[120px] rounded-lg border p-2 flex flex-col gap-1.5 cursor-pointer transition ${
                          isDrop
                            ? 'border-[var(--zk-accent)] border-dashed zk-accent-soft'
                            : isSelected
                            ? 'border-[var(--zk-accent)] zk-accent-soft/60'
                            : isToday
                            ? 'border-[var(--zk-accent)]/50 zk-paper'
                            : 'zk-border-soft zk-paper/60'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10.5px]">
                          <span className="zk-muted font-medium">{wc.dayName}</span>
                          <span className={`font-semibold tabular-nums ${isToday ? 'zk-accent-text' : ''}`}>{wc.dayNum}</span>
                        </div>
                        <div className="space-y-1 flex-1">
                          {dayItems.map((ev) => (
                            <div
                              key={ev.id}
                              draggable
                              onDragStart={(e) => {
                                setDragEventId(ev.id);
                                e.dataTransfer.setData('text/plain', ev.id);
                              }}
                              onDragEnd={() => {
                                setDragEventId(null);
                                setDragOverIso(null);
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleDone(ev.id);
                              }}
                              title="Click to complete & log · Drag to reschedule"
                              className={`rounded px-1.5 py-1 border text-[10px] leading-tight cursor-grab active:cursor-grabbing ${
                                ev.done ? 'opacity-50 line-through zk-border-soft zk-card' : `${KIND_META[ev.kind].badge}`
                              }`}
                            >
                              <div className="font-medium truncate">{ev.title}</div>
                              <div className="opacity-75 tabular-nums">{ev.time || `${ev.durationMin || 45}m`}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <h3 className="font-display font-bold text-sm">Upcoming Schedule</h3>
                {upcomingItems.length === 0 ? (
                  <p className="zk-muted rounded-xl border border-dashed zk-border p-6 text-center">
                    No upcoming events yet. Pick a date or add a study block on the right.
                  </p>
                ) : (
                  upcomingItems.map((it) => {
                    const d = daysUntil(it.date);
                    return (
                      <div key={it.id} className="flex items-center justify-between gap-2 rounded-xl border zk-border zk-card p-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <button type="button" onClick={() => toggleDone(it.id)} className="mt-0.5 shrink-0">
                            {it.done ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <Circle className="w-4 h-4 zk-muted" />}
                          </button>
                          <div className="min-w-0">
                            <div className={`font-semibold truncate ${it.done ? 'line-through opacity-55' : ''}`}>{it.title}</div>
                            <div className="text-[10.5px] zk-muted flex flex-wrap items-center gap-1.5">
                              <span>{it.date}{it.time ? ` · ${it.time}` : ''}</span>
                              <span className={`px-1.5 py-0 rounded border text-[9.5px] ${KIND_META[it.kind].badge}`}>{KIND_META[it.kind].label}</span>
                              <span>· {d < 0 ? 'Past' : d === 0 ? 'Today' : `in ${d}d`}</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button type="button" onClick={() => moveByDays(it.id, 1)} title="Push +1 day" className="px-1.5 py-0.5 rounded border zk-border zk-hover text-[10px]">
                            +1d
                          </button>
                          <button type="button" onClick={() => removeItem(it.id)} className="p-1 rounded zk-hover text-red-600/80">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Flashcard Review Queue */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 zk-accent-text" />
                  <span>Spaced-Repetition Queue</span>
                </h3>
                <span className="font-semibold zk-accent-text">{totalDue} due</span>
              </div>
              {reviewQueue.length === 0 ? (
                <p className="zk-muted rounded-xl border border-dashed zk-border p-3 text-center">
                  Generate flashcards inside Studio to populate your review queue.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {reviewQueue.slice(0, 4).map((g, i) => (
                    <div key={`${g.bookId}_${i}`} className="flex items-center justify-between gap-2 rounded-xl border zk-border zk-card p-2.5">
                      <div className="min-w-0">
                        <div className="font-semibold truncate text-[11.5px]">{g.setTitle}</div>
                        <div className="text-[10px] zk-muted">{g.dueNow} due · {g.mastered} mastered</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onOpenBookFlashcards(g.bookId);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded-md zk-accent-btn font-semibold text-[11px] shrink-0"
                      >
                        Study
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Selected Day Panel + Add Form */}
          <div className="lg:col-span-2 space-y-3">
            <div className="rounded-xl border zk-border zk-card p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-sm">{selectedIso === todayIso ? 'Today' : selectedIso}</h3>
                <span className="text-[10.5px] zk-muted">{selectedDayItems.length} scheduled</span>
              </div>

              <form onSubmit={addItem} className="space-y-2">
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Add exam, study block, or deadline…"
                  className="w-full rounded-lg border zk-border zk-paper px-2.5 py-1.5 outline-none"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value as EventKind)}
                    className="rounded-lg border zk-border zk-paper px-1.5 py-1.5 outline-none text-[11px]"
                  >
                    <option value="study">Study</option>
                    <option value="exam">Exam</option>
                    <option value="assignment">Task</option>
                    <option value="review">Review</option>
                  </select>
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="rounded-lg border zk-border zk-paper px-1.5 py-1.5 outline-none text-[11px]"
                  />
                  <select
                    value={durationMin}
                    onChange={(e) => setDurationMin(Number(e.target.value))}
                    className="rounded-lg border zk-border zk-paper px-1.5 py-1.5 outline-none text-[11px]"
                  >
                    <option value={25}>25m</option>
                    <option value={45}>45m</option>
                    <option value={60}>60m</option>
                    <option value={90}>90m</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={recurrence}
                    onChange={(e) => setRecurrence(e.target.value as Recurrence)}
                    className="rounded-lg border zk-border zk-paper px-2 py-1.5 outline-none text-[11px]"
                    title="Repeat schedule"
                  >
                    <option value="none">One-time</option>
                    <option value="daily">Daily (7 days)</option>
                    <option value="weekly">Weekly (4 weeks)</option>
                  </select>
                  <select
                    value={bookId}
                    onChange={(e) => setBookId(e.target.value)}
                    className="rounded-lg border zk-border zk-paper px-2 py-1.5 outline-none text-[11px]"
                  >
                    {books.map((b) => (
                      <option key={b.id} value={b.id}>{b.title}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center justify-end gap-1.5">
                  <button type="submit" className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg zk-accent-btn font-semibold shrink-0">
                    <Plus className="w-3.5 h-3.5" />
                    <span>{recurrence === 'none' ? 'Add Session' : recurrence === 'daily' ? 'Add 7 Daily Sessions' : 'Add 4 Weekly Sessions'}</span>
                  </button>
                </div>
              </form>

              {calToast && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  {calToast}
                </div>
              )}

              <div className="space-y-1.5 pt-2 border-t zk-border-soft max-h-60 overflow-y-auto thin-scroll">
                {selectedDayItems.length === 0 ? (
                  <p className="zk-muted text-center py-4 text-[11px]">Nothing scheduled on this day yet.</p>
                ) : (
                  selectedDayItems.map((it) => {
                    const bk = books.find((b) => b.id === it.bookId);
                    return (
                      <div
                        key={it.id}
                        draggable
                        onDragStart={(e) => {
                          setDragEventId(it.id);
                          e.dataTransfer.setData('text/plain', it.id);
                        }}
                        onDragEnd={() => {
                          setDragEventId(null);
                          setDragOverIso(null);
                        }}
                        className="flex items-start justify-between gap-2 rounded-lg border zk-border-soft zk-paper p-2 cursor-grab active:cursor-grabbing"
                        title="Drag onto a calendar day to reschedule"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <button type="button" onClick={() => toggleDone(it.id)} title="Mark done & log minutes to Analytics" className="mt-0.5 shrink-0">
                            {it.done ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <Circle className="w-4 h-4 zk-muted" />}
                          </button>
                          <div className="min-w-0">
                            <div className={`font-medium break-words ${it.done ? 'line-through opacity-55' : ''}`}>{it.title}</div>
                            <div className="text-[10px] zk-muted tabular-nums">
                              {it.time ? `${it.time} · ` : ''}{it.durationMin || 45}m{bk ? ` · ${bk.title}` : ''}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button type="button" onClick={() => moveByDays(it.id, 1)} title="Move to next day" className="px-1 py-0.5 rounded zk-hover text-[10px] zk-muted tabular-nums">
                            +1d
                          </button>
                          <button type="button" onClick={() => removeItem(it.id)} className="p-1 rounded zk-hover text-red-600/80">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
