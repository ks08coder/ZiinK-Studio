/**
 * Zero-API-key, 100% browser-local generative LLM powered by @mlc-ai/web-llm (WebGPU).
 * Dynamically imports @mlc-ai/web-llm only when a user loads a model so the main app
 * bundle stays fast and lightweight on every device.
 */

export interface BrowserLlmModelOption {
  id: string;
  label: string;
  shortLabel: string;
  sizeNote: string;
  vramNote: string;
  description: string;
}

export const BROWSER_LLM_MODELS: BrowserLlmModelOption[] = [
  {
    id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC',
    label: 'Llama 3.2 1B (Fast)',
    shortLabel: '1B Fast',
    sizeNote: '~0.7 GB',
    vramNote: '~880 MB VRAM',
    description: 'Fastest download & replies; great for quick summaries and Q&A.',
  },
  {
    id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
    label: 'Qwen 2.5 1.5B (Balanced)',
    shortLabel: '1.5B Balanced',
    sizeNote: '~1.0 GB',
    vramNote: '~1.6 GB VRAM',
    description: 'Best balance of quality, citation following, and natural writing.',
  },
  {
    id: 'Llama-3.2-3B-Instruct-q4f16_1-MLC',
    label: 'Llama 3.2 3B (Smart)',
    shortLabel: '3B Smart',
    sizeNote: '~1.9 GB',
    vramNote: '~2.3 GB VRAM',
    description: 'Strongest reasoning and podcast scripts on laptops with WebGPU.',
  },
];

export const DEFAULT_BROWSER_LLM_MODEL_ID = 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC';

const MODEL_PREF_KEY = 'zink_browser_llm_model_v1';

export type BrowserLlmPhase = 'idle' | 'unsupported' | 'loading' | 'ready' | 'error';

export interface BrowserLlmStatus {
  phase: BrowserLlmPhase;
  modelId: string;
  progress: number; // 0..100
  message: string;
  error?: string;
}

type WebLlmEngineLike = {
  chat: {
    completions: {
      create: (params: {
        messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
        temperature?: number;
        max_tokens?: number;
      }) => Promise<{ choices: Array<{ message?: { content?: string | null } }> }>;
    };
  };
  unload?: () => Promise<void>;
  interruptGenerate?: () => void;
};

let engineInstance: WebLlmEngineLike | null = null;
let loadingPromise: Promise<WebLlmEngineLike> | null = null;
let currentStatus: BrowserLlmStatus = {
  phase: 'idle',
  modelId: getPreferredBrowserLlmModelId(),
  progress: 0,
  message: 'Free in-browser AI ready to download (cached after first load).',
};
const listeners = new Set<(s: BrowserLlmStatus) => void>();

export function getPreferredBrowserLlmModelId(): string {
  try {
    const saved = localStorage.getItem(MODEL_PREF_KEY);
    if (saved && BROWSER_LLM_MODELS.some((m) => m.id === saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_BROWSER_LLM_MODEL_ID;
}

export function setPreferredBrowserLlmModelId(modelId: string): void {
  if (!BROWSER_LLM_MODELS.some((m) => m.id === modelId)) return;
  try {
    localStorage.setItem(MODEL_PREF_KEY, modelId);
  } catch {
    // ignore
  }
  if (currentStatus.phase === 'idle' || currentStatus.phase === 'error') {
    setStatus({ ...currentStatus, modelId });
  }
}

function setStatus(next: BrowserLlmStatus): void {
  currentStatus = next;
  listeners.forEach((fn) => {
    try {
      fn(next);
    } catch {
      // ignore listener errors
    }
  });
}

export function getBrowserLlmStatus(): BrowserLlmStatus {
  return currentStatus;
}

export function subscribeBrowserLlmStatus(fn: (s: BrowserLlmStatus) => void): () => void {
  listeners.add(fn);
  fn(currentStatus);
  return () => listeners.delete(fn);
}

export function isBrowserLlmReady(): boolean {
  return currentStatus.phase === 'ready' && engineInstance !== null;
}

export async function isWebGpuSupported(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown | null> } }).gpu;
  if (!gpu || typeof gpu.requestAdapter !== 'function') return false;
  try {
    const adapter = await gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

export async function loadBrowserLlm(modelId?: string): Promise<WebLlmEngineLike> {
  const targetId =
    modelId && BROWSER_LLM_MODELS.some((m) => m.id === modelId)
      ? modelId
      : getPreferredBrowserLlmModelId();

  setPreferredBrowserLlmModelId(targetId);

  if (engineInstance && currentStatus.phase === 'ready' && currentStatus.modelId === targetId) {
    return engineInstance;
  }
  if (loadingPromise && currentStatus.modelId === targetId) {
    return loadingPromise;
  }

  const supported = await isWebGpuSupported();
  if (!supported) {
    const msg = 'WebGPU is unavailable on this browser/device. Use Chrome/Edge desktop or the instant Local RAG engine.';
    setStatus({
      phase: 'unsupported',
      modelId: targetId,
      progress: 0,
      message: msg,
      error: msg,
    });
    throw new Error(msg);
  }

  if (engineInstance) {
    try {
      await engineInstance.unload?.();
    } catch {
      // ignore unload failure
    }
    engineInstance = null;
  }

  setStatus({
    phase: 'loading',
    modelId: targetId,
    progress: 2,
    message: 'Initializing WebGPU engine…',
  });

  loadingPromise = (async () => {
    try {
      const webllm = await import('@mlc-ai/web-llm');
      const engine = await webllm.CreateMLCEngine(targetId, {
        initProgressCallback: (report: { progress?: number; text?: string }) => {
          const pct = Math.max(0, Math.min(100, Math.round((report.progress ?? 0) * 100)));
          const cleanText = String(report.text || 'Loading model weights…').slice(0, 120);
          setStatus({
            phase: 'loading',
            modelId: targetId,
            progress: pct,
            message: cleanText,
          });
        },
      });
      engineInstance = engine as unknown as WebLlmEngineLike;
      const meta = BROWSER_LLM_MODELS.find((m) => m.id === targetId);
      setStatus({
        phase: 'ready',
        modelId: targetId,
        progress: 100,
        message: `${meta?.label || targetId} loaded locally on GPU.`,
      });
      return engineInstance;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not load in-browser LLM.';
      setStatus({
        phase: 'error',
        modelId: targetId,
        progress: 0,
        message,
        error: message,
      });
      throw err;
    } finally {
      loadingPromise = null;
    }
  })();

  return loadingPromise;
}

export async function unloadBrowserLlm(): Promise<void> {
  if (engineInstance) {
    try {
      await engineInstance.unload?.();
    } catch {
      // ignore
    }
    engineInstance = null;
  }
  setStatus({
    phase: 'idle',
    modelId: getPreferredBrowserLlmModelId(),
    progress: 0,
    message: 'Unloaded from GPU memory.',
  });
}

export function interruptBrowserLlm(): void {
  try {
    engineInstance?.interruptGenerate?.();
  } catch {
    // ignore
  }
}

export async function generateWithBrowserLlm(params: {
  systemPrompt: string;
  userPrompt: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
}): Promise<string> {
  if (!engineInstance || currentStatus.phase !== 'ready') {
    throw new Error('In-browser LLM is not loaded yet.');
  }
  if (params.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const onAbort = () => interruptBrowserLlm();
  params.signal?.addEventListener('abort', onAbort, { once: true });

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: params.systemPrompt },
    ...(params.history || []).slice(-6).map((h) => ({
      role: h.role,
      content: h.text.slice(0, 1200),
    })),
    { role: 'user', content: params.userPrompt },
  ];

  try {
    const completion = await engineInstance.chat.completions.create({
      messages,
      temperature: params.temperature ?? 0.35,
      max_tokens: params.maxTokens ?? 700,
    });
    const text = completion.choices?.[0]?.message?.content?.trim() || '';
    if (!text) throw new Error('In-browser LLM returned an empty response.');
    return text;
  } finally {
    params.signal?.removeEventListener('abort', onAbort);
  }
}
