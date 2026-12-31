import React, { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, FileText, Network, Search, X } from 'lucide-react';
import type { WorkspaceState } from '../types/domain';
import { buildKnowledgeGraph, getPageBacklinks, type GraphNode } from '../services/zinkCore';

interface KnowledgeGraphModalProps {
  workspace: WorkspaceState;
  initialMode?: 'concepts' | 'citations';
  onOpenPage: (pageId: string) => void;
  onOpenSource: (sourceId: string) => void;
  onClose: () => void;
}

export const KnowledgeGraphModal: React.FC<KnowledgeGraphModalProps> = ({
  workspace,
  initialMode = 'concepts',
  onOpenPage,
  onOpenSource,
  onClose,
}) => {
  const [mode, setMode] = useState<'concepts' | 'citations'>(initialMode);
  const [bookFilter, setBookFilter] = useState<string>('all');
  const [nodeQuery, setNodeQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pathTargetId, setPathTargetId] = useState<string | null>(null);
  const [egoDepth, setEgoDepth] = useState<0 | 1 | 2>(() => 0);
  const [hideOrphans, setHideOrphans] = useState(false);
  const [collapseHubs, setCollapseHubs] = useState(false);
  const [showAllEdges, setShowAllEdges] = useState(false);

  const rawGraph = useMemo(
    () => buildKnowledgeGraph(workspace, mode, bookFilter === 'all' ? undefined : bookFilter),
    [workspace, mode, bookFilter]
  );

  // Auto-default 2-hop ego view when graph exceeds 20 nodes and a node is selected
  const effectiveEgoDepth = egoDepth || (rawGraph.nodes.length > 20 && selectedId ? 2 : 0);

  const { graph, truncatedEdges, totalEdgeCount, shortestPathEdges } = useMemo(() => {
    const adj = new Map<string, string[]>();
    for (const n of rawGraph.nodes) adj.set(n.id, []);
    for (const e of rawGraph.edges) {
      adj.get(e.from)?.push(e.to);
      adj.get(e.to)?.push(e.from);
    }

    let nodes = rawGraph.nodes.slice();
    if (hideOrphans) nodes = nodes.filter((n) => n.degree > 0);
    if (collapseHubs) nodes = nodes.filter((n) => n.degree <= 10 || n.id === selectedId);

    if (selectedId && effectiveEgoDepth > 0) {
      const keep = new Set<string>([selectedId]);
      let frontier = [selectedId];
      for (let d = 0; d < effectiveEgoDepth; d++) {
        const next: string[] = [];
        for (const id of frontier) {
          for (const nb of adj.get(id) || []) {
            if (!keep.has(nb)) {
              keep.add(nb);
              next.push(nb);
            }
          }
        }
        frontier = next;
      }
      nodes = nodes.filter((n) => keep.has(n.id));
    }

    const nodeSet = new Set(nodes.map((n) => n.id));
    const filteredEdges = rawGraph.edges.filter((e) => nodeSet.has(e.from) && nodeSet.has(e.to));
    const EDGE_CAP = 120;
    const isTruncated = !showAllEdges && filteredEdges.length > EDGE_CAP;
    const visibleEdges = isTruncated ? filteredEdges.slice(0, EDGE_CAP) : filteredEdges;

    // Shortest path BFS when both selectedId and pathTargetId are picked
    const spEdges = new Set<string>();
    if (selectedId && pathTargetId && selectedId !== pathTargetId) {
      const prev = new Map<string, string>();
      const queue = [selectedId];
      const visited = new Set<string>([selectedId]);
      while (queue.length > 0) {
        const cur = queue.shift()!;
        if (cur === pathTargetId) break;
        for (const nb of adj.get(cur) || []) {
          if (!visited.has(nb)) {
            visited.add(nb);
            prev.set(nb, cur);
            queue.push(nb);
          }
        }
      }
      if (visited.has(pathTargetId)) {
        let cur = pathTargetId;
        while (prev.has(cur)) {
          const p = prev.get(cur)!;
          spEdges.add(`${p}|${cur}`);
          spEdges.add(`${cur}|${p}`);
          cur = p;
        }
      }
    }

    return {
      graph: { nodes, edges: visibleEdges },
      truncatedEdges: isTruncated ? filteredEdges.length - EDGE_CAP : 0,
      totalEdgeCount: filteredEdges.length,
      shortestPathEdges: spEdges,
    };
  }, [rawGraph, hideOrphans, collapseHubs, selectedId, pathTargetId, effectiveEgoDepth, showAllEdges]);

  // Deterministic circular/concentric layout placing high-degree hubs closer to center
  const positioned = useMemo(() => {
    const W = 760;
    const H = 500;
    const cx = W / 2;
    const cy = H / 2;
    const sorted = [...graph.nodes].sort((a, b) => b.degree - a.degree);
    const map = new Map<string, GraphNode & { x: number; y: number }>();

    sorted.forEach((node, idx) => {
      if (sorted.length === 1) {
        map.set(node.id, { ...node, x: cx, y: cy });
        return;
      }
      const isSource = node.kind === 'source';
      const ring = isSource ? 185 : idx < 5 ? 95 : 165;
      const angle = (idx / Math.max(1, sorted.length)) * Math.PI * 2 - Math.PI / 2;
      const jitter = ((idx * 37) % 19) - 9;
      map.set(node.id, {
        ...node,
        x: Math.round(cx + Math.cos(angle) * (ring + jitter)),
        y: Math.round(cy + Math.sin(angle) * ((ring * 0.78) + jitter)),
      });
    });
    return map;
  }, [graph.nodes]);

  const selectedNode = selectedId ? positioned.get(selectedId) || null : null;
  const connectedEdges = useMemo(
    () => (selectedId ? graph.edges.filter((e) => e.from === selectedId || e.to === selectedId) : []),
    [selectedId, graph.edges]
  );
  const backlinks = useMemo(
    () => (selectedNode?.pageId ? getPageBacklinks(workspace, selectedNode.pageId) : []),
    [selectedNode, workspace]
  );

  const matchesQuery = (label: string) =>
    !nodeQuery.trim() || label.toLowerCase().includes(nodeQuery.trim().toLowerCase());

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl h-[88dvh] flex flex-col rounded-2xl zk-paper border zk-border shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b zk-border zk-chrome flex-wrap">
          <div className="flex items-center gap-2.5">
            <Network className="w-4 h-4 zk-accent-text" />
            <h3 className="font-display text-sm font-bold">
              {mode === 'concepts' ? 'Linked Knowledge Graph' : 'Source Citation Graph'}
            </h3>
            <span className="text-[11px] zk-muted font-mono tabular-nums">
              {graph.nodes.length} nodes · {graph.edges.length}/{totalEdgeCount} links
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg border zk-border zk-card text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode('concepts');
                  setSelectedId(null);
                  setPathTargetId(null);
                }}
                className={`px-2.5 py-1 rounded-md font-medium ${mode === 'concepts' ? 'zk-accent-soft zk-accent-text' : 'zk-muted'}`}
              >
                Concepts &amp; [[Links]]
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('citations');
                  setSelectedId(null);
                  setPathTargetId(null);
                }}
                className={`px-2.5 py-1 rounded-md font-medium ${mode === 'citations' ? 'zk-accent-soft zk-accent-text' : 'zk-muted'}`}
              >
                Citation Graph
              </button>
            </div>
            <div className="flex items-center gap-1 text-[11px]">
              <button
                type="button"
                onClick={() => setEgoDepth((d) => (d === 0 ? 1 : d === 1 ? 2 : 0))}
                className={`px-2 py-1 rounded-lg border ${effectiveEgoDepth > 0 ? 'zk-accent-soft zk-accent-text border-[var(--zk-accent)]' : 'zk-card zk-border zk-muted'}`}
                title="Focus graph to 1-2 hops from selected node"
              >
                {effectiveEgoDepth === 0 ? 'All Hops' : `${effectiveEgoDepth}-Hop Ego`}
              </button>
              <button
                type="button"
                onClick={() => setHideOrphans((v) => !v)}
                className={`px-2 py-1 rounded-lg border ${hideOrphans ? 'zk-accent-soft zk-accent-text border-[var(--zk-accent)]' : 'zk-card zk-border zk-muted'}`}
              >
                Hide Orphans
              </button>
              <button
                type="button"
                onClick={() => setCollapseHubs((v) => !v)}
                className={`px-2 py-1 rounded-lg border ${collapseHubs ? 'zk-accent-soft zk-accent-text border-[var(--zk-accent)]' : 'zk-card zk-border zk-muted'}`}
              >
                Collapse Hubs
              </button>
            </div>
            <select
              value={bookFilter}
              onChange={(e) => setBookFilter(e.target.value)}
              className="px-2.5 py-1 text-xs rounded-lg zk-card border zk-border"
            >
              <option value="all">All Books</option>
              {workspace.books.map((b) => (
                <option key={b.id} value={b.id}>{b.title}</option>
              ))}
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 zk-muted absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={nodeQuery}
                onChange={(e) => setNodeQuery(e.target.value)}
                placeholder="Filter node..."
                className="pl-7 pr-2 py-1 text-xs rounded-lg zk-card border zk-border w-36 focus:outline-none"
              />
            </div>
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg zk-hover">
              <X className="w-4 h-4 zk-muted" />
            </button>
          </div>
        </div>

        {/* Graph Canvas + Inspector */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
          <div className="flex-1 relative overflow-hidden bg-[radial-gradient(circle_at_center,rgba(31,86,115,0.06),transparent_70%)]">
            {truncatedEdges > 0 && (
              <div className="absolute top-3 left-3 z-10 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-200 text-[11px]">
                <span>Showing 120 of {totalEdgeCount} edges for clarity.</span>
                <button
                  type="button"
                  onClick={() => setShowAllEdges(true)}
                  className="underline font-semibold"
                >
                  Show all
                </button>
              </div>
            )}
            {graph.nodes.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm zk-muted p-6 text-center">
                No pages or sources found in this scope yet. Add <code className="font-mono mx-1">[[Page Title]]</code> links inside notes to connect ideas.
              </div>
            ) : (
              <svg viewBox="0 0 760 500" className="w-full h-full">
                {/* Edges */}
                {graph.edges.map((e, i) => {
                  const a = positioned.get(e.from);
                  const b = positioned.get(e.to);
                  if (!a || !b) return null;
                  const onShortest = shortestPathEdges.has(`${e.from}|${e.to}`);
                  const active = onShortest || (selectedId && (e.from === selectedId || e.to === selectedId));
                  const dimmed = (selectedId && !active) || (shortestPathEdges.size > 0 && !onShortest);
                  return (
                    <line
                      key={i}
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={
                        onShortest
                          ? '#DC2626'
                          : e.kind === 'wikilink'
                          ? '#1F5673'
                          : e.kind === 'citation'
                          ? '#B45309'
                          : '#64748B'
                      }
                      strokeWidth={onShortest ? 3.2 : active ? 2.5 : e.kind === 'wikilink' ? 1.8 : 1.2}
                      strokeDasharray={e.kind === 'shared_concept' && !onShortest ? '4 4' : undefined}
                      strokeOpacity={dimmed ? 0.12 : active ? 0.95 : 0.45}
                    />
                  );
                })}

                {/* Nodes */}
                {Array.from(positioned.values()).map((n) => {
                  const isSelected = n.id === selectedId;
                  const isTarget = n.id === pathTargetId;
                  const isNeighbor =
                    !selectedId ||
                    isSelected ||
                    isTarget ||
                    connectedEdges.some((e) => e.from === n.id || e.to === n.id);
                  const matched = matchesQuery(n.label);
                  const r = n.kind === 'source' ? 13 : Math.min(20, 10 + n.degree * 2);
                  return (
                    <g
                      key={n.id}
                      transform={`translate(${n.x}, ${n.y})`}
                      onClick={(ev) => {
                        if (ev.shiftKey && selectedId && selectedId !== n.id) {
                          setPathTargetId(n.id);
                        } else {
                          setSelectedId(n.id);
                          setPathTargetId(null);
                        }
                      }}
                      className="cursor-pointer"
                      opacity={isNeighbor && matched ? 1 : 0.22}
                    >
                      {(isSelected || isTarget) && (
                        <circle r={r + 6} fill="none" stroke={isTarget ? '#DC2626' : n.color} strokeWidth={2} strokeDasharray="3 3" />
                      )}
                      {n.kind === 'source' ? (
                        <rect
                          x={-r}
                          y={-r * 0.78}
                          width={r * 2}
                          height={r * 1.56}
                          rx={5}
                          fill={n.color}
                          stroke="white"
                          strokeWidth={1.5}
                        />
                      ) : (
                        <circle r={r} fill={n.color} stroke="white" strokeWidth={1.5} />
                      )}
                      <text
                        y={r + 13}
                        textAnchor="middle"
                        className="fill-current text-[10.5px] font-medium select-none"
                      >
                        {n.label.length > 20 ? `${n.label.slice(0, 19)}…` : n.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}

            {/* Legend */}
            <div className="absolute bottom-3 left-3 flex items-center gap-3 px-3 py-1.5 rounded-lg zk-card/90 border zk-border text-[10.5px] zk-muted">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#1F5673]" /> Page</span>
              {mode === 'citations' ? (
                <span className="flex items-center gap-1"><span className="w-2.5 h-2 rounded-sm bg-[#B45309]" /> Source</span>
              ) : (
                <>
                  <span className="flex items-center gap-1"><span className="w-4 h-0.5 bg-[#1F5673]" /> [[Link]]</span>
                  <span className="flex items-center gap-1"><span className="w-4 border-t border-dashed border-slate-500" /> Concept</span>
                  <span className="hidden sm:inline">· Shift+click for shortest path</span>
                </>
              )}
            </div>
          </div>

          {/* Right Inspector */}
          <aside className="w-full lg:w-80 border-t lg:border-t-0 lg:border-l zk-border zk-sidebar p-4 overflow-y-auto thin-scroll space-y-4">
            {!selectedNode ? (
              <div className="space-y-3 text-xs zk-muted">
                <p className="font-semibold text-sm text-current">Inspect Any Node</p>
                <p>Click a page or source node in the graph to view its backlinks, outgoing links, and jump directly to it.</p>
                <div className="p-3 rounded-xl zk-paper border zk-border-soft space-y-1 text-[11px]">
                  <p className="font-semibold text-current">Tip: Create explicit links</p>
                  <p>Type <code className="font-mono font-semibold">[[Page Name]]</code> anywhere in your notes to wire concepts together across Books.</p>
                </div>
              </div>
            ) : (
              <div className="space-y-3.5 text-xs">
                <div className="flex items-start gap-2">
                  {selectedNode.kind === 'source' ? (
                    <BookOpen className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  ) : (
                    <FileText className="w-4 h-4 zk-accent-text shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono uppercase zk-muted">{selectedNode.kind}</div>
                    <h4 className="font-display font-bold text-sm leading-snug">{selectedNode.label}</h4>
                    {selectedNode.snippet && <p className="text-[11px] zk-muted mt-0.5">{selectedNode.snippet}</p>}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (selectedNode.pageId) onOpenPage(selectedNode.pageId);
                    else if (selectedNode.sourceId) onOpenSource(selectedNode.sourceId);
                    onClose();
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg zk-accent-btn font-medium"
                >
                  <span>Open {selectedNode.kind === 'source' ? 'Source' : 'Page'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>

                {connectedEdges.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t zk-border-soft">
                    <div className="text-[10.5px] font-semibold uppercase zk-muted">
                      Connected ({connectedEdges.length})
                    </div>
                    {connectedEdges.map((e, i) => {
                      const otherId = e.from === selectedNode.id ? e.to : e.from;
                      const other = positioned.get(otherId);
                      if (!other) return null;
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setSelectedId(other.id)}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg zk-paper border zk-border-soft zk-hover text-left"
                        >
                          <span className="truncate font-medium">{other.label}</span>
                          <span className="text-[10px] font-mono zk-muted shrink-0">{e.label || e.kind}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {backlinks.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t zk-border-soft">
                    <div className="text-[10.5px] font-semibold uppercase zk-muted">
                      Explicit Backlinks ({backlinks.length})
                    </div>
                    {backlinks.map((bl) => (
                      <button
                        key={bl.pageId}
                        type="button"
                        onClick={() => {
                          onOpenPage(bl.pageId);
                          onClose();
                        }}
                        className="w-full p-2 rounded-lg zk-paper border zk-border-soft zk-hover text-left space-y-0.5"
                      >
                        <div className="font-medium truncate">{bl.title}</div>
                        <div className="text-[10.5px] zk-muted truncate">{bl.noteTitle}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
};
