import React, { useState } from 'react';
import {
  Youtube,
  Link2,
  Unlink,
  Upload,
  Trash2,
  ExternalLink,
  Copy,
  Check,
  CalendarClock,
  Sliders,
  Zap,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type {
  AutomationRule,
  CaptionStyleOption,
  PrivacyStatus,
  PublishJob,
  ViralClip,
  YouTubeChannelInfo,
} from '../types';
import { ROYALTY_FREE_TRACKS } from '../lib/musicEngine';

interface AutoPublishViewProps {
  youtubeConfigured: boolean;
  youtubeConnected: boolean;
  youtubeChannel: YouTubeChannelInfo | null;
  oauthRedirectUri: string;
  oauthError: string | null;
  automationRule: AutomationRule;
  publishQueue: PublishJob[];
  clips: ViralClip[];
  isRunningBatch: boolean;
  batchStatusText: string;
  onConnectYouTube: () => void;
  onDisconnectYouTube: () => void;
  onSaveAutomationRule: (rule: AutomationRule) => void;
  onUpdateJobSchedule: (jobId: string, scheduledForIso: string) => void;
  onAutoAssignPeakSlots: () => void;
  onRunAutopilotBatch: () => void;
  onPublishJobNow: (job: PublishJob, openInScheduleMode?: boolean) => void;
  onDeleteJob: (jobId: string) => void;
  onOpenClipInStudio: (clip: ViralClip) => void;
}

function isoToDatetimeLocal(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const AutoPublishView: React.FC<AutoPublishViewProps> = ({
  youtubeConfigured,
  youtubeConnected,
  youtubeChannel,
  oauthRedirectUri,
  oauthError,
  automationRule,
  publishQueue,
  clips,
  isRunningBatch,
  batchStatusText,
  onConnectYouTube,
  onDisconnectYouTube,
  onSaveAutomationRule,
  onUpdateJobSchedule,
  onAutoAssignPeakSlots,
  onRunAutopilotBatch,
  onPublishJobNow,
  onDeleteJob,
  onOpenClipInStudio,
}) => {
  const [copiedUri, setCopiedUri] = useState(false);

  const queuedCount = publishQueue.filter((j) => j.status === 'queued' || j.status === 'failed').length;

  const handleCopyUri = async () => {
    try {
      await navigator.clipboard.writeText(oauthRedirectUri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto space-y-7">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#222733] pb-5">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            YouTube Automation & Smart Scheduler
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Connect your YouTube channel once — ClipPulse renders 1080p HD Shorts with captions & SFX and uploads or schedules them natively on YouTube automatically.
          </p>
        </div>

        {queuedCount > 0 && (
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isRunningBatch}
              onClick={onAutoAssignPeakSlots}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#222733] bg-[#11141B] text-[#CBD5E1] hover:text-white transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>Auto-Pick Peak Times</span>
            </button>
            <button
              type="button"
              disabled={isRunningBatch || !youtubeConnected}
              onClick={onRunAutopilotBatch}
              title={!youtubeConnected ? 'Connect YouTube channel first' : 'Render & schedule all queued Shorts on YouTube'}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#E11D48] hover:bg-[#F43F5E] text-white transition-colors disabled:opacity-45 whitespace-nowrap"
            >
              {isRunningBatch ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Zap className="w-3.5 h-3.5" />
              )}
              <span>
                {isRunningBatch
                  ? 'Running Autopilot...'
                  : `Auto-Schedule All (${queuedCount})`}
              </span>
            </button>
          </div>
        )}
      </div>

      {isRunningBatch && batchStatusText && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-[#11141B] border border-[#E11D48]/40 text-xs text-rose-100">
          <Loader2 className="w-4 h-4 animate-spin text-[#E11D48] shrink-0" />
          <span>{batchStatusText}</span>
        </div>
      )}

      {/* Connected YouTube Channel Panel */}
      <section className="bg-[#11141B] border border-[#222733] rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {youtubeChannel?.thumbnailUrl ? (
              <img
                src={youtubeChannel.thumbnailUrl}
                alt={youtubeChannel.title}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-full object-cover border border-[#222733] shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-[#090B0F] border border-[#222733] flex items-center justify-center shrink-0">
                <Youtube className="w-6 h-6 text-[#E11D48]" />
              </div>
            )}

            <div className="min-w-0">
              <h2 className="text-base font-semibold text-white truncate">
                {youtubeConnected && youtubeChannel
                  ? youtubeChannel.title
                  : 'YouTube Channel Connection'}
              </h2>
              {youtubeConnected && youtubeChannel ? (
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8] mt-0.5">
                  {youtubeChannel.customUrl && <span>{youtubeChannel.customUrl}</span>}
                  {youtubeChannel.customUrl && <span aria-hidden="true">·</span>}
                  <span className="font-mono tabular-nums">
                    {Number(youtubeChannel.subscriberCount).toLocaleString()} subscribers
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {Number(youtubeChannel.viewCount).toLocaleString()} total views
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {Number(youtubeChannel.videoCount).toLocaleString()} videos
                  </span>
                </div>
              ) : (
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  Authorize YouTube Data API v3 upload permissions so ClipPulse can publish & schedule 9:16 Shorts straight to your channel.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {youtubeConnected ? (
              <button
                type="button"
                onClick={onDisconnectYouTube}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-[#222733] bg-[#090B0F] text-[#CBD5E1] hover:text-white transition-colors whitespace-nowrap"
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>Disconnect Channel</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onConnectYouTube}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] hover:bg-white text-[#090B0F] transition-colors whitespace-nowrap"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Connect YouTube Channel</span>
              </button>
            )}
          </div>
        </div>

        {oauthError && !youtubeConnected && (
          <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200 leading-relaxed">
            {oauthError}
          </div>
        )}

        {!youtubeConnected && (
          <div className="pt-4 border-t border-[#222733] space-y-3 text-xs text-[#94A3B8]">
            <div className="font-medium text-[#CBD5E1]">
              {youtubeConfigured
                ? 'Seeing "Access blocked" on Google sign-in? Verify these Google Cloud settings:'
                : 'One-time Google Cloud OAuth setup for live channel uploads'}
            </div>

            <ol className="space-y-1.5 list-decimal list-inside leading-relaxed">
              {!youtubeConfigured && (
                <li>
                  Add <span className="font-mono text-white">YOUTUBE_CLIENT_ID</span> and{' '}
                  <span className="font-mono text-white">YOUTUBE_CLIENT_SECRET</span> in Settings → Secrets.
                </li>
              )}
              <li>
                In <span className="text-white">Google Cloud Console → Google Auth Platform → Audience</span>, add your YouTube Gmail under <span className="text-white">Test users</span>.
              </li>
              <li>
                Enable <span className="text-white">YouTube Data API v3</span> under APIs & Services → Library.
              </li>
              <li>
                Under <span className="text-white">Authorized redirect URIs</span>, add this exact callback URL:
              </li>
            </ol>

            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#090B0F] border border-[#222733]">
              <code className="text-[11px] font-mono text-rose-300 truncate">{oauthRedirectUri}</code>
              <button
                type="button"
                onClick={handleCopyUri}
                className="inline-flex items-center gap-1 text-[11px] text-[#CBD5E1] hover:text-white shrink-0"
              >
                {copiedUri ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedUri ? 'Copied' : 'Copy URI'}</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Autopilot Rules Panel */}
      <section className="bg-[#11141B] border border-[#222733] rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-4 h-4 text-[#E11D48]" />
            <div>
              <h2 className="text-base font-semibold text-white">Autopilot Automation Rules</h2>
              <p className="text-xs text-[#94A3B8]">
                Automatically score, style, and schedule top viral clips to match your posting cadence.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={automationRule.enabled}
            onClick={() =>
              onSaveAutomationRule({ ...automationRule, enabled: !automationRule.enabled })
            }
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              automationRule.enabled
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
            }`}
          >
            {automationRule.enabled ? 'Autopilot Active' : 'Autopilot Paused'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-[#222733]">
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-[#94A3B8]">Minimum Viral Score</span>
              <span className="font-mono tabular-nums text-white">{automationRule.minViralScore}/100</span>
            </div>
            <input
              type="range"
              min={60}
              max={95}
              step={1}
              value={automationRule.minViralScore}
              onChange={(e) =>
                onSaveAutomationRule({
                  ...automationRule,
                  minViralScore: Number(e.target.value),
                })
              }
              className="w-full accent-[#E11D48]"
            />
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1.5">Publish Cadence</label>
            <select
              value={automationRule.cadence}
              onChange={(e) =>
                onSaveAutomationRule({
                  ...automationRule,
                  cadence: e.target.value as AutomationRule['cadence'],
                })
              }
              className="w-full px-3 py-2 text-xs bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48]"
            >
              <option value="daily">Daily (1 Short / day at 6 PM)</option>
              <option value="twice_daily">Twice Daily (11 AM & 6 PM)</option>
              <option value="three_per_week">3× per Week</option>
              <option value="manual">Manual Approval Only</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1.5">Default Visibility</label>
            <select
              value={automationRule.defaultPrivacy}
              onChange={(e) =>
                onSaveAutomationRule({
                  ...automationRule,
                  defaultPrivacy: e.target.value as PrivacyStatus,
                })
              }
              className="w-full px-3 py-2 text-xs bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48]"
            >
              <option value="public">Public</option>
              <option value="unlisted">Unlisted (Review First)</option>
              <option value="private">Private Draft</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1.5">Default Caption & Beat</label>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={automationRule.preferredCaptionStyle}
                onChange={(e) =>
                  onSaveAutomationRule({
                    ...automationRule,
                    preferredCaptionStyle: e.target.value as CaptionStyleOption,
                  })
                }
                className="px-2 py-2 text-xs bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48]"
              >
                <option value="hormozi">Hormozi Bold</option>
                <option value="beast_pop">Beast Pop</option>
                <option value="karaoke">Karaoke Sweep</option>
                <option value="boxed">Boxed Active</option>
                <option value="neon">Neon Glow</option>
                <option value="clean">Clean Bar</option>
              </select>
              <select
                value={automationRule.preferredMusicTrack}
                onChange={(e) =>
                  onSaveAutomationRule({
                    ...automationRule,
                    preferredMusicTrack: e.target.value,
                  })
                }
                className="px-2 py-2 text-xs bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48]"
              >
                {ROYALTY_FREE_TRACKS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Auto-Publish & Scheduled Queue Table */}
      <section className="bg-[#11141B] border border-[#222733] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#222733] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[#E11D48]" />
            <h2 className="text-sm font-semibold text-white">Automated Publishing & Schedule Queue</h2>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
            {publishQueue.length} items
          </span>
        </div>

        {publishQueue.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm text-white font-medium">No Shorts queued for publishing yet</p>
            <p className="text-xs text-[#94A3B8]">
              Pick any video in Discover YouTube with Autopilot enabled, or click “Queue” on any clip in Clip Studio.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#222733] text-[11px] font-medium text-[#94A3B8]">
                  <th className="py-3 px-6">Short Title</th>
                  <th className="py-3 px-4">Platform</th>
                  <th className="py-3 px-4">Scheduled Go-Live Time</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1F2B] text-xs">
                {publishQueue.map((job) => {
                  const linkedClip = clips.find((c) => c.id === job.clipId);
                  const isFinalized = job.status === 'published' || job.status === 'scheduled';
                  return (
                    <tr key={job.id} className="hover:bg-[#090B0F]/60 transition-colors">
                      <td className="py-3.5 px-6 font-medium text-white max-w-xs truncate">
                        {linkedClip ? (
                          <button
                            type="button"
                            onClick={() => onOpenClipInStudio(linkedClip)}
                            className="hover:text-rose-400 text-left truncate max-w-xs"
                          >
                            {job.clipTitle}
                          </button>
                        ) : (
                          job.clipTitle
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-[#CBD5E1] whitespace-nowrap">
                        {job.platform === 'youtube_shorts' ? 'YouTube Shorts' : 'Instagram Reels'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {isFinalized ? (
                          <span className="font-mono tabular-nums text-[#94A3B8]">
                            {job.scheduledFor
                              ? new Date(job.scheduledFor).toLocaleString(undefined, {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : 'Published live'}
                          </span>
                        ) : (
                          <input
                            type="datetime-local"
                            value={isoToDatetimeLocal(job.scheduledFor)}
                            onChange={(e) => {
                              const parsed = new Date(e.target.value);
                              if (Number.isFinite(parsed.getTime())) {
                                onUpdateJobSchedule(job.id, parsed.toISOString());
                              }
                            }}
                            aria-label={`Schedule time for ${job.clipTitle}`}
                            className="px-2.5 py-1.5 text-[11px] font-mono tabular-nums bg-[#090B0F] border border-[#222733] rounded-md text-[#CBD5E1] focus:outline-none focus:border-[#E11D48]"
                          />
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`font-medium capitalize ${
                            job.status === 'published'
                              ? 'text-emerald-400'
                              : job.status === 'scheduled'
                                ? 'text-sky-400'
                                : job.status === 'failed'
                                  ? 'text-rose-400'
                                  : 'text-amber-400'
                          }`}
                        >
                          {job.status === 'scheduled' ? 'Scheduled on YouTube' : job.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {job.youtubeUrl ? (
                            <a
                              href={job.youtubeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
                            >
                              <span>{job.status === 'scheduled' ? 'View Scheduled' : 'Watch Short'}</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={isRunningBatch}
                                onClick={() => onPublishJobNow(job, true)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#E11D48] hover:bg-[#F43F5E] text-white font-medium transition-colors disabled:opacity-50"
                              >
                                <CalendarClock className="w-3 h-3" />
                                <span>Schedule</span>
                              </button>
                              <button
                                type="button"
                                disabled={isRunningBatch}
                                onClick={() => onPublishJobNow(job, false)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#FAFAFA] hover:bg-white text-[#090B0F] font-semibold transition-colors disabled:opacity-50"
                              >
                                <Upload className="w-3 h-3" />
                                <span>Post Now</span>
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteJob(job.id)}
                            className="p-1.5 text-[#64748B] hover:text-rose-400 transition-colors"
                            aria-label="Remove job"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
