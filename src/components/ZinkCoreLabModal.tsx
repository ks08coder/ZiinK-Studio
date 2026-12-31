import React, { useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  Check,
  Copy,
  Cpu,
  Database,
  Download,
  FlaskConical,
  Layers,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DOMAIN_LABELS,
  HyperParams,
  INTENT_LABELS,
  SynonymCluster,
  TaskName,
  TrainingSample,
  V2SourceChunk,
} from '../engine/zinkCoreV2/index.ts';
import { getZinkCoreV2, resetZinkCoreV2, saveZinkCoreV2State } from '../services/zinkCoreV2Client.ts';
import { auth } from '../services/firebase';

interface ZinkCoreLabModalProps {
  open: boolean;
  onClose: () => void;
  workspaceSources: V2SourceChunk[];
  workspaceHarvestItems: Array<{ title: string; text: string }>;
  noteContext: string;
}

type LabTab = 'playground' | 'training' | 'ontology' | 'export';

const PYTHON_QLORA_GUIDE = `# ZiinK Core Neural Upgrade — QLoRA Fine-Tuning Recipe (Google Colab / Local GPU)
# 1. Export your ChatML JSONL dataset from the button above -> zink_core_chatml.jsonl
# 2. Install packages:
#    pip install torch transformers datasets peft trl bitsandbytes

from datasets import load_dataset
from transformers import AutoTokenizer, AutoModelForCausalLM, BitsAndBytesConfig
from peft import LoraConfig, get_peft_model
from trl import SFTTrainer, SFTConfig

BASE_MODEL = "Qwen/Qwen2.5-3B-Instruct"  # or "meta-llama/Llama-3.2-3B-Instruct"
DATA_PATH = "zink_core_chatml.jsonl"

bnb = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_use_double_quant=True)
tokenizer = AutoTokenizer.from_pretrained(BASE_MODEL)
model = AutoModelForCausalLM.from_pretrained(BASE_MODEL, quantization_config=bnb, device_map="auto")

lora = LoraConfig(
    r=16, lora_alpha=32, lora_dropout=0.05,
    target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
    task_type="CAUSAL_LM"
)
model = get_peft_model(model, lora)

ds = load_dataset("json", data_files=DATA_PATH, split="train")
def format_chat(ex):
    return {"text": tokenizer.apply_chat_template(ex["messages"], tokenize=False)}
ds = ds.map(format_chat)

trainer = SFTTrainer(
    model=model,
    train_dataset=ds,
    args=SFTConfig(
        output_dir="./zink-core-lora",
        per_device_train_batch_size=2,
        gradient_accumulation_steps=4,
        num_train_epochs=3,
        learning_rate=2e-4,
        logging_steps=10,
        bf16=True,
    ),
)
trainer.train()
model.save_pretrained("./zink-core-lora")
# Serve with Ollama / vLLM / llama.cpp and point your backend escalation layer to it!`;

const ENDPOINTS = [
  { id: 'ask', method: 'POST', path: '/api/v1/zink-core/ask', desc: 'Confidence-gated grounded Q&A' },
  { id: 'classify', method: 'POST', path: '/api/v1/zink-core/classify', desc: 'Intent + Domain + Difficulty ensemble' },
  { id: 'search', method: 'POST', path: '/api/v1/zink-core/search', desc: 'Hybrid BM25 + 192-d Vector RAG' },
  { id: 'math', method: 'POST', path: '/api/v1/zink-core/math', desc: 'Safe recursive-descent math & units' },
  { id: 'summarize', method: 'POST', path: '/api/v1/zink-core/summarize', desc: 'Graph-based TextRank summary' },
  { id: 'lecture', method: 'POST', path: '/api/v1/zink-core/lecture-structure', desc: 'Structure raw lecture transcript' },
  { id: 'info', method: 'GET', path: '/api/v1/zink-core/info', desc: 'Architecture, metrics & live stats' },
];

export const ZinkCoreLabModal: React.FC<ZinkCoreLabModalProps> = ({
  open,
  onClose,
  workspaceSources,
  workspaceHarvestItems,
  noteContext,
}) => {
  const [tab, setTab] = useState<LabTab>('playground');
  const [rev, setRev] = useState(0); // trigger re-read after mutations
  const brain = useMemo(() => getZinkCoreV2(), [rev]);
  const info = useMemo(() => brain.getInfo(), [brain, rev]);
  const evals = useMemo(() => brain.getEvaluations(), [brain, rev]);

  // Playground state
  const [selectedEndpoint, setSelectedEndpoint] = useState('ask');
  const [pgInput, setPgInput] = useState('Explain entropy and why Gibbs free energy predicts spontaneity');
  const [pgMode, setPgMode] = useState<'local' | 'server'>('local');
  const [pgAllowCloud, setPgAllowCloud] = useState(false);
  const [pgRunning, setPgRunning] = useState(false);
  const [pgOutput, setPgOutput] = useState<string>('');
  const [pgMeta, setPgMeta] = useState<{ latencyMs: number; engine: string; ok: boolean } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Training state
  const [evalTask, setEvalTask] = useState<TaskName>('intent');
  const [hp, setHp] = useState<HyperParams>(() => brain.classifier.getHyperParams());
  const [newSampleTask, setNewSampleTask] = useState<TaskName>('intent');
  const [newSampleLabel, setNewSampleLabel] = useState<string>('explain');
  const [newSampleText, setNewSampleText] = useState('');
  const [trainStatus, setTrainStatus] = useState('');

  // Ontology state
  const [ontSearch, setOntSearch] = useState('');
  const [ontDomainFilter, setOntDomainFilter] = useState('all');
  const [newClusterDomain, setNewClusterDomain] = useState('physics');
  const [newClusterCanonical, setNewClusterCanonical] = useState('');
  const [newClusterTerms, setNewClusterTerms] = useState('');

  // Export state
  const [exportStatus, setExportStatus] = useState('');

  if (!open) return null;

  const copyText = (text: string, id: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const buildSampleBody = () => {
    if (selectedEndpoint === 'ask') {
      return {
        question: pgInput,
        sources: workspaceSources.slice(0, 6),
        noteContext: noteContext.slice(0, 2500),
        allowCloudEscalation: pgAllowCloud,
        allowWebSearch: false,
      };
    }
    if (selectedEndpoint === 'classify') return { text: pgInput };
    if (selectedEndpoint === 'search') return { query: pgInput, sources: workspaceSources.slice(0, 12), topK: 6 };
    if (selectedEndpoint === 'math') return { expression: pgInput };
    if (selectedEndpoint === 'summarize') return { text: pgInput || noteContext, maxSentences: 3 };
    if (selectedEndpoint === 'lecture') return { transcript: pgInput || noteContext };
    return {};
  };

  const runPlayground = async () => {
    setPgRunning(true);
    const t0 = performance.now();
    try {
      if (pgMode === 'server') {
        const ep = ENDPOINTS.find((e) => e.id === selectedEndpoint)!;
        const reqHeaders: Record<string, string> = {};
        if (ep.method === 'POST') reqHeaders['Content-Type'] = 'application/json';
        if (auth.currentUser) {
          const idTok = await auth.currentUser.getIdToken();
          reqHeaders['Authorization'] = `Bearer ${idTok}`;
        }
        const res = await fetch(ep.path, {
          method: ep.method,
          headers: Object.keys(reqHeaders).length > 0 ? reqHeaders : undefined,
          body: ep.method === 'POST' ? JSON.stringify(buildSampleBody()) : undefined,
        });
        const data = await res.json();
        setPgOutput(JSON.stringify(data, null, 2));
        setPgMeta({
          latencyMs: Number((performance.now() - t0).toFixed(1)),
          engine: data?.engine || (res.ok ? 'server_local_api' : 'http_error'),
          ok: res.ok,
        });
      } else {
        let data: unknown;
        if (selectedEndpoint === 'ask') {
          data = brain.ask({
            question: pgInput,
            sources: workspaceSources,
            noteContext,
            allowCloudEscalation: pgAllowCloud,
          });
        } else if (selectedEndpoint === 'classify') {
          data = { ...brain.classifier.classify(pgInput), expansion: brain.ontology.expandQuery(pgInput) };
        } else if (selectedEndpoint === 'search') {
          data = { hits: brain.search(pgInput, workspaceSources, 6) };
        } else if (selectedEndpoint === 'math') {
          data = brain.math(pgInput);
        } else if (selectedEndpoint === 'summarize') {
          data = brain.summarize(pgInput || noteContext, 3);
        } else if (selectedEndpoint === 'lecture') {
          data = brain.structureLecture(pgInput || noteContext);
        } else {
          data = brain.getInfo();
        }
        setPgOutput(JSON.stringify(data, null, 2));
        setPgMeta({
          latencyMs: Number((performance.now() - t0).toFixed(2)),
          engine: 'browser_local_sovereign',
          ok: true,
        });
      }
      setRev((r) => r + 1);
    } catch (err) {
      setPgOutput(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }, null, 2));
      setPgMeta({ latencyMs: Number((performance.now() - t0).toFixed(1)), engine: 'error', ok: false });
    } finally {
      setPgRunning(false);
    }
  };

  const curlSnippet = (() => {
    const ep = ENDPOINTS.find((e) => e.id === selectedEndpoint)!;
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    if (ep.method === 'GET') return `curl -s ${origin}${ep.path}`;
    return `curl -s -X POST ${origin}${ep.path} \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(buildSampleBody()).replace(/'/g, "'\\''")}'`;
  })();

  const handleRetrain = () => {
    brain.classifier.trainAll(hp);
    brain.invalidateCache();
    saveZinkCoreV2State(brain);
    setRev((r) => r + 1);
    setTrainStatus(`Retrained on ${brain.classifier.getSamples().length} samples. Saved to local memory.`);
  };

  const handleAddSample = () => {
    if (!newSampleText.trim()) return;
    const added = brain.classifier.addSamples([
      {
        id: `user_${Date.now()}`,
        task: newSampleTask,
        label: newSampleLabel,
        text: newSampleText.trim(),
        source: 'user',
      },
    ]);
    if (added > 0) {
      brain.classifier.trainAll(hp);
      brain.invalidateCache();
      saveZinkCoreV2State(brain);
      setNewSampleText('');
      setRev((r) => r + 1);
      setTrainStatus(`Added 1 labeled sample to "${newSampleTask} -> ${newSampleLabel}" and retrained.`);
    } else {
      setTrainStatus('Duplicate sample skipped.');
    }
  };

  const handleHarvestWorkspace = () => {
    const added = brain.harvestWorkspaceSamples(workspaceHarvestItems);
    if (added > 0) {
      brain.classifier.trainAll(hp);
      brain.invalidateCache();
      saveZinkCoreV2State(brain);
      setRev((r) => r + 1);
      setTrainStatus(`Auto-harvested ${added} domain-labeled passages from your workspace & retrained.`);
    } else {
      setTrainStatus('No new domain passages found (workspace samples already ingested or too short).');
    }
  };

  const handleResetEngine = () => {
    const fresh = resetZinkCoreV2();
    setHp(fresh.classifier.getHyperParams());
    setRev((r) => r + 1);
    setTrainStatus('Reset ZiinK Core v2 back to the built-in 362-sample corpus and default ontology.');
  };

  const handleAddCluster = () => {
    if (!newClusterCanonical.trim() || !newClusterTerms.trim()) return;
    const cluster: SynonymCluster = {
      id: `custom_${Date.now()}`,
      domain: newClusterDomain,
      canonical: newClusterCanonical.trim().toLowerCase(),
      terms: newClusterTerms.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean),
    };
    brain.ontology.upsertCluster(cluster);
    brain.invalidateCache();
    saveZinkCoreV2State(brain);
    setNewClusterCanonical('');
    setNewClusterTerms('');
    setRev((r) => r + 1);
  };

  const handleRemoveCluster = (id: string) => {
    brain.ontology.removeCluster(id);
    brain.invalidateCache();
    saveZinkCoreV2State(brain);
    setRev((r) => r + 1);
  };

  const downloadFile = (filename: string, content: string, mime = 'application/json') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportWeights = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const ok = brain.importState(parsed);
        if (ok) {
          saveZinkCoreV2State(brain);
          setHp(brain.classifier.getHyperParams());
          setRev((r) => r + 1);
          setExportStatus(`Imported snapshot from ${file.name} successfully.`);
        } else {
          setExportStatus('File did not match ZiinK Core v2 snapshot schema.');
        }
      } catch {
        setExportStatus('Invalid JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const activeEval = evals[evalTask];
  const topTokens = brain.getTopTokens(evalTask);
  const labelChoices =
    newSampleTask === 'intent'
      ? [...INTENT_LABELS]
      : newSampleTask === 'domain'
        ? [...DOMAIN_LABELS]
        : ['foundational', 'intermediate', 'advanced'];

  const filteredClusters = brain.ontology.getClusters().filter((c) => {
    if (ontDomainFilter !== 'all' && c.domain !== ontDomainFilter) return false;
    if (!ontSearch.trim()) return true;
    const q = ontSearch.toLowerCase();
    return c.canonical.includes(q) || c.domain.includes(q) || c.terms.some((t) => t.includes(q));
  });

  const userSamples: TrainingSample[] = brain.classifier.getSamples().filter((s) => s.source !== 'builtin');

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 backdrop-blur-sm p-2 sm:p-4">
      <div className="relative flex w-full max-w-6xl max-h-[92dvh] flex-col overflow-hidden rounded-2xl border border-[var(--zk-border)] bg-[var(--zk-bg)] text-[var(--zk-text)] shadow-2xl">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--zk-border)] bg-[var(--zk-surface)] px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--zk-accent)] text-white shadow-sm">
              <Cpu className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-['Bricolage_Grotesque'] text-base sm:text-lg font-semibold leading-tight truncate">
                ZiinK Core v2 · Independent AI Lab
              </h2>
              <p className="text-xs text-[var(--zk-muted)] truncate">
                7-Module Local Sovereign Ensemble · Zero Required APIs · {info.trainingSamples} samples · {info.ontologyClusters} concept clusters
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close ZiinK Core Lab"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--zk-border)] text-[var(--zk-muted)] hover:bg-[var(--zk-surface-2)] hover:text-[var(--zk-text)] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-px border-b border-[var(--zk-border)] bg-[var(--zk-border)] text-xs">
          {[
            { label: 'Intent Accuracy', val: `${Math.round(evals.intent.accuracy * 100)}%`, sub: `Macro-F1 ${evals.intent.macroF1.toFixed(2)}` },
            { label: 'Domain Accuracy', val: `${Math.round(evals.domain.accuracy * 100)}%`, sub: `${DOMAIN_LABELS.length} academic domains` },
            { label: 'Difficulty Accuracy', val: `${Math.round(evals.difficulty.accuracy * 100)}%`, sub: `3 calibrated tiers` },
            { label: 'Avg Local Latency', val: `${info.stats.avgLatencyMs} ms`, sub: `${info.stats.localHandled} local · ${info.stats.cacheHits} cache` },
          ].map((m) => (
            <div key={m.label} className="bg-[var(--zk-surface)] px-4 py-2.5">
              <div className="text-[11px] uppercase tracking-wider text-[var(--zk-muted)]">{m.label}</div>
              <div className="font-mono text-base font-semibold tabular-nums text-[var(--zk-text)]">{m.val}</div>
              <div className="text-[11px] text-[var(--zk-muted)]">{m.sub}</div>
            </div>
          ))}
        </div>

        {/* Tab Bar */}
        <nav className="flex items-center gap-1 overflow-x-auto border-b border-[var(--zk-border)] bg-[var(--zk-surface)] px-3 sm:px-6">
          {(
            [
              { id: 'playground', label: 'API Playground', icon: Play },
              { id: 'training', label: 'Self-Training Studio', icon: FlaskConical },
              { id: 'ontology', label: 'Ontology & Memory', icon: Layers },
              { id: 'export', label: 'Export & QLoRA Guide', icon: Download },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-xs sm:text-sm font-medium transition-colors ${
                  active
                    ? 'border-[var(--zk-accent)] text-[var(--zk-accent)]'
                    : 'border-transparent text-[var(--zk-muted)] hover:text-[var(--zk-text)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </nav>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {tab === 'playground' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 space-y-4">
                <div className="rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] p-4">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--zk-muted)]">REST Endpoints</span>
                    <div className="inline-flex rounded-lg border border-[var(--zk-border)] p-0.5 text-[11px]">
                      <button
                        onClick={() => setPgMode('local')}
                        className={`rounded-md px-2 py-1 font-medium transition-colors ${
                          pgMode === 'local' ? 'bg-[var(--zk-accent)] text-white' : 'text-[var(--zk-muted)]'
                        }`}
                      >
                        In-Browser
                      </button>
                      <button
                        onClick={() => setPgMode('server')}
                        className={`rounded-md px-2 py-1 font-medium transition-colors ${
                          pgMode === 'server' ? 'bg-[var(--zk-accent)] text-white' : 'text-[var(--zk-muted)]'
                        }`}
                      >
                        REST /api/v1
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {ENDPOINTS.map((ep) => (
                      <button
                        key={ep.id}
                        onClick={() => {
                          setSelectedEndpoint(ep.id);
                          if (ep.id === 'math') setPgInput('(6.626e-34 * 3e8) / 500e-9');
                          if (ep.id === 'classify') setPgInput('Compare mitosis vs meiosis with exam flashcards');
                          if (ep.id === 'ask') setPgInput('Explain entropy and why Gibbs free energy predicts spontaneity');
                        }}
                        className={`w-full flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                          selectedEndpoint === ep.id
                            ? 'border-[var(--zk-accent)] bg-[var(--zk-accent)]/10 text-[var(--zk-text)]'
                            : 'border-[var(--zk-border)] hover:bg-[var(--zk-surface-2)] text-[var(--zk-muted)]'
                        }`}
                      >
                        <span className="font-mono text-[10px] font-semibold uppercase text-[var(--zk-accent)]">{ep.method}</span>
                        <div className="min-w-0 flex-1">
                          <div className="font-mono truncate text-[var(--zk-text)]">{ep.path.replace('/api/v1/zink-core', '')}</div>
                          <div className="truncate text-[11px] text-[var(--zk-muted)]">{ep.desc}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--zk-muted)]">cURL Example</span>
                    <button
                      onClick={() => copyText(curlSnippet, 'curl')}
                      className="flex items-center gap-1 text-[11px] text-[var(--zk-accent)] hover:underline"
                    >
                      {copiedId === 'curl' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedId === 'curl' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="overflow-x-auto rounded-lg bg-[var(--zk-bg)] border border-[var(--zk-border)] p-2.5 font-mono text-[11px] text-[var(--zk-text)]">
                    {curlSnippet}
                  </pre>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-4">
                <div className="rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] p-4 space-y-3">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--zk-muted)]">
                    Request Input
                  </label>
                  <textarea
                    value={pgInput}
                    onChange={(e) => setPgInput(e.target.value)}
                    rows={3}
                    placeholder="Ask a question, test a math expression, paste a lecture snippet..."
                    className="w-full rounded-xl border border-[var(--zk-border)] bg-[var(--zk-bg)] px-3 py-2 text-sm focus:border-[var(--zk-accent)] focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs text-[var(--zk-muted)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pgAllowCloud}
                        onChange={(e) => setPgAllowCloud(e.target.checked)}
                        className="rounded border-[var(--zk-border)]"
                      />
                      Allow Cloud Escalation if confidence is low (REST mode only)
                    </label>
                    <button
                      onClick={runPlayground}
                      disabled={pgRunning}
                      className="flex items-center gap-2 rounded-xl bg-[var(--zk-accent)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {pgRunning ? 'Running…' : 'Execute Request'}
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--zk-muted)]">JSON Response</span>
                    {pgMeta && (
                      <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-[var(--zk-muted)]">
                        <span className={pgMeta.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                          {pgMeta.engine}
                        </span>
                        <span>·</span>
                        <span>{pgMeta.latencyMs} ms</span>
                      </div>
                    )}
                  </div>
                  <pre className="max-h-[340px] overflow-auto rounded-lg border border-[var(--zk-border)] bg-[var(--zk-bg)] p-3 font-mono text-[11px] leading-relaxed text-[var(--zk-text)]">
                    {pgOutput || '// Click "Execute Request" to inspect live output from ZiinK Core v2.'}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {tab === 'training' && (
            <div className="space-y-5">
              {/* Top Controls Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={handleHarvestWorkspace}
                    className="flex items-center gap-1.5 rounded-xl border border-[var(--zk-border)] bg-[var(--zk-bg)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--zk-surface-2)]"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[var(--zk-accent)]" />
                    Auto-Harvest Workspace ({workspaceHarvestItems.length} items)
                  </button>
                  <button
                    onClick={handleRetrain}
                    className="flex items-center gap-1.5 rounded-xl bg-[var(--zk-accent)] px-3.5 py-2 text-xs font-medium text-white hover:opacity-90"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retrain & Validate All Heads
                  </button>
                  <button
                    onClick={handleResetEngine}
                    className="flex items-center gap-1.5 rounded-xl border border-[var(--zk-border)] px-3 py-2 text-xs text-[var(--zk-muted)] hover:text-rose-500"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Defaults
                  </button>
                </div>
                {trainStatus && <div className="text-xs text-emerald-600 dark:text-emerald-400">{trainStatus}</div>}
              </div>

              {/* Hyperparameters + Add Sample */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-6 rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] p-4 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--zk-muted)] flex items-center gap-1.5">
                    <Activity className="h-3.5 w-3.5" /> Hyperparameter Tuning
                  </h3>
                  {(
                    [
                      { key: 'epochs', label: 'Perceptron Epochs', min: 3, max: 30, step: 1 },
                      { key: 'learningRate', label: 'Learning Rate', min: 0.05, max: 1.0, step: 0.05 },
                      { key: 'laplaceAlpha', label: 'MNB Laplace Smoothing', min: 0.1, max: 2.0, step: 0.1 },
                      { key: 'nbBlend', label: 'Ensemble Blend (MNB vs Perceptron)', min: 0, max: 1, step: 0.05 },
                      { key: 'bm25Weight', label: 'RAG Blend (BM25 vs 192-d Vector)', min: 0.2, max: 0.85, step: 0.05 },
                      { key: 'confidenceThreshold', label: 'Escalation Confidence Threshold', min: 0.2, max: 0.85, step: 0.02 },
                    ] as const
                  ).map((s) => (
                    <div key={s.key} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-[var(--zk-text)]">{s.label}</span>
                        <span className="font-mono tabular-nums text-[var(--zk-accent)]">{hp[s.key]}</span>
                      </div>
                      <input
                        type="range"
                        min={s.min}
                        max={s.max}
                        step={s.step}
                        value={hp[s.key]}
                        onChange={(e) => setHp((prev) => ({ ...prev, [s.key]: Number(e.target.value) }))}
                        className="w-full accent-[var(--zk-accent)]"
                      />
                    </div>
                  ))}
                </div>

                <div className="lg:col-span-6 rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] p-4 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--zk-muted)] flex items-center gap-1.5">
                    <Plus className="h-3.5 w-3.5" /> Teach New Labeled Example
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={newSampleTask}
                      onChange={(e) => {
                        const next = e.target.value as TaskName;
                        setNewSampleTask(next);
                        setNewSampleLabel(next === 'intent' ? 'explain' : next === 'domain' ? 'physics' : 'intermediate');
                      }}
                      className="rounded-lg border border-[var(--zk-border)] bg-[var(--zk-bg)] px-2.5 py-2 text-xs"
                    >
                      <option value="intent">Task: Intent</option>
                      <option value="domain">Task: Domain</option>
                      <option value="difficulty">Task: Difficulty</option>
                    </select>
                    <select
                      value={newSampleLabel}
                      onChange={(e) => setNewSampleLabel(e.target.value)}
                      className="rounded-lg border border-[var(--zk-border)] bg-[var(--zk-bg)] px-2.5 py-2 text-xs"
                    >
                      {labelChoices.map((l) => (
                        <option key={l} value={l}>
                          {l.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    value={newSampleText}
                    onChange={(e) => setNewSampleText(e.target.value)}
                    rows={3}
                    placeholder="Enter a realistic prompt or passage to teach ZiinK Core v2..."
                    className="w-full rounded-lg border border-[var(--zk-border)] bg-[var(--zk-bg)] px-3 py-2 text-xs focus:border-[var(--zk-accent)] focus:outline-none"
                  />
                  <button
                    onClick={handleAddSample}
                    disabled={!newSampleText.trim()}
                    className="w-full rounded-xl bg-[var(--zk-accent)] px-3 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-40"
                  >
                    Add Sample & Retrain
                  </button>
                  <div className="text-[11px] text-[var(--zk-muted)]">
                    Built-in corpus: 362 balanced samples · Your added / harvested samples: {userSamples.length}
                  </div>
                </div>
              </div>

              {/* Validation & Confusion Matrix */}
              <div className="rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {(['intent', 'domain', 'difficulty'] as TaskName[]).map((t) => (
                      <button
                        key={t}
                        onClick={() => setEvalTask(t)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                          evalTask === t
                            ? 'bg-[var(--zk-accent)] text-white'
                            : 'border border-[var(--zk-border)] text-[var(--zk-muted)] hover:text-[var(--zk-text)]'
                        }`}
                      >
                        {t} ({Math.round(evals[t].accuracy * 100)}%)
                      </button>
                    ))}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-[var(--zk-muted)]">
                    Train: {activeEval.trainCount} · Holdout Val: {activeEval.valCount} · Macro-F1: {activeEval.macroF1.toFixed(3)}
                  </div>
                </div>

                {/* Confusion Matrix */}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11px] font-mono tabular-nums">
                    <thead>
                      <tr>
                        <th className="p-1.5 text-left text-[var(--zk-muted)]">True \ Pred</th>
                        {activeEval.labels.map((l) => (
                          <th key={l} className="p-1.5 text-center text-[var(--zk-muted)] whitespace-nowrap">
                            {l.slice(0, 6)}
                          </th>
                        ))}
                        <th className="p-1.5 text-right text-[var(--zk-muted)]">F1</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeEval.confusionMatrix.map((row, r) => (
                        <tr key={activeEval.labels[r]} className="border-t border-[var(--zk-border)]/60">
                          <td className="p-1.5 font-semibold whitespace-nowrap">{activeEval.labels[r].replace(/_/g, ' ')}</td>
                          {row.map((val, c) => {
                            const diag = r === c;
                            const bg =
                              val === 0
                                ? ''
                                : diag
                                  ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-semibold'
                                  : 'bg-rose-500/20 text-rose-700 dark:text-rose-300';
                            return (
                              <td key={c} className={`p-1.5 text-center ${bg}`}>
                                {val}
                              </td>
                            );
                          })}
                          <td className="p-1.5 text-right font-semibold text-[var(--zk-accent)]">
                            {activeEval.perClass[r]?.f1.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Top Weighted Tokens */}
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--zk-muted)] mb-2">
                    Top Learned Predictive Features ({evalTask})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {topTokens.slice(0, 9).map((cls) => (
                      <div key={cls.label} className="rounded-lg border border-[var(--zk-border)] bg-[var(--zk-bg)] p-2.5 text-xs">
                        <div className="font-semibold capitalize mb-1">{cls.label.replace(/_/g, ' ')}</div>
                        <div className="text-[11px] font-mono text-[var(--zk-muted)] leading-relaxed">
                          {cls.tokens.length > 0
                            ? cls.tokens.map((t) => `${t.token} (+${t.weight})`).join(' · ')
                            : 'No positive weights yet'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'ontology' && (
            <div className="space-y-4">
              {/* Add Cluster */}
              <div className="rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] p-4 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-3">
                  <label className="block text-[11px] text-[var(--zk-muted)] mb-1">Domain</label>
                  <select
                    value={newClusterDomain}
                    onChange={(e) => setNewClusterDomain(e.target.value)}
                    className="w-full rounded-lg border border-[var(--zk-border)] bg-[var(--zk-bg)] px-2.5 py-2 text-xs"
                  >
                    {DOMAIN_LABELS.map((d) => (
                      <option key={d} value={d}>{d.replace(/_/g, ' ')}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] text-[var(--zk-muted)] mb-1">Canonical Concept</label>
                  <input
                    value={newClusterCanonical}
                    onChange={(e) => setNewClusterCanonical(e.target.value)}
                    placeholder="e.g. photosynthesis"
                    className="w-full rounded-lg border border-[var(--zk-border)] bg-[var(--zk-bg)] px-2.5 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] text-[var(--zk-muted)] mb-1">Synonyms (comma-separated)</label>
                  <input
                    value={newClusterTerms}
                    onChange={(e) => setNewClusterTerms(e.target.value)}
                    placeholder="chloroplast, rubisco, light reaction"
                    className="w-full rounded-lg border border-[var(--zk-border)] bg-[var(--zk-bg)] px-2.5 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    onClick={handleAddCluster}
                    className="w-full rounded-lg bg-[var(--zk-accent)] px-3 py-2 text-xs font-medium text-white hover:opacity-90"
                  >
                    Add Cluster
                  </button>
                </div>
              </div>

              {/* Filter */}
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={ontSearch}
                  onChange={(e) => setOntSearch(e.target.value)}
                  placeholder="Search concept clusters or terms…"
                  className="flex-1 min-w-[200px] rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] px-3 py-2 text-xs"
                />
                <select
                  value={ontDomainFilter}
                  onChange={(e) => setOntDomainFilter(e.target.value)}
                  className="rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] px-3 py-2 text-xs"
                >
                  <option value="all">All domains ({info.ontologyClusters})</option>
                  {DOMAIN_LABELS.map((d) => (
                    <option key={d} value={d}>{d.replace(/_/g, ' ')}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {filteredClusters.slice(0, 60).map((c) => (
                  <div key={c.id} className="rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] p-3 flex flex-col gap-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold">{c.canonical.replace(/_/g, ' ')}</div>
                        <div className="text-[10px] uppercase tracking-wider text-[var(--zk-accent)]">{c.domain.replace(/_/g, ' ')}</div>
                      </div>
                      <button
                        onClick={() => handleRemoveCluster(c.id)}
                        aria-label={`Remove ${c.canonical}`}
                        className="text-[var(--zk-muted)] hover:text-rose-500 p-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="text-[11px] text-[var(--zk-muted)] leading-relaxed">{c.terms.join(' · ')}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'export' && (
            <div className="space-y-5">
              {/* Honest Scope Notice */}
              <div className="rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] p-4 flex items-start gap-3">
                <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
                <div className="space-y-1 text-xs leading-relaxed text-[var(--zk-muted)]">
                  <div className="font-semibold text-[var(--zk-text)]">What ZiinK Core v2 Is — and How It Grows</div>
                  <p>
                    Today, ZiinK Core v2 is a real, trainable 7-module statistical/vector/NLP ensemble that runs in 0–20 ms with zero GPUs and zero external API keys. It cannot replace a 70B-parameter LLM for open-ended essays or live internet knowledge — use the optional <strong>Auto-Hybrid</strong> escalation for those. When you are ready to train your own private neural model, export your curated JSONL dataset below and run the QLoRA recipe.
                  </p>
                </div>
              </div>

              {/* Export Buttons */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <Database className="h-4 w-4 text-[var(--zk-accent)]" /> Model Weight Snapshot
                  </div>
                  <p className="text-[11px] text-[var(--zk-muted)]">
                    Back up or share your trained MNB + Perceptron weights, hyperparameters, ontology & custom samples as JSON.
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        downloadFile('zink_core_v2_weights.json', JSON.stringify(brain.exportState(), null, 2));
                        setExportStatus('Exported zink_core_v2_weights.json');
                      }}
                      className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-[var(--zk-accent)] px-3 py-2 text-xs font-medium text-white"
                    >
                      <Download className="h-3.5 w-3.5" /> Export JSON
                    </button>
                    <label className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border border-[var(--zk-border)] px-3 py-2 text-xs font-medium cursor-pointer hover:bg-[var(--zk-surface-2)]">
                      <Upload className="h-3.5 w-3.5" /> Import
                      <input type="file" accept=".json" onChange={handleImportWeights} className="hidden" />
                    </label>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <BookOpen className="h-4 w-4 text-[var(--zk-accent)]" /> ChatML Fine-Tuning JSONL
                  </div>
                  <p className="text-[11px] text-[var(--zk-muted)]">
                    Standard OpenAI/Unsloth/TRL messages format for fine-tuning Qwen, Llama, Mistral, or Gemma via LoRA/QLoRA.
                  </p>
                  <button
                    onClick={() => {
                      downloadFile('zink_core_chatml.jsonl', brain.classifier.exportJsonl('chatml'), 'application/jsonl');
                      setExportStatus(`Exported ${info.trainingSamples} rows to zink_core_chatml.jsonl`);
                    }}
                    className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-[var(--zk-accent)] px-3 py-2 text-xs font-medium text-white"
                  >
                    <Download className="h-3.5 w-3.5" /> Download ChatML ({info.trainingSamples})
                  </button>
                </div>

                <div className="rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <Layers className="h-4 w-4 text-[var(--zk-accent)]" /> Alpaca Format JSONL
                  </div>
                  <p className="text-[11px] text-[var(--zk-muted)]">
                    Classic instruction/input/output JSONL schema compatible with Axolotl, LLaMA-Factory & custom PyTorch loaders.
                  </p>
                  <button
                    onClick={() => {
                      downloadFile('zink_core_alpaca.jsonl', brain.classifier.exportJsonl('alpaca'), 'application/jsonl');
                      setExportStatus(`Exported ${info.trainingSamples} rows to zink_core_alpaca.jsonl`);
                    }}
                    className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-[var(--zk-border)] px-3 py-2 text-xs font-medium hover:bg-[var(--zk-surface-2)]"
                  >
                    <Download className="h-3.5 w-3.5" /> Download Alpaca ({info.trainingSamples})
                  </button>
                </div>
              </div>

              {exportStatus && <div className="text-xs text-emerald-600 dark:text-emerald-400">{exportStatus}</div>}

              {/* Copyable QLoRA Script */}
              <div className="rounded-xl border border-[var(--zk-border)] bg-[var(--zk-surface)] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--zk-muted)]">
                    Python QLoRA Upgrade Recipe (Colab / Local GPU)
                  </h4>
                  <button
                    onClick={() => copyText(PYTHON_QLORA_GUIDE, 'qlora')}
                    className="flex items-center gap-1 text-xs text-[var(--zk-accent)] hover:underline"
                  >
                    {copiedId === 'qlora' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedId === 'qlora' ? 'Copied' : 'Copy script'}
                  </button>
                </div>
                <pre className="max-h-[300px] overflow-auto rounded-lg border border-[var(--zk-border)] bg-[var(--zk-bg)] p-3 font-mono text-[11px] leading-relaxed text-[var(--zk-text)]">
                  {PYTHON_QLORA_GUIDE}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
