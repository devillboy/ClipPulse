import React, { useEffect, useState } from 'react';
import {
  Search,
  Scissors,
  Zap,
  Loader2,
  AlertCircle,
  Film,
  ExternalLink,
  SlidersHorizontal,
} from 'lucide-react';
import type { ScriptLanguageOption, YouTubeSearchVideo } from '../types';

interface YouTubeDiscoverViewProps {
  youtubeConnected: boolean;
  isExtracting: boolean;
  extractingVideoId: string | null;
  remainingExtractionsText?: string;
  planName?: string;
  onOpenPricing?: () => void;
  onCreateManualVideoProject?: (file: File) => void;
  onClipVideo: (video: YouTubeSearchVideo, language: ScriptLanguageOption, autoPublish: boolean) => void;
}

const DISCOVERY_PRESETS = [
  { label: 'Trending Podcasts', query: 'best podcast clips viral moments' },
  { label: 'AI & Tech', query: 'AI breakthrough explained 2026' },
  { label: 'Business & Money', query: 'business founder interview advice' },
  { label: 'Hindi Podcasts', query: 'hindi podcast clips raj shamani ranveer' },
  { label: 'Creator Growth', query: 'youtube growth strategy interview' },
  { label: 'Fitness & Mindset', query: 'huberman mindset discipline podcast' },
];

export const YouTubeDiscoverView: React.FC<YouTubeDiscoverViewProps> = ({
  youtubeConnected,
  isExtracting,
  extractingVideoId,
  remainingExtractionsText,
  planName,
  onOpenPricing,
  onCreateManualVideoProject,
  onClipVideo,
}) => {
  const [query, setQuery] = useState('best podcast clips viral moments');
  const [duration, setDuration] = useState<'any' | 'medium' | 'long' | 'short'>('any');
  const [order, setOrder] = useState<'relevance' | 'viewCount' | 'date'>('relevance');
  const [language, setLanguage] = useState<ScriptLanguageOption>('en');
  const [videos, setVideos] = useState<YouTubeSearchVideo[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchSource, setSearchSource] = useState<'youtube_api' | 'youtube_public' | null>(null);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const manualUploadRef = React.useRef<HTMLInputElement | null>(null);

  const runSearch = async (
    q: string,
    dur: 'any' | 'medium' | 'long' | 'short' = duration,
    ord: 'relevance' | 'viewCount' | 'date' = order
  ) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setIsSearching(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        q: trimmed,
        duration: dur,
        order: ord,
      });
      const res = await fetch(`/api/youtube/search?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load YouTube videos.');
      }
      setVideos(Array.isArray(data.videos) ? data.videos : []);
      setSearchSource(data.source || 'youtube_public');
      setHasLoadedOnce(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    if (!hasLoadedOnce) {
      void runSearch(query, duration, order);
    }
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(query, duration, order);
  };

  return (
    <div className="max-w-[1280px] mx-auto space-y-6">
      <input
        ref={manualUploadRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && onCreateManualVideoProject) onCreateManualVideoProject(f);
          e.target.value = '';
        }}
      />

      {/* Compact 3-Step Quick-Start Strip for Public Creators */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-[#11141B] border border-[#222733] rounded-xl p-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-white">01. Pick YouTube or Upload Video</div>
          <p className="text-xs text-[#94A3B8] leading-snug">
            Search any YouTube podcast below for AI viral cuts, or upload your own MP4/MOV to edit manually.
          </p>
        </div>
        <div className="space-y-1">
          <div className="text-xs font-semibold text-white">02. Multi-Track Edit & Creator Facecam</div>
          <p className="text-xs text-[#94A3B8] leading-snug">
            Edit 5 live tracks: trim video, add Dual-Cam / Webcam Facecam, drop SFX & zoom punches, and style captions.
          </p>
        </div>
        <div className="flex flex-col justify-between gap-2">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-white">03. Export HD or Auto-Schedule</div>
            <p className="text-xs text-[#94A3B8] leading-snug">
              Download mixed 1080p Shorts with beats & SFX or publish straight to YouTube.
            </p>
          </div>
          {onCreateManualVideoProject && (
            <button
              type="button"
              onClick={() => manualUploadRef.current?.click()}
              className="self-start text-xs font-semibold text-[#E11D48] hover:text-[#FB7185] transition-colors"
            >
              Upload raw video & edit manually →
            </button>
          )}
        </div>
      </section>

      {/* Header & Search Command Bar */}
      <section className="bg-[#11141B] border border-[#222733] rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-2xl lg:text-[26px] font-bold text-white tracking-tight">
              Discover YouTube Videos Inside ClipPulse
            </h1>
            <p className="text-sm text-[#94A3B8] mt-1 leading-relaxed">
              Search any podcast, interview, or trending YouTube video. Turn real moments into edited 9:16 Shorts with Creator Facecam, multi-track SFX, beats, and captions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0 self-start">
            {remainingExtractionsText && (
              <button
                type="button"
                onClick={onOpenPricing}
                className="text-xs font-mono tabular-nums text-[#94A3B8] hover:text-white transition-colors whitespace-nowrap"
              >
                {planName ? `${planName} · ` : ''}
                {remainingExtractionsText} AI clips
              </button>
            )}
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#64748B]">Language</span>
              <div className="flex items-center gap-1 p-1 bg-[#090B0F] border border-[#222733] rounded-lg">
                {(
                  [
                    { id: 'en', label: 'English' },
                    { id: 'hinglish', label: 'Hinglish' },
                    { id: 'hi', label: 'Hindi' },
                  ] as const
                ).map((lang) => (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => setLanguage(lang.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      language === lang.id
                        ? 'bg-[#222733] text-white'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search YouTube channels, podcasts, AI news, finance interviews..."
              className="w-full pl-10 pr-4 py-3 text-sm bg-[#090B0F] border border-[#222733] rounded-lg text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#E11D48] transition-colors"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              value={duration}
              onChange={(e) => {
                const next = e.target.value as 'any' | 'medium' | 'long' | 'short';
                setDuration(next);
                void runSearch(query, next, order);
              }}
              aria-label="Video duration filter"
              className="px-3 py-3 text-xs bg-[#090B0F] border border-[#222733] rounded-lg text-[#CBD5E1] focus:outline-none focus:border-[#E11D48]"
            >
              <option value="any">Any Duration</option>
              <option value="long">Long (20m+ Podcasts)</option>
              <option value="medium">Medium (4–20m)</option>
              <option value="short">Short (&lt;4m)</option>
            </select>

            <select
              value={order}
              onChange={(e) => {
                const next = e.target.value as 'relevance' | 'viewCount' | 'date';
                setOrder(next);
                void runSearch(query, duration, next);
              }}
              aria-label="Sort videos by"
              className="px-3 py-3 text-xs bg-[#090B0F] border border-[#222733] rounded-lg text-[#CBD5E1] focus:outline-none focus:border-[#E11D48]"
            >
              <option value="relevance">Best Match</option>
              <option value="viewCount">Most Viewed</option>
              <option value="date">Newest First</option>
            </select>

            <button
              type="submit"
              disabled={isSearching}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 text-xs font-semibold rounded-lg bg-[#FAFAFA] hover:bg-white text-[#090B0F] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isSearching ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              <span>Search YouTube</span>
            </button>
          </div>
        </form>

        {/* Quick Niche Discovery Tabs */}
        <div className="flex items-center justify-between gap-4 pt-1">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {DISCOVERY_PRESETS.map((preset) => {
              const active = query.toLowerCase() === preset.query.toLowerCase();
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setQuery(preset.query);
                    void runSearch(preset.query, duration, order);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#E11D48]/15 border-[#E11D48]/50 text-white'
                      : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {searchSource && (
            <div className="hidden xl:flex items-center gap-1.5 text-[11px] text-[#64748B] whitespace-nowrap shrink-0">
              <SlidersHorizontal className="w-3 h-3" />
              <span>
                {searchSource === 'youtube_api' && youtubeConnected
                  ? 'YouTube Data API v3'
                  : 'Live YouTube Index'}
              </span>
            </div>
          )}
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Results Grid */}
      {isSearching ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <div
              key={idx}
              className="bg-[#11141B] border border-[#222733] rounded-xl overflow-hidden animate-pulse"
            >
              <div className="aspect-video bg-[#181C26]" />
              <div className="p-4 space-y-3">
                <div className="h-4 w-4/5 bg-[#181C26] rounded" />
                <div className="h-3 w-1/2 bg-[#181C26] rounded" />
                <div className="h-9 w-full bg-[#181C26] rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      ) : videos.length === 0 ? (
        <div className="bg-[#11141B] border border-[#222733] rounded-xl p-12 text-center space-y-3">
          <Film className="w-6 h-6 text-[#64748B] mx-auto" />
          <h2 className="text-base font-semibold text-white">No YouTube videos found for this query</h2>
          <p className="text-xs text-[#94A3B8] max-w-md mx-auto">
            Try a broader topic like “AI news”, “podcast interview”, or switch the duration filter to Any Duration.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {videos.map((video) => {
            const busyThis = isExtracting && extractingVideoId === video.videoId;
            return (
              <article
                key={video.videoId}
                className="bg-[#11141B] border border-[#222733] hover:border-[#333B4D] rounded-xl overflow-hidden flex flex-col justify-between transition-colors"
              >
                <div>
                  <div className="relative aspect-video bg-[#090B0F] overflow-hidden">
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none" />
                    <div className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded bg-black/80 text-[11px] font-mono tabular-nums text-white">
                      {video.durationText}
                    </div>
                  </div>

                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#94A3B8]">
                      <span className="truncate font-medium text-[#CBD5E1]">{video.channelTitle}</span>
                      <a
                        href={video.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open source on YouTube"
                        className="text-[#64748B] hover:text-white shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>

                    <h3 className="text-sm font-semibold text-white leading-snug line-clamp-2 min-h-[2.5rem]">
                      {video.title}
                    </h3>

                    <div className="flex items-center gap-2 text-[11px] text-[#64748B] font-mono tabular-nums">
                      <span>{video.viewCountText}</span>
                      <span aria-hidden="true">·</span>
                      <span>{video.publishedText}</span>
                    </div>
                  </div>
                </div>

                <div className="px-4 pb-4 pt-2 border-t border-[#1A1F2B] flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isExtracting}
                    onClick={() => onClipVideo(video, language, false)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] hover:bg-white text-[#090B0F] transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    {busyThis ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>AI Clipping...</span>
                      </>
                    ) : (
                      <>
                        <Scissors className="w-3.5 h-3.5" />
                        <span>Auto-Clip & Edit</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isExtracting}
                    onClick={() => onClipVideo(video, language, true)}
                    title="Extract viral Shorts, optimize SEO & queue directly to YouTube Auto-Publish"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#E11D48] hover:bg-[#F43F5E] text-white transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Autopilot</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
