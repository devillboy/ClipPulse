import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Download,
  Upload,
  CalendarClock,
  Sparkles,
  Check,
  Copy,
  Loader2,
  X,
  Scissors,
  Music,
  BarChart3,
  Mic,
  Sliders,
  Zap,
  Captions,
  FileVideo,
  Camera,
  Lock,
  Plus,
  Wand2,
  Trash2,
} from 'lucide-react';
import type {
  AspectRatioOption,
  AudioModeOption,
  CaptionPositionOption,
  CaptionStyleOption,
  ColorGradeOption,
  FacecamConfig,
  LayoutModeOption,
  ProjectItem,
  SafeZoneOverlay,
  ScriptLanguageOption,
  SeoOptimizationResult,
  SfxPackOption,
  TimelineSfxType,
  UserSubscriptionProfile,
  ViralClip,
  VoiceNameOption,
  VoiceoverAsset,
  WordCaption,
} from '../types';
import type { PlanDefinition } from '../lib/plans';
import {
  computeDynamicCamera,
  DEFAULT_FACECAM_CONFIG,
  drawShortFrame,
  exportClipToHdVideo,
  getColorGradeFilter,
  pickBackdropForClip,
  STUDIO_BACKDROPS,
} from '../lib/canvasRenderer';
import { decodeBase64WavWithDuration } from '../lib/audioExtractor';
import {
  ROYALTY_FREE_TRACKS,
  SFX_PACKS,
  studioBeatEngine,
  type SfxEffectName,
} from '../lib/musicEngine';
import { MultiTrackTimeline } from './MultiTrackTimeline';
import { FacecamStudioPanel } from './FacecamStudioPanel';

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  mute: () => void;
  unMute: () => void;
  setVolume: (volume: number) => void;
  setPlaybackRate: (suggestedRate: number) => void;
  getAvailablePlaybackRates?: () => number[];
  getCurrentTime: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTGlobalNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      width?: string | number;
      height?: string | number;
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (ev: { target: YTPlayerInstance }) => void;
        onError?: (ev: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTGlobalNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiLoadPromise: Promise<YTGlobalNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTGlobalNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (!ytApiLoadPromise) {
    ytApiLoadPromise = new Promise<YTGlobalNamespace>((resolve, reject) => {
      const prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prevReady === 'function') prevReady();
        if (window.YT?.Player) {
          resolve(window.YT);
        } else {
          reject(new Error('YouTube IFrame API failed to initialize.'));
        }
      };

      const existing = document.querySelector<HTMLScriptElement>(
        'script[src="https://www.youtube.com/iframe_api"]'
      );
      if (!existing) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        tag.onerror = () => {
          ytApiLoadPromise = null;
          reject(new Error('Failed to load YouTube IFrame Player API.'));
        };
        document.head.appendChild(tag);
      }
    });
  }
  return ytApiLoadPromise;
}

function applyClosestYtPlaybackRate(player: YTPlayerInstance, targetRate: number): void {
  try {
    const rates = player.getAvailablePlaybackRates?.();
    if (Array.isArray(rates) && rates.length > 0) {
      let best = rates[0];
      let minDiff = Math.abs(best - targetRate);
      for (const r of rates) {
        const diff = Math.abs(r - targetRate);
        if (diff < minDiff) {
          best = r;
          minDiff = diff;
        }
      }
      player.setPlaybackRate(best);
    } else {
      player.setPlaybackRate(targetRate);
    }
  } catch {
    // Ignore unsupported playback rate calls
  }
}

interface StudioViewProps {
  clip: ViralClip | null;
  project: ProjectItem | null;
  allClips: ViralClip[];
  youtubeConnected: boolean;
  voiceover: VoiceoverAsset | null;
  planLimits: PlanDefinition;
  subscription: UserSubscriptionProfile;
  onUsageIncrement: (kind: 'voiceover' | 'export') => void;
  onRequestUpgrade: (reason: string, feature: string) => void;
  onVoiceoverGenerated: (clipId: string, asset: VoiceoverAsset) => void;
  onSelectClip: (clip: ViralClip) => void;
  onUpdateClip: (clipId: string, patch: Partial<ViralClip>, persistKind: 'studio' | 'seo') => void;
  onAttachLocalVideo?: (projectId: string, file: File) => void;
  onCreateManualVideoProject?: (file: File) => void;
  onOpenPublishModal: (clip: ViralClip) => void;
  onQueueClip: (clip: ViralClip) => void;
  onGoToClipper: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

type InspectorTab = 'visual' | 'facecam' | 'voice' | 'music' | 'seo';

const VOICE_PERSONAS: Array<{ id: VoiceNameOption; label: string; tone: string }> = [
  { id: 'Puck', label: 'Puck', tone: 'Energetic & Punchy' },
  { id: 'Kore', label: 'Kore', tone: 'Crisp Creator' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Deep Bold Authority' },
  { id: 'Charon', label: 'Charon', tone: 'Calm Documentary' },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Conversational' },
];

const VOICE_STYLE_PRESETS = [
  'High-energy viral Shorts narrator',
  'Suspenseful documentary storyteller',
  'Fast-paced tech explainer',
  'Conversational podcast host',
];

const COLOR_GRADES: Array<{ id: ColorGradeOption; label: string }> = [
  { id: 'viral_punch', label: 'Viral Punch' },
  { id: 'cinematic_teal', label: 'Cinematic Teal' },
  { id: 'warm_creator', label: 'Warm Creator' },
  { id: 'noir_contrast', label: 'Noir Contrast' },
  { id: 'none', label: 'Original' },
];

const LAYOUT_MODES: Array<{ id: LayoutModeOption; label: string; hint: string }> = [
  { id: 'smart_crop', label: 'Smart 9:16', hint: 'Full vertical crop' },
  { id: 'blur_fill', label: 'Blur-Fill', hint: 'Blurred cinema frame' },
  { id: 'split_cinema', label: 'Split Audio', hint: 'Video + kinetic bars' },
];

const SFX_AUDITION_BUTTONS: Array<{ id: SfxEffectName; label: string; hint: string }> = [
  { id: 'boom', label: 'Boom', hint: 'Hook drop' },
  { id: 'whoosh', label: 'Whoosh', hint: 'Zoom cut' },
  { id: 'pop', label: 'Pop', hint: 'Caption hit' },
  { id: 'shutter', label: 'Shutter', hint: 'Camera snap' },
  { id: 'glitch', label: 'Glitch', hint: 'Bass shock' },
  { id: 'riser', label: 'Riser', hint: 'Tension build' },
  { id: 'ding', label: 'Ding', hint: 'Key point' },
];

const VIRAL_DIRECTOR_PRESETS: Array<{
  id: string;
  label: string;
  apply: (dur: number, existingFacecam?: FacecamConfig) => Partial<ViralClip>;
}> = [
  {
    id: 'mrbeast',
    label: 'MrBeast Retention',
    apply: (dur) => ({
      layoutMode: 'smart_crop',
      colorGrade: 'viral_punch',
      colorAdjust: { brightness: 1.04, contrast: 1.12, saturation: 1.18 },
      captionsEnabled: true,
      captionStyle: 'beast_pop',
      captionPosition: 'middle',
      autoZoom: true,
      hookBanner: true,
      playbackSpeed: 1.12,
      musicTrackId: 'viral_hype',
      musicVolume: 0.44,
      sfxPack: 'viral_hits',
      sfxVolume: 0.82,
      sfxEvents: [
        { id: 'pr_sfx_1', timeSec: 0.1, sfx: 'boom', volume: 0.85 },
        { id: 'pr_sfx_2', timeSec: Number(Math.min(dur - 1, 3.2).toFixed(1)), sfx: 'whoosh', volume: 0.78 },
        { id: 'pr_sfx_3', timeSec: Number(Math.min(dur - 1, 7.5).toFixed(1)), sfx: 'shutter', volume: 0.75 },
      ],
      zoomKeyframes: [
        { id: 'pr_zm_1', timeSec: 0.2, durationSec: 1.1, targetZoom: 1.24, shake: true },
        { id: 'pr_zm_2', timeSec: Number(Math.min(dur - 1.5, 4.5).toFixed(1)), durationSec: 1.3, targetZoom: 1.28, shake: false },
      ],
    }),
  },
  {
    id: 'hormozi',
    label: 'Hormozi Podcast',
    apply: (dur) => ({
      layoutMode: 'smart_crop',
      colorGrade: 'warm_creator',
      colorAdjust: { brightness: 1.02, contrast: 1.08, saturation: 1.08 },
      captionsEnabled: true,
      captionStyle: 'hormozi',
      captionPosition: 'bottom',
      autoZoom: true,
      hookBanner: true,
      playbackSpeed: 1.08,
      musicTrackId: 'tech_pulse',
      musicVolume: 0.36,
      sfxPack: 'creator_pops',
      sfxVolume: 0.72,
      sfxEvents: [
        { id: 'pr_sfx_h1', timeSec: 0.15, sfx: 'pop', volume: 0.78 },
        { id: 'pr_sfx_h2', timeSec: Number(Math.min(dur - 1, 4.0).toFixed(1)), sfx: 'ding', volume: 0.72 },
      ],
      zoomKeyframes: [
        { id: 'pr_zm_h1', timeSec: 2.4, durationSec: 1.4, targetZoom: 1.22, shake: false },
      ],
    }),
  },
  {
    id: 'streamer_facecam',
    label: 'Streamer Split-Cam',
    apply: (dur, existingFacecam) => ({
      layoutMode: 'smart_crop',
      colorGrade: 'viral_punch',
      captionsEnabled: true,
      captionStyle: 'beast_pop',
      captionPosition: 'middle',
      autoZoom: true,
      hookBanner: false,
      playbackSpeed: 1.05,
      musicTrackId: 'dark_phonk',
      musicVolume: 0.4,
      sfxPack: 'viral_hits',
      sfxVolume: 0.8,
      facecam: {
        ...DEFAULT_FACECAM_CONFIG,
        ...existingFacecam,
        enabled: true,
        layout: 'split_bottom',
        borderHex: '#E11D48',
      },
      sfxEvents: [
        { id: 'pr_sfx_s1', timeSec: 0.1, sfx: 'glitch', volume: 0.82 },
        { id: 'pr_sfx_s2', timeSec: Number(Math.min(dur - 1, 5.0).toFixed(1)), sfx: 'boom', volume: 0.8 },
      ],
      zoomKeyframes: [
        { id: 'pr_zm_s1', timeSec: 0.15, durationSec: 0.9, targetZoom: 1.32, shake: true },
      ],
    }),
  },
  {
    id: 'phonk',
    label: 'Dark Phonk Viral',
    apply: (dur) => ({
      layoutMode: 'blur_fill',
      colorGrade: 'noir_contrast',
      colorAdjust: { brightness: 0.96, contrast: 1.25, saturation: 1.15 },
      captionsEnabled: true,
      captionStyle: 'neon',
      captionPosition: 'bottom',
      autoZoom: true,
      hookBanner: true,
      playbackSpeed: 1.05,
      musicTrackId: 'dark_phonk',
      musicVolume: 0.48,
      sfxPack: 'viral_hits',
      sfxVolume: 0.85,
      sfxEvents: [
        { id: 'pr_sfx_p1', timeSec: 0.05, sfx: 'boom', volume: 0.9 },
        { id: 'pr_sfx_p2', timeSec: Number(Math.min(dur - 1, 3.5).toFixed(1)), sfx: 'glitch', volume: 0.84 },
        { id: 'pr_sfx_p3', timeSec: Number(Math.min(dur - 1, 7.0).toFixed(1)), sfx: 'shutter', volume: 0.8 },
      ],
      zoomKeyframes: [
        { id: 'pr_zm_p1', timeSec: 0.1, durationSec: 0.85, targetZoom: 1.35, shake: true },
        { id: 'pr_zm_p2', timeSec: Number(Math.min(dur - 1.5, 3.5).toFixed(1)), durationSec: 0.85, targetZoom: 1.32, shake: true },
      ],
    }),
  },
  {
    id: 'documentary',
    label: 'Clean Documentary',
    apply: () => ({
      layoutMode: 'blur_fill',
      colorGrade: 'cinematic_teal',
      colorAdjust: { brightness: 1, contrast: 1.05, saturation: 1 },
      captionsEnabled: true,
      captionStyle: 'clean',
      captionPosition: 'bottom',
      autoZoom: false,
      hookBanner: false,
      playbackSpeed: 1,
      musicTrackId: 'cinematic_tension',
      musicVolume: 0.34,
      sfxPack: 'cinematic_whoosh',
      sfxVolume: 0.65,
      sfxEvents: [{ id: 'pr_sfx_d1', timeSec: 0.1, sfx: 'riser', volume: 0.7 }],
      zoomKeyframes: [],
    }),
  },
];

function retimingCaptions(transcript: string, totalDurationSec: number): WordCaption[] {
  const words = transcript.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).slice(0, 220);
  if (words.length === 0) return [];
  const duration = Math.max(3, totalDurationSec);
  const weights = words.map(
    (w) =>
      Math.max(2, w.replace(/[^a-zA-Z0-9\u0900-\u097F]/g, '').length) +
      (/[.!?।]$/.test(w) ? 3 : 0)
  );
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  let cursor = 0.15;
  const usable = Math.max(2.5, duration - 0.3);
  return words.map((word, idx) => {
    const slice = (weights[idx] / totalWeight) * usable;
    const start = Number(cursor.toFixed(2));
    const end = Number((cursor + slice).toFixed(2));
    cursor += slice;
    const cleaned = word.replace(/[^a-zA-Z0-9%$\u0900-\u097F]/g, '');
    const emphasis =
      cleaned.length >= 6 || /\d/.test(cleaned) || /[!?]$/.test(word) || idx % 5 === 0;
    return { word, start, end, emphasis };
  });
}

function cancelBrowserSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
}

function speakScriptInBrowser(
  text: string,
  language: ScriptLanguageOption,
  rate: number,
  volume: number
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const cleaned = text.trim();
  if (!cleaned) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = language === 'hi' || language === 'hinglish' ? 'hi-IN' : 'en-US';
    utterance.rate = Math.max(0.8, Math.min(1.35, rate));
    utterance.volume = Math.max(0, Math.min(1, volume));
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore
  }
}

export const StudioView: React.FC<StudioViewProps> = ({
  clip,
  project,
  allClips,
  youtubeConnected,
  voiceover,
  planLimits,
  subscription,
  onUsageIncrement,
  onRequestUpgrade,
  onVoiceoverGenerated,
  onSelectClip,
  onUpdateClip,
  onAttachLocalVideo,
  onCreateManualVideoProject,
  onOpenPublishModal,
  onQueueClip,
  onGoToClipper,
  onNotify,
}) => {
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('visual');
  const [safeZone, setSafeZone] = useState<SafeZoneOverlay>('none');
  const [isPlaying, setIsPlaying] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isMuted, setIsMuted] = useState(false);

  // Beat audition state
  const [auditionTrackId, setAuditionTrackId] = useState<string | null>(null);

  // Creator Facecam local media state (uploaded MP4/MOV or live recorded webcam)
  const [facecamVideoUrl, setFacecamVideoUrl] = useState<string | null>(null);
  const [facecamVideoName, setFacecamVideoName] = useState<string | null>(null);
  const facecamVideoRef = useRef<HTMLVideoElement | null>(null);

  // Custom user-uploaded MP3/WAV audio track state
  const [customAudioBlob, setCustomAudioBlob] = useState<Blob | null>(null);
  const [customAudioUrl, setCustomAudioUrl] = useState<string | null>(null);
  const [customAudioName, setCustomAudioName] = useState<string | null>(null);
  const customAudioRef = useRef<HTMLAudioElement | null>(null);

  // Script, AI Viral Rewriter & Voiceover synthesis state
  const [draftTranscript, setDraftTranscript] = useState(clip?.transcript || '');
  const [isGeneratingVoice, setIsGeneratingVoice] = useState(false);
  const [isRewritingHook, setIsRewritingHook] = useState(false);
  const [browserSpeechEnabled, setBrowserSpeechEnabled] = useState(false);
  const [isAutoEditing, setIsAutoEditing] = useState(false);

  // SEO optimizer state
  const [isOptimizingSeo, setIsOptimizingSeo] = useState(false);
  const [seoVariants, setSeoVariants] = useState<string[]>([]);
  const [copiedSeo, setCopiedSeo] = useState(false);
  const [newTagInput, setNewTagInput] = useState('');

  // HD Export state
  const [exportRes, setExportRes] = useState<'1080p' | '720p'>(
    planLimits.allow1080p ? '1080p' : '720p'
  );
  const [isExporting, setIsExporting] = useState(false);
  const [exportPercent, setExportPercent] = useState(0);
  const exportAbortRef = useRef<AbortController | null>(null);

  // Real YouTube IFrame live video editing state
  const [ytReady, setYtReady] = useState(false);
  const [ytEmbedError, setYtEmbedError] = useState<string | null>(null);
  const ytMountRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const pendingPlayRef = useRef<boolean>(false);

  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const manualNewFileInputRef = useRef<HTMLInputElement | null>(null);
  const customAudioInputRef = useRef<HTMLInputElement | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const [draggingPip, setDraggingPip] = useState(false);

  const clipStartRef = useRef<number>(clip?.startSec || 0);
  clipStartRef.current = clip?.startSec || 0;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const backdropImgRef = useRef<HTMLImageElement | null>(null);
  const lastTickRef = useRef<number>(0);

  // Live SFX trigger trackers
  const lastZoomStepRef = useRef<number>(-1);
  const lastEmphCaptionIdxRef = useRef<number>(-1);
  const lastPopTimeRef = useRef<number>(-10);
  const firedCustomSfxRef = useRef<Set<string>>(new Set());

  const validYoutubeId =
    project?.youtubeVideoId && /^[a-zA-Z0-9_-]{11}$/.test(project.youtubeVideoId)
      ? project.youtubeVideoId
      : null;
  const isYouTubeLiveMode = Boolean(!project?.localVideoUrl && validYoutubeId);
  const isYouTubePlayerActive = isYouTubeLiveMode && !ytEmbedError;
  const captionsEnabled = clip?.captionsEnabled !== false;

  const playbackSpeed = clip?.playbackSpeed || 1.05;
  const audioMode: AudioModeOption =
    clip?.audioMode ||
    (project?.localVideoUrl || isYouTubeLiveMode ? 'original_voice' : 'ai_voiceover');
  const autoDucking = clip?.autoDucking ?? true;
  const sfxPack: SfxPackOption = clip?.sfxPack || 'viral_hits';
  const sfxVolume = clip?.sfxVolume ?? 0.72;
  const facecamConfig: FacecamConfig = useMemo(
    () => ({ ...DEFAULT_FACECAM_CONFIG, ...(clip?.facecam || {}) }),
    [clip?.facecam]
  );

  const clipDuration = useMemo(() => {
    if (!clip) return 20;
    return Math.max(4, clip.endSec - clip.startSec);
  }, [clip]);

  const backdropSrc = useMemo(() => {
    if (!clip) return STUDIO_BACKDROPS[0];
    return clip.backdropUrl || pickBackdropForClip(clip.id);
  }, [clip]);

  // Keep exportRes within user's plan
  useEffect(() => {
    if (!planLimits.allow1080p && exportRes === '1080p') {
      setExportRes('720p');
    }
  }, [planLimits.allow1080p, exportRes]);

  // Mount real YouTube IFrame player whenever viewing a YouTube project without a local MP4 override
  useEffect(() => {
    setYtReady(false);
    setYtEmbedError(null);

    if (!isYouTubeLiveMode || !validYoutubeId) {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore
        }
        ytPlayerRef.current = null;
      }
      if (ytMountRef.current) {
        ytMountRef.current.innerHTML = '';
      }
      return;
    }

    let cancelled = false;
    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !ytMountRef.current) return;
        ytMountRef.current.innerHTML = '';
        const playerHost = document.createElement('div');
        playerHost.style.width = '100%';
        playerHost.style.height = '100%';
        ytMountRef.current.appendChild(playerHost);

        const player = new YT.Player(playerHost, {
          width: '100%',
          height: '100%',
          videoId: validYoutubeId,
          playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            iv_load_policy: 3,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            start: Math.floor(clipStartRef.current),
            origin: window.location.origin,
          },
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              ytPlayerRef.current = ev.target;
              try {
                ev.target.seekTo(clipStartRef.current, true);
                if (pendingPlayRef.current) {
                  pendingPlayRef.current = false;
                  ev.target.playVideo();
                } else {
                  ev.target.pauseVideo();
                }
              } catch {
                // Ignore
              }
              setYtReady(true);
            },
            onError: (ev) => {
              if (cancelled) return;
              const restricted = ev.data === 101 || ev.data === 150;
              setYtEmbedError(
                restricted
                  ? 'This YouTube owner disabled embedded editing. Attach a local MP4/MOV file or pick another video.'
                  : 'Could not stream this YouTube video in the editor. Attach a local MP4/MOV or retry.'
              );
            },
          },
        });
        ytPlayerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) {
          setYtEmbedError('YouTube player could not load. Attach a local MP4/MOV to edit offline.');
        }
      });

    return () => {
      cancelled = true;
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore
        }
        ytPlayerRef.current = null;
      }
      if (ytMountRef.current) {
        ytMountRef.current.innerHTML = '';
      }
    };
  }, [isYouTubeLiveMode, validYoutubeId]);

  // Reset playback state when switching clips
  useEffect(() => {
    setDraftTranscript(clip?.transcript || '');
    setElapsedSec(0);
    setIsPlaying(false);
    setAuditionTrackId(null);
    setSeoVariants([]);
    setBrowserSpeechEnabled(false);
    pendingPlayRef.current = false;
    lastZoomStepRef.current = -1;
    lastEmphCaptionIdxRef.current = -1;
    lastPopTimeRef.current = -10;
    firedCustomSfxRef.current.clear();
    studioBeatEngine.stop();
    cancelBrowserSpeech();
    if (voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      voiceAudioRef.current.currentTime = 0;
    }
    if (customAudioRef.current) {
      customAudioRef.current.pause();
      customAudioRef.current.currentTime = 0;
    }
    if (facecamVideoRef.current) {
      facecamVideoRef.current.pause();
      facecamVideoRef.current.currentTime = 0;
    }
    if (ytReady && ytPlayerRef.current && clip) {
      try {
        ytPlayerRef.current.pauseVideo();
        ytPlayerRef.current.seekTo(clip.startSec, true);
      } catch {
        // Ignore
      }
    }
  }, [clip?.id]);

  // Keep YouTube preview snapped to updated Trim Start when paused
  useEffect(() => {
    if (!clip || !ytReady || !ytPlayerRef.current || isPlaying) return;
    try {
      ytPlayerRef.current.seekTo(clip.startSec + elapsedSec, true);
    } catch {
      // Ignore
    }
  }, [clip?.startSec, ytReady]);

  // Load studio backdrop image
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = backdropSrc;
    img.onload = () => {
      backdropImgRef.current = img;
    };
  }, [backdropSrc]);

  // Stop audio & revoke object URLs on unmount
  useEffect(() => {
    return () => {
      studioBeatEngine.stop();
      cancelBrowserSpeech();
      if (voiceAudioRef.current) voiceAudioRef.current.pause();
      if (customAudioRef.current) customAudioRef.current.pause();
      if (facecamVideoRef.current) facecamVideoRef.current.pause();
    };
  }, []);

  // Sync beat engine volume, custom MP3 volume, SFX volume & auto-ducking live
  useEffect(() => {
    if (!clip) return;
    const hasVoiceActive =
      !isMuted &&
      ((audioMode === 'ai_voiceover' && (Boolean(voiceover) || browserSpeechEnabled)) ||
        (audioMode === 'original_voice' &&
          (Boolean(project?.localVideoUrl) || isYouTubePlayerActive)));

    studioBeatEngine.setVolume(isMuted ? 0 : clip.musicVolume);
    studioBeatEngine.setSfxVolume(isMuted ? 0 : sfxVolume);
    studioBeatEngine.setDucked(autoDucking && hasVoiceActive);

    if (customAudioRef.current) {
      customAudioRef.current.muted = isMuted;
      const duckScale = autoDucking && hasVoiceActive ? 0.58 : 1;
      customAudioRef.current.volume = Math.max(0, Math.min(1, clip.musicVolume * duckScale));
    }
  }, [
    clip?.musicVolume,
    sfxVolume,
    isMuted,
    autoDucking,
    audioMode,
    voiceover,
    browserSpeechEnabled,
    project?.localVideoUrl,
    isYouTubePlayerActive,
  ]);

  // Sync voice audio, local video, facecam video, and YouTube audio & speed
  useEffect(() => {
    if (voiceAudioRef.current && clip) {
      voiceAudioRef.current.muted = isMuted || audioMode !== 'ai_voiceover';
      voiceAudioRef.current.volume = Math.max(0, Math.min(1, clip.voiceVolume));
      voiceAudioRef.current.playbackRate = playbackSpeed;
    }
    if (videoRef.current && clip) {
      videoRef.current.muted = isMuted || audioMode !== 'original_voice';
      videoRef.current.volume = Math.max(0, Math.min(1, clip.voiceVolume));
      videoRef.current.playbackRate = playbackSpeed;
    }
    if (facecamVideoRef.current && clip) {
      facecamVideoRef.current.muted = isMuted || !facecamConfig.enabled || facecamConfig.volume <= 0.01;
      facecamVideoRef.current.volume = Math.max(0, Math.min(1, facecamConfig.volume));
      facecamVideoRef.current.playbackRate = playbackSpeed;
    }
    if (ytReady && ytPlayerRef.current && clip) {
      try {
        if (isMuted || audioMode !== 'original_voice') {
          ytPlayerRef.current.mute();
        } else {
          ytPlayerRef.current.unMute();
          ytPlayerRef.current.setVolume(Math.round(Math.max(0, Math.min(1, clip.voiceVolume)) * 100));
        }
        applyClosestYtPlaybackRate(ytPlayerRef.current, playbackSpeed);
      } catch {
        // Ignore
      }
    }
  }, [clip?.voiceVolume, facecamConfig.enabled, facecamConfig.volume, isMuted, audioMode, playbackSpeed, ytReady]);

  // Restart beat if track changes during playback (when no custom MP3 overrides it)
  useEffect(() => {
    if (!clip || customAudioUrl) return;
    if (isPlaying && !isMuted && clip.musicVolume > 0.01) {
      const shouldDuck =
        autoDucking &&
        ((audioMode === 'ai_voiceover' && (Boolean(voiceover) || browserSpeechEnabled)) ||
          (audioMode === 'original_voice' &&
            (Boolean(project?.localVideoUrl) || isYouTubePlayerActive)));
      studioBeatEngine.start(clip.musicTrackId, clip.musicVolume, shouldDuck);
    }
  }, [clip?.musicTrackId, customAudioUrl]);

  const triggerOpeningSfx = (pack: SfxPackOption, vol: number) => {
    if (pack === 'off' || vol <= 0.01) return;
    if (pack === 'viral_hits') studioBeatEngine.playSfx('boom', vol);
    else if (pack === 'cinematic_whoosh') studioBeatEngine.playSfx('riser', vol);
    else if (pack === 'creator_pops') studioBeatEngine.playSfx('ding', vol);
  };

  // Live Canvas preview render loop + synchronized multi-track SFX playback
  useEffect(() => {
    if (!clip) return;
    let rafId = 0;

    const previewDims =
      clip.aspectRatio === '1:1'
        ? { w: 540, h: 540 }
        : clip.aspectRatio === '4:5'
          ? { w: 480, h: 600 }
          : { w: 450, h: 800 };

    const canvas = canvasRef.current;
    if (canvas) {
      if (canvas.width !== previewDims.w) canvas.width = previewDims.w;
      if (canvas.height !== previewDims.h) canvas.height = previewDims.h;
    }

    const renderFrame = (now: number) => {
      let currentElapsed = elapsedSec;
      if (isPlaying) {
        if (!lastTickRef.current) lastTickRef.current = now;
        const delta = Math.min(0.1, (now - lastTickRef.current) / 1000) * playbackSpeed;
        lastTickRef.current = now;

        let syncedFromYoutube = false;
        if (isYouTubePlayerActive && ytReady && ytPlayerRef.current) {
          try {
            const pState = ytPlayerRef.current.getPlayerState();
            if (pState === 1) {
              const ytRel = ytPlayerRef.current.getCurrentTime() - clip.startSec;
              if (ytRel >= -0.35 && ytRel <= clipDuration + 0.75) {
                currentElapsed = Math.max(0, ytRel);
                syncedFromYoutube = true;
              }
            } else if (pState === 3) {
              syncedFromYoutube = true;
            }
          } catch {
            // Fall back to RAF clock
          }
        }
        if (!syncedFromYoutube) {
          currentElapsed = elapsedSec + delta;
        }

        if (currentElapsed >= clipDuration) {
          currentElapsed = 0;
          lastZoomStepRef.current = 0;
          lastEmphCaptionIdxRef.current = -1;
          lastPopTimeRef.current = -10;
          firedCustomSfxRef.current.clear();
          if (!isMuted) {
            triggerOpeningSfx(sfxPack, sfxVolume);
          }
          if (videoRef.current && project?.localVideoUrl) {
            videoRef.current.currentTime = clip.startSec;
          }
          if (facecamVideoRef.current && facecamVideoUrl && facecamConfig.enabled) {
            facecamVideoRef.current.currentTime = facecamConfig.startOffsetSec || 0;
            void facecamVideoRef.current.play().catch(() => {});
          }
          if (customAudioRef.current && customAudioUrl) {
            customAudioRef.current.currentTime = clip.musicOffsetSec || 0;
            void customAudioRef.current.play().catch(() => {});
          }
          if (isYouTubePlayerActive && ytReady && ytPlayerRef.current) {
            try {
              ytPlayerRef.current.seekTo(clip.startSec, true);
              ytPlayerRef.current.playVideo();
            } catch {
              // Ignore
            }
          }
          if (voiceAudioRef.current && voiceover && audioMode === 'ai_voiceover') {
            voiceAudioRef.current.currentTime = 0;
            void voiceAudioRef.current.play().catch(() => {});
          } else if (
            !voiceover &&
            browserSpeechEnabled &&
            audioMode === 'ai_voiceover' &&
            !isMuted
          ) {
            speakScriptInBrowser(
              clip.transcript,
              clip.language || 'en',
              playbackSpeed,
              clip.voiceVolume
            );
          }
        } else if (!isMuted) {
          // 1. Fire user-placed Track 5 SFX markers accurately
          if (Array.isArray(clip.sfxEvents) && clip.sfxEvents.length > 0) {
            for (const ev of clip.sfxEvents) {
              if (
                !firedCustomSfxRef.current.has(ev.id) &&
                currentElapsed >= ev.timeSec &&
                currentElapsed <= ev.timeSec + 0.25
              ) {
                firedCustomSfxRef.current.add(ev.id);
                studioBeatEngine.playSfx(ev.sfx, ev.volume ?? sfxVolume);
              }
            }
          }

          // 2. Automatic SFX Pack transitions
          if (sfxPack !== 'off' && sfxVolume > 0.01) {
            const zoomStep = Math.floor(currentElapsed / 3.6);
            if (zoomStep > lastZoomStepRef.current && zoomStep > 0) {
              lastZoomStepRef.current = zoomStep;
              studioBeatEngine.playSfx(
                sfxPack === 'creator_pops' ? 'pop' : 'whoosh',
                sfxVolume * 0.85
              );
            }

            if (
              captionsEnabled &&
              clip.captions.length > 0 &&
              currentElapsed - lastPopTimeRef.current >= 1.2
            ) {
              const activeIdx = clip.captions.findIndex(
                (c) => currentElapsed >= c.start && currentElapsed <= c.end
              );
              if (
                activeIdx >= 0 &&
                activeIdx !== lastEmphCaptionIdxRef.current &&
                clip.captions[activeIdx]?.emphasis
              ) {
                lastEmphCaptionIdxRef.current = activeIdx;
                lastPopTimeRef.current = currentElapsed;
                studioBeatEngine.playSfx(
                  sfxPack === 'cinematic_whoosh' ? 'ding' : 'pop',
                  sfxVolume * 0.72
                );
              }
            }
          }
        }
        setElapsedSec(currentElapsed);
      } else {
        lastTickRef.current = 0;
      }

      const ctx = canvasRef.current?.getContext('2d');
      if (ctx) {
        drawShortFrame({
          ctx,
          width: previewDims.w,
          height: previewDims.h,
          clip,
          elapsedSec: currentElapsed,
          totalDurationSec: clipDuration,
          videoEl: project?.localVideoUrl ? videoRef.current : null,
          facecamVideoEl: facecamVideoUrl ? facecamVideoRef.current : null,
          backdropImg: backdropImgRef.current,
          safeZone,
          hasVoiceover:
            (Boolean(voiceover) || browserSpeechEnabled) && audioMode === 'ai_voiceover',
          transparentBackground: isYouTubePlayerActive,
          showWatermark: planLimits.watermarkOnExport,
        });
      }

      if (isPlaying) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [
    clip,
    isPlaying,
    elapsedSec,
    clipDuration,
    safeZone,
    project?.localVideoUrl,
    facecamVideoUrl,
    facecamConfig.enabled,
    facecamConfig.startOffsetSec,
    customAudioUrl,
    isYouTubePlayerActive,
    ytReady,
    captionsEnabled,
    playbackSpeed,
    voiceover,
    browserSpeechEnabled,
    audioMode,
    isMuted,
    sfxPack,
    sfxVolume,
    planLimits.watermarkOnExport,
  ]);

  const stopPlaybackInternal = () => {
    setIsPlaying(false);
    pendingPlayRef.current = false;
    studioBeatEngine.stop();
    setAuditionTrackId(null);
    cancelBrowserSpeech();
    if (videoRef.current) videoRef.current.pause();
    if (facecamVideoRef.current) facecamVideoRef.current.pause();
    if (voiceAudioRef.current) voiceAudioRef.current.pause();
    if (customAudioRef.current) customAudioRef.current.pause();
    if (isYouTubePlayerActive && ytReady && ytPlayerRef.current) {
      try {
        ytPlayerRef.current.pauseVideo();
      } catch {
        // Ignore
      }
    }
  };

  const startPlaybackInternal = () => {
    if (!clip) return;
    setAuditionTrackId(null);
    setIsPlaying(true);
    lastTickRef.current = 0;
    lastZoomStepRef.current = Math.floor(elapsedSec / 3.6);
    lastEmphCaptionIdxRef.current = -1;
    lastPopTimeRef.current = elapsedSec - 0.5;
    firedCustomSfxRef.current.clear();

    // Unlock WebAudio immediately inside user gesture so beats & SFX are ALWAYS loud and crisp
    void studioBeatEngine.unlockAndResume();

    const shouldDuck =
      autoDucking &&
      !isMuted &&
      ((audioMode === 'ai_voiceover' && (Boolean(voiceover) || browserSpeechEnabled)) ||
        (audioMode === 'original_voice' &&
          (Boolean(project?.localVideoUrl) || isYouTubePlayerActive)));

    if (!isMuted) {
      if (customAudioRef.current && customAudioUrl && clip.musicVolume > 0.01) {
        customAudioRef.current.currentTime = (clip.musicOffsetSec || 0) + elapsedSec;
        void customAudioRef.current.play().catch(() => {});
      } else if (clip.musicVolume > 0.01) {
        studioBeatEngine.start(clip.musicTrackId, clip.musicVolume, shouldDuck);
      }
      if (elapsedSec < 0.4) {
        triggerOpeningSfx(sfxPack, sfxVolume);
      }
    }

    if (videoRef.current && project?.localVideoUrl) {
      videoRef.current.currentTime = clip.startSec + elapsedSec;
      videoRef.current.playbackRate = playbackSpeed;
      videoRef.current.muted = isMuted || audioMode !== 'original_voice';
      void videoRef.current.play().catch(() => {});
    }

    if (facecamVideoRef.current && facecamVideoUrl && facecamConfig.enabled) {
      facecamVideoRef.current.currentTime = Math.max(0, (facecamConfig.startOffsetSec || 0) + elapsedSec);
      facecamVideoRef.current.playbackRate = playbackSpeed;
      facecamVideoRef.current.muted = isMuted || facecamConfig.volume <= 0.01;
      void facecamVideoRef.current.play().catch(() => {});
    }

    if (isYouTubePlayerActive) {
      if (ytReady && ytPlayerRef.current) {
        try {
          if (isMuted || audioMode !== 'original_voice') {
            ytPlayerRef.current.mute();
          } else {
            ytPlayerRef.current.unMute();
            ytPlayerRef.current.setVolume(
              Math.round(Math.max(0, Math.min(1, clip.voiceVolume)) * 100)
            );
          }
          applyClosestYtPlaybackRate(ytPlayerRef.current, playbackSpeed);
          ytPlayerRef.current.seekTo(clip.startSec + elapsedSec, true);
          ytPlayerRef.current.playVideo();
        } catch {
          // Ignore
        }
      } else {
        // Queue play so YouTube starts immediately once onReady fires
        pendingPlayRef.current = true;
      }
    }

    if (voiceAudioRef.current && voiceover && audioMode === 'ai_voiceover') {
      voiceAudioRef.current.currentTime = Math.min(
        elapsedSec,
        Math.max(0, voiceover.durationSec - 0.1)
      );
      voiceAudioRef.current.playbackRate = playbackSpeed;
      voiceAudioRef.current.muted = isMuted;
      void voiceAudioRef.current.play().catch(() => {});
    } else if (!voiceover && browserSpeechEnabled && audioMode === 'ai_voiceover' && !isMuted) {
      speakScriptInBrowser(
        clip.transcript,
        clip.language || 'en',
        playbackSpeed,
        clip.voiceVolume
      );
    }
  };

  const togglePlay = () => {
    if (isPlaying) stopPlaybackInternal();
    else startPlaybackInternal();
  };

  const handleRestart = () => {
    if (!clip) return;
    setElapsedSec(0);
    lastTickRef.current = 0;
    lastZoomStepRef.current = 0;
    lastEmphCaptionIdxRef.current = -1;
    lastPopTimeRef.current = -10;
    firedCustomSfxRef.current.clear();
    cancelBrowserSpeech();
    if (videoRef.current && project?.localVideoUrl) {
      videoRef.current.currentTime = clip.startSec;
    }
    if (facecamVideoRef.current && facecamVideoUrl) {
      facecamVideoRef.current.currentTime = facecamConfig.startOffsetSec || 0;
    }
    if (customAudioRef.current && customAudioUrl) {
      customAudioRef.current.currentTime = clip.musicOffsetSec || 0;
    }
    if (isYouTubePlayerActive && ytReady && ytPlayerRef.current) {
      try {
        ytPlayerRef.current.seekTo(clip.startSec, true);
        if (isPlaying) ytPlayerRef.current.playVideo();
      } catch {
        // Ignore
      }
    }
    if (voiceAudioRef.current && voiceover) {
      voiceAudioRef.current.currentTime = 0;
    }
    if (isPlaying && !isMuted) {
      triggerOpeningSfx(sfxPack, sfxVolume);
    }
  };

  const handleSeek = (nextSec: number) => {
    if (!clip) return;
    const clamped = Math.max(0, Math.min(clipDuration, nextSec));
    setElapsedSec(clamped);
    lastZoomStepRef.current = Math.floor(clamped / 3.6);
    firedCustomSfxRef.current.clear();
    if (videoRef.current && project?.localVideoUrl) {
      videoRef.current.currentTime = clip.startSec + clamped;
    }
    if (facecamVideoRef.current && facecamVideoUrl) {
      facecamVideoRef.current.currentTime = Math.max(0, (facecamConfig.startOffsetSec || 0) + clamped);
    }
    if (customAudioRef.current && customAudioUrl) {
      customAudioRef.current.currentTime = Math.max(0, (clip.musicOffsetSec || 0) + clamped);
    }
    if (isYouTubePlayerActive && ytReady && ytPlayerRef.current) {
      try {
        ytPlayerRef.current.seekTo(clip.startSec + clamped, true);
      } catch {
        // Ignore
      }
    }
    if (voiceAudioRef.current && voiceover) {
      voiceAudioRef.current.currentTime = Math.min(
        clamped,
        Math.max(0, voiceover.durationSec - 0.1)
      );
    }
  };

  const handleToggleAuditionTrack = (trackId: string) => {
    if (auditionTrackId === trackId) {
      studioBeatEngine.stop();
      setAuditionTrackId(null);
      return;
    }
    if (isPlaying) stopPlaybackInternal();
    void studioBeatEngine.unlockAndResume();
    studioBeatEngine.start(trackId, Math.max(0.45, clip?.musicVolume || 0.48), false, true);
    setAuditionTrackId(trackId);
  };

  const handleTestAudio = () => {
    void studioBeatEngine.unlockAndResume();
    studioBeatEngine.playSfx('boom', 0.85);
    window.setTimeout(() => studioBeatEngine.playSfx('whoosh', 0.8), 260);
    onNotify('Audio Engine active — Boom + Whoosh sound check played.', 'info');
  };

  const handleUploadCustomAudio = (file: File) => {
    if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
    const url = URL.createObjectURL(file);
    setCustomAudioBlob(file);
    setCustomAudioUrl(url);
    setCustomAudioName(file.name);
    if (clip && clip.musicVolume < 0.25) {
      onUpdateClip(clip.id, { musicVolume: 0.45 }, 'studio');
    }
    onNotify(`Custom audio "${file.name}" loaded on Track A1.`, 'success');
  };

  const handleClearCustomAudio = () => {
    if (customAudioRef.current) customAudioRef.current.pause();
    if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
    setCustomAudioBlob(null);
    setCustomAudioUrl(null);
    setCustomAudioName(null);
    onNotify('Switched back to built-in Studio Beats.', 'info');
  };

  const handleAttachFacecamFile = (file: File) => {
    if (facecamVideoUrl) URL.revokeObjectURL(facecamVideoUrl);
    const url = URL.createObjectURL(file);
    setFacecamVideoUrl(url);
    setFacecamVideoName(file.name);
    onNotify(`Creator Facecam "${file.name}" attached on Track V2!`, 'success');
  };

  const handleRecordedFacecamBlob = (blob: Blob) => {
    if (facecamVideoUrl) URL.revokeObjectURL(facecamVideoUrl);
    const url = URL.createObjectURL(blob);
    setFacecamVideoUrl(url);
    setFacecamVideoName('Recorded Webcam Reaction');
  };

  const handleClearFacecamVideo = () => {
    if (facecamVideoRef.current) facecamVideoRef.current.pause();
    if (facecamVideoUrl) URL.revokeObjectURL(facecamVideoUrl);
    setFacecamVideoUrl(null);
    setFacecamVideoName(null);
  };

  const handleViralRewrite = async (style: 'curiosity' | 'contrarian' | 'story' | 'fast_blueprint') => {
    if (!clip || isRewritingHook) return;
    if (!planLimits.aiRewriteEnabled) {
      onRequestUpgrade(
        'AI Viral Hook & Script Rewriter is available on Creator Pro and Agency Studio.',
        'AI Viral Rewriter'
      );
      return;
    }

    setIsRewritingHook(true);
    try {
      const res = await fetch('/api/ai/viral-rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: clip.title,
          hook: clip.hook,
          transcript: draftTranscript || clip.transcript,
          language: clip.language || 'en',
          style,
          durationSec: clipDuration,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Viral rewrite failed.');

      const nextTranscript = String(data.transcript || draftTranscript || clip.transcript);
      setDraftTranscript(nextTranscript);
      onUpdateClip(
        clip.id,
        {
          hook: String(data.hook || clip.hook),
          transcript: nextTranscript,
          captions: Array.isArray(data.captions) && data.captions.length > 0
            ? data.captions
            : retimingCaptions(nextTranscript, clipDuration),
          seoTitle: String(data.seoTitle || clip.seoTitle),
        },
        'studio'
      );
      onNotify(
        `Viral hook & script boosted (${data.provider || 'AI Director'} · est. ${data.viralScore || 92}/100).`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Viral rewrite failed.', 'error');
    } finally {
      setIsRewritingHook(false);
    }
  };

  const handleGenerateVoiceover = async (
    overrides?: Partial<Pick<ViralClip, 'voiceName' | 'voiceStyle' | 'language' | 'transcript'>>
  ): Promise<VoiceoverAsset | null> => {
    if (!clip) return null;
    if (
      planLimits.voiceoversPerMonth > 0 &&
      subscription.voiceoversUsed >= planLimits.voiceoversPerMonth
    ) {
      onRequestUpgrade(
        `You've used all ${planLimits.voiceoversPerMonth} AI Voiceovers included in your ${planLimits.name} plan this month.`,
        'AI Voiceover Quota'
      );
      return null;
    }

    const scriptText = (overrides?.transcript ?? draftTranscript ?? clip.transcript).trim();
    if (!scriptText) {
      onNotify('Add spoken script text first before generating AI voiceover.', 'error');
      return null;
    }

    setIsGeneratingVoice(true);
    try {
      const voiceName = overrides?.voiceName || clip.voiceName || 'Puck';
      const voiceStyle = overrides?.voiceStyle || clip.voiceStyle || VOICE_STYLE_PRESETS[0];
      const language = overrides?.language || clip.language || 'en';

      const res = await fetch('/api/ai/voiceover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: scriptText, voiceName, voiceStyle, language }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Voiceover generation failed.');

      if (data.fallbackMode === 'browser_speech' || !data.audioBase64) {
        setBrowserSpeechEnabled(true);
        const estimatedSec = Math.max(8, Math.min(55, Math.ceil(scriptText.split(/\s+/).length / 2.6)));
        const syncedCaptions = retimingCaptions(scriptText, estimatedSec);
        onUpdateClip(
          clip.id,
          {
            transcript: scriptText,
            captions: syncedCaptions,
            endSec: clip.startSec + estimatedSec,
            audioMode: 'ai_voiceover',
            voiceName: voiceName as VoiceNameOption,
            voiceStyle,
            language,
            autoDucking: true,
          },
          'studio'
        );
        onNotify(
          data.message || 'Browser voice preview enabled and captions synced.',
          'info'
        );
        return null;
      }

      const decoded = await decodeBase64WavWithDuration(
        data.audioBase64,
        data.mimeType || 'audio/wav'
      );
      const asset: VoiceoverAsset = {
        blob: decoded.blob,
        blobUrl: decoded.blobUrl,
        durationSec: decoded.durationSec,
        voiceName: (data.voiceName || voiceName) as VoiceNameOption,
        provider: data.provider || 'Sarvam Bulbul v3',
      };

      setBrowserSpeechEnabled(false);
      onVoiceoverGenerated(clip.id, asset);
      onUsageIncrement('voiceover');

      const syncedDuration = Math.max(5, Math.ceil(decoded.durationSec + 0.5));
      const syncedCaptions = retimingCaptions(scriptText, decoded.durationSec);
      onUpdateClip(
        clip.id,
        {
          transcript: scriptText,
          captions: syncedCaptions,
          endSec: clip.startSec + syncedDuration,
          audioMode: 'ai_voiceover',
          voiceName: asset.voiceName,
          voiceStyle,
          language,
          autoDucking: true,
        },
        'studio'
      );

      onNotify(
        `AI Voiceover ready (${asset.provider} · ${asset.voiceName} · ${decoded.durationSec.toFixed(1)}s).`,
        'success'
      );
      return asset;
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to generate AI voiceover.', 'error');
      return null;
    } finally {
      setIsGeneratingVoice(false);
    }
  };

  const handleOneClickAutoEdit = async () => {
    if (!clip || isAutoEditing) return;
    setIsAutoEditing(true);
    try {
      const preset = VIRAL_DIRECTOR_PRESETS[0].apply(clipDuration, clip.facecam);
      const hasRealFootage = Boolean(project?.localVideoUrl || isYouTubeLiveMode);
      onUpdateClip(
        clip.id,
        {
          ...preset,
          layoutMode: project?.localVideoUrl ? 'smart_crop' : preset.layoutMode,
          audioMode: hasRealFootage ? 'original_voice' : 'ai_voiceover',
          status: 'ready',
        },
        'studio'
      );
      if (!hasRealFootage && !voiceover) {
        await handleGenerateVoiceover();
      } else {
        onNotify(
          'Viral Auto-Edit applied: MrBeast pacing, punch-zoom keyframes, SFX hits, beats & animated captions!',
          'success'
        );
      }
    } finally {
      setIsAutoEditing(false);
    }
  };

  const handleOptimizeSeo = async () => {
    if (!clip || isOptimizingSeo) return;
    setIsOptimizingSeo(true);
    try {
      const res = await fetch('/api/ai/optimize-seo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clipTitle: clip.title,
          hook: clip.hook,
          transcript: clip.transcript,
          platform: 'youtube_shorts',
        }),
      });
      const data = (await res.json()) as SeoOptimizationResult & { error?: string };
      if (!res.ok) throw new Error(data.error || 'SEO optimization failed.');

      setSeoVariants(data.titleVariants || []);
      onUpdateClip(
        clip.id,
        {
          seoTitle: data.seoTitle,
          seoDescription: data.seoDescription,
          hashtags: data.hashtags,
          keywords: data.keywords,
          seoScore: data.seoScore,
        },
        'seo'
      );
      onNotify(`SEO Score upgraded to ${data.seoScore}/100.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SEO optimization failed.', 'error');
    } finally {
      setIsOptimizingSeo(false);
    }
  };

  const handleExportHd = async () => {
    if (!clip || isExporting) return;
    if (exportRes === '1080p' && !planLimits.allow1080p) {
      onRequestUpgrade(
        'Watermark-free 1080p Full HD exports require Creator Pro or Agency Studio.',
        '1080p HD Export'
      );
      return;
    }
    if (planLimits.exportsPerMonth > 0 && subscription.exportsUsed >= planLimits.exportsPerMonth) {
      onRequestUpgrade(
        `You've reached your ${planLimits.exportsPerMonth} monthly exports on the ${planLimits.name} plan.`,
        'Monthly Export Limit'
      );
      return;
    }

    stopPlaybackInternal();

    if (isYouTubeLiveMode && !project?.localVideoUrl) {
      onNotify(
        'Browser security blocks recording pixels inside YouTube iframes. Click "Attach MP4/MOV" below the player to bake full YouTube footage into the download!',
        'info'
      );
    }

    const controller = new AbortController();
    exportAbortRef.current = controller;
    setIsExporting(true);
    setExportPercent(2);

    try {
      const { blob, extension } = await exportClipToHdVideo({
        clip,
        localVideoUrl: project?.localVideoUrl,
        facecamVideoUrl: facecamVideoUrl || undefined,
        customAudioBlob: customAudioBlob || undefined,
        voiceoverBlob: voiceover?.blob,
        resolution: exportRes,
        showWatermark: planLimits.watermarkOnExport,
        onProgress: (pct) => setExportPercent(pct),
        signal: controller.signal,
      });

      onUsageIncrement('export');
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      const safeName = (clip.seoTitle || clip.title)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 42);
      a.download = `${safeName || 'clippulse-short'}-${exportRes}.${extension}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 4000);
      onNotify(
        `Exported ${exportRes} Short (${clip.aspectRatio}) with Facecam, Zoom FX, Captions & Mixed Audio!`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'HD export failed.';
      if (msg !== 'Export cancelled.') onNotify(msg, 'error');
    } finally {
      setIsExporting(false);
      setExportPercent(0);
      exportAbortRef.current = null;
    }
  };

  const handleCopySeoPack = () => {
    if (!clip) return;
    const text = `${clip.seoTitle}\n\n${clip.seoDescription}\n\n${clip.hashtags.join(' ')}`;
    void navigator.clipboard.writeText(text);
    setCopiedSeo(true);
    setTimeout(() => setCopiedSeo(false), 1800);
  };

  const handleAddHashtag = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clip) return;
    const cleaned = newTagInput.trim().replace(/^#+/, '').replace(/\s+/g, '');
    if (!cleaned) return;
    const next = Array.from(new Set([...clip.hashtags, `#${cleaned}`])).slice(0, 20);
    onUpdateClip(clip.id, { hashtags: next }, 'seo');
    setNewTagInput('');
  };

  // Drag Facecam PIP directly inside the 9:16 monitor
  const handleMonitorPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingPip || !clip || !facecamConfig.enabled || !previewContainerRef.current) return;
    const rect = previewContainerRef.current.getBoundingClientRect();
    const x = Math.max(0.14, Math.min(0.86, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0.14, Math.min(0.86, (e.clientY - rect.top) / rect.height));
    onUpdateClip(
      clip.id,
      {
        facecam: {
          ...facecamConfig,
          pipX: Number(x.toFixed(2)),
          pipY: Number(y.toFixed(2)),
        },
      },
      'studio'
    );
  };

  if (!clip) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center space-y-5">
        <input
          ref={manualNewFileInputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,video/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f && onCreateManualVideoProject) onCreateManualVideoProject(f);
            e.target.value = '';
          }}
        />
        <div className="w-12 h-12 rounded-xl bg-[#11141B] border border-[#222733] flex items-center justify-center mx-auto">
          <Scissors className="w-5 h-5 text-[#E11D48]" />
        </div>
        <h2 className="text-xl font-bold text-white">Pro Multi-Track Short Studio</h2>
        <p className="text-sm text-[#94A3B8] leading-relaxed">
          Upload any video to edit manually with 5 tracks, Creator Facecam (Dual-Cam Split, Upload, or Live Webcam), custom MP3 music, zoom/shake keyframes, and viral captions — or auto-clip a YouTube video first.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          {onCreateManualVideoProject && (
            <button
              type="button"
              onClick={() => manualNewFileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#E11D48] hover:bg-[#F43F5E] text-white transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span>Upload Video & Edit Manually</span>
            </button>
          )}
          <button
            type="button"
            onClick={onGoToClipper}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#FAFAFA] hover:bg-[#E4E4E7] text-[#090B0F] transition-colors"
          >
            <Scissors className="w-4 h-4" />
            <span>Open AI Viral Clipper</span>
          </button>
        </div>
      </div>
    );
  }

  // Compute live camera transform for YouTube IFrame layer
  const liveCamera = computeDynamicCamera(
    clip.zoom || 1.05,
    elapsedSec,
    clip.autoZoom ?? true,
    clip.zoomKeyframes
  );
  const ytCssFilter = getColorGradeFilter(clip.colorGrade, clip.colorAdjust);
  const ytPanOffsetPct = ((clip.focalX ?? 0.5) - 0.5 + liveCamera.shakeX) * -55;
  const ytPanYPct = ((clip.focalY ?? 0.5) - 0.5 + liveCamera.shakeY) * -28;

  const isPipMode =
    facecamConfig.enabled &&
    (facecamConfig.layout === 'pip_circle' || facecamConfig.layout === 'pip_card');

  const colorAdj = clip.colorAdjust || { brightness: 1, contrast: 1, saturation: 1 };

  return (
    <div className="max-w-[1400px] mx-auto space-y-5">
      {/* Hidden source media elements powering real-time Canvas & Web Audio */}
      {project?.localVideoUrl && (
        <video
          ref={videoRef}
          src={project.localVideoUrl}
          playsInline
          crossOrigin="anonymous"
          className="hidden"
        />
      )}
      {facecamVideoUrl && (
        <video
          ref={facecamVideoRef}
          src={facecamVideoUrl}
          playsInline
          loop
          crossOrigin="anonymous"
          className="hidden"
        />
      )}
      {voiceover && (
        <audio ref={voiceAudioRef} src={voiceover.blobUrl} preload="auto" className="hidden" />
      )}
      {customAudioUrl && (
        <audio ref={customAudioRef} src={customAudioUrl} loop preload="auto" className="hidden" />
      )}

      <input
        ref={localFileInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && project && onAttachLocalVideo) {
            onAttachLocalVideo(project.id, f);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={manualNewFileInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && onCreateManualVideoProject) {
            onCreateManualVideoProject(f);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={customAudioInputRef}
        type="file"
        accept="audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/mp4,audio/aac"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadCustomAudio(f);
          e.target.value = '';
        }}
      />

      {/* Top Studio Action Bar */}
      <div className="bg-[#11141B] border border-[#222733] rounded-xl px-5 py-3.5 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <select
              value={clip.id}
              onChange={(e) => {
                const found = allClips.find((c) => c.id === e.target.value);
                if (found) onSelectClip(found);
              }}
              className="px-3 py-2 text-xs font-medium bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48] max-w-[260px] truncate"
            >
              {allClips.map((c) => (
                <option key={c.id} value={c.id}>
                  [{c.viralScore}] {c.title.slice(0, 44)}
                </option>
              ))}
            </select>

            {onCreateManualVideoProject && (
              <button
                type="button"
                onClick={() => manualNewFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#222733] bg-[#090B0F] hover:border-[#E11D48]/60 text-[#CBD5E1] hover:text-white transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 text-[#E11D48]" />
                <span>Manual Video</span>
              </button>
            )}

            <div className="flex items-center gap-2 text-xs text-[#94A3B8] font-mono tabular-nums">
              <span>{clip.aspectRatio}</span>
              <span aria-hidden="true">·</span>
              <span>{clipDuration}s</span>
              <span aria-hidden="true">·</span>
              <span>{playbackSpeed}x</span>
              <span aria-hidden="true">·</span>
              <span className={facecamConfig.enabled ? 'text-emerald-400' : 'text-[#64748B]'}>
                Cam {facecamConfig.enabled ? 'ON' : 'OFF'}
              </span>
              <span aria-hidden="true">·</span>
              <span className={captionsEnabled ? 'text-[#38BDF8]' : 'text-[#64748B]'}>
                CC {captionsEnabled ? 'ON' : 'OFF'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isAutoEditing || isGeneratingVoice}
              onClick={handleOneClickAutoEdit}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#E11D48] hover:bg-[#F43F5E] text-white transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {isAutoEditing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>1-Click Viral Auto-Edit</span>
            </button>

            <div className="flex items-center p-0.5 bg-[#090B0F] border border-[#222733] rounded-lg">
              {(['1080p', '720p'] as const).map((res) => {
                const locked = res === '1080p' && !planLimits.allow1080p;
                return (
                  <button
                    key={res}
                    type="button"
                    onClick={() => {
                      if (locked) {
                        onRequestUpgrade(
                          '1080p Full HD watermark-free export is unlocked on Creator Pro & Agency Studio.',
                          '1080p Full HD Export'
                        );
                        return;
                      }
                      setExportRes(res);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-mono rounded-md transition-colors whitespace-nowrap ${
                      exportRes === res
                        ? 'bg-[#1C212C] text-white'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {locked && <Lock className="w-2.5 h-2.5 text-amber-400" />}
                    <span>{res}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={isExporting}
              onClick={handleExportHd}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#222733] bg-[#090B0F] hover:border-[#343C4E] text-white transition-colors disabled:opacity-45 whitespace-nowrap"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{isExporting ? `Exporting ${exportPercent}%` : 'Download HD'}</span>
            </button>

            <button
              type="button"
              onClick={() => onQueueClip(clip)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#222733] bg-[#090B0F] hover:border-[#343C4E] text-[#CBD5E1] hover:text-white transition-colors whitespace-nowrap"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Queue</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenPublishModal(clip)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] hover:bg-[#E4E4E7] text-[#090B0F] transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{youtubeConnected ? 'Publish' : 'Publish Short'}</span>
            </button>
          </div>
        </div>

        {/* Pro Viral Director Presets Strip */}
        <div className="pt-2.5 border-t border-[#1A1F2B] flex items-center gap-2 overflow-x-auto">
          <span className="text-[11px] font-medium text-[#64748B] whitespace-nowrap shrink-0">
            Viral Presets
          </span>
          {VIRAL_DIRECTOR_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                onUpdateClip(clip.id, preset.apply(clipDuration, clip.facecam), 'studio');
                studioBeatEngine.playSfx('whoosh', 0.6);
                onNotify(`Applied "${preset.label}" edit preset with Zoom FX & SFX hits.`, 'success');
              }}
              className="px-3 py-1.5 rounded-lg bg-[#090B0F] border border-[#222733] hover:border-[#E11D48]/60 text-xs font-medium text-[#CBD5E1] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {isExporting && (
        <div className="bg-[#11141B] border border-[#E11D48]/40 rounded-xl px-5 py-3.5 flex items-center justify-between gap-4">
          <div className="flex-1 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-white">
              <span>
                Rendering {exportRes} ({clip.aspectRatio}) with Facecam, Zoom FX, Captions & Mixed Audio...
              </span>
              <span className="font-mono tabular-nums text-[#E11D48]">{exportPercent}%</span>
            </div>
            <div className="h-1.5 w-full bg-[#222733] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#E11D48] transition-all duration-150"
                style={{ width: `${exportPercent}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => exportAbortRef.current?.abort()}
            className="p-1.5 rounded-lg border border-[#222733] text-[#94A3B8] hover:text-white"
            aria-label="Cancel export"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Studio Split: Live Preview Monitor + 5-Tab Pro Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-[400px_1fr] xl:grid-cols-[430px_1fr] gap-6 items-start">
        {/* Left: Live 9:16 Video Monitor */}
        <div className="bg-[#11141B] border border-[#222733] rounded-xl p-4 space-y-3.5">
          <div
            ref={previewContainerRef}
            onPointerMove={handleMonitorPointerMove}
            onPointerUp={() => setDraggingPip(false)}
            onPointerLeave={() => setDraggingPip(false)}
            className="relative mx-auto w-full max-w-[330px] rounded-xl overflow-hidden bg-[#05070B] border border-[#222733] shadow-2xl"
            style={{
              aspectRatio:
                clip.aspectRatio === '1:1'
                  ? '1 / 1'
                  : clip.aspectRatio === '4:5'
                    ? '4 / 5'
                    : '9 / 16',
            }}
          >
            {/* Real YouTube IFrame Video Layer underneath canvas overlays */}
            {isYouTubePlayerActive && (
              <div
                className="absolute inset-0 overflow-hidden pointer-events-none"
                style={{
                  filter: ytCssFilter === 'none' ? undefined : ytCssFilter,
                  height:
                    facecamConfig.enabled && facecamConfig.layout === 'split_bottom'
                      ? '50%'
                      : facecamConfig.enabled && facecamConfig.layout === 'split_top'
                        ? '50%'
                        : clip.layoutMode === 'split_cinema'
                          ? '54%'
                          : '100%',
                  top:
                    facecamConfig.enabled && facecamConfig.layout === 'split_top' ? '50%' : '0%',
                }}
              >
                <div
                  className="absolute inset-0 flex items-center justify-center"
                  style={{
                    transform: `translate(${ytPanOffsetPct}%, ${ytPanYPct}%) scale(${liveCamera.zoom})`,
                    transformOrigin: 'center center',
                  }}
                >
                  <div
                    ref={ytMountRef}
                    style={{
                      width: '316%',
                      height: '100%',
                      flexShrink: 0,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Real-Time Canvas Compositor (Local MP4, Facecam Split/PIP, Captions, TextFX, Impact Flash) */}
            <canvas
              ref={canvasRef}
              onClick={togglePlay}
              className="relative z-10 w-full h-full block cursor-pointer"
            />

            {/* Direct Draggable Handle when Facecam PIP is ON */}
            {isPipMode && (
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDraggingPip(true);
                }}
                title="Drag to move Creator Facecam PIP"
                style={{
                  left: `${facecamConfig.pipX * 100}%`,
                  top: `${facecamConfig.pipY * 100}%`,
                  width: `${facecamConfig.pipScale * 100}%`,
                  aspectRatio: facecamConfig.layout === 'pip_circle' ? '1 / 1' : '1 / 1.22',
                  transform: 'translate(-50%, -50%)',
                }}
                className={`absolute z-20 cursor-move border-2 border-dashed transition-opacity ${
                  draggingPip
                    ? 'border-white opacity-100'
                    : 'border-white/0 hover:border-white/70 opacity-80'
                } ${facecamConfig.layout === 'pip_circle' ? 'rounded-full' : 'rounded-xl'}`}
              />
            )}

            {/* Subtle loading prompt while YT IFrame initializes */}
            {isYouTubePlayerActive && !ytReady && (
              <div className="absolute inset-0 z-20 bg-black/55 flex flex-col items-center justify-center gap-2 pointer-events-none">
                <Loader2 className="w-5 h-5 animate-spin text-[#E11D48]" />
                <span className="text-[11px] font-medium text-white">
                  Loading live YouTube footage...
                </span>
              </div>
            )}
          </div>

          {ytEmbedError && (
            <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2 leading-snug">
              {ytEmbedError}
            </div>
          )}

          {/* Quick Under-Monitor Studio Toggles */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateClip(clip.id, { captionsEnabled: !captionsEnabled }, 'studio')
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                  captionsEnabled
                    ? 'bg-[#38BDF8]/15 border-[#38BDF8]/50 text-[#BAE6FD]'
                    : 'bg-[#090B0F] border-[#222733] text-[#64748B]'
                }`}
              >
                <Captions className="w-3.5 h-3.5" />
                <span>CC {captionsEnabled ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const nextEnabled = !facecamConfig.enabled;
                  onUpdateClip(
                    clip.id,
                    { facecam: { ...facecamConfig, enabled: nextEnabled } },
                    'studio'
                  );
                  if (nextEnabled) setInspectorTab('facecam');
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                  facecamConfig.enabled
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                    : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Facecam</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={safeZone}
                onChange={(e) => setSafeZone(e.target.value as SafeZoneOverlay)}
                aria-label="Safe zone guide"
                className="px-2 py-1.5 text-[11px] rounded-lg bg-[#090B0F] border border-[#222733] text-[#CBD5E1]"
              >
                <option value="none">No HUD</option>
                <option value="youtube_shorts">Shorts Safe</option>
                <option value="instagram_reels">Reels Safe</option>
              </select>

              {project && onAttachLocalVideo && (
                <button
                  type="button"
                  onClick={() => localFileInputRef.current?.click()}
                  title="Attach local MP4/MOV for pixel-burned 1080p export"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#222733] bg-[#090B0F] hover:border-[#343C4E] text-[11px] text-[#CBD5E1] hover:text-white whitespace-nowrap"
                >
                  <FileVideo className="w-3.5 h-3.5 text-[#E11D48]" />
                  <span>{project.localVideoUrl ? 'Replace MP4' : 'Attach MP4'}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right: 5-Tab Pro Inspector */}
        <div className="bg-[#11141B] border border-[#222733] rounded-xl overflow-hidden">
          <div className="flex items-center gap-1 p-1.5 border-b border-[#222733] bg-[#0D1016] overflow-x-auto">
            {(
              [
                { id: 'visual', label: 'Frame & FX', icon: Sliders },
                { id: 'facecam', label: 'Facecam', icon: Camera },
                { id: 'voice', label: 'Captions & AI', icon: Mic },
                { id: 'music', label: 'Music & SFX', icon: Music },
                { id: 'seo', label: 'Viral SEO', icon: BarChart3 },
              ] as Array<{
                id: InspectorTab;
                label: string;
                icon: React.ComponentType<{ className?: string }>;
              }>
            ).map((tab) => {
              const Icon = tab.icon;
              const active = inspectorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'bg-[#1C212C] text-white' : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#E11D48]' : 'text-[#64748B]'}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-5 max-h-[580px] overflow-y-auto space-y-5">
            {/* TAB 1: FRAME, COLOR & MANUAL FX */}
            {inspectorTab === 'visual' && (
              <>
                {/* Framing Layout & Aspect */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[#CBD5E1]">Layout Mode</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {LAYOUT_MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onUpdateClip(clip.id, { layoutMode: m.id }, 'studio')}
                          className={`px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors ${
                            (clip.layoutMode || 'smart_crop') === m.id
                              ? 'bg-[#E11D48]/15 border-[#E11D48]/60 text-white'
                              : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[#CBD5E1]">Aspect Ratio</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['9:16', '4:5', '1:1'] as AspectRatioOption[]).map((ar) => (
                        <button
                          key={ar}
                          type="button"
                          onClick={() => onUpdateClip(clip.id, { aspectRatio: ar }, 'studio')}
                          className={`px-2.5 py-2 rounded-lg border text-xs font-mono transition-colors ${
                            clip.aspectRatio === ar
                              ? 'bg-[#FAFAFA] border-[#FAFAFA] text-[#090B0F] font-semibold'
                              : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                          }`}
                        >
                          {ar}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Manual Trim In / Out & Speed */}
                <div className="p-3.5 rounded-lg bg-[#090B0F] border border-[#222733] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#CBD5E1]">Manual Trim & Speed</span>
                    <span className="text-[11px] font-mono tabular-nums text-[#94A3B8]">
                      Clip Length: {clipDuration}s
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <label className="space-y-1 text-[11px] text-[#94A3B8]">
                      <span>Start (sec)</span>
                      <input
                        type="number"
                        min={0}
                        max={Math.max(0, clip.endSec - 4)}
                        value={clip.startSec}
                        onChange={(e) => {
                          const s = Math.max(0, Math.min(clip.endSec - 4, Number(e.target.value) || 0));
                          onUpdateClip(clip.id, { startSec: s }, 'studio');
                        }}
                        className="w-full px-2.5 py-1.5 rounded-md bg-[#11141B] border border-[#222733] text-white font-mono text-xs"
                      />
                    </label>
                    <label className="space-y-1 text-[11px] text-[#94A3B8]">
                      <span>End (sec)</span>
                      <input
                        type="number"
                        min={clip.startSec + 4}
                        max={Math.max(project?.durationSec || 3600, clip.endSec + 120)}
                        value={clip.endSec}
                        onChange={(e) => {
                          const en = Math.max(clip.startSec + 4, Number(e.target.value) || clip.startSec + 15);
                          onUpdateClip(clip.id, { endSec: en }, 'studio');
                        }}
                        className="w-full px-2.5 py-1.5 rounded-md bg-[#11141B] border border-[#222733] text-white font-mono text-xs"
                      />
                    </label>
                    <div className="space-y-1 text-[11px] text-[#94A3B8] col-span-2 sm:col-span-1">
                      <span>Speed</span>
                      <div className="flex items-center gap-1">
                        {[0.75, 1, 1.1, 1.25, 1.5].map((sp) => (
                          <button
                            key={sp}
                            type="button"
                            onClick={() => onUpdateClip(clip.id, { playbackSpeed: sp }, 'studio')}
                            className={`flex-1 py-1.5 rounded text-[10px] font-mono ${
                              Math.abs(playbackSpeed - sp) < 0.03
                                ? 'bg-[#E11D48] text-white font-semibold'
                                : 'bg-[#11141B] text-[#94A3B8] hover:text-white'
                            }`}
                          >
                            {sp}x
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Manual Camera Pan X / Pan Y / Zoom */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-lg bg-[#090B0F] border border-[#222733]">
                  <label className="space-y-1 text-[11px] text-[#94A3B8]">
                    <div className="flex justify-between font-mono tabular-nums">
                      <span>Pan X</span>
                      <span className="text-white">{Math.round((clip.focalX ?? 0.5) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={clip.focalX ?? 0.5}
                      onChange={(e) => onUpdateClip(clip.id, { focalX: Number(e.target.value) }, 'studio')}
                      className="w-full accent-[#E11D48]"
                    />
                  </label>
                  <label className="space-y-1 text-[11px] text-[#94A3B8]">
                    <div className="flex justify-between font-mono tabular-nums">
                      <span>Pan Y</span>
                      <span className="text-white">{Math.round((clip.focalY ?? 0.5) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={clip.focalY ?? 0.5}
                      onChange={(e) => onUpdateClip(clip.id, { focalY: Number(e.target.value) }, 'studio')}
                      className="w-full accent-[#E11D48]"
                    />
                  </label>
                  <label className="space-y-1 text-[11px] text-[#94A3B8]">
                    <div className="flex justify-between font-mono tabular-nums">
                      <span>Base Zoom</span>
                      <span className="text-white">{(clip.zoom || 1.05).toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={2.4}
                      step={0.05}
                      value={clip.zoom || 1.05}
                      onChange={(e) => onUpdateClip(clip.id, { zoom: Number(e.target.value) }, 'studio')}
                      className="w-full accent-[#E11D48]"
                    />
                  </label>
                </div>

                {/* Color LUTs + Manual Color Grading Sliders */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#CBD5E1]">Color Grade & Manual Tone</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateClip(
                          clip.id,
                          { colorAdjust: { brightness: 1, contrast: 1, saturation: 1 } },
                          'studio'
                        )
                      }
                      className="text-[11px] text-[#64748B] hover:text-white"
                    >
                      Reset Tone
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {COLOR_GRADES.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => onUpdateClip(clip.id, { colorGrade: g.id }, 'studio')}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                          (clip.colorGrade || 'viral_punch') === g.id
                            ? 'bg-[#E11D48]/15 border-[#E11D48]/60 text-white'
                            : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-3 p-3 rounded-lg bg-[#090B0F] border border-[#222733]">
                    <label className="space-y-1 text-[11px] text-[#94A3B8]">
                      <div className="flex justify-between font-mono tabular-nums">
                        <span>Bright</span>
                        <span className="text-white">{Math.round(colorAdj.brightness * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.65}
                        max={1.45}
                        step={0.02}
                        value={colorAdj.brightness}
                        onChange={(e) =>
                          onUpdateClip(
                            clip.id,
                            { colorAdjust: { ...colorAdj, brightness: Number(e.target.value) } },
                            'studio'
                          )
                        }
                        className="w-full accent-[#E11D48]"
                      />
                    </label>
                    <label className="space-y-1 text-[11px] text-[#94A3B8]">
                      <div className="flex justify-between font-mono tabular-nums">
                        <span>Contrast</span>
                        <span className="text-white">{Math.round(colorAdj.contrast * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.65}
                        max={1.55}
                        step={0.02}
                        value={colorAdj.contrast}
                        onChange={(e) =>
                          onUpdateClip(
                            clip.id,
                            { colorAdjust: { ...colorAdj, contrast: Number(e.target.value) } },
                            'studio'
                          )
                        }
                        className="w-full accent-[#E11D48]"
                      />
                    </label>
                    <label className="space-y-1 text-[11px] text-[#94A3B8]">
                      <div className="flex justify-between font-mono tabular-nums">
                        <span>Saturate</span>
                        <span className="text-white">{Math.round(colorAdj.saturation * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1.9}
                        step={0.05}
                        value={colorAdj.saturation}
                        onChange={(e) =>
                          onUpdateClip(
                            clip.id,
                            { colorAdjust: { ...colorAdj, saturation: Number(e.target.value) } },
                            'studio'
                          )
                        }
                        className="w-full accent-[#E11D48]"
                      />
                    </label>
                  </div>
                </div>

                {/* Motion & Hook Toggles */}
                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clip.autoZoom ?? true}
                      onChange={(e) => onUpdateClip(clip.id, { autoZoom: e.target.checked }, 'studio')}
                      className="accent-[#E11D48]"
                    />
                    <span>Rhythmic Auto-Zoom Cuts (every 3.6s)</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clip.hookBanner ?? true}
                      onChange={(e) => onUpdateClip(clip.id, { hookBanner: e.target.checked }, 'studio')}
                      className="accent-[#E11D48]"
                    />
                    <span>Opening 3.5s Hook Title Card</span>
                  </label>
                </div>
              </>
            )}

            {/* TAB 2: CREATOR FACECAM & DUAL-CAM STUDIO */}
            {inspectorTab === 'facecam' && (
              <FacecamStudioPanel
                facecam={facecamConfig}
                facecamVideoUrl={facecamVideoUrl}
                facecamVideoName={facecamVideoName}
                hasLocalMainVideo={Boolean(project?.localVideoUrl)}
                onChangeFacecam={(nextFc) => onUpdateClip(clip.id, { facecam: nextFc }, 'studio')}
                onAttachFacecamFile={handleAttachFacecamFile}
                onRecordedFacecamBlob={handleRecordedFacecamBlob}
                onClearFacecamVideo={handleClearFacecamVideo}
                onStartMainPlaybackForReaction={() => {
                  handleRestart();
                  startPlaybackInternal();
                }}
                onStopMainPlaybackForReaction={stopPlaybackInternal}
                onNotify={onNotify}
              />
            )}

            {/* TAB 3: CAPTIONS, AI VIRAL REWRITER & VOICEOVER */}
            {inspectorTab === 'voice' && (
              <>
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#222733]">
                  <div>
                    <div className="text-xs font-semibold text-white">Animated Viral Captions</div>
                    <div className="text-[11px] text-[#94A3B8]">
                      Toggle captions ON/OFF or click any caption block on Track T1 below to edit text directly.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(clip.id, { captionsEnabled: !captionsEnabled }, 'studio')
                    }
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      captionsEnabled
                        ? 'bg-[#38BDF8]/20 border border-[#38BDF8]/50 text-[#BAE6FD]'
                        : 'bg-[#090B0F] border border-[#222733] text-[#94A3B8]'
                    }`}
                  >
                    {captionsEnabled ? 'Captions ON' : 'Captions OFF'}
                  </button>
                </div>

                {captionsEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-[#CBD5E1]">Caption Style</div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'hormozi', label: 'Hormozi' },
                            { id: 'beast_pop', label: 'Beast Pop' },
                            { id: 'karaoke', label: 'Karaoke' },
                            { id: 'neon', label: 'Neon' },
                            { id: 'boxed', label: 'Boxed' },
                            { id: 'clean', label: 'Clean' },
                          ] as Array<{ id: CaptionStyleOption; label: string }>
                        ).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => onUpdateClip(clip.id, { captionStyle: st.id }, 'studio')}
                            className={`px-2 py-1.5 rounded-md border text-[11px] font-medium ${
                              clip.captionStyle === st.id
                                ? 'bg-[#E11D48]/15 border-[#E11D48]/60 text-white'
                                : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-[#CBD5E1]">Caption Position</div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['top', 'middle', 'bottom'] as CaptionPositionOption[]).map((pos) => (
                          <button
                            key={pos}
                            type="button"
                            onClick={() => onUpdateClip(clip.id, { captionPosition: pos }, 'studio')}
                            className={`px-2 py-1.5 rounded-md border text-[11px] font-medium capitalize ${
                              (clip.captionPosition || 'bottom') === pos
                                ? 'bg-[#FAFAFA] border-[#FAFAFA] text-[#090B0F] font-semibold'
                                : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                            }`}
                          >
                            {pos}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* AI Viral Hook & Script Rewriter */}
                <div className="p-3.5 rounded-lg bg-[#090B0F] border border-[#222733] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <Wand2 className="w-3.5 h-3.5 text-[#E11D48]" />
                      <span>AI Viral Hook & Script Rewriter</span>
                    </div>
                    {!planLimits.aiRewriteEnabled && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-amber-400">
                        <Lock className="w-3 h-3" />
                        <span>Pro</span>
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: 'curiosity', label: 'Curiosity Gap' },
                        { id: 'contrarian', label: 'Contrarian Hot Take' },
                        { id: 'story', label: 'Tension Story' },
                        { id: 'fast_blueprint', label: '3-Step Fast List' },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        disabled={isRewritingHook}
                        onClick={() => void handleViralRewrite(st.id)}
                        className="px-2.5 py-2 rounded-lg border border-[#222733] bg-[#11141B] hover:border-[#E11D48]/60 text-[11px] font-medium text-[#CBD5E1] hover:text-white transition-colors disabled:opacity-50"
                      >
                        {isRewritingHook ? 'Rewriting...' : st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Spoken Script & Re-Sync */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#CBD5E1]">Clip Script / Captions</span>
                    <button
                      type="button"
                      onClick={() => {
                        const cleaned = draftTranscript.trim();
                        if (!cleaned) return;
                        onUpdateClip(
                          clip.id,
                          {
                            transcript: cleaned,
                            captions: retimingCaptions(cleaned, clipDuration),
                          },
                          'studio'
                        );
                        onNotify('Captions re-synced to script.', 'success');
                      }}
                      className="text-xs font-medium text-[#38BDF8] hover:underline"
                    >
                      Re-sync Captions
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={draftTranscript}
                    onChange={(e) => setDraftTranscript(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#090B0F] border border-[#222733] text-xs text-white focus:outline-none focus:border-[#E11D48]"
                  />
                </div>

                {/* AI Voiceover Synthesis (Sarvam Bulbul v3) */}
                <div className="p-3.5 rounded-lg bg-[#090B0F] border border-[#222733] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">AI Studio Voiceover (Sarvam v3)</span>
                    <div className="flex items-center gap-1">
                      {(['en', 'hinglish', 'hi'] as ScriptLanguageOption[]).map((lg) => (
                        <button
                          key={lg}
                          type="button"
                          onClick={() => onUpdateClip(clip.id, { language: lg }, 'studio')}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                            (clip.language || 'en') === lg
                              ? 'bg-[#222733] text-white'
                              : 'text-[#64748B] hover:text-white'
                          }`}
                        >
                          {lg === 'en' ? 'EN' : lg === 'hinglish' ? 'Hinglish' : 'HI'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {VOICE_PERSONAS.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => onUpdateClip(clip.id, { voiceName: v.id }, 'studio')}
                        className={`px-2.5 py-1.5 rounded-md border text-[11px] ${
                          (clip.voiceName || 'Puck') === v.id
                            ? 'bg-[#E11D48]/15 border-[#E11D48]/60 text-white'
                            : 'bg-[#11141B] border-[#222733] text-[#94A3B8]'
                        }`}
                      >
                        {v.label} · {v.tone}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={isGeneratingVoice}
                    onClick={() => void handleGenerateVoiceover()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#FAFAFA] hover:bg-white text-[#090B0F] text-xs font-semibold disabled:opacity-50"
                  >
                    {isGeneratingVoice ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Mic className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isGeneratingVoice
                        ? 'Synthesizing Voiceover...'
                        : voiceover
                          ? `Regenerate Voice (${voiceover.voiceName})`
                          : 'Generate Studio AI Voiceover'}
                    </span>
                  </button>
                </div>
              </>
            )}

            {/* TAB 4: MUSIC TRACKS, CUSTOM MP3 UPLOAD & SFX PAD */}
            {inspectorTab === 'music' && (
              <>
                {/* Audio Mode & Mixer */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#CBD5E1]">Audio Source Mode</span>
                    <div className="flex items-center gap-1 p-0.5 bg-[#090B0F] border border-[#222733] rounded-lg">
                      {(
                        [
                          { id: 'original_voice', label: 'Original Video' },
                          { id: 'ai_voiceover', label: 'AI Voiceover' },
                          { id: 'music_only', label: 'Music Only' },
                        ] as Array<{ id: AudioModeOption; label: string }>
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onUpdateClip(clip.id, { audioMode: m.id }, 'studio')}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md ${
                            audioMode === m.id
                              ? 'bg-[#222733] text-white'
                              : 'text-[#94A3B8] hover:text-white'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Volume Mixer Sliders */}
                  <div className="grid grid-cols-3 gap-3 p-3.5 rounded-lg bg-[#090B0F] border border-[#222733]">
                    <label className="space-y-1 text-[11px] text-[#94A3B8]">
                      <div className="flex justify-between font-mono tabular-nums">
                        <span>Voice</span>
                        <span className="text-white">{Math.round(clip.voiceVolume * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={clip.voiceVolume}
                        onChange={(e) =>
                          onUpdateClip(clip.id, { voiceVolume: Number(e.target.value) }, 'studio')
                        }
                        className="w-full accent-[#E11D48]"
                      />
                    </label>
                    <label className="space-y-1 text-[11px] text-[#94A3B8]">
                      <div className="flex justify-between font-mono tabular-nums">
                        <span>Music</span>
                        <span className="text-white">{Math.round(clip.musicVolume * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={clip.musicVolume}
                        onChange={(e) =>
                          onUpdateClip(clip.id, { musicVolume: Number(e.target.value) }, 'studio')
                        }
                        className="w-full accent-violet-400"
                      />
                    </label>
                    <label className="space-y-1 text-[11px] text-[#94A3B8]">
                      <div className="flex justify-between font-mono tabular-nums">
                        <span>SFX</span>
                        <span className="text-white">{Math.round(sfxVolume * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={sfxVolume}
                        onChange={(e) =>
                          onUpdateClip(clip.id, { sfxVolume: Number(e.target.value) }, 'studio')
                        }
                        className="w-full accent-amber-400"
                      />
                    </label>
                  </div>
                </div>

                {/* Custom MP3/WAV Track Upload */}
                <div className="p-3.5 rounded-lg bg-[#090B0F] border border-[#222733] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">
                      {customAudioName ? `Custom Track: ${customAudioName}` : 'Upload Your Own Music (MP3 / WAV)'}
                    </div>
                    <div className="text-[11px] text-[#94A3B8]">
                      Drops directly onto Track A1 and mixes into your 1080p HD export.
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {customAudioName && (
                      <button
                        type="button"
                        onClick={handleClearCustomAudio}
                        className="p-2 rounded-lg text-rose-400 hover:bg-rose-500/10"
                        title="Remove custom track"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => customAudioInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#FAFAFA] hover:bg-white text-[#090B0F] text-xs font-semibold whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{customAudioName ? 'Replace' : 'Upload Audio'}</span>
                    </button>
                  </div>
                </div>

                {/* Built-in Studio Beats with 1-Click Audition */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#CBD5E1]">
                      Studio Beats (Click Play to Audition Live)
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-[#94A3B8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoDucking}
                        onChange={(e) =>
                          onUpdateClip(clip.id, { autoDucking: e.target.checked }, 'studio')
                        }
                        className="accent-[#E11D48]"
                      />
                      <span>Auto-Duck under Voice</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {ROYALTY_FREE_TRACKS.map((track) => {
                      const selectedTrack = !customAudioName && clip.musicTrackId === track.id;
                      const isAuditioning = auditionTrackId === track.id;
                      return (
                        <div
                          key={track.id}
                          className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                            selectedTrack
                              ? 'bg-[#E11D48]/12 border-[#E11D48]/60'
                              : 'bg-[#090B0F] border-[#222733] hover:border-[#343C4E]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (customAudioName) handleClearCustomAudio();
                              onUpdateClip(
                                clip.id,
                                {
                                  musicTrackId: track.id,
                                  musicVolume: Math.max(0.38, clip.musicVolume),
                                },
                                'studio'
                              );
                            }}
                            className="flex-1 text-left min-w-0"
                          >
                            <div className="text-xs font-semibold text-white truncate">
                              {track.name}
                            </div>
                            <div className="text-[11px] text-[#94A3B8] font-mono tabular-nums truncate">
                              {track.genre} · {track.bpm} BPM
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleAuditionTrack(track.id)}
                            title={isAuditioning ? 'Stop preview' : 'Preview beat live'}
                            className={`p-2 rounded-lg transition-colors shrink-0 ${
                              isAuditioning
                                ? 'bg-[#E11D48] text-white'
                                : 'bg-[#161B26] text-[#CBD5E1] hover:text-white'
                            }`}
                          >
                            {isAuditioning ? (
                              <Pause className="w-3.5 h-3.5" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Live SFX Audition & Timeline Drop Pad */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#CBD5E1]">
                      Viral SFX Pad (Click to Hear · + to Drop at Playhead)
                    </span>
                    <select
                      value={sfxPack}
                      onChange={(e) =>
                        onUpdateClip(clip.id, { sfxPack: e.target.value as SfxPackOption }, 'studio')
                      }
                      aria-label="Auto SFX pack"
                      className="px-2 py-1 rounded bg-[#090B0F] border border-[#222733] text-[11px] text-[#CBD5E1]"
                    >
                      {SFX_PACKS.map((p) => (
                        <option key={p.id} value={p.id}>
                          Auto: {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {SFX_AUDITION_BUTTONS.map((btn) => (
                      <div
                        key={btn.id}
                        className="flex items-center rounded-lg border border-[#222733] bg-[#090B0F] overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            void studioBeatEngine.unlockAndResume();
                            studioBeatEngine.playSfx(btn.id, Math.max(0.75, sfxVolume));
                          }}
                          className="flex-1 px-2.5 py-2 text-left hover:bg-[#161B26] transition-colors min-w-0"
                        >
                          <div className="text-xs font-medium text-white truncate">{btn.label}</div>
                          <div className="text-[10px] text-[#64748B] truncate">{btn.hint}</div>
                        </button>
                        <button
                          type="button"
                          title={`Drop ${btn.label} SFX at ${elapsedSec.toFixed(1)}s`}
                          onClick={() => {
                            const id = `sfx_${Date.now()}_${Math.floor(Math.random() * 999)}`;
                            const next = [
                              ...(clip.sfxEvents || []),
                              {
                                id,
                                timeSec: Number(elapsedSec.toFixed(2)),
                                sfx: btn.id as TimelineSfxType,
                                volume: Math.max(0.75, sfxVolume),
                              },
                            ]
                              .sort((a, b) => a.timeSec - b.timeSec)
                              .slice(0, 30);
                            onUpdateClip(clip.id, { sfxEvents: next }, 'studio');
                            void studioBeatEngine.unlockAndResume();
                            studioBeatEngine.playSfx(btn.id, Math.max(0.75, sfxVolume));
                          }}
                          className="px-2 py-3 border-l border-[#222733] text-amber-300 hover:bg-[#1C212C]"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* TAB 5: VIRAL SEO */}
            {inspectorTab === 'seo' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-white">YouTube Shorts SEO Pack</div>
                    <div className="text-[11px] font-mono text-[#94A3B8]">
                      SEO Score: {clip.seoScore}/100
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopySeoPack}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#222733] bg-[#090B0F] text-xs text-[#CBD5E1] hover:text-white"
                    >
                      {copiedSeo ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedSeo ? 'Copied' : 'Copy Pack'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isOptimizingSeo}
                      onClick={handleOptimizeSeo}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E11D48] hover:bg-[#F43F5E] text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {isOptimizingSeo ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Zap className="w-3.5 h-3.5" />
                      )}
                      <span>AI Optimize SEO</span>
                    </button>
                  </div>
                </div>

                {seoVariants.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-[#94A3B8]">High-CTR Title Variants</div>
                    <div className="space-y-1">
                      {seoVariants.map((variant, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => onUpdateClip(clip.id, { seoTitle: variant }, 'seo')}
                          className="w-full text-left px-3 py-2 rounded-lg bg-[#090B0F] border border-[#222733] hover:border-[#E11D48]/60 text-xs text-white"
                        >
                          {variant}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <label className="block space-y-1 text-xs">
                  <span className="text-[#CBD5E1]">Shorts Title</span>
                  <input
                    type="text"
                    maxLength={100}
                    value={clip.seoTitle}
                    onChange={(e) => onUpdateClip(clip.id, { seoTitle: e.target.value }, 'seo')}
                    className="w-full px-3 py-2 rounded-lg bg-[#090B0F] border border-[#222733] text-white text-xs focus:outline-none focus:border-[#E11D48]"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="text-[#CBD5E1]">Description</span>
                  <textarea
                    rows={3}
                    value={clip.seoDescription}
                    onChange={(e) =>
                      onUpdateClip(clip.id, { seoDescription: e.target.value }, 'seo')
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#090B0F] border border-[#222733] text-white text-xs focus:outline-none focus:border-[#E11D48]"
                  />
                </label>

                <div className="space-y-2">
                  <div className="text-xs text-[#CBD5E1]">Hashtags</div>
                  <div className="flex flex-wrap gap-1.5">
                    {clip.hashtags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          onUpdateClip(
                            clip.id,
                            { hashtags: clip.hashtags.filter((h) => h !== tag) },
                            'seo'
                          )
                        }
                        title="Click to remove"
                        className="px-2.5 py-1 rounded-md bg-[#090B0F] border border-[#222733] hover:border-rose-500/50 text-xs text-[#CBD5E1]"
                      >
                        {tag} ×
                      </button>
                    ))}
                  </div>
                  <form onSubmit={handleAddHashtag} className="flex gap-2">
                    <input
                      type="text"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      placeholder="Add hashtag (e.g. shorts)"
                      className="flex-1 px-3 py-1.5 rounded-lg bg-[#090B0F] border border-[#222733] text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-[#1C212C] text-xs font-medium text-white"
                    >
                      Add
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Full-Width Bottom Interactive 5-Track NLE Timeline */}
      <MultiTrackTimeline
        clip={clip}
        clipDuration={clipDuration}
        projectDurationSec={project?.durationSec || 600}
        elapsedSec={elapsedSec}
        isPlaying={isPlaying}
        isMuted={isMuted}
        hasLocalVideo={Boolean(project?.localVideoUrl)}
        hasYouTubeVideo={isYouTubePlayerActive}
        hasFacecamVideo={Boolean(facecamVideoUrl)}
        customAudioName={customAudioName}
        auditionTrackId={auditionTrackId}
        onTogglePlay={togglePlay}
        onRestart={handleRestart}
        onSeek={handleSeek}
        onToggleMute={() => setIsMuted((m) => !m)}
        onTestAudio={handleTestAudio}
        onToggleAuditionMusic={() => handleToggleAuditionTrack(clip.musicTrackId)}
        onUploadCustomAudio={handleUploadCustomAudio}
        onClearCustomAudio={handleClearCustomAudio}
        onOpenFacecamTab={() => setInspectorTab('facecam')}
        onUpdateClip={(patch) => onUpdateClip(clip.id, patch, 'studio')}
      />
    </div>
  );
};
