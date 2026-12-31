/**
 * ZiinK Core v2 — Modules 4 & 5: Dual-Ensemble Classifier & Self-Training Engine
 * -----------------------------------------------------------------------------
 * Combines:
 *   1. Multinomial Naive Bayes (calibrated log-posterior probabilities)
 *   2. L2-Regularized Averaged Multi-Class Perceptron (discriminative linear weights)
 *
 * Includes real stratified holdout validation, per-class Precision/Recall/F1,
 * Macro-F1, Confusion Matrix, top predictive tokens, hyperparameter tuning,
 * JSON weight snapshot export/import, and ChatML/Alpaca JSONL dataset export.
 *
 * Pure TypeScript, zero external dependencies. Runs identically in Node & Browser.
 */

import { BUILTIN_TRAINING_CORPUS, TrainingSample } from './dataset.ts';
import { extractFeatures } from './ontology.ts';

export type TaskName = 'intent' | 'domain' | 'difficulty';

export interface HyperParams {
  laplaceAlpha: number;       // MNB smoothing (default 0.6)
  learningRate: number;       // Perceptron step size (default 0.35)
  epochs: number;             // Training epochs (default 14)
  l2Penalty: number;          // L2 weight decay per epoch (default 0.004)
  nbBlend: number;            // Ensemble weight for MNB vs Perceptron (0..1, default 0.45)
  holdoutRatio: number;       // Validation split fraction (0.1..0.4, default 0.25)
  confidenceThreshold: number;// Router escalation threshold (0.2..0.85, default 0.42)
  bm25Weight: number;         // Hybrid retrieval lexical vs vector blend (0.2..0.85, default 0.58)
}

export const DEFAULT_HYPERPARAMS: HyperParams = {
  laplaceAlpha: 0.6,
  learningRate: 0.35,
  epochs: 14,
  l2Penalty: 0.004,
  nbBlend: 0.45,
  holdoutRatio: 0.25,
  confidenceThreshold: 0.42,
  bm25Weight: 0.58,
};

export interface ClassMetrics {
  label: string;
  support: number;
  precision: number;
  recall: number;
  f1: number;
}

export interface TaskEvaluation {
  task: TaskName;
  totalSamples: number;
  trainCount: number;
  valCount: number;
  accuracy: number;
  macroF1: number;
  labels: string[];
  perClass: ClassMetrics[];
  confusionMatrix: number[][]; // [trueIdx][predIdx]
}

export interface PredictionResult {
  label: string;
  confidence: number;
  scores: Array<{ label: string; score: number }>;
}

export interface TopTokenWeight {
  label: string;
  tokens: Array<{ token: string; weight: number }>;
}

interface SerializedTaskModel {
  labels: string[];
  vocab: string[];
  // MNB stats
  classCounts: Record<string, number>;
  classTotalFeats: Record<string, number>;
  featCounts: Record<string, Record<string, number>>;
  totalDocs: number;
  // Averaged Perceptron weights
  percWeights: Record<string, Record<string, number>>;
  percBias: Record<string, number>;
}

export interface SerializedEnsembleSnapshot {
  version: string;
  trainedAt: string;
  hyperParams: HyperParams;
  sampleCount: number;
  models: Record<TaskName, SerializedTaskModel>;
  evaluations: Record<TaskName, TaskEvaluation>;
}

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function softmax(logits: number[]): number[] {
  if (logits.length === 0) return [];
  const max = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(Math.max(-30, Math.min(30, v - max))));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

class DualTaskModel {
  labels: string[] = [];
  private vocabSet = new Set<string>();
  // MNB
  private classCounts = new Map<string, number>();
  private classTotalFeats = new Map<string, number>();
  private featCounts = new Map<string, Map<string, number>>();
  private totalDocs = 0;
  // Perceptron (averaged)
  private percWeights = new Map<string, Map<string, number>>();
  private percBias = new Map<string, number>();

  fit(samples: TrainingSample[], hp: HyperParams) {
    this.labels = Array.from(new Set(samples.map((s) => s.label))).sort();
    this.vocabSet.clear();
    this.classCounts.clear();
    this.classTotalFeats.clear();
    this.featCounts.clear();
    this.percWeights.clear();
    this.percBias.clear();
    this.totalDocs = samples.length;

    if (this.labels.length === 0 || samples.length === 0) return;

    for (const label of this.labels) {
      this.classCounts.set(label, 0);
      this.classTotalFeats.set(label, 0);
      this.featCounts.set(label, new Map());
      this.percWeights.set(label, new Map());
      this.percBias.set(label, 0);
    }

    // Build dense integer feature vocabulary for fast typed-array training
    const featToId = new Map<string, number>();
    const idToFeat: string[] = [];
    const labelToId = new Map<string, number>();
    for (let li = 0; li < this.labels.length; li++) {
      labelToId.set(this.labels[li], li);
    }

    const encoded = samples.map((s) => {
      const feats = extractFeatures(s.text);
      const tf = new Map<number, number>();
      for (const f of feats) {
        let fid = featToId.get(f);
        if (fid === undefined) {
          fid = idToFeat.length;
          featToId.set(f, fid);
          idToFeat.push(f);
          this.vocabSet.add(f);
        }
        tf.set(fid, (tf.get(fid) || 0) + 1);
      }
      // L2-normalized feature arrays for stable, allocation-free perceptron updates
      let normSq = 0;
      for (const v of tf.values()) normSq += v * v;
      const norm = Math.sqrt(normSq) || 1;
      const fIds = new Int32Array(tf.size);
      const fVals = new Float32Array(tf.size);
      let k = 0;
      for (const [fid, cnt] of tf.entries()) {
        fIds[k] = fid;
        fVals[k] = cnt / norm;
        k += 1;
      }
      return { label: s.label, labelIdx: labelToId.get(s.label) ?? 0, feats, fIds, fVals };
    });

    // 1. Fit Multinomial Naive Bayes
    for (const ex of encoded) {
      this.classCounts.set(ex.label, (this.classCounts.get(ex.label) || 0) + 1);
      const fc = this.featCounts.get(ex.label)!;
      let tot = this.classTotalFeats.get(ex.label) || 0;
      for (const f of ex.feats) {
        fc.set(f, (fc.get(f) || 0) + 1);
        tot += 1;
      }
      this.classTotalFeats.set(ex.label, tot);
    }

    // 2. Fit L2-Regularized Averaged Multi-Class Perceptron using dense typed arrays
    const C = this.labels.length;
    const V = idToFeat.length;
    const epochs = Math.min(Math.max(Math.round(hp.epochs), 3), 40);
    const lr = Math.min(Math.max(hp.learningRate, 0.05), 1.5);
    const l2 = Math.min(Math.max(hp.l2Penalty, 0), 0.08);

    const weights = Array.from({ length: C }, () => new Float64Array(V));
    const wSum = Array.from({ length: C }, () => new Float64Array(V));
    const wAvgAcc = Array.from({ length: C }, () => new Float64Array(V));
    const bias = new Float64Array(C);
    const bSum = new Float64Array(C);
    const bAvgAcc = new Float64Array(C);

    const totalSteps = epochs * encoded.length;
    let step = 0;
    const indices = new Int32Array(encoded.length);
    for (let i = 0; i < encoded.length; i++) indices[i] = i;

    for (let ep = 0; ep < epochs; ep++) {
      // Deterministic, allocation-free Fisher-Yates shuffle
      let seed = ((ep + 1) * 2654435761) >>> 0;
      for (let i = indices.length - 1; i > 0; i--) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const j = seed % (i + 1);
        const tmp = indices[i];
        indices[i] = indices[j];
        indices[j] = tmp;
      }

      for (let idxPos = 0; idxPos < indices.length; idxPos++) {
        const ex = encoded[indices[idxPos]];
        const fIds = ex.fIds;
        const fVals = ex.fVals;
        const fLen = fIds.length;
        step += 1;

        let bestIdx = 0;
        let bestScore = -Infinity;
        for (let ci = 0; ci < C; ci++) {
          const w = weights[ci];
          let s = bias[ci];
          for (let fi = 0; fi < fLen; fi++) {
            s += w[fIds[fi]] * fVals[fi];
          }
          if (s > bestScore) {
            bestScore = s;
            bestIdx = ci;
          }
        }

        if (bestIdx !== ex.labelIdx) {
          const tIdx = ex.labelIdx;
          const wTrue = weights[tIdx];
          const wPred = weights[bestIdx];
          const cTrue = wSum[tIdx];
          const cPred = wSum[bestIdx];
          const rem = totalSteps - step + 1;
          for (let fi = 0; fi < fLen; fi++) {
            const fid = fIds[fi];
            const d = lr * fVals[fi];
            wTrue[fid] += d;
            wPred[fid] -= d;
            cTrue[fid] += d * rem;
            cPred[fid] -= d * rem;
          }
          const db = lr * 0.25;
          bias[tIdx] += db;
          bias[bestIdx] -= db;
          bSum[tIdx] += db * rem;
          bSum[bestIdx] -= db * rem;
        }
      }

      // L2 decay + epoch snapshot blend
      const epWeight = (ep + 1) / ((epochs * (epochs + 1)) / 2);
      if (l2 > 0) {
        const keep = Math.max(0.5, 1 - l2);
        for (let ci = 0; ci < C; ci++) {
          const w = weights[ci];
          const wa = wAvgAcc[ci];
          for (let fi = 0; fi < V; fi++) {
            const decayed = w[fi] * keep;
            w[fi] = decayed;
            if (decayed !== 0) wa[fi] += decayed * epWeight;
          }
          bAvgAcc[ci] += bias[ci] * epWeight;
        }
      } else {
        for (let ci = 0; ci < C; ci++) {
          const w = weights[ci];
          const wa = wAvgAcc[ci];
          for (let fi = 0; fi < V; fi++) {
            if (w[fi] !== 0) wa[fi] += w[fi] * epWeight;
          }
          bAvgAcc[ci] += bias[ci] * epWeight;
        }
      }
    }

    // Store final L2-damped averaged weights back into sparse Maps
    for (let ci = 0; ci < C; ci++) {
      const label = this.labels[ci];
      const wAvg = new Map<string, number>();
      const wa = wAvgAcc[ci];
      const ws = wSum[ci];
      for (let fi = 0; fi < V; fi++) {
        const blended = l2 > 0 ? wa[fi] : ws[fi] / Math.max(1, totalSteps);
        if (blended > 1e-4 || blended < -1e-4) {
          wAvg.set(idToFeat[fi], blended);
        }
      }
      this.percWeights.set(label, wAvg);
      const bVal = l2 > 0 ? bAvgAcc[ci] : bSum[ci] / Math.max(1, totalSteps);
      this.percBias.set(label, bVal);
    }
  }

  predict(text: string, hp: HyperParams): PredictionResult {
    if (this.labels.length === 0) {
      return { label: 'unknown', confidence: 0, scores: [] };
    }
    const feats = extractFeatures(text);
    const vocabSize = Math.max(1, this.vocabSet.size);
    const alpha = Math.min(Math.max(hp.laplaceAlpha, 0.05), 3.0);

    // 1. MNB log-likelihoods
    const nbLogits: number[] = [];
    for (const label of this.labels) {
      const prior = ((this.classCounts.get(label) || 0) + alpha) / (this.totalDocs + alpha * this.labels.length);
      let logP = Math.log(prior);
      const fc = this.featCounts.get(label)!;
      const denom = (this.classTotalFeats.get(label) || 0) + alpha * vocabSize;
      for (const f of feats) {
        if (!this.vocabSet.has(f)) continue;
        logP += Math.log(((fc.get(f) || 0) + alpha) / denom);
      }
      // Temperature-soften so long queries don't collapse to 1.0 overconfidently
      nbLogits.push(logP * 0.65);
    }
    const nbProbs = softmax(nbLogits);

    // 2. Perceptron normalized dot-product scores
    const tf = new Map<string, number>();
    for (const f of feats) tf.set(f, (tf.get(f) || 0) + 1);
    let normSq = 0;
    for (const v of tf.values()) normSq += v * v;
    const norm = Math.sqrt(normSq) || 1;

    const pLogits: number[] = [];
    for (const label of this.labels) {
      const w = this.percWeights.get(label)!;
      let s = this.percBias.get(label) || 0;
      for (const [f, cnt] of tf.entries()) {
        const wf = w.get(f);
        if (wf) s += wf * (cnt / norm);
      }
      pLogits.push(s * 2.8);
    }
    const pProbs = softmax(pLogits);

    // 3. Calibrated ensemble blend
    const nbW = Math.min(Math.max(hp.nbBlend, 0), 1);
    const combined = this.labels.map((label, i) => ({
      label,
      score: Number((nbProbs[i] * nbW + pProbs[i] * (1 - nbW)).toFixed(4)),
    }));
    combined.sort((a, b) => b.score - a.score);

    return {
      label: combined[0].label,
      confidence: combined[0].score,
      scores: combined.slice(0, 5),
    };
  }

  getTopTokens(perClass = 6): TopTokenWeight[] {
    return this.labels.map((label) => {
      const w = this.percWeights.get(label) || new Map<string, number>();
      const tokens = Array.from(w.entries())
        .filter(([tok, val]) => val > 0 && !tok.startsWith('__sym_'))
        .sort((a, b) => b[1] - a[1])
        .slice(0, perClass)
        .map(([token, weight]) => ({ token, weight: Number(weight.toFixed(3)) }));
      return { label, tokens };
    });
  }

  serialize(): SerializedTaskModel {
    const mapToObj = (m: Map<string, number>) => {
      const o: Record<string, number> = {};
      for (const [k, v] of m.entries()) o[k] = Number(v.toFixed(5));
      return o;
    };
    const nestedToObj = (m: Map<string, Map<string, number>>) => {
      const o: Record<string, Record<string, number>> = {};
      for (const [k, v] of m.entries()) o[k] = mapToObj(v);
      return o;
    };
    return {
      labels: [...this.labels],
      vocab: Array.from(this.vocabSet),
      classCounts: mapToObj(this.classCounts),
      classTotalFeats: mapToObj(this.classTotalFeats),
      featCounts: nestedToObj(this.featCounts),
      totalDocs: this.totalDocs,
      percWeights: nestedToObj(this.percWeights),
      percBias: mapToObj(this.percBias),
    };
  }

  hydrate(data: SerializedTaskModel) {
    this.labels = [...(data.labels || [])];
    this.vocabSet = new Set(data.vocab || []);
    this.totalDocs = data.totalDocs || 0;
    this.classCounts = new Map(Object.entries(data.classCounts || {}));
    this.classTotalFeats = new Map(Object.entries(data.classTotalFeats || {}));
    this.percBias = new Map(Object.entries(data.percBias || {}));
    this.featCounts = new Map(
      Object.entries(data.featCounts || {}).map(([k, v]) => [k, new Map(Object.entries(v))])
    );
    this.percWeights = new Map(
      Object.entries(data.percWeights || {}).map(([k, v]) => [k, new Map(Object.entries(v))])
    );
  }
}

export class ZinkEnsembleClassifier {
  private samples: TrainingSample[];
  private hp: HyperParams;
  private models: Record<TaskName, DualTaskModel>;
  private evaluations: Record<TaskName, TaskEvaluation>;
  private trainedAt: string;
  private trained = false;
  private trainAsyncPromise: Promise<Record<TaskName, TaskEvaluation>> | null = null;

  constructor(
    initialSamples: TrainingSample[] = BUILTIN_TRAINING_CORPUS,
    initialHp: Partial<HyperParams> = {},
    options?: { deferTrain?: boolean }
  ) {
    this.samples = [...initialSamples];
    this.hp = { ...DEFAULT_HYPERPARAMS, ...initialHp };
    this.models = {
      intent: new DualTaskModel(),
      domain: new DualTaskModel(),
      difficulty: new DualTaskModel(),
    };
    this.evaluations = {
      intent: this.emptyEval('intent'),
      domain: this.emptyEval('domain'),
      difficulty: this.emptyEval('difficulty'),
    };
    this.trainedAt = '';
    if (!options?.deferTrain) {
      this.trainAll();
    }
  }

  private emptyEval(task: TaskName): TaskEvaluation {
    return { task, totalSamples: 0, trainCount: 0, valCount: 0, accuracy: 0, macroF1: 0, labels: [], perClass: [], confusionMatrix: [] };
  }

  getHyperParams(): HyperParams {
    return { ...this.hp };
  }

  setHyperParams(partial: Partial<HyperParams>) {
    this.hp = { ...this.hp, ...partial };
  }

  getSamples(): TrainingSample[] {
    return this.samples;
  }

  getEvaluations(): Record<TaskName, TaskEvaluation> {
    return this.evaluations;
  }

  getTrainedAt(): string {
    return this.trainedAt;
  }

  isTrained(): boolean {
    return this.trained;
  }

  ensureTrained(): void {
    if (!this.trained) {
      this.trainAll();
    }
  }

  addSamples(newSamples: TrainingSample[]): number {
    const existing = new Set(this.samples.map((s) => `${s.task}::${s.text.trim().toLowerCase()}`));
    let added = 0;
    for (const s of newSamples) {
      if (!s.text?.trim() || !s.label?.trim()) continue;
      const key = `${s.task}::${s.text.trim().toLowerCase()}`;
      if (existing.has(key)) continue;
      existing.add(key);
      this.samples.push({
        id: s.id || `user_${Date.now()}_${added}`,
        task: s.task,
        label: s.label.trim().toLowerCase(),
        text: s.text.trim().slice(0, 800),
        source: s.source || 'user',
      });
      added += 1;
    }
    return added;
  }

  removeSample(id: string) {
    this.samples = this.samples.filter((s) => s.id !== id);
  }

  resetToBuiltin() {
    this.samples = [...BUILTIN_TRAINING_CORPUS];
    this.hp = { ...DEFAULT_HYPERPARAMS };
    return this.trainAll();
  }

  /**
   * Trains all 3 ensemble heads (Intent, Domain, Difficulty) and computes
   * real stratified holdout validation accuracy, per-class F1, and confusion matrices.
   */
  trainAll(overrideHp?: Partial<HyperParams>): Record<TaskName, TaskEvaluation> {
    if (overrideHp) this.hp = { ...this.hp, ...overrideHp };
    const tasks: TaskName[] = ['intent', 'domain', 'difficulty'];
    for (const task of tasks) {
      const subset = this.samples.filter((s) => s.task === task);
      this.evaluations[task] = this.evaluateTaskHoldout(task, subset);
      // After measuring unbiased holdout metrics, retrain final head on 100% of data
      this.models[task].fit(subset, this.hp);
    }
    this.trainedAt = new Date().toISOString();
    this.trained = true;
    return this.evaluations;
  }

  /**
   * Non-blocking training variant that yields to the event loop between
   * holdout evaluation and final model fit for each task so HTTP servers
   * stay responsive during cold-start warm-up.
   */
  trainAllAsync(overrideHp?: Partial<HyperParams>): Promise<Record<TaskName, TaskEvaluation>> {
    if (this.trainAsyncPromise) return this.trainAsyncPromise;
    if (overrideHp) this.hp = { ...this.hp, ...overrideHp };
    const yieldTick = () => new Promise<void>((resolve) => setImmediate(resolve));
    const run = async () => {
      try {
        const tasks: TaskName[] = ['intent', 'domain', 'difficulty'];
        for (const task of tasks) {
          if (this.trained) return this.evaluations;
          const subset = this.samples.filter((s) => s.task === task);
          this.evaluations[task] = this.evaluateTaskHoldout(task, subset);
          await yieldTick();
          if (this.trained) return this.evaluations;
          this.models[task].fit(subset, this.hp);
          await yieldTick();
        }
        this.trainedAt = new Date().toISOString();
        this.trained = true;
        return this.evaluations;
      } finally {
        this.trainAsyncPromise = null;
      }
    };
    this.trainAsyncPromise = run();
    return this.trainAsyncPromise;
  }

  private evaluateTaskHoldout(task: TaskName, subset: TrainingSample[]): TaskEvaluation {
    if (subset.length < 4) return this.emptyEval(task);
    const ratio = Math.min(Math.max(this.hp.holdoutRatio, 0.1), 0.4);
    const byLabel = new Map<string, TrainingSample[]>();
    for (const s of subset) {
      const arr = byLabel.get(s.label) || [];
      arr.push(s);
      byLabel.set(s.label, arr);
    }

    const train: TrainingSample[] = [];
    const val: TrainingSample[] = [];
    for (const [label, items] of byLabel.entries()) {
      const shuffled = [...items].sort(
        (a, b) => deterministicHash(`split_${label}_${a.text}`) - deterministicHash(`split_${label}_${b.text}`)
      );
      const valN = items.length >= 3 ? Math.max(1, Math.round(items.length * ratio)) : 0;
      val.push(...shuffled.slice(0, valN));
      train.push(...shuffled.slice(valN));
    }

    const evalModel = new DualTaskModel();
    evalModel.fit(train, this.hp);
    const labels = Array.from(byLabel.keys()).sort();
    const labelIdx = new Map(labels.map((l, i) => [l, i]));
    const cm = Array.from({ length: labels.length }, () => new Array<number>(labels.length).fill(0));

    let correct = 0;
    for (const sample of val) {
      const pred = evalModel.predict(sample.text, this.hp);
      const ti = labelIdx.get(sample.label) ?? -1;
      const pi = labelIdx.get(pred.label) ?? -1;
      if (ti >= 0 && pi >= 0) cm[ti][pi] += 1;
      if (pred.label === sample.label) correct += 1;
    }

    const perClass: ClassMetrics[] = labels.map((label, i) => {
      const tp = cm[i][i];
      const support = cm[i].reduce((a, b) => a + b, 0);
      let predSum = 0;
      for (let r = 0; r < labels.length; r++) predSum += cm[r][i];
      const precision = predSum > 0 ? tp / predSum : 0;
      const recall = support > 0 ? tp / support : 0;
      const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
      return {
        label,
        support,
        precision: Number(precision.toFixed(3)),
        recall: Number(recall.toFixed(3)),
        f1: Number(f1.toFixed(3)),
      };
    });

    const macroF1 = perClass.reduce((s, c) => s + c.f1, 0) / Math.max(1, perClass.length);
    return {
      task,
      totalSamples: subset.length,
      trainCount: train.length,
      valCount: val.length,
      accuracy: val.length > 0 ? Number((correct / val.length).toFixed(4)) : 0,
      macroF1: Number(macroF1.toFixed(4)),
      labels,
      perClass,
      confusionMatrix: cm,
    };
  }

  classify(text: string): {
    intent: PredictionResult;
    domain: PredictionResult;
    difficulty: PredictionResult;
  } {
    this.ensureTrained();
    return {
      intent: this.models.intent.predict(text, this.hp),
      domain: this.models.domain.predict(text, this.hp),
      difficulty: this.models.difficulty.predict(text, this.hp),
    };
  }

  getTopTokens(task: TaskName, perClass = 6): TopTokenWeight[] {
    this.ensureTrained();
    return this.models[task].getTopTokens(perClass);
  }

  exportSnapshot(): SerializedEnsembleSnapshot {
    this.ensureTrained();
    return {
      version: '2.0.0',
      trainedAt: this.trainedAt,
      hyperParams: { ...this.hp },
      sampleCount: this.samples.length,
      models: {
        intent: this.models.intent.serialize(),
        domain: this.models.domain.serialize(),
        difficulty: this.models.difficulty.serialize(),
      },
      evaluations: this.evaluations,
    };
  }

  importSnapshot(snapshot: SerializedEnsembleSnapshot): boolean {
    if (!snapshot || !snapshot.models || !snapshot.models.intent || !snapshot.models.domain || !snapshot.models.difficulty) {
      return false;
    }
    this.hp = { ...DEFAULT_HYPERPARAMS, ...(snapshot.hyperParams || {}) };
    this.models.intent.hydrate(snapshot.models.intent);
    this.models.domain.hydrate(snapshot.models.domain);
    this.models.difficulty.hydrate(snapshot.models.difficulty);
    if (snapshot.evaluations) this.evaluations = snapshot.evaluations;
    this.trainedAt = snapshot.trainedAt || new Date().toISOString();
    this.trained = true;
    return true;
  }

  exportJsonl(format: 'chatml' | 'alpaca' = 'chatml'): string {
    const lines: string[] = [];
    for (const s of this.samples) {
      const instruction =
        s.task === 'intent'
          ? 'Classify the user intent inside ZiinK Studio.'
          : s.task === 'domain'
            ? 'Identify the primary academic domain of this passage.'
            : 'Rate the academic difficulty level (foundational, intermediate, advanced).';
      if (format === 'chatml') {
        lines.push(
          JSON.stringify({
            messages: [
              { role: 'system', content: 'You are ZiinK Core, an independent research and study AI assistant.' },
              { role: 'user', content: `${instruction}\n\nText: ${s.text}` },
              { role: 'assistant', content: s.label },
            ],
          })
        );
      } else {
        lines.push(
          JSON.stringify({
            instruction,
            input: s.text,
            output: s.label,
          })
        );
      }
    }
    return lines.join('\n');
  }
}
