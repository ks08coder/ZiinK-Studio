import React from 'react';

interface AppErrorBoundaryState {
  hasError: boolean;
  message: string;
  stack: string;
  copied: boolean;
  clearedCache: boolean;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    hasError: false,
    message: '',
    stack: '',
    copied: false,
    clearedCache: false,
  };

  static getDerivedStateFromError(error: Error): Partial<AppErrorBoundaryState> {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
      stack: error?.stack || '',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ZiinK Studio caught a render error:', error, info.componentStack);
  }

  private handleCopy = () => {
    const details = `ZiinK Studio Error Report\n${new Date().toISOString()}\n${this.state.message}\n\n${this.state.stack}`.trim();
    navigator.clipboard?.writeText(details).then(
      () => {
        this.setState({ copied: true });
        window.setTimeout(() => this.setState({ copied: false }), 2000);
      },
      () => {
        // ignore clipboard denial
      }
    );
  };

  private handleClearAppCache = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k)));
      }
      this.setState({ clearedCache: true });
    } catch {
      this.setState({ clearedCache: true });
    }
  };

  private handleReset = () => {
    this.setState({
      hasError: false,
      message: '',
      stack: '',
      copied: false,
      clearedCache: false,
    });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-dvh w-full flex items-center justify-center p-6 bg-[#efe7da] text-[#17212b] dark:bg-[#0b1017] dark:text-neutral-100">
        <div className="w-full max-w-lg rounded-2xl border border-black/15 dark:border-white/15 bg-white/90 dark:bg-[#111827] shadow-xl p-6 space-y-4">
          <div className="space-y-1">
            <h1 className="text-lg font-semibold tracking-tight">Something tripped up ZiinK Studio</h1>
            <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
              Your notes and canvases are safe inside your browser&apos;s local vault (IndexedDB). Nothing was deleted.
            </p>
          </div>

          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-mono text-rose-800 dark:text-rose-200 break-words max-h-32 overflow-y-auto">
            {this.state.message}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#1f5673] text-white hover:bg-[#174157]"
            >
              Reload App
            </button>
            <button
              type="button"
              onClick={this.handleReset}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-black/15 dark:border-white/20 hover:bg-black/5 dark:hover:bg-white/10"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={this.handleCopy}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-black/15 dark:border-white/20 hover:bg-black/5 dark:hover:bg-white/10"
            >
              {this.state.copied ? 'Copied Details' : 'Copy Error Details'}
            </button>
            <button
              type="button"
              onClick={() => void this.handleClearAppCache()}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-500/10"
            >
              {this.state.clearedCache ? 'Cache Cleared — Reload Now' : 'Clear Cached App Files'}
            </button>
          </div>

          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            Clearing cached app files refreshes stale updates/service workers without touching your saved IndexedDB notes.
          </p>
        </div>
      </div>
    );
  }
}
