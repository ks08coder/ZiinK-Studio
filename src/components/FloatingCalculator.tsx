import React, { useMemo, useRef, useState } from 'react';
import { Calculator, Check, Copy, CornerDownLeft, Delete, History, Scale, X } from 'lucide-react';
import { evaluateMathOrUnit } from '../engine/zinkCoreV2/generators';

interface FloatingCalculatorProps {
  onClose: () => void;
  onInsertResult?: (text: string) => void;
  title?: string;
}

type CalcTab = 'std' | 'sci' | 'units';

const UNIT_PRESETS = [
  { group: 'Length', pairs: [['km', 'm'], ['m', 'cm'], ['m', 'ft'], ['mi', 'km'], ['in', 'cm']] },
  { group: 'Mass', pairs: [['kg', 'lb'], ['g', 'oz'], ['kg', 'g']] },
  { group: 'Temp', pairs: [['C', 'F'], ['C', 'K'], ['F', 'C']] },
  { group: 'Energy', pairs: [['eV', 'J'], ['kcal', 'kJ'], ['J', 'eV']] },
  { group: 'Speed', pairs: [['km/h', 'm/s'], ['m/s', 'km/h']] },
];

export const FloatingCalculator: React.FC<FloatingCalculatorProps> = ({
  onClose,
  onInsertResult,
  title = 'Quick Calculator',
}) => {
  const [tab, setTab] = useState<CalcTab>('std');
  const [expr, setExpr] = useState('');
  const [history, setHistory] = useState<Array<{ expr: string; result: string }>>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [copied, setCopied] = useState(false);

  // Unit converter state
  const [unitVal, setUnitVal] = useState('100');
  const [unitFrom, setUnitFrom] = useState('C');
  const [unitTo, setUnitTo] = useState('F');

  // Draggable overlay position
  const [pos, setPos] = useState(() => ({
    x: typeof window !== 'undefined' ? Math.max(12, window.innerWidth - 320) : 24,
    y: 74,
  }));
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  const liveEval = useMemo(() => {
    const clean = expr.trim();
    if (!clean) return null;
    const res = evaluateMathOrUnit(clean);
    return res.ok ? res : null;
  }, [expr]);

  const unitEval = useMemo(() => {
    const v = unitVal.trim();
    if (!v) return null;
    return evaluateMathOrUnit(`${v} ${unitFrom} to ${unitTo}`);
  }, [unitVal, unitFrom, unitTo]);

  const pushToken = (tok: string) => {
    setExpr((prev) => `${prev}${tok}`);
  };

  const commitEval = () => {
    const clean = expr.trim();
    if (!clean) return;
    const res = evaluateMathOrUnit(clean);
    if (res.ok && res.formatted) {
      const displayVal = res.value !== undefined && !Number.isNaN(res.value)
        ? String(Number(res.value.toPrecision(10)))
        : res.formatted;
      setHistory((prev) => [{ expr: clean, result: res.formatted || displayVal }, ...prev.slice(0, 14)]);
      setExpr(displayVal);
    }
  };

  const handleCopy = (val: string) => {
    navigator.clipboard?.writeText(val).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  const activeOutput =
    tab === 'units'
      ? unitEval?.ok
        ? unitEval.formatted || ''
        : ''
      : liveEval?.formatted || expr.trim();

  return (
    <div
      data-board-overlay="true"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{ left: pos.x, top: pos.y }}
      className="fixed z-50 w-[292px] max-w-[calc(100vw-24px)] rounded-2xl border zk-border zk-card shadow-2xl overflow-hidden select-none"
    >
      {/* Draggable Header */}
      <div
        onPointerDown={(e) => {
          if ((e.target as HTMLElement | null)?.closest('button, a, input, select, textarea')) {
            return;
          }
          dragRef.current = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y };
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          const maxX = Math.max(8, window.innerWidth - 296);
          const maxY = Math.max(8, window.innerHeight - 120);
          const nx = Math.max(8, Math.min(maxX, dragRef.current.ox + (e.clientX - dragRef.current.sx)));
          const ny = Math.max(8, Math.min(maxY, dragRef.current.oy + (e.clientY - dragRef.current.sy)));
          setPos({ x: nx, y: ny });
        }}
        onPointerUp={(e) => {
          if (dragRef.current) {
            dragRef.current = null;
            if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          }
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        className="flex items-center justify-between gap-2 px-3 py-2 border-b zk-border zk-chrome cursor-move touch-none"
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <Calculator className="w-3.5 h-3.5 zk-accent-text" />
          <span>{title}</span>
        </div>
        <div
          className="flex items-center gap-1"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            title="Calculation history"
            aria-label="Calculation history"
            className={`p-1 rounded cursor-pointer ${showHistory ? 'zk-accent-soft zk-accent-text' : 'zk-muted zk-hover'}`}
          >
            <History className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            title="Close calculator"
            aria-label="Close calculator"
            className="p-1 rounded cursor-pointer zk-muted zk-hover"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="grid grid-cols-3 gap-0.5 p-1 bg-black/[0.04] dark:bg-white/[0.05] text-[11px]">
        {(
          [
            { id: 'std', label: 'Basic' },
            { id: 'sci', label: 'Scientific' },
            { id: 'units', label: 'Units' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`py-1 rounded-md font-medium transition-colors ${
              tab === t.id ? 'zk-card shadow-xs font-semibold' : 'zk-muted'
            }`}
          >
            {t.id === 'units' && <Scale className="w-3 h-3 inline mr-1 -mt-0.5" />}
            {t.label}
          </button>
        ))}
      </div>

      {showHistory ? (
        <div className="p-2.5 max-h-[260px] overflow-y-auto thin-scroll space-y-1.5 text-xs">
          {history.length === 0 ? (
            <p className="text-center zk-muted py-6 text-[11px]">No calculations yet.</p>
          ) : (
            history.map((h, i) => (
              <button
                key={`${h.expr}_${i}`}
                type="button"
                onClick={() => {
                  setExpr(h.expr);
                  setShowHistory(false);
                }}
                className="w-full text-left p-2 rounded-lg border zk-border-soft zk-paper zk-hover"
              >
                <div className="text-[10.5px] zk-muted font-mono truncate">{h.expr}</div>
                <div className="font-semibold font-mono text-xs">{h.result}</div>
              </button>
            ))
          )}
        </div>
      ) : tab === 'units' ? (
        <div className="p-3 space-y-2.5 text-xs">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={unitVal}
              onChange={(e) => setUnitVal(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border zk-border zk-paper font-mono text-sm outline-none"
              placeholder="Value"
            />
            <select
              value={unitFrom}
              onChange={(e) => setUnitFrom(e.target.value)}
              className="px-2 py-1.5 rounded-lg border zk-border zk-paper font-mono text-xs"
            >
              {['m', 'km', 'cm', 'mm', 'ft', 'in', 'mi', 'kg', 'g', 'lb', 'oz', 'C', 'F', 'K', 'J', 'kJ', 'eV', 'kcal', 'm/s', 'km/h'].map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
            <span className="zk-muted">→</span>
            <select
              value={unitTo}
              onChange={(e) => setUnitTo(e.target.value)}
              className="px-2 py-1.5 rounded-lg border zk-border zk-paper font-mono text-xs"
            >
              {['m', 'km', 'cm', 'mm', 'ft', 'in', 'mi', 'kg', 'g', 'lb', 'oz', 'C', 'F', 'K', 'J', 'kJ', 'eV', 'kcal', 'm/s', 'km/h'].map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>
          <div className="p-2.5 rounded-lg border zk-border-soft zk-paper font-mono text-sm font-semibold min-h-[38px]">
            {unitEval?.ok ? unitEval.formatted : <span className="text-[11px] font-sans font-normal zk-muted">Pick compatible units</span>}
          </div>
          <div className="space-y-1 max-h-[120px] overflow-y-auto thin-scroll">
            {UNIT_PRESETS.map((g) => (
              <div key={g.group} className="flex flex-wrap items-center gap-1">
                <span className="text-[10px] zk-muted w-11 shrink-0">{g.group}</span>
                {g.pairs.map(([a, b]) => (
                  <button
                    key={`${a}_${b}`}
                    type="button"
                    onClick={() => { setUnitFrom(a); setUnitTo(b); }}
                    className="px-1.5 py-0.5 rounded text-[10px] font-mono border zk-border-soft zk-hover"
                  >
                    {a}→{b}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="p-2.5 space-y-2">
          {/* Display */}
          <div className="rounded-xl border zk-border-soft zk-paper p-2 space-y-0.5">
            <input
              type="text"
              value={expr}
              onChange={(e) => setExpr(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitEval();
                } else if (e.key === 'Escape') {
                  onClose();
                }
              }}
              placeholder="e.g. (12*8)+sqrt(81)"
              className="w-full bg-transparent text-right font-mono text-base font-semibold outline-none"
            />
            <div className="text-right font-mono text-[11px] zk-muted min-h-[16px]">
              {liveEval ? `= ${liveEval.formatted}` : ''}
            </div>
          </div>

          {tab === 'sci' && (
            <div className="grid grid-cols-5 gap-1 text-[11px] font-mono">
              {['sin(', 'cos(', 'tan(', 'log(', 'ln(', 'sqrt(', '^', '(', ')', 'pi', 'e', '!', '%', 'abs(', 'cbrt('].map((tok) => (
                <button
                  key={tok}
                  type="button"
                  onClick={() => pushToken(tok)}
                  className="py-1.5 rounded-lg border zk-border-soft zk-paper zk-hover font-medium"
                >
                  {tok.replace('(', '')}
                </button>
              ))}
            </div>
          )}

          {/* Standard Keypad */}
          <div className="grid grid-cols-4 gap-1 text-xs font-mono">
            {[
              { label: 'C', action: () => setExpr(''), cls: 'text-rose-600 font-bold' },
              { label: '(', action: () => pushToken('(') },
              { label: ')', action: () => pushToken(')') },
              { label: '÷', action: () => pushToken('/') },
              { label: '7', action: () => pushToken('7') },
              { label: '8', action: () => pushToken('8') },
              { label: '9', action: () => pushToken('9') },
              { label: '×', action: () => pushToken('*') },
              { label: '4', action: () => pushToken('4') },
              { label: '5', action: () => pushToken('5') },
              { label: '6', action: () => pushToken('6') },
              { label: '−', action: () => pushToken('-') },
              { label: '1', action: () => pushToken('1') },
              { label: '2', action: () => pushToken('2') },
              { label: '3', action: () => pushToken('3') },
              { label: '+', action: () => pushToken('+') },
              { label: '0', action: () => pushToken('0') },
              { label: '.', action: () => pushToken('.') },
              { label: 'DEL', action: () => setExpr((p) => p.slice(0, -1)), icon: true },
              { label: '=', action: commitEval, cls: 'zk-accent-btn font-bold border-transparent' },
            ].map((b) => (
              <button
                key={b.label}
                type="button"
                onClick={b.action}
                className={`h-9 rounded-lg border zk-border-soft flex items-center justify-center transition-colors ${
                  b.cls || 'zk-paper zk-hover font-medium'
                }`}
              >
                {b.icon ? <Delete className="w-3.5 h-3.5" /> : b.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Footer Actions: Copy & Insert to Canvas / Board */}
      <div className="flex items-center gap-1.5 px-2.5 pb-2.5">
        <button
          type="button"
          disabled={!activeOutput}
          onClick={() => handleCopy(activeOutput)}
          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg border zk-border text-[11px] font-medium zk-hover disabled:opacity-40"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
        {onInsertResult && (
          <button
            type="button"
            disabled={!activeOutput}
            onClick={() => {
              const out = tab === 'units' && unitEval?.ok
                ? `${unitVal} ${unitFrom} = ${unitEval.formatted}`
                : liveEval?.ok
                  ? `${expr} = ${liveEval.formatted}`
                  : activeOutput;
              onInsertResult(out);
            }}
            className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg zk-accent-btn text-[11px] font-semibold disabled:opacity-40"
          >
            <CornerDownLeft className="w-3 h-3" />
            Insert
          </button>
        )}
      </div>
    </div>
  );
};
