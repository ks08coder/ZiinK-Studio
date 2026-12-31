import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Download,
  Maximize2,
  Minus,
  Plus,
} from 'lucide-react';
import type { MindMap, MindMapNode } from '../types/domain';
import { triggerFileDownload } from '../services/storage';

interface MindMapViewProps {
  mindMap: MindMap;
}

interface PositionedNode {
  node: MindMapNode;
  x: number;
  y: number;
  depth: number;
  parentId?: string;
  px?: number;
  py?: number;
}

function layoutTree(root: MindMapNode, collapsedIds: Set<string>): PositionedNode[] {
  const result: PositionedNode[] = [];
  const xStep = 210;
  const yStep = 64;
  let leafY = 0;

  function place(node: MindMapNode, depth: number, parent?: { id: string; x: number; y: number }): number {
    const kids = collapsedIds.has(node.id) ? [] : node.children || [];
    let myY: number;
    const myX = depth * xStep + 40;
    if (kids.length === 0) {
      myY = leafY * yStep + 40;
      leafY += 1;
    } else {
      const childYs = kids.map((ch) => place(ch, depth + 1, { id: node.id, x: myX, y: 0 }));
      myY = (childYs[0] + childYs[childYs.length - 1]) / 2;
      // update parent y for direct children
      for (const pn of result) {
        if (pn.parentId === node.id) {
          pn.py = myY;
        }
      }
    }
    result.push({
      node,
      x: myX,
      y: myY,
      depth,
      parentId: parent?.id,
      px: parent?.x,
      py: parent?.y,
    });
    return myY;
  }

  place(root, 0);
  return result;
}

export const MindMapView: React.FC<MindMapViewProps> = ({ mindMap }) => {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [selectedNode, setSelectedNode] = useState<MindMapNode>(mindMap.root);
  const [zoom, setZoom] = useState(0.88);
  const [pan, setPan] = useState({ x: 16, y: 24 });
  const dragRef = useRef<{ sx: number; sy: number; px: number; py: number } | null>(null);

  const positioned = useMemo(() => layoutTree(mindMap.root, collapsed), [mindMap.root, collapsed]);

  const toggleCollapse = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExportSvg = () => {
    const minX = Math.min(...positioned.map((p) => p.x)) - 24;
    const minY = Math.min(...positioned.map((p) => p.y)) - 24;
    const maxX = Math.max(...positioned.map((p) => p.x)) + 220;
    const maxY = Math.max(...positioned.map((p) => p.y)) + 80;
    const w = Math.max(400, maxX - minX);
    const h = Math.max(300, maxY - minY);
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const lines = positioned
      .filter((p) => p.parentId && p.px !== undefined && p.py !== undefined)
      .map(
        (p) =>
          `<path d="M ${(p.px || 0) + 155} ${(p.py || 0) + 18} C ${(p.px || 0) + 185} ${(p.py || 0) + 18}, ${p.x - 28} ${p.y + 18}, ${p.x} ${p.y + 18}" fill="none" stroke="#94A3B8" stroke-width="1.5" />`
      )
      .join('');
    const nodes = positioned
      .map(
        (p) =>
          `<rect x="${p.x}" y="${p.y}" width="155" height="36" rx="8" fill="${p.depth === 0 ? '#2563EB' : '#F8FAFC'}" stroke="${p.depth === 0 ? '#1D4ED8' : '#CBD5E1'}" /><text x="${p.x + 12}" y="${p.y + 22}" font-family="DM Sans, sans-serif" font-size="11" fill="${p.depth === 0 ? '#FFFFFF' : '#0F172A'}">${esc(p.node.label.slice(0, 26))}</text>`
      )
      .join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${minX} ${minY} ${w} ${h}"><rect x="${minX}" y="${minY}" width="${w}" height="${h}" fill="#FFFFFF"/>${lines}${nodes}</svg>`;
    triggerFileDownload(svg, `${mindMap.title.replace(/[^a-z0-9-_]+/gi, '_')}.svg`, 'image/svg+xml');
  };

  return (
    <div className="flex flex-col h-full gap-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setZoom((z) => Math.max(0.4, z * 0.85))} className="p-1 rounded border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800">
            <Minus className="w-3 h-3" />
          </button>
          <span className="font-mono tabular-nums text-[11px] px-1 text-neutral-600 dark:text-neutral-300">
            {Math.round(zoom * 100)}%
          </span>
          <button type="button" onClick={() => setZoom((z) => Math.min(2, z * 1.18))} className="p-1 rounded border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800">
            <Plus className="w-3 h-3" />
          </button>
          <button type="button" onClick={() => { setZoom(0.85); setPan({ x: 12, y: 20 }); }} className="p-1 rounded border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800" title="Reset view">
            <Maximize2 className="w-3 h-3" />
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleExportSvg}
            className="flex items-center gap-1 px-2 py-1 rounded border border-neutral-200 dark:border-neutral-700 text-[11px] hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <Download className="w-3 h-3" />
            <span>SVG</span>
          </button>
          <button
            type="button"
            onClick={() =>
              triggerFileDownload(
                JSON.stringify(mindMap, null, 2),
                `${mindMap.title.replace(/[^a-z0-9-_]+/gi, '_')}.json`
              )
            }
            className="px-2 py-1 rounded border border-neutral-200 dark:border-neutral-700 text-[11px] hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            JSON
          </button>
        </div>
      </div>

      {/* Interactive SVG Viewport */}
      <div
        className="relative flex-1 min-h-[260px] rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0E1117] overflow-hidden cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          dragRef.current = { sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          setPan({
            x: dragRef.current.px + (e.clientX - dragRef.current.sx),
            y: dragRef.current.py + (e.clientY - dragRef.current.sy),
          });
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerLeave={() => {
          dragRef.current = null;
        }}
      >
        <div
          className="absolute inset-0 origin-top-left"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
        >
          <svg className="overflow-visible absolute top-0 left-0 pointer-events-none" width={1} height={1}>
            {positioned
              .filter((p) => p.parentId && p.px !== undefined && p.py !== undefined)
              .map((p) => (
                <path
                  key={`edge-${p.node.id}`}
                  d={`M ${(p.px || 0) + 158} ${(p.py || 0) + 18} C ${(p.px || 0) + 184} ${(p.py || 0) + 18}, ${p.x - 26} ${p.y + 18}, ${p.x} ${p.y + 18}`}
                  fill="none"
                  stroke="rgba(100,116,139,0.5)"
                  strokeWidth={1.6}
                />
              ))}
          </svg>
          {positioned.map((p) => {
            const hasKids = (p.node.children?.length || 0) > 0;
            const isSel = selectedNode.id === p.node.id;
            return (
              <div
                key={p.node.id}
                style={{ left: p.x, top: p.y, width: 158 }}
                className="absolute flex items-center gap-1"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedNode(p.node);
                  }}
                  className={`flex-1 min-w-0 px-2.5 py-2 rounded-lg text-left text-[11px] font-medium border transition-colors truncate ${
                    p.depth === 0
                      ? 'bg-blue-600 text-white border-blue-700'
                      : isSel
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-200 border-blue-500'
                      : 'bg-white dark:bg-[#1C2128] text-neutral-800 dark:text-neutral-100 border-neutral-200 dark:border-neutral-700 hover:border-blue-400'
                  }`}
                >
                  {p.node.label}
                </button>
                {hasKids && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCollapse(p.node.id);
                    }}
                    title={collapsed.has(p.node.id) ? 'Expand branch' : 'Collapse branch'}
                    className="w-5 h-5 rounded-full flex items-center justify-center bg-white dark:bg-[#1C2128] border border-neutral-300 dark:border-neutral-700 text-neutral-500 shrink-0"
                  >
                    <ChevronRight
                      className={`w-3 h-3 transition-transform ${collapsed.has(p.node.id) ? '' : 'rotate-90'}`}
                    />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Node Inspector */}
      <div className="p-3 rounded-lg bg-neutral-50 dark:bg-[#0E1117] border border-neutral-200 dark:border-neutral-800 text-xs space-y-1">
        <div className="font-semibold text-neutral-900 dark:text-neutral-100">{selectedNode.label}</div>
        <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed">
          {selectedNode.summary || 'Select a node to inspect its details and citation.'}
        </p>
        {selectedNode.citation && (
          <div className="pt-1 text-[11px] text-blue-700 dark:text-blue-400">
            Source: {selectedNode.citation.sourceTitle} · {selectedNode.citation.location}
          </div>
        )}
      </div>
    </div>
  );
};
