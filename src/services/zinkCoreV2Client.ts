/**
 * Browser Singleton & Persistence Wrapper for ZiinK Core v2
 * --------------------------------------------------------
 * Keeps the trained 7-module ensemble, custom ontology clusters, and user/harvested
 * training samples persisted cleanly in localStorage so ZiinK Core v2 stays fast
 * (0–15ms, 100% offline/local by default) across reloads.
 */

import {
  DEFAULT_HYPERPARAMS,
  HyperParams,
  SerializedEnsembleSnapshot,
  SynonymCluster,
  TrainingSample,
  ZinkCoreV2Brain,
} from '../engine/zinkCoreV2/index.ts';
import { verifySnapshotChecksum } from '../engine/zinkCoreV2/pipeline50k.ts';

const STORAGE_KEY = 'zink_core_v2_state_v1';

interface PersistedV2State {
  version: string;
  savedAt: string;
  snapshot?: SerializedEnsembleSnapshot;
  checksum?: string;
  clusters?: SynonymCluster[];
  customSamples?: TrainingSample[];
  hyperParams?: Partial<HyperParams>;
}

let singleton: ZinkCoreV2Brain | null = null;

function loadPersisted(): PersistedV2State | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedV2State;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveZinkCoreV2State(brain: ZinkCoreV2Brain) {
  if (typeof window === 'undefined') return;
  try {
    const state = brain.exportState();
    const customSamples = state.samples.filter((s) => s.source !== 'builtin').slice(-600);
    const payload: PersistedV2State = {
      version: '2.0.0',
      savedAt: new Date().toISOString(),
      snapshot: state.snapshot,
      checksum: state.checksum,
      clusters: state.clusters,
      customSamples,
      hyperParams: brain.classifier.getHyperParams(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors gracefully
  }
}

export function getZinkCoreV2(): ZinkCoreV2Brain {
  if (singleton) return singleton;
  const saved = loadPersisted();
  const brain = new ZinkCoreV2Brain({
    clusters: saved?.clusters?.length ? saved.clusters : undefined,
    hyperParams: saved?.hyperParams || DEFAULT_HYPERPARAMS,
  });
  if (saved?.customSamples?.length) {
    try {
      brain.classifier.addSamples(saved.customSamples);
    } catch {
      // ignore invalid persisted samples
    }
  }
  if (saved?.snapshot) {
    try {
      const checksumOk = !saved.checksum || verifySnapshotChecksum(saved.snapshot, saved.checksum);
      if (checksumOk) {
        brain.classifier.importSnapshot(saved.snapshot);
      }
    } catch {
      // ignore corrupt persisted snapshot and keep built-in model
    }
  }
  singleton = brain;
  return brain;
}

export function resetZinkCoreV2(): ZinkCoreV2Brain {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(STORAGE_KEY);
  }
  singleton = new ZinkCoreV2Brain();
  return singleton;
}
