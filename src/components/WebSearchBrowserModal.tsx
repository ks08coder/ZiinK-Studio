import React, { useState } from 'react';
import {
  BookmarkPlus,
  ExternalLink,
  FilePlus2,
  Globe,
  Loader2,
  Play,
  Search,
  X,
  Youtube,
} from 'lucide-react';

interface WebResult {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  source: 'web' | 'wikipedia';
}

interface YtResult {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  views: string;
  thumbnail: string;
  url: string;
}

interface WebSearchBrowserModalProps {
  initialTab?: 'web' | 'youtube';
  initialQuery?: string;
  onClipToNote: (text: string) => void;
  onAddAsSource: (title: string, text: string, kind: 'url' | 'youtube', url: string) => void;
  onClose: () => void;
}

export const WebSearchBrowserModal: React.FC<WebSearchBrowserModalProps> = ({
  initialTab = 'web',
  initialQuery = '',
  onClipToNote,
  onAddAsSource,
  onClose,
}) => {
  const [tab, setTab] = useState<'web' | 'youtube'>(initialTab);
  const [query, setQuery] = useState(initialQuery);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [webResults, setWebResults] = useState<WebResult[]>([]);
  const [ytResults, setYtResults] = useState<YtResult[]>([]);
  const [activeVideo, setActiveVideo] = useState<YtResult | null>(null);
  const [previewArticle, setPreviewArticle] = useState<{ title: string; url: string; text: string } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const runSearch = async (e?: React.FormEvent, overrideTab?: 'web' | 'youtube') => {
    e?.preventDefault();
    const targetTab = overrideTab || tab;
    const q = query.trim();
    if (!q) return;
    setBusy(true);
    setError(null);
    setPreviewArticle(null);
    try {
      const endpoint =
        targetTab === 'youtube'
          ? `/api/media/youtube-search?q=${encodeURIComponent(q)}`
          : `/api/media/web-search?q=${encodeURIComponent(q)}`;
      const resp = await fetch(endpoint);
      const data = await resp.json();
      if (targetTab === 'youtube') {
        setYtResults(Array.isArray(data.results) ? data.results : []);
        if (data.error) setError(data.error);
      } else {
        setWebResults(Array.isArray(data.results) ? data.results : []);
        if (data.error) setError(data.error);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search request failed.');
    } finally {
      setBusy(false);
    }
  };

  const openInView = async (item: WebResult) => {
    setLoadingPreview(true);
    setError(null);
    try {
      const resp = await fetch('/api/sources/fetch-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: item.url }),
      });
      const data = await resp.json();
      if (!resp.ok || data.error) {
        setPreviewArticle({
          title: item.title,
          url: item.url,
          text: `${item.snippet}\n\n(Live reader preview unavailable for this site — you can still clip this summary or open the source link directly.)`,
        });
      } else {
        setPreviewArticle({
          title: data.title || item.title,
          url: item.url,
          text: String(data.text || item.snippet).slice(0, 14000),
        });
      }
    } catch {
      setPreviewArticle({ title: item.title, url: item.url, text: item.snippet });
    } finally {
      setLoadingPreview(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[92dvh] flex flex-col rounded-2xl zk-paper border zk-border shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b zk-border zk-chrome shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Globe className="w-4 h-4 zk-accent-text shrink-0" />
            <h2 className="font-display font-bold text-sm sm:text-base truncate">
              In-View Web & YouTube Browser
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setTab('web');
                if (query.trim()) runSearch(undefined, 'web');
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                tab === 'web' ? 'zk-accent-btn' : 'border zk-border zk-card zk-hover'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Web Search</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('youtube');
                if (query.trim()) runSearch(undefined, 'youtube');
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                tab === 'youtube' ? 'bg-red-600 text-white' : 'border zk-border zk-card zk-hover'
              }`}
            >
              <Youtube className="w-3.5 h-3.5" />
              <span>YouTube</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close browser"
              className="p-1.5 rounded-lg zk-hover ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Input */}
        <form onSubmit={(e) => runSearch(e)} className="p-3 sm:px-5 border-b zk-border-soft flex items-center gap-2 shrink-0">
          <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl border zk-border zk-card">
            <Search className="w-4 h-4 zk-muted shrink-0" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                tab === 'youtube'
                  ? 'Search YouTube lectures, tutorials, lo-fi study beats…'
                  : 'Search the web or Wikipedia without leaving ZiinK Studio…'
              }
              className="w-full bg-transparent text-xs sm:text-sm outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !query.trim()}
            className="px-4 py-2 rounded-xl zk-accent-btn text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-1.5 shrink-0"
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Search</span>
          </button>
        </form>

        {error && (
          <div className="px-5 py-2 bg-amber-500/10 border-b border-amber-500/30 text-xs text-amber-800 dark:text-amber-200">
            {error}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-5 text-xs">
          {/* Results List */}
          <div
            className={`overflow-y-auto thin-scroll p-3 sm:p-4 space-y-2.5 ${
              (tab === 'web' && previewArticle) || (tab === 'youtube' && activeVideo)
                ? 'lg:col-span-2 border-b lg:border-b-0 lg:border-r zk-border-soft max-h-[38vh] lg:max-h-none'
                : 'lg:col-span-5'
            }`}
          >
            {tab === 'web' ? (
              webResults.length === 0 ? (
                <div className="py-12 text-center zk-muted space-y-1">
                  <Globe className="w-8 h-8 mx-auto opacity-40" />
                  <p>{busy ? 'Searching live web sources…' : 'Search any topic to read pages in-view and clip citations into your notes.'}</p>
                </div>
              ) : (
                webResults.map((item) => (
                  <div
                    key={item.url}
                    className={`rounded-xl border p-3 space-y-1.5 transition-colors ${
                      previewArticle?.url === item.url ? 'border-[var(--zk-accent)] zk-accent-soft' : 'zk-border zk-card zk-hover'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openInView(item)}
                        className="text-left font-semibold text-[13px] hover:underline leading-snug"
                      >
                        {item.title}
                      </button>
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 shrink-0">
                        {item.source === 'wikipedia' ? 'Wiki' : 'Web'}
                      </span>
                    </div>
                    <div className="text-[10.5px] zk-muted truncate">{item.domain}</div>
                    {item.snippet && <p className="text-[11.5px] opacity-85 line-clamp-2 leading-relaxed">{item.snippet}</p>}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openInView(item)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold zk-accent-text hover:underline"
                      >
                        Read in-view
                      </button>
                      <button
                        type="button"
                        onClick={() => onClipToNote(`**${item.title}** (${item.url})\n${item.snippet}`)}
                        className="inline-flex items-center gap-1 text-[11px] zk-muted hover:text-current"
                      >
                        <FilePlus2 className="w-3 h-3" /> Clip
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddAsSource(item.title, `${item.snippet}\n\nURL: ${item.url}`, 'url', item.url)}
                        className="inline-flex items-center gap-1 text-[11px] zk-muted hover:text-current"
                      >
                        <BookmarkPlus className="w-3 h-3" /> Source
                      </button>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] zk-muted hover:text-current ml-auto"
                      >
                        <ExternalLink className="w-3 h-3" /> Open
                      </a>
                    </div>
                  </div>
                ))
              )
            ) : ytResults.length === 0 ? (
              <div className="py-12 text-center zk-muted space-y-1">
                <Youtube className="w-8 h-8 mx-auto opacity-40" />
                <p>{busy ? 'Searching YouTube videos…' : 'Search lectures, tutorials, or study music and watch right inside ZiinK Studio.'}</p>
              </div>
            ) : (
              <div
                className={`grid gap-2.5 ${
                  activeVideo ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                }`}
              >
                {ytResults.map((vid) => (
                  <div
                    key={vid.videoId}
                    onClick={() => setActiveVideo(vid)}
                    className={`group rounded-xl border overflow-hidden cursor-pointer transition-colors ${
                      activeVideo?.videoId === vid.videoId
                        ? 'border-red-500 ring-2 ring-red-500/20 zk-card'
                        : 'zk-border zk-card zk-hover'
                    }`}
                  >
                    <div className="relative aspect-video bg-black overflow-hidden">
                      <img src={vid.thumbnail} alt="" className="w-full h-full object-cover" loading="lazy" />
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-white font-mono text-[10px]">
                        {vid.duration}
                      </span>
                      <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <div className="h-10 w-10 rounded-full bg-red-600 text-white flex items-center justify-center shadow-lg">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </div>
                      </div>
                    </div>
                    <div className="p-2.5 space-y-1">
                      <div className="font-semibold line-clamp-2 leading-snug">{vid.title}</div>
                      <div className="text-[10.5px] zk-muted truncate">
                        {vid.channel}{vid.views ? ` · ${vid.views}` : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Pane: In-View Reader OR In-View YouTube Player */}
          {tab === 'web' && (previewArticle || loadingPreview) && (
            <div className="lg:col-span-3 flex flex-col min-h-0 overflow-hidden">
              {loadingPreview ? (
                <div className="flex-1 flex items-center justify-center gap-2 p-6 zk-muted">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading clean reader view…</span>
                </div>
              ) : previewArticle ? (
                <>
                  <div className="px-4 py-2.5 border-b zk-border-soft flex flex-wrap items-center justify-between gap-2 shrink-0">
                    <span className="font-display font-bold text-sm truncate max-w-[60%]">{previewArticle.title}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onClipToNote(`**${previewArticle.title}** (${previewArticle.url})\n\n${previewArticle.text.slice(0, 1800)}`)}
                        className="px-2.5 py-1 rounded-lg border zk-border zk-hover text-[11px] font-medium inline-flex items-center gap-1"
                      >
                        <FilePlus2 className="w-3 h-3" /> Insert Note
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddAsSource(previewArticle.title, previewArticle.text, 'url', previewArticle.url)}
                        className="px-2.5 py-1 rounded-lg zk-accent-btn text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <BookmarkPlus className="w-3 h-3" /> Add Source
                      </button>
                      <button type="button" onClick={() => setPreviewArticle(null)} className="p-1 rounded zk-hover">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto thin-scroll p-4 whitespace-pre-wrap leading-relaxed text-[12.5px]">
                    {previewArticle.text}
                  </div>
                </>
              ) : null}
            </div>
          )}

          {tab === 'youtube' && activeVideo && (
            <div className="lg:col-span-3 flex flex-col min-h-0 overflow-y-auto thin-scroll p-3 sm:p-4 space-y-3">
              <div className="aspect-video w-full rounded-xl overflow-hidden border zk-border bg-black shrink-0">
                <iframe
                  title={activeVideo.title}
                  src={`https://www.youtube-nocookie.com/embed/${activeVideo.videoId}?autoplay=1&rel=0`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
              <div className="space-y-1">
                <h3 className="font-display font-bold text-sm sm:text-base leading-snug">{activeVideo.title}</h3>
                <div className="text-xs zk-muted">
                  {activeVideo.channel} · {activeVideo.duration} {activeVideo.views ? `· ${activeVideo.views}` : ''}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onClipToNote(`📺 **${activeVideo.title}** (${activeVideo.url}) — ${new Date().toLocaleTimeString()}: `)}
                  className="px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <FilePlus2 className="w-3.5 h-3.5" /> Clip Timestamp to Note
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onAddAsSource(
                      activeVideo.title,
                      `YouTube Video: ${activeVideo.title}\nChannel: ${activeVideo.channel}\nURL: ${activeVideo.url}`,
                      'youtube',
                      activeVideo.url
                    )
                  }
                  className="px-3 py-1.5 rounded-lg zk-accent-btn text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" /> Save to Sources
                </button>
                <a
                  href={activeVideo.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg border zk-border zk-hover text-xs inline-flex items-center gap-1 ml-auto"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> YouTube
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
