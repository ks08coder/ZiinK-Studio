/**
 * @zink/core-ai — Client Request Race Guard & Cancellation Controller
 * -------------------------------------------------------------------
 * Guarantees mid-flight tab/note switches or edits past the cursor
 * ALWAYS abort and discard stale responses before mutating editor state.
 */

export interface RequestTarget {
  noteId: string;
  blockId?: string;
  cursorOffset?: number;
  textDigest?: string;
}

export interface GuardedRequestHandle {
  requestVersion: number;
  signal: AbortSignal;
  target: RequestTarget;
  isCurrent: (liveTarget: RequestTarget) => boolean;
  cancel: () => void;
}

export class RequestRaceGuard {
  private version = 0;
  private activeController: AbortController | null = null;
  private activeTarget: RequestTarget | null = null;

  begin(target: RequestTarget): GuardedRequestHandle {
    this.cancelActive();
    this.version += 1;
    const myVersion = this.version;
    const ctrl = new AbortController();
    this.activeController = ctrl;
    this.activeTarget = { ...target };

    return {
      requestVersion: myVersion,
      signal: ctrl.signal,
      target: { ...target },
      isCurrent: (live: RequestTarget) => {
        if (ctrl.signal.aborted) return false;
        if (myVersion !== this.version) return false;
        if (live.noteId !== target.noteId) return false;
        if (target.blockId && live.blockId && live.blockId !== target.blockId) return false;
        if (
          typeof target.cursorOffset === 'number' &&
          typeof live.cursorOffset === 'number' &&
          live.cursorOffset !== target.cursorOffset
        ) {
          return false;
        }
        if (target.textDigest && live.textDigest && live.textDigest !== target.textDigest) {
          return false;
        }
        return true;
      },
      cancel: () => {
        if (this.activeController === ctrl) {
          this.cancelActive();
        } else {
          ctrl.abort();
        }
      },
    };
  }

  cancelActive(): void {
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
    }
    this.activeTarget = null;
  }

  getCurrentVersion(): number {
    return this.version;
  }

  getActiveTarget(): RequestTarget | null {
    return this.activeTarget ? { ...this.activeTarget } : null;
  }
}

export interface UndoEntry<T> {
  id: string;
  label: string;
  snapshot: T;
  createdAt: number;
}

export class OneClickUndoStack<T> {
  private stack: Array<UndoEntry<T>> = [];

  constructor(private readonly maxEntries = 20) {}

  push(label: string, snapshot: T): UndoEntry<T> {
    const entry: UndoEntry<T> = {
      id: `undo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      label,
      snapshot,
      createdAt: Date.now(),
    };
    this.stack.push(entry);
    if (this.stack.length > this.maxEntries) this.stack.shift();
    return entry;
  }

  pop(): UndoEntry<T> | undefined {
    return this.stack.pop();
  }

  peek(): UndoEntry<T> | undefined {
    return this.stack[this.stack.length - 1];
  }

  clear(): void {
    this.stack = [];
  }

  get size(): number {
    return this.stack.length;
  }
}
