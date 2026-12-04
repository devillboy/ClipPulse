import React, { useState } from 'react';
import { Flame, RefreshCw, ArrowUpRight, Sparkles, Loader2, ExternalLink, AlertCircle } from 'lucide-react';
import type { GroundingSource, PublishPlatform, TrendingTopicItem } from '../types';

const NICHES = [
  'Tech & AI',
  'Finance & Business',
  'Creator Economy',
  'Gaming',
  'Health & Fitness',
  'Podcasts & Culture',
];

interface TrendsViewProps {
  topics: TrendingTopicItem[];
  sources: GroundingSource[];
  activeNiche: string;
  isLoading: boolean;
  creatingTopicId: string | null;
  error: string | null;
  onFetchTrends: (niche: string, platform: PublishPlatform) => void;
  onBuildShortFromTrend: (topic: TrendingTopicItem, niche: string) => void;
}

export const TrendsView: React.FC<TrendsViewProps> = ({
  topics,
  sources,
  activeNiche,
  isLoading,
  creatingTopicId,
  error,
  onFetchTrends,
  onBuildShortFromTrend,
}) => {
  const [platform, setPlatform] = useState<PublishPlatform>('youtube_shorts');

  return (
    <div className="max-w-[1280px] mx-auto space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#222733] pb-5">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Viral Trend Radar</h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Live news-grounded breakout stories turned into ready-to-publish Shorts scripts, captions, SFX, and SEO packs.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-[#11141B] border border-[#222733] rounded-lg">
            <button
              type="button"
              onClick={() => {
                setPlatform('youtube_shorts');
                onFetchTrends(activeNiche, 'youtube_shorts');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                platform === 'youtube_shorts'
                  ? 'bg-[#FAFAFA] text-[#090B0F] font-semibold'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              YouTube Shorts
            </button>
            <button
              type="button"
              onClick={() => {
                setPlatform('instagram_reels');
                onFetchTrends(activeNiche, 'instagram_reels');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                platform === 'instagram_reels'
                  ? 'bg-[#FAFAFA] text-[#090B0F] font-semibold'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              Instagram Reels
            </button>
          </div>

          <button
            type="button"
            disabled={isLoading}
            onClick={() => onFetchTrends(activeNiche, platform)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#11141B] border border-[#222733] hover:border-[#333B4D] text-white transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Radar</span>
          </button>
        </div>
      </div>

      {/* Niche Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {NICHES.map((niche) => (
          <button
            key={niche}
            type="button"
            disabled={isLoading}
            onClick={() => onFetchTrends(niche, platform)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              activeNiche === niche
                ? 'bg-[#E11D48]/15 border-[#E11D48]/50 text-white'
                : 'bg-[#11141B] border-[#222733] text-[#94A3B8] hover:text-white'
            }`}
          >
            {niche}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-52 bg-[#11141B] border border-[#222733] rounded-xl p-5 animate-pulse space-y-3"
            >
              <div className="h-3 w-36 bg-[#1A1F2B] rounded" />
              <div className="h-5 w-3/4 bg-[#1A1F2B] rounded" />
              <div className="h-12 w-full bg-[#1A1F2B] rounded" />
              <div className="h-8 w-40 bg-[#1A1F2B] rounded" />
            </div>
          ))}
        </div>
      ) : topics.length === 0 ? (
        <div className="bg-[#11141B] border border-[#222733] rounded-xl p-10 text-center space-y-3">
          <Flame className="w-6 h-6 text-[#E11D48] mx-auto" />
          <h2 className="text-base font-semibold text-white">Discover breakout topics right now</h2>
          <p className="text-xs text-[#94A3B8] max-w-md mx-auto">
            Scan live breaking signals in your niche and turn any story into an edited 9:16 Short with synced captions, SFX, and SEO tags.
          </p>
          <button
            type="button"
            onClick={() => onFetchTrends(activeNiche, platform)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] hover:bg-white text-[#090B0F] transition-colors"
          >
            <span>Scan {activeNiche} Trends</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {topics.map((item) => {
            const isCreating = creatingTopicId === item.id;
            return (
              <article
                key={item.id}
                className="bg-[#11141B] border border-[#222733] hover:border-[#333B4D] rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-3 text-xs text-[#94A3B8]">
                    <div className="flex items-center gap-2">
                      <span className="font-mono tabular-nums text-emerald-400 font-semibold">
                        Velocity {item.viralVelocity}/100
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Competition: {item.competition}</span>
                    </div>
                  </div>

                  <h3 className="text-base font-semibold text-white leading-snug">{item.topic}</h3>
                  <p className="text-xs text-[#CBD5E1] leading-relaxed">{item.angle}</p>

                  <div className="pt-2 border-t border-[#1A1F2B] space-y-1.5">
                    <div className="text-[11px] text-[#64748B]">Suggested 2-second hook</div>
                    <p className="text-xs text-rose-200 leading-relaxed">“{item.hookExample}”</p>
                    <p className="text-[11px] text-[#94A3B8]">{item.whyNow}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#1A1F2B]">
                  <span className="text-[11px] font-mono text-[#64748B] truncate">
                    {item.hashtags.slice(0, 3).join(' ')}
                  </span>
                  <button
                    type="button"
                    disabled={Boolean(creatingTopicId)}
                    onClick={() => onBuildShortFromTrend(item, activeNiche)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] hover:bg-white text-[#090B0F] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {isCreating ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Building Short...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Generate Viral Short</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {sources.length > 0 && (
        <div className="pt-4 border-t border-[#222733]">
          <div className="text-xs font-medium text-[#94A3B8] mb-2">Live breaking sources</div>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {sources.map((src, i) => (
              <a
                key={`${src.uri}_${i}`}
                href={src.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-[#CBD5E1] hover:text-white truncate max-w-xs"
              >
                <span className="truncate">{src.title}</span>
                <ExternalLink className="w-3 h-3 shrink-0 text-[#64748B]" />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
