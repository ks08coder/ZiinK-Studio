import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Pause, Play, Square, Volume2, X } from 'lucide-react';

interface PageReaderBarProps {
  title: string;
  text: string;
  onClose: () => void;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export const PageReaderBar: React.FC<PageReaderBarProps> = ({ title, text, onClose }) => {
  const sentences = useMemo(
    () =>
      text
        .replace(/[#*_`>]/g, ' ')
        .split(/(?<=[.!?])\s+|\n+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 2),
    [text]
  );

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [index, setIndex] = useState(0);
  const stoppedRef = useRef(true);

  const stopSpeech = () => {
    stoppedRef.current = true;
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // ignore
    }
    setPlaying(false);
  };

  useEffect(() => {
    return () => stopSpeech();
  }, []);

  const speakFrom = (startIdx: number, rate: number) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (startIdx >= sentences.length) {
      setPlaying(false);
      setIndex(0);
      return;
    }
    window.speechSynthesis.cancel();
    stoppedRef.current = false;
    setIndex(startIdx);
    setPlaying(true);

    const utter = new SpeechSynthesisUtterance(sentences[startIdx]);
    utter.rate = rate;
    utter.onend = () => {
      if (stoppedRef.current) return;
      if (startIdx + 1 < sentences.length) {
        speakFrom(startIdx + 1, rate);
      } else {
        setPlaying(false);
        setIndex(0);
      }
    };
    utter.onerror = () => {
      setPlaying(false);
    };
    window.speechSynthesis.speak(utter);
  };

  const handleToggle = () => {
    if (playing) stopSpeech();
    else speakFrom(index, speed);
  };

  const handleSpeed = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    if (playing) speakFrom(index, nextSpeed);
  };

  const handleDownloadBriefing = () => {
    const body = `# ${title} — Audio Briefing Script\n\n${sentences.join('\n\n')}\n`;
    const blob = new Blob([body], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${title.replace(/[^a-z0-9-_]+/gi, '_')}_briefing.md`;
    a.click();
  };

  return (
    <div className="no-print fixed bottom-3 left-1/2 -translate-x-1/2 z-[55] w-[min(96vw,560px)] rounded-2xl border zk-border zk-card shadow-2xl p-3 flex items-center gap-2.5 text-xs">
      <button
        type="button"
        onClick={handleToggle}
        className="w-8 h-8 rounded-full zk-accent-btn flex items-center justify-center shrink-0"
        aria-label={playing ? 'Pause read aloud' : 'Play read aloud'}
      >
        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
      </button>
      <button
        type="button"
        onClick={() => {
          stopSpeech();
          setIndex(0);
        }}
        className="p-1.5 rounded-lg zk-hover zk-muted shrink-0"
        aria-label="Stop read aloud"
      >
        <Square className="w-3.5 h-3.5" />
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 font-semibold truncate">
          <Volume2 className="w-3.5 h-3.5 zk-accent-text shrink-0" />
          <span className="truncate">{title}</span>
          <span className="text-[10px] zk-muted tabular-nums shrink-0">
            {sentences.length > 0 ? `${index + 1}/${sentences.length}` : 'Empty'}
          </span>
        </div>
        <div className="text-[11px] zk-muted truncate">
          {sentences[index] || 'Add text to this page to listen.'}
        </div>
      </div>

      <select
        value={speed}
        onChange={(e) => handleSpeed(Number(e.target.value))}
        aria-label="Playback speed"
        className="rounded-lg border zk-border zk-paper px-1.5 py-1 text-[11px] font-mono outline-none shrink-0"
      >
        {SPEEDS.map((s) => (
          <option key={s} value={s}>{s}×</option>
        ))}
      </select>

      <button
        type="button"
        onClick={handleDownloadBriefing}
        title="Download briefing script (.md)"
        className="p-1.5 rounded-lg zk-hover zk-muted shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => {
          stopSpeech();
          onClose();
        }}
        className="p-1.5 rounded-lg zk-hover shrink-0"
        aria-label="Close page reader"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
