import React, { useState } from 'react';
import { X, Upload, CalendarClock, CheckCircle2, AlertCircle } from 'lucide-react';
import type { PrivacyStatus, ViralClip, YouTubeChannelInfo } from '../types';

interface PublishConfirmModalProps {
  clip: ViralClip;
  channel: YouTubeChannelInfo | null;
  defaultPrivacy: PrivacyStatus;
  initialScheduledFor?: string;
  isBusy: boolean;
  progressLabel: string;
  progressPercent: number;
  error: string | null;
  onClose: () => void;
  onConfirm: (opts: {
    title: string;
    description: string;
    privacy: PrivacyStatus;
    tags: string[];
    publishAt?: string;
  }) => void;
}

function toLocalDateTimeInput(iso?: string): string {
  const base = iso ? new Date(iso) : new Date(Date.now() + 3 * 60 * 60 * 1000);
  const valid = Number.isFinite(base.getTime()) && base.getTime() > Date.now()
    ? base
    : new Date(Date.now() + 3 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${valid.getFullYear()}-${pad(valid.getMonth() + 1)}-${pad(valid.getDate())}T${pad(valid.getHours())}:${pad(valid.getMinutes())}`;
}

export const PublishConfirmModal: React.FC<PublishConfirmModalProps> = ({
  clip,
  channel,
  defaultPrivacy,
  initialScheduledFor,
  isBusy,
  progressLabel,
  progressPercent,
  error,
  onClose,
  onConfirm,
}) => {
  const [title, setTitle] = useState(clip.seoTitle || clip.title);
  const [description, setDescription] = useState(
    `${clip.seoDescription}\n\n${clip.hashtags.join(' ')}`.trim()
  );
  const [mode, setMode] = useState<'now' | 'schedule'>(initialScheduledFor ? 'schedule' : 'now');
  const [privacy, setPrivacy] = useState<PrivacyStatus>(defaultPrivacy);
  const [scheduleLocal, setScheduleLocal] = useState<string>(() =>
    toLocalDateTimeInput(initialScheduledFor)
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || isBusy) return;

    let publishAtIso: string | undefined;
    if (mode === 'schedule' && scheduleLocal) {
      const parsed = new Date(scheduleLocal);
      if (Number.isFinite(parsed.getTime()) && parsed.getTime() > Date.now() + 2 * 60 * 1000) {
        publishAtIso = parsed.toISOString();
      }
    }

    onConfirm({
      title: title.trim().slice(0, 100),
      description: description.trim().slice(0, 5000),
      privacy: publishAtIso ? 'private' : privacy,
      tags: [...clip.keywords, ...clip.hashtags.map((h) => h.replace(/^#/, ''))].slice(0, 20),
      publishAt: publishAtIso,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-modal-title"
    >
      <div className="w-full max-w-xl bg-[#11141B] border border-[#222733] rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#222733]">
          <div>
            <h2 id="publish-modal-title" className="text-base font-semibold text-white">
              {mode === 'schedule' ? 'Schedule YouTube Short Automatically' : 'Publish Short to YouTube'}
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              {channel
                ? `Target channel: ${channel.title}`
                : 'Connect your YouTube channel in Auto-Publish first'}
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="p-2 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A1F2B] transition-colors disabled:opacity-40"
            aria-label="Close publish confirmation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Publish Now vs Native YouTube Schedule Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#090B0F] border border-[#222733] rounded-lg">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setMode('now')}
              className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                mode === 'now'
                  ? 'bg-[#FAFAFA] text-[#090B0F]'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              Publish Immediately
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setMode('schedule')}
              className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                mode === 'schedule'
                  ? 'bg-[#E11D48] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              Schedule Auto-Post
            </button>
          </div>

          <div>
            <label htmlFor="yt-pub-title" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Viral Short Title (max 100 chars)
            </label>
            <input
              id="yt-pub-title"
              type="text"
              maxLength={100}
              required
              disabled={isBusy}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48]"
            />
          </div>

          <div>
            <label htmlFor="yt-pub-desc" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              SEO Description & Hashtags
            </label>
            <textarea
              id="yt-pub-desc"
              rows={4}
              disabled={isBusy}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48] resize-none"
            />
          </div>

          {mode === 'schedule' ? (
            <div className="space-y-2">
              <label htmlFor="yt-schedule-time" className="block text-xs font-medium text-[#CBD5E1]">
                Scheduled Publish Date & Time (YouTube Native Auto-Go-Live)
              </label>
              <input
                id="yt-schedule-time"
                type="datetime-local"
                required
                disabled={isBusy}
                value={scheduleLocal}
                onChange={(e) => setScheduleLocal(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48]"
              />
              <p className="text-[11px] text-[#94A3B8]">
                Uploaded securely to YouTube now and set to automatically go Public at this exact time even if you close the app.
              </p>
            </div>
          ) : (
            <div>
              <span className="block text-xs font-medium text-[#CBD5E1] mb-2">Visibility on YouTube</span>
              <div className="grid grid-cols-3 gap-2">
                {(['public', 'unlisted', 'private'] as PrivacyStatus[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    disabled={isBusy}
                    onClick={() => setPrivacy(opt)}
                    className={`py-2 px-3 rounded-lg text-xs font-medium capitalize border transition-colors ${
                      privacy === opt
                        ? 'bg-[#FAFAFA] border-[#FAFAFA] text-[#090B0F] font-semibold'
                        : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {isBusy && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs text-[#CBD5E1]">
                <span>{progressLabel}</span>
                <span className="font-mono tabular-nums">{progressPercent}%</span>
              </div>
              <div className="h-1.5 w-full bg-[#1A1F2B] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#E11D48] transition-all duration-150"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-[#222733]">
            <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span className="font-mono tabular-nums">1080×1920 HD · SFX & Captions</span>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-[#CBD5E1] hover:text-white rounded-lg border border-[#222733] hover:bg-[#1A1F2B] transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isBusy || !channel}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors disabled:opacity-45 whitespace-nowrap"
              >
                {mode === 'schedule' ? (
                  <CalendarClock className="w-3.5 h-3.5" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>
                  {isBusy
                    ? 'Rendering & Uploading...'
                    : mode === 'schedule'
                      ? 'Upload & Schedule on YouTube'
                      : 'Confirm & Publish Now'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
