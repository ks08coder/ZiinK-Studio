import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileText,
  GraduationCap,
  Headphones,
  Link2,
  Loader2,
  Network,
  PanelRightClose,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import type {
  AudioOverview,
  CitationJumpTarget,
  CitationRef,
  FlashcardSet,
  GeneratedArtifact,
  GeneratorKind,
  MindMap,
  Quiz,
  Source,
} from '../types/domain';
import { applySm2Review, isCardDue, previewSm2Interval, type Sm2Rating } from '../services/zinkCore';
import {
  callGenerateArtifact,
  callGenerateAudioOverview,
  callGenerateFlashcards,
  callGenerateMindMap,
  callGenerateQuiz,
  callGradeAnswer,
  callTranscribeMedia,
  fetchUrlSource,
} from '../services/aiClient';
import {
  getBrowserLlmStatus,
  loadBrowserLlm,
  subscribeBrowserLlmStatus,
  type BrowserLlmStatus,
} from '../services/browserLlm';
import {
  chunkTextBySize,
  parseDocxFile,
  parsePptxFile,
} from '../services/documentParser';
import { triggerFileDownload, uid } from '../services/storage';
import { MarkdownView } from './MarkdownView';
import { MindMapView } from './MindMapView';

export type StudioTab = 'sources' | 'generate' | 'learn' | 'mindmap' | 'audio';

interface StudioPanelProps {
  activeTab: StudioTab;
  onChangeTab: (tab: StudioTab) => void;
  bookId: string;
  noteId?: string;
  ownerId: string;
  noteContext: string;
  sources: Source[];
  artifacts: GeneratedArtifact[];
  flashcardSets: FlashcardSet[];
  quizzes: Quiz[];
  mindMaps: MindMap[];
  audioOverviews: AudioOverview[];
  onAddSource: (src: Source) => void;
  onUpdateSource: (id: string, patch: Partial<Source>) => void;
  onDeleteSource: (id: string) => void;
  onOpenPdfSourceImport: (file: File) => void;
  onSaveArtifact: (a: GeneratedArtifact) => void;
  onDeleteArtifact: (id: string) => void;
  onInsertMarkdownToNote: (title: string, markdown: string, citations: CitationRef[]) => void;
  onSaveFlashcardSet: (fs: FlashcardSet) => void;
  onUpdateFlashcardSet: (fs: FlashcardSet) => void;
  onSaveQuiz: (q: Quiz) => void;
  onUpdateQuiz: (q: Quiz) => void;
  onSaveMindMap: (m: MindMap) => void;
  onSaveAudioOverview: (a: AudioOverview) => void;
  citationJumpTarget?: CitationJumpTarget | null;
  onClearCitationJump?: () => void;
  onOpenExamSimulator?: () => void;
  onClose: () => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}

const GENERATORS: Array<{ kind: GeneratorKind; label: string }> = [
  { kind: 'study_guide', label: 'Study Guide' },
  { kind: 'summary', label: 'Detailed Summary' },
  { kind: 'briefing', label: 'Briefing Doc' },
  { kind: 'research_report', label: 'Research Report' },
  { kind: 'faq', label: 'FAQ' },
  { kind: 'timeline', label: 'Timeline' },
  { kind: 'key_takeaways', label: 'Key Takeaways' },
  { kind: 'structured_notes', label: 'Structured Notes' },
  { kind: 'comparison_table', label: 'Comparison Table' },
  { kind: 'glossary', label: 'Glossary' },
  { kind: 'blog_post', label: 'Blog Post' },
  { kind: 'slide_deck', label: 'Slide Deck Outline' },
  { kind: 'infographic_spec', label: 'Infographic Spec' },
  { kind: 'video_script', label: 'Video Overview Script' },
  { kind: 'custom_report', label: 'Custom Report' },
];

export const StudioPanel: React.FC<StudioPanelProps> = ({
  activeTab,
  onChangeTab,
  bookId,
  noteId,
  ownerId,
  noteContext,
  sources,
  artifacts,
  flashcardSets,
  quizzes,
  mindMaps,
  audioOverviews,
  onAddSource,
  onUpdateSource,
  onDeleteSource,
  onOpenPdfSourceImport,
  onSaveArtifact,
  onDeleteArtifact,
  onInsertMarkdownToNote,
  onSaveFlashcardSet,
  onUpdateFlashcardSet,
  onSaveQuiz,
  onUpdateQuiz,
  onSaveMindMap,
  onSaveAudioOverview,
  citationJumpTarget,
  onClearCitationJump,
  onOpenExamSimulator,
  onClose,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const jumpChunkRef = useRef<HTMLDivElement>(null);

  // Source UI state
  const [urlInput, setUrlInput] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [sourceBusy, setSourceBusy] = useState(false);
  const [previewSource, setPreviewSource] = useState<Source | null>(null);
  const [highlightLocation, setHighlightLocation] = useState<string | null>(null);
  const [highlightExcerpt, setHighlightExcerpt] = useState<string | null>(null);
  const [passageQuery, setPassageQuery] = useState('');

  // Auto-open & highlight exact chunk when jumping from a citation [1] badge
  useEffect(() => {
    if (!citationJumpTarget) return;
    const target =
      sources.find((s) => s.id === citationJumpTarget.sourceId) ||
      sources.find((s) => s.title.toLowerCase() === citationJumpTarget.sourceTitle.toLowerCase());
    if (target) {
      setPreviewSource(target);
      setHighlightLocation(citationJumpTarget.location || null);
      setHighlightExcerpt(citationJumpTarget.excerpt || null);
      window.setTimeout(() => {
        jumpChunkRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
    }
    onClearCitationJump?.();
  }, [citationJumpTarget, sources, onClearCitationJump]);

  // Generator state
  const [customFocus, setCustomFocus] = useState('');
  const [genBusyKind, setGenBusyKind] = useState<GeneratorKind | null>(null);
  const [activeArtifactId, setActiveArtifactId] = useState<string | null>(artifacts[0]?.id || null);

  // Learn state (Flashcards / Quiz)
  const [learnMode, setLearnMode] = useState<'flashcards' | 'quiz'>('flashcards');
  const [learnDifficulty, setLearnDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [learnBusy, setLearnBusy] = useState(false);
  const [cardIdx, setCardIdx] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [dueOnly, setDueOnly] = useState(false);
  const [activeFlashId, setActiveFlashId] = useState<string | null>(flashcardSets[0]?.id || null);
  const [activeQuizId, setActiveQuizId] = useState<string | null>(quizzes[0]?.id || null);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [quizGrades, setQuizGrades] = useState<Record<string, { ok: boolean; feedback: string }>>({});
  const [gradingBusy, setGradingBusy] = useState(false);

  // Mind Map state
  const [mmFocus, setMmFocus] = useState('');
  const [mmBusy, setMmBusy] = useState(false);
  const [activeMmId, setActiveMmId] = useState<string | null>(mindMaps[0]?.id || null);

  // Audio Overview state
  const [audioLength, setAudioLength] = useState<'short' | 'medium' | 'deep'>('short');
  const [audioStyle, setAudioStyle] = useState<'deep_dive' | 'brief' | 'critique' | 'debate'>('deep_dive');
  const [interruptPrompt, setInterruptPrompt] = useState('');
  const [interruptAnswer, setInterruptAnswer] = useState<string | null>(null);
  const [audioSpeed, setAudioSpeed] = useState<number>(1);
  const [audioBusy, setAudioBusy] = useState(false);
  const [activeAudioId, setActiveAudioId] = useState<string | null>(audioOverviews[0]?.id || null);
  const [isPlaying, setIsPlaying] = useState(false);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const speechPausedRef = useRef(false);
  const [webLlmStatus, setWebLlmStatus] = useState<BrowserLlmStatus>(() => getBrowserLlmStatus());

  useEffect(() => {
    return subscribeBrowserLlmStatus(setWebLlmStatus);
  }, []);

  const selectedSources = sources.filter((s) => s.selected && s.status !== 'error');
  const totalChunks = sources.reduce((sum, s) => sum + s.chunks.length, 0);
  const totalSourceWords = sources.reduce(
    (sum, s) => sum + s.chunks.reduce((cs, c) => cs + (c.text ? c.text.trim().split(/\s+/).length : 0), 0),
    0
  );
  const passageHits = React.useMemo(() => {
    const q = passageQuery.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
    const pool = selectedSources.length > 0 ? selectedSources : sources;
    const scored: Array<{ source: Source; chunkLabel: string; chunkText: string; score: number }> = [];
    for (const src of pool) {
      for (const ch of src.chunks) {
        const lower = ch.text.toLowerCase();
        let score = 0;
        if (lower.includes(q)) score += 6;
        for (const t of tokens) {
          if (lower.includes(t)) score += 2;
          if (src.title.toLowerCase().includes(t)) score += 1;
        }
        if (score > 0) {
          scored.push({ source: src, chunkLabel: ch.label, chunkText: ch.text, score });
        }
      }
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, 8);
  }, [passageQuery, selectedSources, sources]);
  const activeArtifact = artifacts.find((a) => a.id === activeArtifactId) || artifacts[0] || null;
  const activeFlashSet = flashcardSets.find((f) => f.id === activeFlashId) || flashcardSets[0] || null;
  const activeQuiz = quizzes.find((q) => q.id === activeQuizId) || quizzes[0] || null;
  const activeMindMap = mindMaps.find((m) => m.id === activeMmId) || mindMaps[0] || null;
  const activeAudio = audioOverviews.find((a) => a.id === activeAudioId) || audioOverviews[0] || null;

  useEffect(() => {
    setActiveArtifactId(artifacts[0]?.id || null);
    setActiveFlashId(flashcardSets[0]?.id || null);
    setActiveQuizId(quizzes[0]?.id || null);
    setActiveMmId(mindMaps[0]?.id || null);
    setActiveAudioId(audioOverviews[0]?.id || null);
    setCardIdx(0);
    setCardFlipped(false);
    setQuizAnswers({});
    setQuizGrades({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId]);

  useEffect(() => {
    return () => {
      audioElRef.current?.pause();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // File Ingestion Handler
  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const lower = file.name.toLowerCase();

    if (lower.endsWith('.pdf')) {
      onOpenPdfSourceImport(file);
      return;
    }

    setSourceBusy(true);
    try {
      const now = new Date().toISOString();
      if (lower.endsWith('.txt') || lower.endsWith('.md')) {
        const text = await file.text();
        if (!text.trim()) throw new Error('File is empty.');
        const { chunks, rawText } = chunkTextBySize(text, 'Section');
        onAddSource({
          id: uid('src'),
          ownerId,
          bookId,
          title: file.name,
          kind: lower.endsWith('.md') ? 'md' : 'txt',
          origin: file.name,
          status: 'ready',
          selected: true,
          chunks,
          rawText,
          createdAt: now,
          updatedAt: now,
        });
        onNotify(`Added ${file.name}.`);
      } else if (lower.endsWith('.docx')) {
        const { chunks, rawText } = await parseDocxFile(file);
        onAddSource({
          id: uid('src'),
          ownerId,
          bookId,
          title: file.name,
          kind: 'docx',
          origin: file.name,
          status: 'ready',
          selected: true,
          chunks,
          rawText,
          createdAt: now,
          updatedAt: now,
        });
        onNotify(`Extracted ${chunks.length} section(s) from ${file.name}.`);
      } else if (lower.endsWith('.pptx')) {
        const { chunks, rawText } = await parsePptxFile(file);
        onAddSource({
          id: uid('src'),
          ownerId,
          bookId,
          title: file.name,
          kind: 'pptx',
          origin: file.name,
          status: 'ready',
          selected: true,
          chunks,
          rawText,
          pageCount: chunks.length,
          createdAt: now,
          updatedAt: now,
        });
        onNotify(`Extracted ${chunks.length} slide(s) from ${file.name}.`);
      } else if (file.type.startsWith('audio/') || file.type.startsWith('video/')) {
        if (file.size > 15 * 1024 * 1024) {
          throw new Error('Media file exceeds the 15 MB inline transcription limit.');
        }
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
        const base64Data = btoa(binary);
        const { transcript } = await callTranscribeMedia({
          base64Data,
          mimeType: file.type || 'audio/mp3',
          fileName: file.name,
        });
        const { chunks, rawText } = chunkTextBySize(transcript, 'Transcript');
        onAddSource({
          id: uid('src'),
          ownerId,
          bookId,
          title: file.name,
          kind: file.type.startsWith('video/') ? 'video' : 'audio',
          origin: file.name,
          status: 'ready',
          selected: true,
          chunks,
          rawText,
          createdAt: now,
          updatedAt: now,
        });
        onNotify(`Transcribed ${file.name}.`);
      } else {
        throw new Error('Unsupported file format. Upload PDF, TXT, MD, DOCX, PPTX, Audio, or Video.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to import source.';
      onNotify(msg, 'error');
    } finally {
      setSourceBusy(false);
    }
  };

  const handleAddUrl = async (existingId?: string, explicitUrl?: string) => {
    const target = (explicitUrl || urlInput).trim();
    if (!target) return;
    setSourceBusy(true);
    try {
      const res = await fetchUrlSource(target);
      const now = new Date().toISOString();
      if (existingId) {
        onUpdateSource(existingId, {
          title: res.title,
          status: res.status,
          errorMessage: res.errorMessage,
          rawText: res.text,
          chunks: res.chunks,
          updatedAt: now,
        });
        onNotify('Source refreshed.');
      } else {
        onAddSource({
          id: uid('src'),
          ownerId,
          bookId,
          title: res.title,
          kind: res.kind,
          origin: target,
          status: res.status,
          errorMessage: res.errorMessage,
          selected: res.status !== 'warning' || res.text.length > 0,
          chunks: res.chunks,
          rawText: res.text,
          createdAt: now,
          updatedAt: now,
        });
        setUrlInput('');
        onNotify(res.status === 'warning' ? 'Metadata added with transcript notice.' : 'URL source added.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not fetch URL.', 'error');
    } finally {
      setSourceBusy(false);
    }
  };

  const handleAddPasted = () => {
    if (!pasteText.trim()) return;
    const now = new Date().toISOString();
    const { chunks, rawText } = chunkTextBySize(pasteText.trim(), 'Section');
    onAddSource({
      id: uid('src'),
      ownerId,
      bookId,
      title: pasteTitle.trim() || 'Pasted Notes',
      kind: 'paste',
      origin: 'Pasted text',
      status: 'ready',
      selected: true,
      chunks,
      rawText,
      createdAt: now,
      updatedAt: now,
    });
    setPasteTitle('');
    setPasteText('');
    setShowPasteBox(false);
    onNotify('Pasted source added.');
  };

  const handleGenerate = async (kind: GeneratorKind) => {
    if (selectedSources.length === 0 && !noteContext.trim()) {
      onNotify('Select at least one source or add text to your note first.', 'error');
      return;
    }
    setGenBusyKind(kind);
    try {
      const res = await callGenerateArtifact({
        kind,
        noteContext,
        sources,
        customFocus: customFocus.trim() || undefined,
      });
      const artifact: GeneratedArtifact = {
        id: uid('art'),
        ownerId,
        bookId,
        noteId,
        kind,
        title: res.title,
        contentMarkdown: res.contentMarkdown,
        citations: res.citations || [],
        notFoundNotes: res.notFoundNotes,
        sourceIds: selectedSources.map((s) => s.id),
        createdAt: new Date().toISOString(),
      };
      onSaveArtifact(artifact);
      setActiveArtifactId(artifact.id);
      onNotify(`${GENERATORS.find((g) => g.kind === kind)?.label || 'Artifact'} generated.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Generation failed.', 'error');
    } finally {
      setGenBusyKind(null);
    }
  };

  const handleGenerateFlashcards = async () => {
    setLearnBusy(true);
    try {
      const res = await callGenerateFlashcards({
        count: 8,
        difficulty: learnDifficulty,
        noteContext,
        sources,
      });
      const now = new Date().toISOString();
      const set: FlashcardSet = {
        id: uid('fcs'),
        ownerId,
        bookId,
        noteId,
        title: res.title || 'Flashcards',
        cards: (res.cards || []).map((c) => ({ ...c, id: uid('fc'), mastery: 'new' })),
        sourceIds: selectedSources.map((s) => s.id),
        createdAt: now,
        updatedAt: now,
      };
      onSaveFlashcardSet(set);
      setActiveFlashId(set.id);
      setCardIdx(0);
      setCardFlipped(false);
      onNotify(`Created ${set.cards.length} flashcards.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Flashcard generation failed.', 'error');
    } finally {
      setLearnBusy(false);
    }
  };

  const handleGenerateQuiz = async () => {
    setLearnBusy(true);
    try {
      const res = await callGenerateQuiz({
        count: 6,
        difficulty: learnDifficulty,
        noteContext,
        sources,
      });
      const quiz: Quiz = {
        id: uid('quiz'),
        ownerId,
        bookId,
        noteId,
        title: res.title || 'Practice Quiz',
        difficulty: learnDifficulty,
        questions: (res.questions || []).map((q) => ({ ...q, id: uid('qq') })),
        attempts: [],
        sourceIds: selectedSources.map((s) => s.id),
        createdAt: new Date().toISOString(),
      };
      onSaveQuiz(quiz);
      setActiveQuizId(quiz.id);
      setQuizAnswers({});
      setQuizGrades({});
      onNotify(`Created ${quiz.questions.length}-question quiz.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Quiz generation failed.', 'error');
    } finally {
      setLearnBusy(false);
    }
  };

  const handleGradeQuiz = async () => {
    if (!activeQuiz) return;
    setGradingBusy(true);
    try {
      const grades: Record<string, { ok: boolean; feedback: string }> = {};
      let score = 0;
      for (const q of activeQuiz.questions) {
        const ua = (quizAnswers[q.id] || '').trim();
        if (q.type === 'mcq') {
          const ok = ua.toLowerCase() === q.correctAnswer.trim().toLowerCase();
          if (ok) score += 1;
          grades[q.id] = { ok, feedback: q.explanation };
        } else if (!ua) {
          grades[q.id] = { ok: false, feedback: `Expected: ${q.correctAnswer}. ${q.explanation}` };
        } else {
          const g = await callGradeAnswer({
            question: q.question,
            expectedAnswer: q.correctAnswer,
            userAnswer: ua,
          });
          if (g.isCorrect) score += 1;
          grades[q.id] = { ok: g.isCorrect, feedback: `${g.feedback} ${q.explanation}` };
        }
      }
      setQuizGrades(grades);
      onUpdateQuiz({
        ...activeQuiz,
        attempts: [
          {
            id: uid('att'),
            completedAt: new Date().toISOString(),
            score,
            total: activeQuiz.questions.length,
            answers: { ...quizAnswers },
          },
          ...activeQuiz.attempts,
        ],
      });
      onNotify(`Quiz graded: ${score}/${activeQuiz.questions.length}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Grading failed.', 'error');
    } finally {
      setGradingBusy(false);
    }
  };

  const handleGenerateMindMap = async () => {
    setMmBusy(true);
    try {
      const res = await callGenerateMindMap({
        focusTopic: mmFocus.trim() || undefined,
        noteContext,
        sources,
      });
      const map: MindMap = {
        id: uid('mm'),
        ownerId,
        bookId,
        noteId,
        title: res.title || 'Concept Mind Map',
        root: res.root,
        sourceIds: selectedSources.map((s) => s.id),
        createdAt: new Date().toISOString(),
      };
      onSaveMindMap(map);
      setActiveMmId(map.id);
      onNotify('Interactive mind map generated.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Mind map generation failed.', 'error');
    } finally {
      setMmBusy(false);
    }
  };

  const handleGenerateAudio = async () => {
    setAudioBusy(true);
    stopAudioPlayback();
    try {
      const res = await callGenerateAudioOverview({
        length: audioLength,
        audioStyle,
        synthesizeAudio: true,
        noteContext,
        sources,
      });
      const item: AudioOverview = {
        id: uid('aud'),
        ownerId,
        bookId,
        noteId,
        title: res.title,
        length: audioLength,
        turns: res.turns,
        scriptMarkdown: res.scriptMarkdown,
        wavBase64: res.wavBase64,
        audioEngine: res.audioEngine,
        audioNotice: res.audioNotice,
        sourceIds: selectedSources.map((s) => s.id),
        createdAt: new Date().toISOString(),
      };
      onSaveAudioOverview(item);
      setActiveAudioId(item.id);
      onNotify(res.audioEngine === 'gemini-tts' ? 'Audio overview ready (WAV).' : 'Audio script ready (browser speech).');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Audio overview failed.', 'error');
    } finally {
      setAudioBusy(false);
    }
  };

  const stopAudioPlayback = () => {
    audioElRef.current?.pause();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
    speechPausedRef.current = false;
  };

  const playOrPauseAudio = (ao: AudioOverview) => {
    if (ao.wavBase64) {
      if (isPlaying && audioElRef.current) {
        audioElRef.current.pause();
        setIsPlaying(false);
        return;
      }
      if (!audioElRef.current || audioElRef.current.dataset.id !== ao.id) {
        const el = new Audio(`data:audio/wav;base64,${ao.wavBase64}`);
        el.dataset.id = ao.id;
        el.onended = () => setIsPlaying(false);
        audioElRef.current = el;
      }
      audioElRef.current.playbackRate = audioSpeed;
      audioElRef.current.play().then(() => setIsPlaying(true)).catch(() => onNotify('Playback blocked by browser.', 'error'));
      return;
    }

    // Browser SpeechSynthesis fallback
    if (!('speechSynthesis' in window)) {
      onNotify('Speech synthesis is not supported in this browser.', 'error');
      return;
    }
    if (isPlaying) {
      window.speechSynthesis.pause();
      speechPausedRef.current = true;
      setIsPlaying(false);
      return;
    }
    if (speechPausedRef.current) {
      window.speechSynthesis.resume();
      speechPausedRef.current = false;
      setIsPlaying(true);
      return;
    }
    window.speechSynthesis.cancel();
    const voices = window.speechSynthesis.getVoices();
    ao.turns.forEach((turn, idx) => {
      const u = new SpeechSynthesisUtterance(turn.text);
      u.rate = audioSpeed;
      u.pitch = turn.speaker === 'Alex' ? 1.04 : 0.92;
      if (voices.length > 1) {
        u.voice = turn.speaker === 'Alex' ? voices[0] : voices[Math.min(1, voices.length - 1)];
      }
      if (idx === ao.turns.length - 1) {
        u.onend = () => setIsPlaying(false);
      }
      window.speechSynthesis.speak(u);
    });
    setIsPlaying(true);
  };

  const tabs: Array<{ id: StudioTab; label: string; icon: React.ReactNode }> = [
    { id: 'sources', label: 'Sources', icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'generate', label: 'Studio', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'learn', label: 'Learn', icon: <GraduationCap className="w-3.5 h-3.5" /> },
    { id: 'mindmap', label: 'Map', icon: <Network className="w-3.5 h-3.5" /> },
    { id: 'audio', label: 'Audio', icon: <Headphones className="w-3.5 h-3.5" /> },
  ];

  return (
    <aside className="flex flex-col h-full w-full sm:w-[390px] xl:w-[420px] zk-sidebar border-l zk-border shrink-0">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.txt,.md,.docx,.pptx,audio/*,video/*"
        className="hidden"
        onChange={handleFileSelected}
      />

      {/* Tab Header */}
      <div className="flex items-center justify-between gap-1 px-2 sm:px-2.5 py-2 border-b zk-border">
        <div className="flex items-center gap-0.5 min-w-0 flex-1 overflow-x-auto thin-scroll">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTab(t.id)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === t.id
                  ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                  : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Collapse Studio panel"
          title="Collapse Studio panel (Cmd/Ctrl+Shift+\)"
          className="p-1.5 rounded-lg border border-transparent hover:border-neutral-300/80 dark:hover:border-neutral-700 text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors shrink-0"
        >
          <PanelRightClose className="w-4 h-4" />
        </button>
      </div>

      {/* Panel Body */}
      <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-4">
        {/* ==================== SOURCES TAB ==================== */}
        {activeTab === 'sources' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={sourceBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {sourceBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>Upload File</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPasteBox((v) => !v)}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap"
                >
                  Paste text
                </button>
              </div>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Supports PDF (with page-range selector), TXT, MD, DOCX, PPTX, Audio & Video transcription.
              </p>

              {/* URL Input */}
              <div className="flex gap-1.5">
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddUrl()}
                  placeholder="https:// article or YouTube URL..."
                  className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
                />
                <button
                  type="button"
                  disabled={sourceBusy || !urlInput.trim()}
                  onClick={() => handleAddUrl()}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40"
                >
                  <Link2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {showPasteBox && (
                <div className="p-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 space-y-2">
                  <input
                    type="text"
                    value={pasteTitle}
                    onChange={(e) => setPasteTitle(e.target.value)}
                    placeholder="Source title"
                    className="w-full px-2.5 py-1.5 text-xs rounded zk-paper border border-neutral-200 dark:border-neutral-700"
                  />
                  <textarea
                    rows={4}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder="Paste transcript, article text, or notes..."
                    className="w-full px-2.5 py-1.5 text-xs rounded zk-paper border border-neutral-200 dark:border-neutral-700 resize-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setShowPasteBox(false)} className="text-xs text-neutral-500">
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleAddPasted}
                      className="px-3 py-1 text-xs font-medium rounded bg-blue-600 text-white"
                    >
                      Save source
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Instant NotebookLM-Style Passage Search */}
            {sources.length > 0 && (
              <div className="p-2.5 rounded-xl border zk-border zk-card space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 zk-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={passageQuery}
                    onChange={(e) => setPassageQuery(e.target.value)}
                    placeholder="Search exact passages across sources..."
                    className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg zk-paper border zk-border focus:outline-none"
                  />
                  {passageQuery && (
                    <button
                      type="button"
                      onClick={() => setPassageQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 zk-muted hover:opacity-100"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {passageQuery.trim() && (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto thin-scroll">
                    {passageHits.length === 0 ? (
                      <p className="text-[11px] zk-muted px-1">No matching passages found.</p>
                    ) : (
                      passageHits.map((hit, idx) => (
                        <div key={`${hit.source.id}-${idx}`} className="p-2 rounded-lg zk-paper border zk-border-soft space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[10.5px]">
                            <span className="font-semibold zk-accent-text truncate">
                              {hit.source.title} · {hit.chunkLabel}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                onInsertMarkdownToNote(
                                  `Quote: ${hit.source.title}`,
                                  `> ${hit.chunkText.slice(0, 420).trim()}${hit.chunkText.length > 420 ? '…' : ''}`,
                                  [{ sourceId: hit.source.id, sourceTitle: hit.source.title, location: hit.chunkLabel, excerpt: hit.chunkText.slice(0, 180) }]
                                );
                              }}
                              className="shrink-0 px-1.5 py-0.5 rounded zk-accent-soft zk-accent-text font-medium hover:opacity-85"
                            >
                              + Cite
                            </button>
                          </div>
                          <p className="text-[11px] zk-muted line-clamp-3 leading-relaxed">{hit.chunkText}</p>
                        </div>
                      ))
                    )}
                  </div>
                )}
                <div className="flex items-center justify-between text-[10.5px] zk-muted tabular-nums pt-0.5">
                  <span>{totalChunks} indexed chunks</span>
                  <span>~{totalSourceWords.toLocaleString()} words</span>
                </div>
              </div>
            )}

            {/* Selection Header */}
            <div className="flex items-center justify-between text-xs pt-2 border-t zk-border-soft">
              <span className="font-medium zk-muted tabular-nums">
                {selectedSources.length} of {sources.length} selected ({sources.length > 0 ? Math.round((selectedSources.length / sources.length) * 100) : 0}%)
              </span>
              {sources.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const allSelected = sources.every((s) => s.selected);
                    sources.forEach((s) => onUpdateSource(s.id, { selected: !allSelected }));
                  }}
                  className="zk-accent-text hover:underline text-[11px]"
                >
                  {sources.every((s) => s.selected) ? 'Deselect all' : 'Select all'}
                </button>
              )}
            </div>

            {/* Source List */}
            {sources.length === 0 ? (
              <div className="py-10 text-center space-y-1">
                <FileText className="w-6 h-6 mx-auto text-neutral-300 dark:text-neutral-600" />
                <p className="text-xs text-neutral-500">No sources attached to this Book yet.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {sources.map((src) => (
                  <div
                    key={src.id}
                    className={`p-3 rounded-lg border transition-colors ${
                      src.selected
                        ? 'border-blue-200 dark:border-blue-900/70 bg-blue-50/25 dark:bg-blue-950/20'
                        : 'zk-border'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={src.selected}
                        onChange={(e) => onUpdateSource(src.id, { selected: e.target.checked })}
                        className="mt-1 rounded border-neutral-300 text-blue-600 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
                          {src.title}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
                          {src.kind.toUpperCase()} · {src.chunks.length} chunk{src.chunks.length === 1 ? '' : 's'}
                          {src.selectedPagesLabel ? ` · p. ${src.selectedPagesLabel}` : ''}
                        </div>
                        {src.errorMessage && (
                          <div className="mt-1.5 flex items-start gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{src.errorMessage}</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-1 mt-2 pt-2 border-t border-neutral-100 dark:border-neutral-800/70">
                      <button
                        type="button"
                        onClick={() => setPreviewSource(src)}
                        className="flex items-center gap-1 px-2 py-1 text-[11px] rounded text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Preview</span>
                      </button>
                      {(src.kind === 'url' || src.kind === 'youtube') && src.origin && (
                        <button
                          type="button"
                          onClick={() => handleAddUrl(src.id, src.origin)}
                          className="flex items-center gap-1 px-2 py-1 text-[11px] rounded text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Sync</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteSource(src.id)}
                        className="flex items-center gap-1 px-2 py-1 text-[11px] rounded text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== GENERATE TAB (10 MODES) ==================== */}
        {activeTab === 'generate' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="block text-[11px] font-medium text-neutral-500">
                Optional focus (grounded in {selectedSources.length} source{selectedSources.length === 1 ? '' : 's'} + current note)
              </label>
              <input
                type="text"
                value={customFocus}
                onChange={(e) => setCustomFocus(e.target.value)}
                placeholder="e.g., Focus on methodology and limitations"
                className="w-full px-3 py-1.5 text-xs rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700"
              />
              <div className="grid grid-cols-2 gap-1.5">
                {GENERATORS.map((g) => (
                  <button
                    key={g.kind}
                    type="button"
                    disabled={genBusyKind !== null}
                    onClick={() => handleGenerate(g.kind)}
                    className="flex items-center justify-between px-2.5 py-2 rounded-lg border zk-border text-left text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 disabled:opacity-50"
                  >
                    <span className="truncate">{g.label}</span>
                    {genBusyKind === g.kind && <Loader2 className="w-3 h-3 animate-spin text-blue-600 shrink-0" />}
                  </button>
                ))}
              </div>
            </div>

            {artifacts.length > 0 && (
              <div className="space-y-3 pt-3 border-t zk-border">
                <select
                  value={activeArtifact?.id || ''}
                  onChange={(e) => setActiveArtifactId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700"
                >
                  {artifacts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} ({a.kind.replace(/_/g, ' ')})
                    </option>
                  ))}
                </select>

                {activeArtifact && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onInsertMarkdownToNote(
                            activeArtifact.title,
                            activeArtifact.contentMarkdown,
                            activeArtifact.citations
                          )
                        }
                        className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700"
                      >
                        Insert into Note
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(activeArtifact.contentMarkdown);
                          onNotify('Copied Markdown.');
                        }}
                        className="flex items-center gap-1 px-2 py-1 text-[11px] rounded-md border border-neutral-200 dark:border-neutral-700"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          triggerFileDownload(
                            activeArtifact.contentMarkdown,
                            `${activeArtifact.title.replace(/[^a-z0-9-_]+/gi, '_')}.md`,
                            'text/markdown'
                          )
                        }
                        className="flex items-center gap-1 px-2 py-1 text-[11px] rounded-md border border-neutral-200 dark:border-neutral-700"
                      >
                        <Download className="w-3 h-3" />
                        <span>MD</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteArtifact(activeArtifact.id)}
                        className="ml-auto p-1 text-neutral-400 hover:text-red-500"
                        title="Delete artifact"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="p-3.5 rounded-lg border zk-border bg-neutral-50/50 dark:bg-[#0E1117]/60">
                      <MarkdownView
                        content={activeArtifact.contentMarkdown}
                        citations={activeArtifact.citations}
                        onCitationClick={(cit) =>
                          onNotify(`${cit.sourceTitle} · ${cit.location}: ${cit.excerpt.slice(0, 90)}`)
                        }
                      />
                      {activeArtifact.citations.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t zk-border space-y-1">
                          <div className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
                            References
                          </div>
                          {activeArtifact.citations.map((c, idx) => (
                            <div key={idx} className="text-[11px] text-neutral-500 dark:text-neutral-400">
                              <span className="font-mono text-blue-600 dark:text-blue-400">[{idx + 1}]</span>{' '}
                              {c.sourceTitle} · {c.location}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== LEARN TAB (FLASHCARDS + QUIZ) ==================== */}
        {activeTab === 'learn' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-xs font-medium">
              <button
                type="button"
                onClick={() => setLearnMode('flashcards')}
                className={`py-1.5 rounded-md ${
                  learnMode === 'flashcards'
                    ? 'zk-paper text-neutral-900 dark:text-neutral-100 shadow-xs'
                    : 'text-neutral-500'
                }`}
              >
                Flashcards
              </button>
              <button
                type="button"
                onClick={() => setLearnMode('quiz')}
                className={`py-1.5 rounded-md ${
                  learnMode === 'quiz'
                    ? 'zk-paper text-neutral-900 dark:text-neutral-100 shadow-xs'
                    : 'text-neutral-500'
                }`}
              >
                Interactive Quiz
              </button>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={learnDifficulty}
                onChange={(e) => setLearnDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
                className="px-2.5 py-1.5 text-xs rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
              <button
                type="button"
                disabled={learnBusy}
                onClick={learnMode === 'flashcards' ? handleGenerateFlashcards : handleGenerateQuiz}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg zk-accent-btn disabled:opacity-50"
              >
                {learnBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Generate {learnMode === 'flashcards' ? 'Flashcards' : 'Quiz'}</span>
              </button>
              {onOpenExamSimulator && (
                <button
                  type="button"
                  onClick={onOpenExamSimulator}
                  title="Launch Timed Exam Simulator"
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border zk-border zk-card zk-hover shrink-0"
                >
                  <Trophy className="w-3.5 h-3.5 text-amber-600" />
                  <span>Exam</span>
                </button>
              )}
            </div>

            {learnMode === 'flashcards' && activeFlashSet && activeFlashSet.cards.length > 0 && (() => {
              const dueCount = activeFlashSet.cards.filter(isCardDue).length;
              const visibleCards = dueOnly
                ? activeFlashSet.cards.filter(isCardDue)
                : activeFlashSet.cards;
              const safeIdx = visibleCards.length > 0 ? Math.min(cardIdx, visibleCards.length - 1) : 0;
              const card = visibleCards[safeIdx];
              const masteredCount = activeFlashSet.cards.filter((c) => c.mastery === 'mastered').length;
              const avgEase = (
                activeFlashSet.cards.reduce((s, c) => s + (c.easeFactor ?? 2.5), 0) /
                Math.max(1, activeFlashSet.cards.length)
              ).toFixed(2);
              return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-[11px] zk-muted tabular-nums flex-wrap">
                    <span>
                      {visibleCards.length > 0 ? `Card ${safeIdx + 1}/${visibleCards.length}` : 'Queue clear!'} ·{' '}
                      <strong className="text-amber-700 dark:text-amber-400">{dueCount} due</strong> · {masteredCount} mastered
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDueOnly((d) => !d);
                          setCardIdx(0);
                          setCardFlipped(false);
                        }}
                        className={`px-2 py-0.5 rounded border text-[10.5px] ${
                          dueOnly ? 'zk-accent-soft zk-accent-text border-[var(--zk-accent)]' : 'zk-border zk-hover'
                        }`}
                      >
                        Due Today
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const shuffled = [...activeFlashSet.cards].sort(() => Math.random() - 0.5);
                          onUpdateFlashcardSet({ ...activeFlashSet, cards: shuffled });
                          setCardIdx(0);
                          setCardFlipped(false);
                          onNotify('Deck shuffled.');
                        }}
                        title="Shuffle deck"
                        className="p-1 rounded border zk-border zk-hover"
                      >
                        <Shuffle className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const tsv = activeFlashSet.cards
                            .map((c) => `${c.front.replace(/\t|\n/g, ' ')}\t${c.back.replace(/\t|\n/g, ' ')}`)
                            .join('\n');
                          triggerFileDownload(tsv, `${activeFlashSet.title.replace(/[^a-z0-9-_]+/gi, '_')}_anki.tsv`, 'text/tab-separated-values');
                        }}
                        title="Export for Anki (TSV)"
                        className="px-2 py-0.5 rounded border zk-border zk-hover text-[10.5px]"
                      >
                        Anki
                      </button>
                    </div>
                  </div>
                  <div className="text-[10px] font-mono zk-muted flex items-center justify-between px-0.5">
                    <span>SM-2 Spaced Repetition Scheduler</span>
                    <span>Avg ease: {avgEase}</span>
                  </div>
                  {!card ? (
                    <div className="p-6 rounded-xl border zk-border zk-card text-center text-xs zk-muted">
                      All scheduled cards for today are done! Toggle &ldquo;Due Today&rdquo; off to practice ahead.
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setCardFlipped((f) => !f)}
                        className="w-full min-h-[168px] p-5 rounded-xl border zk-border zk-card text-left flex flex-col justify-between transition-colors hover:border-[var(--zk-accent)]"
                      >
                        <span className="text-[10px] font-mono uppercase tracking-wider zk-muted">
                          {cardFlipped ? 'Answer' : 'Prompt'} · {card.interval ? `interval ${card.interval}d` : 'new card'} · click to flip
                        </span>
                        <div className="text-sm font-medium leading-relaxed my-3">
                          {cardFlipped ? card.back : card.front}
                        </div>
                        {cardFlipped && card.citation ? (
                          <span className="text-[11px] zk-accent-text">
                            {card.citation.sourceTitle} · {card.citation.location}
                          </span>
                        ) : (
                          <span className="text-[11px] zk-muted capitalize">{card.difficulty}</span>
                        )}
                      </button>
                      <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                        {(
                          [
                            { rating: 1 as Sm2Rating, label: 'Again', cls: 'border-red-300 dark:border-red-900 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30' },
                            { rating: 3 as Sm2Rating, label: 'Hard', cls: 'border-amber-300 dark:border-amber-900 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30' },
                            { rating: 4 as Sm2Rating, label: 'Good', cls: 'border-sky-300 dark:border-sky-900 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/30' },
                            { rating: 5 as Sm2Rating, label: 'Easy', cls: 'border-emerald-300 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30' },
                          ]
                        ).map((opt) => (
                          <button
                            key={opt.rating}
                            type="button"
                            onClick={() => {
                              const updated = applySm2Review(card, opt.rating);
                              const nextCards = activeFlashSet.cards.map((c) => (c.id === card.id ? updated : c));
                              onUpdateFlashcardSet({ ...activeFlashSet, cards: nextCards });
                              setCardFlipped(false);
                              setCardIdx((i) => (visibleCards.length > 0 ? (i + 1) % visibleCards.length : 0));
                            }}
                            className={`py-1.5 px-1 rounded-lg border font-medium flex flex-col items-center leading-tight ${opt.cls}`}
                          >
                            <span>{opt.label}</span>
                            <span className="text-[9.5px] font-mono opacity-75">{previewSm2Interval(card, opt.rating)}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              );
            })()}

            {learnMode === 'quiz' && activeQuiz && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">{activeQuiz.title}</span>
                  {activeQuiz.attempts.length > 0 && (
                    <span className="font-mono tabular-nums text-[11px] text-neutral-500">
                      Best: {Math.max(...activeQuiz.attempts.map((a) => a.score))}/{activeQuiz.questions.length}
                    </span>
                  )}
                </div>

                {activeQuiz.questions.map((q, qi) => {
                  const grade = quizGrades[q.id];
                  return (
                    <div
                      key={q.id}
                      className="p-3 rounded-lg border zk-border space-y-2 text-xs"
                    >
                      <div className="font-medium text-neutral-900 dark:text-neutral-100">
                        {qi + 1}. {q.question}
                      </div>
                      {q.type === 'mcq' && q.options ? (
                        <div className="space-y-1">
                          {q.options.map((opt) => (
                            <label
                              key={opt}
                              className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer"
                            >
                              <input
                                type="radio"
                                name={q.id}
                                checked={quizAnswers[q.id] === opt}
                                onChange={() => setQuizAnswers((p) => ({ ...p, [q.id]: opt }))}
                              />
                              <span className="text-neutral-700 dark:text-neutral-300">{opt}</span>
                            </label>
                          ))}
                        </div>
                      ) : (
                        <textarea
                          rows={2}
                          value={quizAnswers[q.id] || ''}
                          onChange={(e) => setQuizAnswers((p) => ({ ...p, [q.id]: e.target.value }))}
                          placeholder="Write your short answer..."
                          className="w-full px-2.5 py-1.5 rounded bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700"
                        />
                      )}
                      {grade && (
                        <div
                          className={`p-2 rounded text-[11px] flex items-start gap-1.5 ${
                            grade.ok
                              ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                              : 'bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
                          }`}
                        >
                          {grade.ok ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" /> : <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />}
                          <span>{grade.feedback}</span>
                        </div>
                      )}
                    </div>
                  );
                })}

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={gradingBusy}
                    onClick={handleGradeQuiz}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900"
                  >
                    {gradingBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    <span>Grade Quiz</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const md = [
                        `# ${activeQuiz.title}`,
                        '',
                        ...activeQuiz.questions.map((q, i) => {
                          const opts = q.options ? q.options.map((o) => `- ${o}`).join('\n') : '';
                          return `### ${i + 1}. ${q.question}\n${opts}\n\n**Answer:** ${q.correctAnswer}\n${q.explanation ? `_${q.explanation}_` : ''}\n`;
                        }),
                      ].join('\n');
                      triggerFileDownload(md, `${activeQuiz.title.replace(/[^a-z0-9-_]+/gi, '_')}.md`, 'text/markdown');
                    }}
                    className="px-2.5 py-2 text-xs rounded-lg border zk-border zk-hover flex items-center gap-1"
                    title="Export quiz as Markdown"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuizAnswers({});
                      setQuizGrades({});
                    }}
                    className="px-3 py-2 text-xs rounded-lg border zk-border zk-hover"
                    title="Retry"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== MIND MAP TAB ==================== */}
        {activeTab === 'mindmap' && (
          <div className="flex flex-col h-full gap-3">
            <div className="flex gap-1.5">
              <input
                type="text"
                value={mmFocus}
                onChange={(e) => setMmFocus(e.target.value)}
                placeholder="Optional central topic..."
                className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700"
              />
              <button
                type="button"
                disabled={mmBusy}
                onClick={handleGenerateMindMap}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
              >
                {mmBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Generate Map</span>
              </button>
            </div>
            {mindMaps.length > 1 && (
              <select
                value={activeMindMap?.id || ''}
                onChange={(e) => setActiveMmId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700"
              >
                {mindMaps.map((m) => (
                  <option key={m.id} value={m.id}>{m.title}</option>
                ))}
              </select>
            )}
            {activeMindMap ? (
              <MindMapView mindMap={activeMindMap} />
            ) : (
              <div className="py-14 text-center text-xs text-neutral-500">
                Generate an interactive mind map from your selected sources and notes.
              </div>
            )}
          </div>
        )}

        {/* ==================== AUDIO OVERVIEW TAB ==================== */}
        {activeTab === 'audio' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={audioStyle}
                onChange={(e) => setAudioStyle(e.target.value as 'deep_dive' | 'brief' | 'critique' | 'debate')}
                className="px-2 py-1.5 text-xs rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700"
              >
                <option value="deep_dive">Deep Dive</option>
                <option value="brief">Brief</option>
                <option value="critique">Critique</option>
                <option value="debate">Debate</option>
              </select>
              <select
                value={audioLength}
                onChange={(e) => setAudioLength(e.target.value as 'short' | 'medium' | 'deep')}
                className="px-2 py-1.5 text-xs rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700"
              >
                <option value="short">Short (~2 min)</option>
                <option value="medium">Medium (~4 min)</option>
                <option value="deep">Deep Dive (~6 min)</option>
              </select>
              <button
                type="button"
                disabled={audioBusy}
                onClick={handleGenerateAudio}
                className="flex-1 min-w-[130px] flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {audioBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{audioBusy ? 'Synthesizing...' : 'Generate Audio'}</span>
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/5 text-[10.5px]">
              <span className="truncate text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 shrink-0" />
                {webLlmStatus.phase === 'ready'
                  ? 'Free WebGPU LLM active — natural AI scripts enabled'
                  : webLlmStatus.phase === 'loading'
                  ? `Loading free WebGPU AI (${webLlmStatus.progress}%)…`
                  : webLlmStatus.phase === 'unsupported' || webLlmStatus.phase === 'error'
                  ? webLlmStatus.message
                  : 'Want natural AI scripts with no API key?'}
              </span>
              {webLlmStatus.phase !== 'ready' && webLlmStatus.phase !== 'unsupported' && (
                <button
                  type="button"
                  disabled={webLlmStatus.phase === 'loading'}
                  onClick={() => {
                    void loadBrowserLlm().catch((err) => {
                      onNotify(err instanceof Error ? err.message : 'WebGPU model failed to load.', 'error');
                    });
                  }}
                  className="px-2 py-0.5 rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 font-medium shrink-0"
                >
                  {webLlmStatus.phase === 'loading' ? `${webLlmStatus.progress}%` : 'Load AI'}
                </button>
              )}
            </div>

            {/* Interactive Mode: Interrupt & Ask Hosts */}
            {activeAudio && (
              <div className="rounded-xl border zk-border zk-card p-3 space-y-2 text-xs">
                <div className="font-semibold text-[11px]">Interactive Mode — Interrupt Hosts</div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={interruptPrompt}
                    onChange={(e) => setInterruptPrompt(e.target.value)}
                    placeholder="Pause & ask Alex/Sam a question…"
                    className="flex-1 min-w-0 rounded-lg border zk-border zk-paper px-2.5 py-1.5 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const q = interruptPrompt.trim();
                      if (!q) return;
                      stopAudioPlayback();
                      const matchTurn = activeAudio.turns.find((t) =>
                        q.toLowerCase().split(/\s+/).some((w) => w.length > 3 && t.text.toLowerCase().includes(w))
                      );
                      const reply = matchTurn
                        ? `Host (${matchTurn.speaker}): Great interruption! Based on our discussion: "${matchTurn.text}"`
                        : `Hosts: Good question about "${q}". We don't have an exact quote in this episode's transcript yet — ask in ZiinK AI Chat to inspect all active sources.`;
                      setInterruptAnswer(reply);
                      setInterruptPrompt('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg zk-accent-btn font-medium shrink-0"
                  >
                    Ask
                  </button>
                </div>
                {interruptAnswer && (
                  <p className="text-[11px] zk-muted bg-black/[0.03] dark:bg-white/[0.04] rounded-lg p-2">
                    {interruptAnswer}
                  </p>
                )}
              </div>
            )}

            {activeAudio && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl border zk-border bg-neutral-50 dark:bg-[#0E1117] space-y-2.5">
                  <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                    {activeAudio.title}
                  </div>
                  <div className="text-[11px] text-neutral-500">
                    Hosts: Alex & Sam · {activeAudio.audioEngine === 'gemini-tts' ? 'Neural WAV Audio' : 'Browser Speech Synthesis'}
                  </div>
                  {activeAudio.audioNotice && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-400">{activeAudio.audioNotice}</p>
                  )}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => playOrPauseAudio(activeAudio)}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isPlaying ? 'Pause' : 'Play'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={stopAudioPlayback}
                      className="px-2.5 py-1.5 text-xs rounded-lg border zk-border zk-hover"
                    >
                      Stop
                    </button>
                    <select
                      value={audioSpeed}
                      onChange={(e) => {
                        const rate = Number(e.target.value);
                        setAudioSpeed(rate);
                        if (audioElRef.current) audioElRef.current.playbackRate = rate;
                      }}
                      title="Playback speed"
                      className="px-1.5 py-1.5 text-[11px] font-mono rounded-lg border zk-border zk-paper"
                    >
                      {[0.75, 1, 1.25, 1.5].map((sp) => (
                        <option key={sp} value={sp}>{sp}x</option>
                      ))}
                    </select>
                    {activeAudio.wavBase64 && (
                      <button
                        type="button"
                        onClick={() => {
                          const bytes = Uint8Array.from(atob(activeAudio.wavBase64!), (c) => c.charCodeAt(0));
                          triggerFileDownload(
                            new Blob([bytes], { type: 'audio/wav' }),
                            `${activeAudio.title.replace(/[^a-z0-9-_]+/gi, '_')}.wav`,
                            'audio/wav'
                          );
                        }}
                        className="ml-auto flex items-center gap-1 px-2 py-1.5 text-[11px] rounded-lg border border-neutral-200 dark:border-neutral-700"
                      >
                        <Download className="w-3 h-3" />
                        <span>WAV</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        triggerFileDownload(
                          activeAudio.scriptMarkdown,
                          `${activeAudio.title.replace(/[^a-z0-9-_]+/gi, '_')}_script.md`,
                          'text/markdown'
                        )
                      }
                      className={`${activeAudio.wavBase64 ? '' : 'ml-auto'} px-2 py-1.5 text-[11px] rounded-lg border border-neutral-200 dark:border-neutral-700`}
                    >
                      Script
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {activeAudio.turns.map((turn, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-lg border border-neutral-100 dark:border-neutral-800 text-xs"
                    >
                      <span className={`font-semibold ${turn.speaker === 'Alex' ? 'text-blue-700 dark:text-blue-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                        {turn.speaker}:
                      </span>{' '}
                      <span className="text-neutral-700 dark:text-neutral-300 leading-relaxed">{turn.text}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Source Preview Modal with Citation Jump-to-Highlight */}
      {previewSource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => {
            setPreviewSource(null);
            setHighlightLocation(null);
            setHighlightExcerpt(null);
          }}
        >
          <div
            className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-xl zk-paper border zk-border shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b zk-border zk-chrome">
              <div>
                <h4 className="font-display text-sm font-semibold">
                  {previewSource.title}
                </h4>
                <p className="text-[11px] zk-muted tabular-nums">
                  {previewSource.kind.toUpperCase()} · {previewSource.chunks.length} chunks
                  {highlightLocation ? ` · Jumped to ${highlightLocation}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewSource(null);
                  setHighlightLocation(null);
                  setHighlightExcerpt(null);
                }}
                className="p-1 rounded zk-hover"
              >
                <X className="w-4 h-4 zk-muted" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto thin-scroll p-5 space-y-4 text-xs">
              {previewSource.chunks.map((c) => {
                const isTargetLoc =
                  Boolean(highlightLocation) &&
                  c.label.toLowerCase().includes((highlightLocation || '').toLowerCase());
                const needle = (highlightExcerpt || '').trim().slice(0, 60);
                const matchIdx =
                  needle.length >= 8 ? c.text.toLowerCase().indexOf(needle.toLowerCase()) : -1;
                const isHighlighted = isTargetLoc || matchIdx !== -1;

                return (
                  <div
                    key={c.id}
                    ref={isHighlighted ? jumpChunkRef : undefined}
                    className={`space-y-1 p-3 rounded-xl border transition-colors ${
                      isHighlighted
                        ? 'border-amber-400 bg-amber-100/60 dark:bg-amber-900/25 shadow-sm'
                        : 'border-transparent'
                    }`}
                  >
                    <div className="font-mono text-[11px] font-medium zk-accent-text flex items-center gap-2">
                      <span>{c.label}</span>
                      {isHighlighted && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400/30 text-amber-900 dark:text-amber-200 text-[9.5px] uppercase font-bold">
                          Cited Passage
                        </span>
                      )}
                    </div>
                    <p className="leading-relaxed whitespace-pre-wrap">
                      {matchIdx !== -1 ? (
                        <>
                          {c.text.slice(0, matchIdx)}
                          <mark className="bg-amber-300/80 dark:bg-amber-500/40 text-inherit rounded px-0.5">
                            {c.text.slice(matchIdx, matchIdx + needle.length)}
                          </mark>
                          {c.text.slice(matchIdx + needle.length)}
                        </>
                      ) : (
                        c.text
                      )}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
