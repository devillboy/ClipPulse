import React, { useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Music,
  Zap,
  Sparkles,
  Type,
  Video,
  Camera,
  Captions,
  Trash2,
  Plus,
  Upload,
  Scissors,
  ZoomIn,
} from 'lucide-react';
import type {
  TimelineSfxEvent,
  TimelineSfxType,
  TimelineTextOverlay,
  TimelineZoomKeyframe,
  ViralClip,
} from '../types';
import { ROYALTY_FREE_TRACKS, studioBeatEngine } from '../lib/musicEngine';

interface MultiTrackTimelineProps {
  clip: ViralClip;
  clipDuration: number;
  projectDurationSec: number;
  elapsedSec: number;
  isPlaying: boolean;
  isMuted: boolean;
  hasLocalVideo: boolean;
  hasYouTubeVideo: boolean;
  hasFacecamVideo: boolean;
  customAudioName: string | null;
  auditionTrackId: string | null;
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeek: (sec: number) => void;
  onToggleMute: () => void;
  onTestAudio: () => void;
  onToggleAuditionMusic: () => void;
  onUploadCustomAudio: (file: File) => void;
  onClearCustomAudio: () => void;
  onOpenFacecamTab: () => void;
  onUpdateClip: (patch: Partial<ViralClip>) => void;
}

const SFX_LABELS: Record<TimelineSfxType, string> = {
  boom: 'Boom',
  whoosh: 'Whoosh',
  pop: 'Pop',
  riser: 'Riser',
  ding: 'Ding',
  shutter: 'Shutter',
  glitch: 'Glitch',
};

const QUICK_SFX_TYPES: TimelineSfxType[] = [
  'boom',
  'whoosh',
  'pop',
  'shutter',
  'glitch',
  'riser',
  'ding',
];

function fmtTime(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  const tenths = Math.floor((s % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}.${tenths}`;
}

type SelectedTimelineItem =
  | { kind: 'sfx'; id: string }
  | { kind: 'zoom'; id: string }
  | { kind: 'text'; id: string }
  | { kind: 'caption_group'; groupIndex: number }
  | null;

export const MultiTrackTimeline: React.FC<MultiTrackTimelineProps> = ({
  clip,
  clipDuration,
  projectDurationSec,
  elapsedSec,
  isPlaying,
  isMuted,
  hasLocalVideo,
  hasYouTubeVideo,
  hasFacecamVideo,
  customAudioName,
  auditionTrackId,
  onTogglePlay,
  onRestart,
  onSeek,
  onToggleMute,
  onTestAudio,
  onToggleAuditionMusic,
  onUploadCustomAudio,
  onClearCustomAudio,
  onOpenFacecamTab,
  onUpdateClip,
}) => {
  const lanesRef = useRef<HTMLDivElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const [selected, setSelected] = useState<SelectedTimelineItem>(null);
  const [quickSfxChoice, setQuickSfxChoice] = useState<TimelineSfxType>('boom');
  const [dragging, setDragging] = useState<{
    kind: 'playhead' | 'sfx' | 'zoom' | 'text_start' | 'text_end';
    id?: string;
  } | null>(null);

  const safeDur = Math.max(4, clipDuration);
  const playheadPct = Math.max(0, Math.min(100, (elapsedSec / safeDur) * 100));

  const sfxEvents = clip.sfxEvents || [];
  const zoomKeyframes = clip.zoomKeyframes || [];
  const textOverlays = clip.textOverlays || [];

  // Group word captions into readable 3-word phrase blocks for visual track editing
  const captionGroups = useMemo(() => {
    const words = clip.captions || [];
    const groups: Array<{
      groupIndex: number;
      startIndex: number;
      endIndex: number;
      start: number;
      end: number;
      text: string;
    }> = [];
    const size = 3;
    for (let i = 0; i < words.length; i += size) {
      const slice = words.slice(i, i + size);
      if (slice.length === 0) continue;
      groups.push({
        groupIndex: groups.length,
        startIndex: i,
        endIndex: i + slice.length - 1,
        start: slice[0].start,
        end: Math.max(slice[0].start + 0.35, slice[slice.length - 1].end),
        text: slice.map((w) => w.word).join(' '),
      });
    }
    return groups;
  }, [clip.captions]);

  const activeTrackDef = useMemo(
    () => ROYALTY_FREE_TRACKS.find((t) => t.id === clip.musicTrackId) || ROYALTY_FREE_TRACKS[0],
    [clip.musicTrackId]
  );

  const rulerTicks = useMemo(() => {
    const step = safeDur <= 16 ? 2 : safeDur <= 35 ? 5 : 10;
    const ticks: number[] = [];
    for (let t = 0; t <= safeDur; t += step) {
      ticks.push(Number(t.toFixed(1)));
    }
    return ticks;
  }, [safeDur]);

  const waveformBars = useMemo(() => {
    const bars: number[] = [];
    const seed = (clip.musicTrackId || 'beat').length * 7;
    for (let i = 0; i < 64; i++) {
      const h =
        28 +
        Math.round(
          Math.abs(Math.sin(i * 0.52 + seed)) * 44 +
            Math.abs(Math.cos(i * 1.15 - seed * 0.4)) * 24
        );
      bars.push(Math.min(96, h));
    }
    return bars;
  }, [clip.musicTrackId]);

  const clientXToTime = (clientX: number): number => {
    const rect = lanesRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Number((ratio * safeDur).toFixed(2));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const t = clientXToTime(e.clientX);
    if (dragging.kind === 'playhead') {
      onSeek(t);
    } else if (dragging.kind === 'sfx' && dragging.id) {
      const next = sfxEvents.map((ev) => (ev.id === dragging.id ? { ...ev, timeSec: t } : ev));
      onUpdateClip({ sfxEvents: next });
    } else if (dragging.kind === 'zoom' && dragging.id) {
      const next = zoomKeyframes.map((kf) => (kf.id === dragging.id ? { ...kf, timeSec: t } : kf));
      onUpdateClip({ zoomKeyframes: next });
    } else if (dragging.kind === 'text_start' && dragging.id) {
      const next = textOverlays.map((ov) =>
        ov.id === dragging.id ? { ...ov, startSec: Math.min(t, ov.endSec - 0.5) } : ov
      );
      onUpdateClip({ textOverlays: next });
    } else if (dragging.kind === 'text_end' && dragging.id) {
      const next = textOverlays.map((ov) =>
        ov.id === dragging.id ? { ...ov, endSec: Math.max(t, ov.startSec + 0.5) } : ov
      );
      onUpdateClip({ textOverlays: next });
    }
  };

  const handlePointerUp = () => {
    if (dragging) setDragging(null);
  };

  const handleAddSfxAtPlayhead = (sfxType: TimelineSfxType = quickSfxChoice) => {
    const id = `sfx_${Date.now()}_${Math.floor(Math.random() * 999)}`;
    const nextEvent: TimelineSfxEvent = {
      id,
      timeSec: Number(Math.max(0, Math.min(safeDur - 0.1, elapsedSec)).toFixed(2)),
      sfx: sfxType,
      volume: clip.sfxVolume ?? 0.78,
    };
    const next = [...sfxEvents, nextEvent].sort((a, b) => a.timeSec - b.timeSec).slice(0, 30);
    onUpdateClip({ sfxEvents: next });
    studioBeatEngine.playSfx(sfxType, nextEvent.volume);
    setSelected({ kind: 'sfx', id });
  };

  const handleAddZoomAtPlayhead = (withShake = false) => {
    const id = `zoom_${Date.now()}_${Math.floor(Math.random() * 999)}`;
    const nextKf: TimelineZoomKeyframe = {
      id,
      timeSec: Number(Math.max(0, Math.min(safeDur - 0.4, elapsedSec)).toFixed(2)),
      durationSec: withShake ? 0.9 : 1.35,
      targetZoom: withShake ? 1.34 : 1.24,
      shake: withShake,
    };
    const next = [...zoomKeyframes, nextKf].sort((a, b) => a.timeSec - b.timeSec).slice(0, 24);
    onUpdateClip({ zoomKeyframes: next });
    studioBeatEngine.playSfx(withShake ? 'glitch' : 'whoosh', 0.65);
    setSelected({ kind: 'zoom', id });
  };

  const handleAddTextOverlayAtPlayhead = () => {
    const id = `txt_${Date.now()}_${Math.floor(Math.random() * 999)}`;
    const startSec = Number(Math.max(0, Math.min(safeDur - 1.5, elapsedSec)).toFixed(2));
    const endSec = Number(Math.min(safeDur, startSec + 2.8).toFixed(2));
    const nextOv: TimelineTextOverlay = {
      id,
      text: 'WAIT FOR IT...',
      startSec,
      endSec,
      yPercent: 0.28,
      style: 'hook_pill',
    };
    const next = [...textOverlays, nextOv].sort((a, b) => a.startSec - b.startSec).slice(0, 16);
    onUpdateClip({ textOverlays: next });
    studioBeatEngine.playSfx('pop', 0.65);
    setSelected({ kind: 'text', id });
  };

  const handleTrimAdjust = (edge: 'start' | 'end', delta: number) => {
    const maxSec = Math.max(projectDurationSec || 600, clip.endSec + 60);
    if (edge === 'start') {
      const nextStart = Math.max(0, Math.min(clip.endSec - 4, Math.round(clip.startSec + delta)));
      onUpdateClip({ startSec: nextStart });
    } else {
      const nextEnd = Math.max(clip.startSec + 4, Math.min(maxSec, Math.round(clip.endSec + delta)));
      onUpdateClip({ endSec: nextEnd });
    }
  };

  const selectedSfx =
    selected?.kind === 'sfx' ? sfxEvents.find((e) => e.id === selected.id) || null : null;
  const selectedZoom =
    selected?.kind === 'zoom' ? zoomKeyframes.find((k) => k.id === selected.id) || null : null;
  const selectedText =
    selected?.kind === 'text' ? textOverlays.find((o) => o.id === selected.id) || null : null;
  const selectedCapGroup =
    selected?.kind === 'caption_group' ? captionGroups[selected.groupIndex] || null : null;

  return (
    <section
      className="bg-[#11141B] border border-[#222733] rounded-xl overflow-hidden select-none"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
    >
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/mp4,audio/aac"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadCustomAudio(f);
          e.target.value = '';
        }}
      />

      {/* NLE Transport & Quick-Insert Toolbar */}
      <div className="px-4 py-3 border-b border-[#222733] flex flex-wrap items-center justify-between gap-3 bg-[#0D1016]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-[#090B0F] text-xs font-semibold transition-colors whitespace-nowrap"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            title="Restart from 00:00"
            className="p-2 rounded-lg border border-[#222733] bg-[#11141B] hover:border-[#343C4E] text-[#CBD5E1] hover:text-white transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            title={isMuted ? 'Unmute timeline' : 'Mute timeline'}
            className={`p-2 rounded-lg border transition-colors ${
              isMuted
                ? 'border-[#E11D48]/50 bg-[#E11D48]/15 text-[#E11D48]'
                : 'border-[#222733] bg-[#11141B] text-[#CBD5E1] hover:text-white'
            }`}
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          <div className="px-2.5 py-1.5 rounded-md bg-[#090B0F] border border-[#222733] font-mono text-xs tabular-nums text-white whitespace-nowrap">
            <span>{fmtTime(elapsedSec)}</span>
            <span className="text-[#475569] mx-1">/</span>
            <span className="text-[#94A3B8]">{fmtTime(safeDur)}</span>
          </div>

          <button
            type="button"
            onClick={onTestAudio}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#222733] bg-[#11141B] hover:border-[#E11D48]/60 text-[11px] font-medium text-[#CBD5E1] hover:text-white transition-colors whitespace-nowrap"
          >
            <Volume2 className="w-3 h-3 text-[#E11D48]" />
            <span>Test Audio</span>
          </button>
        </div>

        {/* Manual Track Insert Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-[#222733] bg-[#090B0F] overflow-hidden">
            <select
              value={quickSfxChoice}
              onChange={(e) => setQuickSfxChoice(e.target.value as TimelineSfxType)}
              aria-label="Choose SFX type"
              className="px-2 py-1.5 text-[11px] bg-transparent text-[#CBD5E1] focus:outline-none"
            >
              {QUICK_SFX_TYPES.map((t) => (
                <option key={t} value={t} className="bg-[#090B0F]">
                  {SFX_LABELS[t]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => handleAddSfxAtPlayhead(quickSfxChoice)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#161B26] hover:bg-[#1E2534] border-l border-[#222733] text-[11px] font-medium text-white whitespace-nowrap"
            >
              <Zap className="w-3 h-3 text-[#E11D48]" />
              <span>+ SFX</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleAddZoomAtPlayhead(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#222733] bg-[#090B0F] hover:border-[#38BDF8]/60 text-[11px] font-medium text-[#CBD5E1] hover:text-white whitespace-nowrap"
          >
            <ZoomIn className="w-3 h-3 text-[#38BDF8]" />
            <span>+ Zoom Punch</span>
          </button>

          <button
            type="button"
            onClick={() => handleAddZoomAtPlayhead(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#222733] bg-[#090B0F] hover:border-[#F59E0B]/60 text-[11px] font-medium text-[#CBD5E1] hover:text-white whitespace-nowrap"
          >
            <Sparkles className="w-3 h-3 text-amber-400" />
            <span>+ Impact Shake</span>
          </button>

          <button
            type="button"
            onClick={handleAddTextOverlayAtPlayhead}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#222733] bg-[#090B0F] hover:border-emerald-500/60 text-[11px] font-medium text-[#CBD5E1] hover:text-white whitespace-nowrap"
          >
            <Type className="w-3 h-3 text-emerald-400" />
            <span>+ Text Pop</span>
          </button>
        </div>
      </div>

      {/* Multi-Track Grid: Left Track Headers + Right Scrubbable Lanes */}
      <div className="grid grid-cols-[170px_1fr] lg:grid-cols-[200px_1fr]">
        {/* Left Track Header Column */}
        <div className="border-r border-[#222733] bg-[#0D1016]">
          <div className="h-8 px-3 border-b border-[#222733] flex items-center justify-between text-[11px] font-mono text-[#64748B]">
            <span>TRACKS (5)</span>
            <span>{clip.playbackSpeed || 1.05}x</span>
          </div>

          {/* Track 1 Header: Main Video */}
          <div className="h-12 px-3 border-b border-[#1A1F2B] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Video className="w-3.5 h-3.5 text-[#E11D48] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-white truncate">V1 · Main Video</div>
                <div className="text-[10px] font-mono text-[#64748B] tabular-nums">
                  {clip.startSec}s – {clip.endSec}s
                </div>
              </div>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => handleTrimAdjust('end', -2)}
                title="Trim -2s shorter"
                className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#161B26] text-[#94A3B8] hover:text-white"
              >
                -2s
              </button>
              <button
                type="button"
                onClick={() => handleTrimAdjust('end', 2)}
                title="Extend +2s longer"
                className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#161B26] text-[#94A3B8] hover:text-white"
              >
                +2s
              </button>
            </div>
          </div>

          {/* Track 2 Header: Creator Facecam */}
          <div className="h-12 px-3 border-b border-[#1A1F2B] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Camera
                className={`w-3.5 h-3.5 shrink-0 ${
                  clip.facecam?.enabled ? 'text-emerald-400' : 'text-[#64748B]'
                }`}
              />
              <div className="min-w-0">
                <div className="text-xs font-medium text-white truncate">V2 · Facecam</div>
                <div className="text-[10px] text-[#64748B] truncate">
                  {clip.facecam?.enabled
                    ? hasFacecamVideo
                      ? 'Uploaded / Cam'
                      : 'Dual-Cam Crop'
                    : 'Off'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenFacecamTab}
              className="px-2 py-1 text-[10px] font-medium rounded bg-[#161B26] hover:bg-[#1E2534] text-[#CBD5E1] hover:text-white whitespace-nowrap shrink-0"
            >
              {clip.facecam?.enabled ? 'Edit' : '+ Add'}
            </button>
          </div>

          {/* Track 3 Header: Captions & Text FX */}
          <div className="h-12 px-3 border-b border-[#1A1F2B] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Captions
                className={`w-3.5 h-3.5 shrink-0 ${
                  clip.captionsEnabled !== false ? 'text-[#38BDF8]' : 'text-[#64748B]'
                }`}
              />
              <div className="min-w-0">
                <div className="text-xs font-medium text-white truncate">T1 · Captions & FX</div>
                <div className="text-[10px] font-mono text-[#64748B] tabular-nums">
                  {captionGroups.length} blocks · {textOverlays.length} pops
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onUpdateClip({ captionsEnabled: clip.captionsEnabled === false })}
              className={`px-1.5 py-0.5 text-[10px] font-mono rounded ${
                clip.captionsEnabled !== false
                  ? 'bg-[#38BDF8]/15 text-[#38BDF8]'
                  : 'bg-[#161B26] text-[#64748B]'
              }`}
            >
              {clip.captionsEnabled !== false ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Track 4 Header: Music & Custom Audio */}
          <div className="h-12 px-3 border-b border-[#1A1F2B] flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <Music className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-white truncate">A1 · Music Track</div>
                <div className="text-[10px] text-[#64748B] truncate">
                  {customAudioName || activeTrackDef.name}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onToggleAuditionMusic}
                title="Audition music track"
                className={`p-1 rounded ${
                  auditionTrackId
                    ? 'bg-[#E11D48] text-white'
                    : 'bg-[#161B26] text-[#CBD5E1] hover:text-white'
                }`}
              >
                {auditionTrackId ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                title="Upload custom MP3/WAV track"
                className="p-1 rounded bg-[#161B26] text-[#CBD5E1] hover:text-white"
              >
                <Upload className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Track 5 Header: SFX & Zoom FX */}
          <div className="h-12 px-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-white truncate">FX · SFX & Zoom</div>
                <div className="text-[10px] font-mono text-[#64748B] tabular-nums">
                  {sfxEvents.length} SFX · {zoomKeyframes.length} Zoom
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleAddSfxAtPlayhead('boom')}
              title="Add SFX at playhead"
              className="p-1 rounded bg-[#161B26] hover:bg-[#1E2534] text-amber-300"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Right Interactive Multi-Track Lanes */}
        <div ref={lanesRef} className="relative overflow-hidden bg-[#090B0F]">
          {/* Time Ruler (click or drag to scrub) */}
          <div
            className="h-8 border-b border-[#222733] relative cursor-ew-resize bg-[#0D1016]/80"
            onPointerDown={(e) => {
              onSeek(clientXToTime(e.clientX));
              setDragging({ kind: 'playhead' });
            }}
          >
            {/* 3.5s Viral Hook Zone highlight */}
            <div
              className="absolute inset-y-0 left-0 bg-[#E11D48]/12 border-r border-[#E11D48]/40 pointer-events-none"
              style={{ width: `${Math.min(100, (3.5 / safeDur) * 100)}%` }}
            >
              <span className="px-1.5 text-[9px] font-mono text-[#FDA4AF] leading-8">HOOK</span>
            </div>

            {rulerTicks.map((t) => (
              <div
                key={t}
                className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                style={{ left: `${(t / safeDur) * 100}%` }}
              >
                <span className="text-[10px] font-mono tabular-nums text-[#64748B] pl-1 pt-0.5">
                  {t}s
                </span>
                <span className="w-px h-2 bg-[#2A3142]" />
              </div>
            ))}
          </div>

          {/* Lane 1: Main Video Strip */}
          <div
            className="h-12 border-b border-[#1A1F2B] relative px-1 py-1.5 cursor-pointer"
            onClick={(e) => onSeek(clientXToTime(e.clientX))}
          >
            <div className="w-full h-full rounded-md bg-[#181E2B] border border-[#E11D48]/45 flex items-center justify-between px-2.5 overflow-hidden">
              <div className="flex items-center gap-2 min-w-0">
                <Scissors className="w-3 h-3 text-[#E11D48] shrink-0" />
                <span className="text-[11px] font-medium text-white truncate">
                  {hasLocalVideo
                    ? 'Local HD Video Footage'
                    : hasYouTubeVideo
                      ? 'Live YouTube Video Segment'
                      : 'Studio Canvas Clip'}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10px] font-mono tabular-nums text-[#94A3B8] shrink-0">
                <span>IN {clip.startSec}s</span>
                <span>OUT {clip.endSec}s</span>
              </div>
            </div>
          </div>

          {/* Lane 2: Creator Facecam Track */}
          <div className="h-12 border-b border-[#1A1F2B] relative px-1 py-1.5">
            {clip.facecam?.enabled ? (
              <button
                type="button"
                onClick={onOpenFacecamTab}
                className="w-full h-full rounded-md bg-emerald-500/12 border border-emerald-500/45 hover:border-emerald-400 flex items-center justify-between px-2.5 text-left transition-colors"
              >
                <span className="text-[11px] font-medium text-emerald-200 truncate">
                  Creator Facecam ·{' '}
                  {clip.facecam.layout === 'split_bottom'
                    ? 'Split 50/50 Bottom'
                    : clip.facecam.layout === 'split_top'
                      ? 'Split 50/50 Top'
                      : clip.facecam.layout === 'pip_circle'
                        ? 'Circle PIP'
                        : 'Rounded Card PIP'}
                </span>
                <span className="text-[10px] font-mono text-emerald-300 shrink-0">
                  {hasFacecamVideo ? 'Custom Video' : `Crop ${Math.round(clip.facecam.cropZoom * 100)}%`}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenFacecamTab}
                className="w-full h-full rounded-md border border-dashed border-[#262D3D] hover:border-emerald-500/50 flex items-center justify-center gap-1.5 text-[11px] text-[#64748B] hover:text-emerald-300 transition-colors"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Click to add Creator Facecam (Dual-Cam Split, Upload, or Live Webcam)</span>
              </button>
            )}
          </div>

          {/* Lane 3: Captions & Text Pop Blocks */}
          <div className="h-12 border-b border-[#1A1F2B] relative">
            {/* Caption phrase segments */}
            {clip.captionsEnabled !== false &&
              captionGroups.map((grp) => {
                const leftPct = Math.max(0, Math.min(98, (grp.start / safeDur) * 100));
                const widthPct = Math.max(
                  2.5,
                  Math.min(100 - leftPct, ((grp.end - grp.start) / safeDur) * 100)
                );
                const isSel =
                  selected?.kind === 'caption_group' && selected.groupIndex === grp.groupIndex;
                return (
                  <button
                    key={grp.groupIndex}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSeek(grp.start);
                      setSelected({ kind: 'caption_group', groupIndex: grp.groupIndex });
                    }}
                    title={grp.text}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className={`absolute bottom-1 h-5 rounded px-1.5 text-[10px] font-medium truncate text-left transition-colors ${
                      isSel
                        ? 'bg-[#38BDF8] text-[#090B0F] z-10'
                        : 'bg-[#132238] border border-[#38BDF8]/35 text-[#BAE6FD] hover:border-[#38BDF8]'
                    }`}
                  >
                    {grp.text}
                  </button>
                );
              })}

            {/* Custom Text Pop Overlays on top strip of Lane 3 */}
            {textOverlays.map((ov) => {
              const leftPct = Math.max(0, Math.min(96, (ov.startSec / safeDur) * 100));
              const widthPct = Math.max(
                4,
                Math.min(100 - leftPct, ((ov.endSec - ov.startSec) / safeDur) * 100)
              );
              const isSel = selected?.kind === 'text' && selected.id === ov.id;
              return (
                <div
                  key={ov.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(ov.startSec);
                    setSelected({ kind: 'text', id: ov.id });
                  }}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`absolute top-1 h-4 rounded px-1.5 flex items-center justify-between text-[9px] font-semibold cursor-pointer ${
                    isSel
                      ? 'bg-emerald-400 text-[#090B0F] z-20'
                      : 'bg-emerald-500/25 border border-emerald-400/60 text-emerald-200 z-10'
                  }`}
                >
                  <span
                    className="w-1.5 h-full cursor-ew-resize shrink-0"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelected({ kind: 'text', id: ov.id });
                      setDragging({ kind: 'text_start', id: ov.id });
                    }}
                  />
                  <span className="truncate px-0.5">{ov.text}</span>
                  <span
                    className="w-1.5 h-full cursor-ew-resize shrink-0"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelected({ kind: 'text', id: ov.id });
                      setDragging({ kind: 'text_end', id: ov.id });
                    }}
                  />
                </div>
              );
            })}
          </div>

          {/* Lane 4: Music / Custom MP3 Waveform */}
          <div
            className="h-12 border-b border-[#1A1F2B] relative px-1 py-1.5 cursor-pointer"
            onClick={(e) => onSeek(clientXToTime(e.clientX))}
          >
            <div className="w-full h-full rounded-md bg-violet-500/10 border border-violet-500/35 px-2 flex items-center gap-[2px] overflow-hidden relative">
              {waveformBars.map((h, idx) => (
                <div
                  key={idx}
                  className="flex-1 rounded-full bg-violet-400/55"
                  style={{ height: `${Math.max(14, Math.round(h * Math.max(0.25, clip.musicVolume)))}%` }}
                />
              ))}
              <div className="absolute inset-y-0 left-2 flex items-center gap-2 pointer-events-none">
                <span className="px-1.5 py-0.5 rounded bg-[#090B0F]/85 text-[10px] font-mono text-violet-200">
                  {customAudioName
                    ? `Custom: ${customAudioName.slice(0, 22)}`
                    : `${activeTrackDef.name} · ${activeTrackDef.bpm} BPM`}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#090B0F]/85 text-[10px] font-mono tabular-nums text-[#CBD5E1]">
                  {Math.round(clip.musicVolume * 100)}%
                </span>
              </div>
              {customAudioName && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClearCustomAudio();
                  }}
                  title="Remove custom audio track"
                  className="absolute right-2 px-1.5 py-0.5 rounded bg-[#090B0F]/90 text-[10px] text-rose-300 hover:text-white"
                >
                  Remove MP3
                </button>
              )}
            </div>
          </div>

          {/* Lane 5: Draggable SFX Hits & Zoom Punch Keyframes */}
          <div
            className="h-12 relative cursor-pointer"
            onClick={(e) => onSeek(clientXToTime(e.clientX))}
          >
            {sfxEvents.length === 0 && zoomKeyframes.length === 0 && (
              <div className="h-full flex items-center justify-center text-[11px] text-[#475569]">
                Drop custom SFX hits or Zoom Punch keyframes using the toolbar above — drag markers to re-time
              </div>
            )}

            {/* Zoom Punch Keyframe Blocks */}
            {zoomKeyframes.map((kf) => {
              const leftPct = Math.max(0, Math.min(96, (kf.timeSec / safeDur) * 100));
              const widthPct = Math.max(
                3.5,
                Math.min(100 - leftPct, ((kf.durationSec || 1.2) / safeDur) * 100)
              );
              const isSel = selected?.kind === 'zoom' && selected.id === kf.id;
              return (
                <button
                  key={kf.id}
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelected({ kind: 'zoom', id: kf.id });
                    setDragging({ kind: 'zoom', id: kf.id });
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(kf.timeSec);
                  }}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`absolute bottom-1 h-4 rounded px-1.5 text-[9px] font-mono truncate text-left cursor-grab active:cursor-grabbing ${
                    isSel
                      ? 'bg-[#38BDF8] text-[#090B0F] z-20'
                      : kf.shake
                        ? 'bg-amber-500/25 border border-amber-400/70 text-amber-200 z-10'
                        : 'bg-[#38BDF8]/20 border border-[#38BDF8]/60 text-sky-200 z-10'
                  }`}
                >
                  {kf.shake ? 'SHAKE' : 'ZOOM'} {kf.targetZoom.toFixed(1)}x
                </button>
              );
            })}

            {/* SFX Hit Pins */}
            {sfxEvents.map((ev) => {
              const leftPct = Math.max(0, Math.min(96, (ev.timeSec / safeDur) * 100));
              const isSel = selected?.kind === 'sfx' && selected.id === ev.id;
              return (
                <button
                  key={ev.id}
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelected({ kind: 'sfx', id: ev.id });
                    setDragging({ kind: 'sfx', id: ev.id });
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(ev.timeSec);
                    studioBeatEngine.playSfx(ev.sfx, ev.volume);
                  }}
                  style={{ left: `${leftPct}%` }}
                  className={`absolute top-1 h-5 px-1.5 rounded text-[9px] font-mono font-semibold cursor-grab active:cursor-grabbing whitespace-nowrap ${
                    isSel
                      ? 'bg-[#E11D48] text-white z-20'
                      : 'bg-[#E11D48]/20 border border-[#E11D48]/65 text-[#FDA4AF] hover:bg-[#E11D48]/35 z-10'
                  }`}
                >
                  {SFX_LABELS[ev.sfx]}
                </button>
              );
            })}
          </div>

          {/* Red Playhead Line */}
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-[#E11D48] pointer-events-none z-30"
            style={{ left: `${playheadPct}%` }}
          >
            <div className="w-2.5 h-2.5 -ml-[4px] bg-[#E11D48] rotate-45 -mt-1" />
          </div>
        </div>
      </div>

      {/* Inline Selected Track Item Inspector Drawer */}
      {(selectedSfx || selectedZoom || selectedText || selectedCapGroup) && (
        <div className="px-4 py-3 border-t border-[#222733] bg-[#0D1016] flex flex-wrap items-center justify-between gap-3">
          {selectedSfx && (
            <>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-[#FDA4AF]">SFX Marker</span>
                <select
                  value={selectedSfx.sfx}
                  onChange={(e) => {
                    const nextType = e.target.value as TimelineSfxType;
                    onUpdateClip({
                      sfxEvents: sfxEvents.map((ev) =>
                        ev.id === selectedSfx.id ? { ...ev, sfx: nextType } : ev
                      ),
                    });
                    studioBeatEngine.playSfx(nextType, selectedSfx.volume);
                  }}
                  className="px-2.5 py-1.5 rounded bg-[#090B0F] border border-[#222733] text-white text-xs"
                >
                  {QUICK_SFX_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {SFX_LABELS[t]}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1.5 text-[#94A3B8] font-mono tabular-nums">
                  <span>At</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0}
                    max={safeDur}
                    value={selectedSfx.timeSec}
                    onChange={(e) => {
                      const t = Math.max(0, Math.min(safeDur, Number(e.target.value) || 0));
                      onUpdateClip({
                        sfxEvents: sfxEvents.map((ev) =>
                          ev.id === selectedSfx.id ? { ...ev, timeSec: t } : ev
                        ),
                      });
                    }}
                    className="w-16 px-2 py-1 rounded bg-[#090B0F] border border-[#222733] text-white"
                  />
                  <span>s</span>
                </label>
                <button
                  type="button"
                  onClick={() => studioBeatEngine.playSfx(selectedSfx.sfx, selectedSfx.volume)}
                  className="px-2.5 py-1.5 rounded bg-[#161B26] text-white hover:bg-[#1E2534]"
                >
                  Preview Hit
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  onUpdateClip({ sfxEvents: sfxEvents.filter((ev) => ev.id !== selectedSfx.id) });
                  setSelected(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs text-rose-400 hover:bg-rose-500/10"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </>
          )}

          {selectedZoom && (
            <>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-[#38BDF8]">Zoom Keyframe</span>
                <label className="flex items-center gap-1.5 text-[#94A3B8] font-mono tabular-nums">
                  <span>At</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0}
                    max={safeDur}
                    value={selectedZoom.timeSec}
                    onChange={(e) => {
                      const t = Math.max(0, Math.min(safeDur, Number(e.target.value) || 0));
                      onUpdateClip({
                        zoomKeyframes: zoomKeyframes.map((k) =>
                          k.id === selectedZoom.id ? { ...k, timeSec: t } : k
                        ),
                      });
                    }}
                    className="w-16 px-2 py-1 rounded bg-[#090B0F] border border-[#222733] text-white"
                  />
                  <span>s</span>
                </label>
                <label className="flex items-center gap-1.5 text-[#94A3B8] font-mono tabular-nums">
                  <span>Zoom</span>
                  <input
                    type="range"
                    min={1.1}
                    max={1.8}
                    step={0.05}
                    value={selectedZoom.targetZoom}
                    onChange={(e) =>
                      onUpdateClip({
                        zoomKeyframes: zoomKeyframes.map((k) =>
                          k.id === selectedZoom.id
                            ? { ...k, targetZoom: Number(e.target.value) }
                            : k
                        ),
                      })
                    }
                    className="w-24 accent-[#38BDF8]"
                  />
                  <span className="text-white">{selectedZoom.targetZoom.toFixed(2)}x</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedZoom.shake)}
                    onChange={(e) =>
                      onUpdateClip({
                        zoomKeyframes: zoomKeyframes.map((k) =>
                          k.id === selectedZoom.id ? { ...k, shake: e.target.checked } : k
                        ),
                      })
                    }
                    className="accent-[#E11D48]"
                  />
                  <span>Camera Shake</span>
                </label>
              </div>
              <button
                type="button"
                onClick={() => {
                  onUpdateClip({
                    zoomKeyframes: zoomKeyframes.filter((k) => k.id !== selectedZoom.id),
                  });
                  setSelected(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs text-rose-400 hover:bg-rose-500/10"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </>
          )}

          {selectedText && (
            <>
              <div className="flex flex-wrap items-center gap-3 text-xs flex-1">
                <span className="font-semibold text-emerald-400">Text Pop</span>
                <input
                  type="text"
                  value={selectedText.text}
                  maxLength={60}
                  onChange={(e) =>
                    onUpdateClip({
                      textOverlays: textOverlays.map((o) =>
                        o.id === selectedText.id ? { ...o, text: e.target.value } : o
                      ),
                    })
                  }
                  className="px-2.5 py-1.5 rounded bg-[#090B0F] border border-[#222733] text-white text-xs min-w-[180px]"
                />
                <select
                  value={selectedText.style}
                  onChange={(e) =>
                    onUpdateClip({
                      textOverlays: textOverlays.map((o) =>
                        o.id === selectedText.id
                          ? { ...o, style: e.target.value as TimelineTextOverlay['style'] }
                          : o
                      ),
                    })
                  }
                  className="px-2 py-1.5 rounded bg-[#090B0F] border border-[#222733] text-white text-xs"
                >
                  <option value="hook_pill">Red Hook Card</option>
                  <option value="bold_impact">Yellow Impact</option>
                  <option value="neon_label">Blue Outline Box</option>
                </select>
                <label className="flex items-center gap-1.5 text-[#94A3B8] font-mono">
                  <span>Y</span>
                  <input
                    type="range"
                    min={0.14}
                    max={0.82}
                    step={0.02}
                    value={selectedText.yPercent}
                    onChange={(e) =>
                      onUpdateClip({
                        textOverlays: textOverlays.map((o) =>
                          o.id === selectedText.id
                            ? { ...o, yPercent: Number(e.target.value) }
                            : o
                        ),
                      })
                    }
                    className="w-20 accent-emerald-400"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={() => {
                  onUpdateClip({
                    textOverlays: textOverlays.filter((o) => o.id !== selectedText.id),
                  });
                  setSelected(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs text-rose-400 hover:bg-rose-500/10"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </>
          )}

          {selectedCapGroup && (
            <>
              <div className="flex flex-wrap items-center gap-3 text-xs flex-1">
                <span className="font-semibold text-[#38BDF8]">
                  Caption Block ({fmtTime(selectedCapGroup.start)} – {fmtTime(selectedCapGroup.end)})
                </span>
                <input
                  type="text"
                  defaultValue={selectedCapGroup.text}
                  key={`${clip.id}_${selectedCapGroup.groupIndex}_${selectedCapGroup.text}`}
                  onBlur={(e) => {
                    const editedWords = e.target.value
                      .replace(/\s+/g, ' ')
                      .trim()
                      .split(' ')
                      .filter(Boolean);
                    if (editedWords.length === 0) return;
                    const before = clip.captions.slice(0, selectedCapGroup.startIndex);
                    const after = clip.captions.slice(selectedCapGroup.endIndex + 1);
                    const span = Math.max(0.4, selectedCapGroup.end - selectedCapGroup.start);
                    const perWord = span / editedWords.length;
                    const rebuilt = editedWords.map((w, idx) => ({
                      word: w,
                      start: Number((selectedCapGroup.start + idx * perWord).toFixed(2)),
                      end: Number((selectedCapGroup.start + (idx + 1) * perWord).toFixed(2)),
                      emphasis: w.length >= 6 || /[!?]$/.test(w),
                    }));
                    const merged = [...before, ...rebuilt, ...after];
                    onUpdateClip({
                      captions: merged,
                      transcript: merged.map((c) => c.word).join(' '),
                    });
                  }}
                  className="px-2.5 py-1.5 rounded bg-[#090B0F] border border-[#222733] text-white text-xs flex-1 min-w-[200px]"
                />
                <span className="text-[11px] text-[#64748B]">Edit text and click outside to apply</span>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="px-2.5 py-1 rounded text-xs text-[#94A3B8] hover:text-white"
              >
                Done
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
};
