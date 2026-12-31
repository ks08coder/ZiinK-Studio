import React, { useRef, useState } from 'react';
import { Eraser, Loader2, Plus, ScanText, Trash2, X } from 'lucide-react';
import type { HandwritingFontId, HandwritingProfile, StrokePoint } from '../types/domain';
import { callHandwritingOCR } from '../services/aiClient';
import { uid } from '../services/storage';

interface HandwritingProfileModalProps {
  profile: HandwritingProfile;
  userName: string;
  onSave: (next: HandwritingProfile) => void;
  onClose: () => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}

const FONT_OPTIONS: Array<{ id: HandwritingFontId; label: string; cls: string }> = [
  { id: 'kalam', label: 'Kalam (Compact print-cursive)', cls: 'font-hand-kalam' },
  { id: 'caveat', label: 'Caveat (Fluid cursive)', cls: 'font-hand-caveat' },
  { id: 'architects', label: 'Architects (Block print)', cls: 'font-hand-architects' },
  { id: 'patrick', label: 'Patrick Hand (Warm classroom)', cls: 'font-hand-patrick' },
  { id: 'indie', label: 'Indie Flower (Airy relaxed)', cls: 'font-hand-indie' },
  { id: 'shadows', label: 'Shadows Into Light (Gel pen)', cls: 'font-hand-shadows' },
];

export const HandwritingProfileModal: React.FC<HandwritingProfileModalProps> = ({
  profile,
  userName,
  onSave,
  onClose,
  onNotify,
}) => {
  const [draft, setDraft] = useState<HandwritingProfile>({ ...profile });
  const [sampleLabel, setSampleLabel] = useState('The quick brown fox jumps');
  const [corrWrong, setCorrWrong] = useState('');
  const [corrRight, setCorrRight] = useState('');
  const [ocrResult, setOcrResult] = useState<string | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const strokesRef = useRef<StrokePoint[][]>([]);
  const currentStrokeRef = useRef<StrokePoint[]>([]);

  const clearPad = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx?.clearRect(0, 0, c.width, c.height);
    strokesRef.current = [];
    setOcrResult(null);
  };

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
    };
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drawingRef.current = true;
    const p = getPos(e);
    currentStrokeRef.current = [p];
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = draft.strokeWeight === 'bold' ? 4 : draft.strokeWeight === 'light' ? 1.8 : 2.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
    }
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const p = getPos(e);
    currentStrokeRef.current.push(p);
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
  };

  const onUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (currentStrokeRef.current.length > 0) {
      strokesRef.current.push(currentStrokeRef.current);
      currentStrokeRef.current = [];
    }
  };

  const saveSample = () => {
    const c = canvasRef.current;
    if (!c || strokesRef.current.length === 0) {
      onNotify('Draw a handwriting sample first.', 'error');
      return;
    }
    const sample = {
      id: uid('hws'),
      label: sampleLabel.trim() || 'Handwriting sample',
      strokes: strokesRef.current,
      dataUrl: c.toDataURL('image/png'),
      createdAt: new Date().toISOString(),
    };
    setDraft((prev) => ({
      ...prev,
      samples: [sample, ...prev.samples].slice(0, 12),
    }));
    clearPad();
    onNotify('Sample saved to your private handwriting profile.');
  };

  const testOcr = async () => {
    const c = canvasRef.current;
    if (!c || strokesRef.current.length === 0) {
      onNotify('Write a word or phrase on the pad first.', 'error');
      return;
    }
    setOcrBusy(true);
    try {
      // Composite white background for reliable OCR contrast
      const tmp = document.createElement('canvas');
      tmp.width = c.width;
      tmp.height = c.height;
      const tctx = tmp.getContext('2d');
      if (tctx) {
        tctx.fillStyle = '#FFFFFF';
        tctx.fillRect(0, 0, tmp.width, tmp.height);
        tctx.drawImage(c, 0, 0);
      }
      const res = await callHandwritingOCR({
        imageDataUrl: tmp.toDataURL('image/png'),
        handwritingProfile: draft,
      });
      setOcrResult(res.text || '(no text recognized)');
      setCorrWrong(res.text || '');
      setCorrRight(sampleLabel);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'OCR test failed.', 'error');
    } finally {
      setOcrBusy(false);
    }
  };

  const addCorrection = () => {
    if (!corrWrong.trim() || !corrRight.trim()) return;
    setDraft((prev) => ({
      ...prev,
      corrections: [
        {
          id: uid('corr'),
          recognizedText: corrWrong.trim(),
          correctedText: corrRight.trim(),
          createdAt: new Date().toISOString(),
        },
        ...prev.corrections,
      ],
    }));
    setCorrWrong('');
    setCorrRight('');
  };

  const previewCls = FONT_OPTIONS.find((f) => f.id === draft.fontFamily)?.cls || 'font-hand-kalam';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-xl bg-white dark:bg-[#161B22] border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <div>
            <h3 className="font-display text-base font-semibold text-neutral-900 dark:text-neutral-50">
              Handwriting Profile ({userName})
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Strictly private to this user. Conditions recognition prompts and handwritten canvas rendering without altering base model weights.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800">
            <X className="w-4 h-4 text-neutral-500" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto thin-scroll p-5 space-y-6">
          {/* Style Preferences */}
          <section className="space-y-3">
            <h4 className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
              Handwritten Output Style
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {FONT_OPTIONS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, fontFamily: f.id }))}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    draft.fontFamily === f.id
                      ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/30'
                      : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-400'
                  }`}
                >
                  <div className={`${f.cls} text-xl text-neutral-900 dark:text-neutral-100`}>
                    Sample Notes
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-1">{f.label}</div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
              <label className="text-xs space-y-1">
                <span className="text-neutral-600 dark:text-neutral-400">Slant ({draft.slantDeg}°)</span>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  value={draft.slantDeg}
                  onChange={(e) => setDraft((d) => ({ ...d, slantDeg: Number(e.target.value) }))}
                  className="w-full"
                />
              </label>
              <label className="text-xs space-y-1">
                <span className="text-neutral-600 dark:text-neutral-400">Weight</span>
                <select
                  value={draft.strokeWeight}
                  onChange={(e) => setDraft((d) => ({ ...d, strokeWeight: e.target.value as 'light' | 'regular' | 'bold' }))}
                  className="w-full px-2 py-1.5 rounded-md bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
                >
                  <option value="light">Light</option>
                  <option value="regular">Regular</option>
                  <option value="bold">Bold</option>
                </select>
              </label>
              <label className="text-xs space-y-1">
                <span className="text-neutral-600 dark:text-neutral-400">Preferred Ink Color</span>
                <input
                  type="color"
                  value={draft.preferredInkColor}
                  onChange={(e) => setDraft((d) => ({ ...d, preferredInkColor: e.target.value }))}
                  className="w-full h-8 rounded border border-neutral-200 dark:border-neutral-700 cursor-pointer"
                />
              </label>
            </div>

            <div className="p-3 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
              <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 mb-1">
                Live Handwritten Preview
              </div>
              <div
                className={`${previewCls} text-2xl leading-snug`}
                style={{
                  color: draft.preferredInkColor,
                  transform: `skewX(${-draft.slantDeg}deg)`,
                  letterSpacing: `${draft.letterSpacingEm}em`,
                  fontWeight: draft.strokeWeight === 'bold' ? 700 : 400,
                }}
              >
                Spatial synthesis connects evidence directly to ideas.
              </div>
            </div>

            <div>
              <label className="block text-xs text-neutral-600 dark:text-neutral-400 mb-1">
                Handwriting trait notes (sent privately with OCR requests)
              </label>
              <input
                type="text"
                value={draft.styleSummary}
                onChange={(e) => setDraft((d) => ({ ...d, styleSummary: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
              />
            </div>
          </section>

          {/* Interactive Stroke Sample Pad */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                Record Stroke Sample & Test OCR
              </h4>
              <input
                type="text"
                value={sampleLabel}
                onChange={(e) => setSampleLabel(e.target.value)}
                placeholder="Expected phrase..."
                className="px-2.5 py-1 text-xs rounded-md bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 w-56"
              />
            </div>
            <canvas
              ref={canvasRef}
              width={640}
              height={140}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerLeave={onUp}
              className="w-full h-36 rounded-lg bg-white border border-neutral-300 dark:border-neutral-700 touch-none cursor-crosshair"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={clearPad}
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
                <button
                  type="button"
                  onClick={testOcr}
                  disabled={ocrBusy}
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                >
                  {ocrBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanText className="w-3.5 h-3.5" />}
                  <span>Test OCR</span>
                </button>
                <button
                  type="button"
                  onClick={saveSample}
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save Sample</span>
                </button>
              </div>
              {ocrResult !== null && (
                <span className="text-xs text-neutral-600 dark:text-neutral-300">
                  OCR read: <strong className="font-mono">{ocrResult}</strong>
                </span>
              )}
            </div>

            {draft.samples.length > 0 && (
              <div className="flex gap-2 overflow-x-auto thin-scroll pt-1">
                {draft.samples.map((s) => (
                  <div key={s.id} className="relative shrink-0 w-36 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white p-1.5">
                    {s.dataUrl && <img src={s.dataUrl} alt={s.label} className="w-full h-12 object-contain" />}
                    <div className="text-[10px] text-neutral-600 truncate mt-1">{s.label}</div>
                    <button
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, samples: d.samples.filter((x) => x.id !== s.id) }))}
                      className="absolute top-1 right-1 p-0.5 rounded bg-white/80 text-neutral-400 hover:text-red-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* User-Corrected OCR Dictionary */}
          <section className="space-y-2.5">
            <h4 className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
              Your OCR Correction Dictionary ({draft.corrections.length})
            </h4>
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                type="text"
                value={corrWrong}
                onChange={(e) => setCorrWrong(e.target.value)}
                placeholder="Misread text (e.g., rn)"
                className="flex-1 min-w-[140px] px-3 py-1.5 text-xs rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700"
              />
              <input
                type="text"
                value={corrRight}
                onChange={(e) => setCorrRight(e.target.value)}
                placeholder="Intended text (e.g., m)"
                className="flex-1 min-w-[140px] px-3 py-1.5 text-xs rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700"
              />
              <button
                type="button"
                onClick={addCorrection}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 whitespace-nowrap"
              >
                Add rule
              </button>
            </div>
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800 rounded-lg border border-neutral-200 dark:border-neutral-800">
              {draft.corrections.length === 0 ? (
                <p className="p-3 text-xs text-neutral-500">No corrections added yet.</p>
              ) : (
                draft.corrections.map((c) => (
                  <div key={c.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <span className="text-neutral-700 dark:text-neutral-300">
                      <code className="font-mono text-red-600 dark:text-red-400">{c.recognizedText}</code>
                      {' → '}
                      <code className="font-mono text-emerald-700 dark:text-emerald-400">{c.correctedText}</code>
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, corrections: d.corrections.filter((x) => x.id !== c.id) }))}
                      className="text-neutral-400 hover:text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        <div className="px-5 py-3.5 border-t border-neutral-200 dark:border-neutral-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave({ ...draft, updatedAt: new Date().toISOString() });
              onClose();
            }}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
          >
            Save Profile
          </button>
        </div>
      </div>
    </div>
  );
};
