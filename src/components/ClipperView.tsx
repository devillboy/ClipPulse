import React, { useRef, useState } from 'react';
import {
  Link2,
  Upload,
  Scissors,
  Play,
  ArrowRight,
  Download,
  CalendarClock,
  FileVideo,
  AlertCircle,
  Loader2,
  SlidersHorizontal,
  Compass,
} from 'lucide-react';
import type {
  AiHealthStatus,
  CaptionStyleOption,
  ProjectItem,
  PublishPlatform,
  ScriptLanguageOption,
  ViralClip,
} from '../types';

interface ClipperViewProps {
  projects: ProjectItem[];
  clips: ViralClip[];
  activeProjectId: string | null;
  aiHealth: AiHealthStatus;
  isExtracting: boolean;
  extractionStage: string;
  extractionError: string | null;
  onExtractFromYouTube: (params: {
    url: string;
    localVideoFile: File | null;
    targetPlatform: PublishPlatform;
    clipCount: number;
    captionStyle: CaptionStyleOption;
    language: ScriptLanguageOption;
    transcriptHint: string;
  }) => void;
  onExtractFromLocalUpload: (params: {
    file: File;
    title: string;
    targetPlatform: PublishPlatform;
    clipCount: number;
    captionStyle: CaptionStyleOption;
    language: ScriptLanguageOption;
    transcriptHint: string;
  }) => void;
  onSelectProject: (projectId: string) => void;
  onOpenClipInStudio: (clip: ViralClip) => void;
  onQueueClip: (clip: ViralClip) => void;
  onQuickExportClip: (clip: ViralClip) => void;
  onGoToDiscover: () => void;
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function getScoreTone(score: number): string {
  if (score >= 85) return 'text-emerald-400';
  if (score >= 72) return 'text-amber-400';
  return 'text-rose-400';
}

function formatLayoutLabel(mode: ViralClip['layoutMode']): string {
  if (mode === 'blur_fill') return 'Blur-Fill Cinema';
  if (mode === 'split_cinema') return 'Dual Split';
  return 'Smart 9:16 Crop';
}

export const ClipperView: React.FC<ClipperViewProps> = ({
  projects,
  clips,
  activeProjectId,
  aiHealth,
  isExtracting,
  extractionStage,
  extractionError,
  onExtractFromYouTube,
  onExtractFromLocalUpload,
  onSelectProject,
  onOpenClipInStudio,
  onQueueClip,
  onQuickExportClip,
  onGoToDiscover,
}) => {
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [targetPlatform, setTargetPlatform] = useState<PublishPlatform>('youtube_shorts');
  const [language, setLanguage] = useState<ScriptLanguageOption>('en');
  const [clipCount, setClipCount] = useState<number>(4);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyleOption>('hormozi');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [transcriptHint, setTranscriptHint] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeProject = projects.find((p) => p.id === activeProjectId) || projects[0] || null;
  const visibleClips = activeProject
    ? clips
        .filter((c) => c.projectId === activeProject.id)
        .sort((a, b) => b.viralScore - a.viralScore)
    : [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isExtracting) return;
    const trimmed = youtubeUrl.trim();
    if (trimmed) {
      onExtractFromYouTube({
        url: trimmed,
        localVideoFile: localFile,
        targetPlatform,
        clipCount,
        captionStyle,
        language,
        transcriptHint,
      });
    } else if (localFile) {
      onExtractFromLocalUpload({
        file: localFile,
        title: localFile.name.replace(/\.[^.]+$/, ''),
        targetPlatform,
        clipCount,
        captionStyle,
        language,
        transcriptHint,
      });
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped && dropped.type.startsWith('video/')) {
      setLocalFile(dropped);
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto space-y-8">
      {/* Primary Dual-Mode Ingestion Anchor */}
      <section className="bg-[#11141B] border border-[#222733] rounded-xl p-6 lg:p-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-6">
          <div className="max-w-2xl">
            <h1 className="text-2xl lg:text-[28px] font-bold text-white tracking-tight text-balance">
              Turn long videos into viral Shorts with captions, SFX & voiceover
            </h1>
            <p className="text-sm text-[#94A3B8] mt-2 leading-relaxed">
              Drop any MP4/MOV for automatic speech transcription and vertical cuts, or paste a YouTube link to craft copyright-safe Shorts ready for scheduled YouTube publishing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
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

            <div className="flex items-center gap-1 p-1 bg-[#090B0F] border border-[#222733] rounded-lg">
              <button
                type="button"
                onClick={() => setTargetPlatform('youtube_shorts')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  targetPlatform === 'youtube_shorts'
                    ? 'bg-[#FAFAFA] text-[#090B0F] font-semibold'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                YouTube Shorts
              </button>
              <button
                type="button"
                onClick={() => setTargetPlatform('instagram_reels')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  targetPlatform === 'instagram_reels'
                    ? 'bg-[#FAFAFA] text-[#090B0F] font-semibold'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                Instagram Reels
              </button>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Link2 className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="url"
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="Paste any YouTube URL — or browse YouTube directly in the Discover tab"
                disabled={isExtracting}
                className="w-full pl-10 pr-4 py-3 text-sm bg-[#090B0F] border border-[#222733] rounded-lg text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#E11D48] transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={isExtracting || (!youtubeUrl.trim() && !localFile)}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold rounded-lg bg-[#FAFAFA] hover:bg-white text-[#090B0F] transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {isExtracting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Processing AI Edit...</span>
                </>
              ) : (
                <>
                  <Scissors className="w-4 h-4" />
                  <span>{localFile && !youtubeUrl.trim() ? 'Auto-Cut Uploaded Video' : 'Generate Viral Clips'}</span>
                </>
              )}
            </button>
          </div>

          {/* Direct video upload strip */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-lg border border-dashed transition-colors ${
              isDragging
                ? 'border-[#E11D48] bg-[#E11D48]/10'
                : 'border-[#222733] bg-[#090B0F]/70'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <FileVideo className="w-4 h-4 text-[#64748B] shrink-0" />
              <div className="min-w-0">
                {localFile ? (
                  <p className="text-xs text-white truncate">
                    Footage ready: <span className="font-medium text-rose-300">{localFile.name}</span>{' '}
                    <span className="text-[#64748B] font-mono tabular-nums">
                      ({(localFile.size / (1024 * 1024)).toFixed(1)} MB) · Speech transcription & auto-cut enabled
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-[#94A3B8]">
                    Drop an MP4/MOV video for real speech transcription + auto-cutting, or browse YouTube videos inside the app.
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm"
                className="hidden"
                onChange={(e) => {
                  const chosen = e.target.files?.[0] || null;
                  if (chosen) setLocalFile(chosen);
                }}
              />
              {localFile && (
                <button
                  type="button"
                  onClick={() => setLocalFile(null)}
                  className="px-2.5 py-1.5 text-xs text-[#94A3B8] hover:text-white transition-colors whitespace-nowrap"
                >
                  Remove
                </button>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:text-white bg-[#11141B] border border-[#222733] rounded-md transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{localFile ? 'Replace Video' : 'Attach MP4 / MOV'}</span>
              </button>
              <button
                type="button"
                onClick={onGoToDiscover}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:text-white bg-[#11141B] border border-[#222733] rounded-md transition-colors whitespace-nowrap"
              >
                <Compass className="w-3.5 h-3.5 text-[#E11D48]" />
                <span>Find on YouTube</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#94A3B8] hover:text-white rounded-md transition-colors whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Options</span>
              </button>
            </div>
          </div>

          {showAdvanced && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-[#222733]">
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1.5">Clips to Extract</label>
                <div className="flex items-center gap-1 p-1 bg-[#090B0F] border border-[#222733] rounded-lg">
                  {[3, 4, 5].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setClipCount(num)}
                      className={`flex-1 py-1.5 text-xs font-mono tabular-nums rounded-md transition-colors ${
                        clipCount === num ? 'bg-[#222733] text-white' : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {num} Clips
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#94A3B8] mb-1.5">Default Caption Style</label>
                <select
                  value={captionStyle}
                  onChange={(e) => setCaptionStyle(e.target.value as CaptionStyleOption)}
                  className="w-full px-3 py-2 text-xs bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48]"
                >
                  <option value="hormozi">Hormozi Bold (High Impact)</option>
                  <option value="beast_pop">Beast Pop (Bouncy Tilt)</option>
                  <option value="karaoke">Karaoke Word Sweep</option>
                  <option value="boxed">Boxed Active Word</option>
                  <option value="neon">Electric Neon Glow</option>
                  <option value="clean">Clean Creator Bar</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#94A3B8] mb-1.5">Topic Focus or Notes (Optional)</label>
                <input
                  type="text"
                  value={transcriptHint}
                  onChange={(e) => setTranscriptHint(e.target.value)}
                  placeholder="e.g. Focus on shocking stats or money tips"
                  className="w-full px-3 py-2 text-xs bg-[#090B0F] border border-[#222733] rounded-lg text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#E11D48]"
                />
              </div>
            </div>
          )}

          {isExtracting && (
            <div className="flex items-center justify-between px-4 py-3 rounded-lg bg-[#090B0F] border border-[#E11D48]/35 text-xs text-rose-100">
              <div className="flex items-center gap-2.5">
                <Loader2 className="w-4 h-4 animate-spin text-[#E11D48]" />
                <span>{extractionStage || 'Extracting viral hooks, captions, SFX, and SEO metadata...'}</span>
              </div>
              <span className="font-mono text-[#94A3B8]">
                {aiHealth.activeEngine || 'Multi-Model AI'}
              </span>
            </div>
          )}

          {extractionError && (
            <div className="flex items-start gap-2.5 px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{extractionError}</span>
            </div>
          )}
        </form>
      </section>

      {/* Project Switcher & Ranked Viral Clips */}
      {projects.length > 0 && (
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#222733] pb-4">
            <div>
              <h2 className="text-lg font-semibold text-white">
                {activeProject ? activeProject.title : 'Extracted Viral Clips'}
              </h2>
              {activeProject && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8] mt-1">
                  <span>{activeProject.sourceType === 'upload' ? 'Uploaded Video Auto-Cut' : activeProject.channelName || 'Creator Source'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatDuration(activeProject.durationSec)} source</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{visibleClips.length} viral clips ranked</span>
                </div>
              )}
            </div>

            {projects.length > 1 && (
              <select
                value={activeProject?.id || ''}
                onChange={(e) => onSelectProject(e.target.value)}
                className="px-3 py-2 text-xs bg-[#11141B] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48] max-w-xs"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title.slice(0, 48)}
                  </option>
                ))}
              </select>
            )}
          </div>

          {activeProject?.summary && (
            <p className="text-sm text-[#94A3B8] leading-relaxed max-w-4xl">
              {activeProject.summary}
            </p>
          )}

          <div className="space-y-3.5">
            {visibleClips.map((clip, idx) => {
              const clipDuration = Math.max(1, clip.endSec - clip.startSec);
              return (
                <article
                  key={clip.id}
                  className="bg-[#11141B] border border-[#222733] hover:border-[#333B4D] rounded-xl p-5 transition-colors"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                    <div className="space-y-2.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                        <span className="font-mono tabular-nums text-white">#{idx + 1}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatDuration(clip.startSec)}–{formatDuration(clip.endSec)} ({clipDuration}s)
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatLayoutLabel(clip.layoutMode)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{clip.captionStyle.replace('_', ' ')} captions</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize text-emerald-400">{clip.status}</span>
                      </div>

                      <h3 className="text-base font-semibold text-white leading-snug">
                        {clip.title}
                      </h3>

                      <p className="text-sm text-[#94A3B8] leading-relaxed line-clamp-2">
                        “{clip.hook || clip.transcript}”
                      </p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#64748B] pt-1">
                        <span className="text-[#94A3B8] truncate max-w-md">
                          SEO Title: <span className="text-[#CBD5E1]">{clip.seoTitle}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-md font-mono text-[11px] text-rose-300/90">
                          {clip.hashtags.slice(0, 4).join(' ')}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-4 shrink-0 border-t lg:border-t-0 lg:border-l border-[#222733] pt-4 lg:pt-0 lg:pl-6 min-w-[230px]">
                      <div className="flex items-center gap-5">
                        <div>
                          <div className="text-[11px] text-[#94A3B8]">Viral Score</div>
                          <div className={`text-2xl font-bold font-mono tabular-nums ${getScoreTone(clip.viralScore)}`}>
                            {clip.viralScore}
                            <span className="text-xs text-[#64748B] font-normal">/100</span>
                          </div>
                        </div>
                        <div className="h-8 w-px bg-[#222733]" />
                        <div className="space-y-0.5 text-xs">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[#64748B]">Hook</span>
                            <span className="font-mono tabular-nums text-[#CBD5E1]">{clip.hookScore}</span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[#64748B]">SEO</span>
                            <span className="font-mono tabular-nums text-[#CBD5E1]">{clip.seoScore}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenClipInStudio(clip)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] hover:bg-white text-[#090B0F] transition-colors whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Edit in Studio</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onQuickExportClip(clip)}
                          title="Export 1080p HD Video"
                          className="p-2 rounded-lg border border-[#222733] bg-[#090B0F] text-[#CBD5E1] hover:text-white hover:border-[#333B4D] transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onQueueClip(clip)}
                          title="Add to Auto-Publish Queue"
                          className="p-2 rounded-lg border border-[#222733] bg-[#090B0F] text-[#CBD5E1] hover:text-white hover:border-[#333B4D] transition-colors"
                        >
                          <CalendarClock className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Clean Empty State */}
      {projects.length === 0 && !isExtracting && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2">
          <div className="bg-[#11141B] border border-[#222733] rounded-xl p-5 space-y-2">
            <div className="text-xs font-mono text-[#E11D48]">01. Discover or Upload</div>
            <h3 className="text-sm font-semibold text-white">Find YouTube Videos Inside ClipPulse</h3>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Search trending YouTube podcasts and interviews directly inside the Discover tab — or drop your own MP4/MOV for automatic speech transcription.
            </p>
            <button
              type="button"
              onClick={onGoToDiscover}
              className="inline-flex items-center gap-1 text-xs font-medium text-white hover:text-rose-300 pt-1"
            >
              <span>Open YouTube Discovery</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="bg-[#11141B] border border-[#222733] rounded-xl p-5 space-y-2">
            <div className="text-xs font-mono text-[#E11D48]">02. Pro Editing & SFX</div>
            <h3 className="text-sm font-semibold text-white">Captions, Sound Effects & Voiceover</h3>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Apply Hormozi & Beast captions, synchronized Boom/Whoosh/Pop sound effects, Sarvam Hindi/Hinglish/English voiceovers, and copyright-safe framing in one click.
            </p>
          </div>
          <div className="bg-[#11141B] border border-[#222733] rounded-xl p-5 space-y-2">
            <div className="text-xs font-mono text-[#E11D48]">03. Hands-Free Autopilot</div>
            <h3 className="text-sm font-semibold text-white">Native YouTube Auto-Scheduling</h3>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Render 1080×1920 HD videos and upload straight to your connected YouTube channel with viral titles, descriptions, hashtags, and scheduled go-live times.
            </p>
          </div>
        </section>
      )}
    </div>
  );
};
