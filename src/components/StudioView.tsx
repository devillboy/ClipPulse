import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Download,
  Upload,
  CalendarClock,
  Volume2,
  VolumeX,
  Sparkles,
  Check,
  Copy,
  Loader2,
  X,
  Scissors,
  Music,
  BarChart3,
  Smartphone,
  Mic,
  Sliders,
  Zap,
  Captions,
  FileVideo,
} from 'lucide-react';
import type {
  AspectRatioOption,
  AudioModeOption,
  CaptionPositionOption,
  CaptionStyleOption,
  ColorGradeOption,
  LayoutModeOption,
  ProjectItem,
  SafeZoneOverlay,
  ScriptLanguageOption,
  SeoOptimizationResult,
  SfxPackOption,
  ViralClip,
  VoiceNameOption,
  VoiceoverAsset,
  WordCaption,
} from '../types';
import {
  computeDynamicZoom,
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
  onVoiceoverGenerated: (clipId: string, asset: VoiceoverAsset) => void;
  onSelectClip: (clip: ViralClip) => void;
  onUpdateClip: (clipId: string, patch: Partial<ViralClip>, persistKind: 'studio' | 'seo') => void;
  onAttachLocalVideo?: (projectId: string, file: File) => void;
  onOpenPublishModal: (clip: ViralClip) => void;
  onQueueClip: (clip: ViralClip) => void;
  onGoToClipper: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

type InspectorTab = 'visual' | 'voice' | 'music' | 'seo';

const VOICE_PERSONAS: Array<{ id: VoiceNameOption; label: string; tone: string }> = [
  { id: 'Puck', label: 'Puck', tone: 'Energetic & Punchy' },
  { id: 'Kore', label: 'Kore', tone: 'Crisp & Clear Creator' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Deep Bold Authority' },
  { id: 'Charon', label: 'Charon', tone: 'Calm Documentary' },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Bright Conversational' },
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
  { id: 'noir_contrast', label: 'High-Contrast Noir' },
  { id: 'none', label: 'Original' },
];

const LAYOUT_MODES: Array<{ id: LayoutModeOption; label: string; hint: string }> = [
  { id: 'smart_crop', label: 'Smart 9:16 Crop', hint: 'Full-screen vertical framing' },
  { id: 'blur_fill', label: 'Blur-Fill Cinema', hint: 'Transformative blurred border' },
  { id: 'split_cinema', label: 'Dual Split', hint: 'Top video + bottom audio theater' },
];

const SFX_AUDITION_BUTTONS: Array<{ id: SfxEffectName; label: string; hint: string }> = [
  { id: 'boom', label: 'Boom', hint: 'Hook drop' },
  { id: 'whoosh', label: 'Whoosh', hint: 'Zoom cut' },
  { id: 'pop', label: 'Pop', hint: 'Caption hit' },
  { id: 'riser', label: 'Riser', hint: 'Tension build' },
  { id: 'ding', label: 'Ding', hint: 'Key takeaway' },
];

function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  const tenths = Math.floor((s % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}.${tenths}`;
}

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
      // Ignore speech synthesis errors on restricted browsers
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
    // Ignore browser TTS error
  }
}

export const StudioView: React.FC<StudioViewProps> = ({
  clip,
  project,
  allClips,
  youtubeConnected,
  voiceover,
  onVoiceoverGenerated,
  onSelectClip,
  onUpdateClip,
  onAttachLocalVideo,
  onOpenPublishModal,
  onQueueClip,
  onGoToClipper,
  onNotify,
}) => {
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('visual');
  const [safeZone, setSafeZone] = useState<SafeZoneOverlay>('youtube_shorts');
  const [isPlaying, setIsPlaying] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isMuted, setIsMuted] = useState(false);

  // Script & Voiceover synthesis state
  const [draftTranscript, setDraftTranscript] = useState(clip?.transcript || '');
  const [isGeneratingVoice, setIsGeneratingVoice] = useState(false);
  const [browserSpeechEnabled, setBrowserSpeechEnabled] = useState(false);
  const [isAutoEditing, setIsAutoEditing] = useState(false);

  // SEO optimizer state
  const [isOptimizingSeo, setIsOptimizingSeo] = useState(false);
  const [seoVariants, setSeoVariants] = useState<string[]>([]);
  const [copiedSeo, setCopiedSeo] = useState(false);
  const [newTagInput, setNewTagInput] = useState('');

  // HD Export state
  const [exportRes, setExportRes] = useState<'1080p' | '720p'>('1080p');
  const [isExporting, setIsExporting] = useState(false);
  const [exportPercent, setExportPercent] = useState(0);
  const exportAbortRef = useRef<AbortController | null>(null);

  // Real YouTube IFrame live video editing state
  const [ytReady, setYtReady] = useState(false);
  const [ytEmbedError, setYtEmbedError] = useState<string | null>(null);
  const ytMountRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const clipStartRef = useRef<number>(clip?.startSec || 0);
  clipStartRef.current = clip?.startSec || 0;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const backdropImgRef = useRef<HTMLImageElement | null>(null);
  const lastTickRef = useRef<number>(0);

  // Live SFX trigger trackers so effects fire crisply once per cut/emphasis
  const lastZoomStepRef = useRef<number>(-1);
  const lastEmphCaptionIdxRef = useRef<number>(-1);
  const lastPopTimeRef = useRef<number>(-10);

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
  const sfxVolume = clip?.sfxVolume ?? 0.65;

  const clipDuration = useMemo(() => {
    if (!clip) return 20;
    return Math.max(4, clip.endSec - clip.startSec);
  }, [clip]);

  const backdropSrc = useMemo(() => {
    if (!clip) return STUDIO_BACKDROPS[0];
    return clip.backdropUrl || pickBackdropForClip(clip.id);
  }, [clip]);

  // Mount real YouTube IFrame player whenever viewing a YouTube project without a local MP4 override
  useEffect(() => {
    setYtReady(false);
    setYtEmbedError(null);

    if (!isYouTubeLiveMode || !validYoutubeId) {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore YT cleanup errors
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
                ev.target.pauseVideo();
              } catch {
                // Ignore initial seek errors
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
          setYtEmbedError('YouTube player script could not load. Check network or attach a local MP4/MOV.');
        }
      });

    return () => {
      cancelled = true;
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore YT cleanup errors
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
    setSeoVariants([]);
    setBrowserSpeechEnabled(false);
    lastZoomStepRef.current = -1;
    lastEmphCaptionIdxRef.current = -1;
    lastPopTimeRef.current = -10;
    studioBeatEngine.stop();
    cancelBrowserSpeech();
    if (voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      voiceAudioRef.current.currentTime = 0;
    }
    if (ytReady && ytPlayerRef.current && clip) {
      try {
        ytPlayerRef.current.pauseVideo();
        ytPlayerRef.current.seekTo(clip.startSec, true);
      } catch {
        // Ignore YT seek error
      }
    }
  }, [clip?.id]);

  // Keep YouTube preview snapped to updated Trim Start when paused
  useEffect(() => {
    if (!clip || !ytReady || !ytPlayerRef.current || isPlaying) return;
    try {
      ytPlayerRef.current.seekTo(clip.startSec + elapsedSec, true);
    } catch {
      // Ignore YT seek error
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

  // Stop audio on unmount
  useEffect(() => {
    return () => {
      studioBeatEngine.stop();
      cancelBrowserSpeech();
      if (voiceAudioRef.current) {
        voiceAudioRef.current.pause();
      }
    };
  }, []);

  // Sync beat engine volume, SFX volume & auto-ducking live
  useEffect(() => {
    if (!clip) return;
    studioBeatEngine.setVolume(isMuted ? 0 : clip.musicVolume);
    studioBeatEngine.setSfxVolume(isMuted ? 0 : sfxVolume);
    const hasVoiceActive =
      !isMuted &&
      ((audioMode === 'ai_voiceover' && (Boolean(voiceover) || browserSpeechEnabled)) ||
        (audioMode === 'original_voice' &&
          (Boolean(project?.localVideoUrl) || isYouTubePlayerActive)));
    studioBeatEngine.setDucked(autoDucking && hasVoiceActive);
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

  // Sync voice audio, local video, and real YouTube player audio & speed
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
        // Ignore YT audio sync errors
      }
    }
  }, [clip?.voiceVolume, isMuted, audioMode, playbackSpeed, ytReady]);

  // Restart beat if track changes during playback
  useEffect(() => {
    if (!clip) return;
    if (isPlaying && !isMuted && clip.musicVolume > 0.01) {
      const shouldDuck =
        autoDucking &&
        ((audioMode === 'ai_voiceover' && (Boolean(voiceover) || browserSpeechEnabled)) ||
          (audioMode === 'original_voice' &&
            (Boolean(project?.localVideoUrl) || isYouTubePlayerActive)));
      studioBeatEngine.start(clip.musicTrackId, clip.musicVolume, shouldDuck);
    }
  }, [clip?.musicTrackId]);

  const triggerOpeningSfx = (pack: SfxPackOption, vol: number) => {
    if (pack === 'off' || vol <= 0.01) return;
    if (pack === 'viral_hits') studioBeatEngine.playSfx('boom', vol);
    else if (pack === 'cinematic_whoosh') studioBeatEngine.playSfx('riser', vol);
    else if (pack === 'creator_pops') studioBeatEngine.playSfx('ding', vol);
  };

  // Live Canvas preview render loop + synchronized SFX playback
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
              // Buffering real YouTube footage: hold caption clock steady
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
          if (!isMuted) {
            triggerOpeningSfx(sfxPack, sfxVolume);
          }
          if (videoRef.current && project?.localVideoUrl) {
            videoRef.current.currentTime = clip.startSec;
          }
          if (isYouTubePlayerActive && ytReady && ytPlayerRef.current) {
            try {
              ytPlayerRef.current.seekTo(clip.startSec, true);
              ytPlayerRef.current.playVideo();
            } catch {
              // Ignore YT loop seek error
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
        } else if (!isMuted && sfxPack !== 'off' && sfxVolume > 0.01) {
          // 1. Auto-Zoom cut transition SFX every 3.6s
          const zoomStep = Math.floor(currentElapsed / 3.6);
          if (zoomStep > lastZoomStepRef.current && zoomStep > 0) {
            lastZoomStepRef.current = zoomStep;
            studioBeatEngine.playSfx(
              sfxPack === 'creator_pops' ? 'pop' : 'whoosh',
              sfxVolume * 0.85
            );
          }

          // 2. Emphasis caption hit SFX (throttled cleanly to >= 1.2s apart)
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
          backdropImg: backdropImgRef.current,
          safeZone,
          hasVoiceover:
            (Boolean(voiceover) || browserSpeechEnabled) && audioMode === 'ai_voiceover',
          transparentBackground: isYouTubePlayerActive,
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
  ]);

  const togglePlay = () => {
    if (!clip) return;
    if (isPlaying) {
      setIsPlaying(false);
      studioBeatEngine.stop();
      cancelBrowserSpeech();
      if (videoRef.current) videoRef.current.pause();
      if (voiceAudioRef.current) voiceAudioRef.current.pause();
      if (isYouTubePlayerActive && ytReady && ytPlayerRef.current) {
        try {
          ytPlayerRef.current.pauseVideo();
        } catch {
          // Ignore YT pause error
        }
      }
    } else {
      setIsPlaying(true);
      lastTickRef.current = 0;
      lastZoomStepRef.current = Math.floor(elapsedSec / 3.6);
      lastEmphCaptionIdxRef.current = -1;
      lastPopTimeRef.current = elapsedSec - 0.5;

      const shouldDuck =
        autoDucking &&
        !isMuted &&
        ((audioMode === 'ai_voiceover' && (Boolean(voiceover) || browserSpeechEnabled)) ||
          (audioMode === 'original_voice' &&
            (Boolean(project?.localVideoUrl) || isYouTubePlayerActive)));

      if (!isMuted) {
        if (clip.musicVolume > 0.01) {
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
      if (isYouTubePlayerActive && ytReady && ytPlayerRef.current) {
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
          // Ignore YT play error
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
    }
  };

  const handleRestart = () => {
    if (!clip) return;
    setElapsedSec(0);
    lastTickRef.current = 0;
    lastZoomStepRef.current = 0;
    lastEmphCaptionIdxRef.current = -1;
    lastPopTimeRef.current = -10;
    cancelBrowserSpeech();
    if (videoRef.current && project?.localVideoUrl) {
      videoRef.current.currentTime = clip.startSec;
    }
    if (isYouTubePlayerActive && ytReady && ytPlayerRef.current) {
      try {
        ytPlayerRef.current.seekTo(clip.startSec, true);
        if (isPlaying) ytPlayerRef.current.playVideo();
      } catch {
        // Ignore YT seek error
      }
    }
    if (voiceAudioRef.current && voiceover) {
      voiceAudioRef.current.currentTime = 0;
    }
    if (isPlaying && !isMuted) {
      triggerOpeningSfx(sfxPack, sfxVolume);
      if (!voiceover && browserSpeechEnabled && audioMode === 'ai_voiceover') {
        speakScriptInBrowser(
          clip.transcript,
          clip.language || 'en',
          playbackSpeed,
          clip.voiceVolume
        );
      }
    }
  };

  const handleSeek = (nextSec: number) => {
    if (!clip) return;
    setElapsedSec(nextSec);
    lastZoomStepRef.current = Math.floor(nextSec / 3.6);
    if (videoRef.current && project?.localVideoUrl) {
      videoRef.current.currentTime = clip.startSec + nextSec;
    }
    if (isYouTubePlayerActive && ytReady && ytPlayerRef.current) {
      try {
        ytPlayerRef.current.seekTo(clip.startSec + nextSec, true);
      } catch {
        // Ignore YT seek error
      }
    }
    if (voiceAudioRef.current && voiceover) {
      voiceAudioRef.current.currentTime = Math.min(
        nextSec,
        Math.max(0, voiceover.durationSec - 0.1)
      );
    }
  };

  const handleGenerateVoiceover = async (
    overrides?: Partial<Pick<ViralClip, 'voiceName' | 'voiceStyle' | 'language' | 'transcript'>>
  ): Promise<VoiceoverAsset | null> => {
    if (!clip) return null;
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
        body: JSON.stringify({
          text: scriptText,
          voiceName,
          voiceStyle,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Voiceover generation failed.');
      }

      // Graceful browser speech fallback when SARVAM_API_KEY is not configured yet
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
          data.message ||
            'Browser voice preview enabled and captions synced. Add SARVAM_API_KEY in Secrets to bake studio WAV narration into HD exports.',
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
        `AI Voiceover ready (${asset.provider || 'Sarvam'} · ${asset.voiceName} · ${decoded.durationSec.toFixed(1)}s) and synced to captions.`,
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
      const hasRealFootage = Boolean(project?.localVideoUrl || isYouTubeLiveMode);
      const chosenLayout: LayoutModeOption = project?.localVideoUrl
        ? 'blur_fill'
        : clip.layoutMode || 'smart_crop';

      // Apply full viral studio preset (framing, LUT, auto-zoom, hook banner, SFX pack, captions ON)
      onUpdateClip(
        clip.id,
        {
          layoutMode: chosenLayout,
          colorGrade: 'viral_punch',
          autoZoom: true,
          hookBanner: true,
          captionsEnabled: true,
          playbackSpeed: 1.05,
          captionStyle: clip.captionStyle === 'clean' ? 'hormozi' : clip.captionStyle,
          captionPosition: 'bottom',
          autoDucking: true,
          sfxPack: 'viral_hits',
          sfxVolume: 0.65,
          status: 'ready',
        },
        'studio'
      );

      if (!hasRealFootage || audioMode === 'ai_voiceover') {
        await handleGenerateVoiceover();
      } else {
        const synced = retimingCaptions(draftTranscript || clip.transcript, clipDuration);
        onUpdateClip(
          clip.id,
          {
            transcript: draftTranscript || clip.transcript,
            captions: synced,
            audioMode: 'original_voice',
            status: 'ready',
          },
          'studio'
        );
        onNotify(
          'AI Auto-Edit applied on real video: 9:16 crop, Viral Punch LUT, Auto-Zoom, Hook Banner, SFX & captions.',
          'success'
        );
      }
    } finally {
      setIsAutoEditing(false);
    }
  };

  const handleApplyScriptCaptions = () => {
    if (!clip) return;
    const cleaned = draftTranscript.trim();
    if (!cleaned) return;
    const targetDur =
      voiceover && audioMode === 'ai_voiceover' ? voiceover.durationSec : clipDuration;
    const updatedCaptions = retimingCaptions(cleaned, targetDur);
    onUpdateClip(clip.id, { transcript: cleaned, captions: updatedCaptions }, 'studio');
    onNotify('Animated captions re-synced to your script.', 'success');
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
      onNotify(
        `SEO Score upgraded to ${data.seoScore}/100${data.provider ? ` (${data.provider})` : ''}.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SEO optimization failed.', 'error');
    } finally {
      setIsOptimizingSeo(false);
    }
  };

  const handleExportHd = async () => {
    if (!clip || isExporting) return;
    setIsPlaying(false);
    studioBeatEngine.stop();
    cancelBrowserSpeech();
    if (videoRef.current) videoRef.current.pause();
    if (voiceAudioRef.current) voiceAudioRef.current.pause();
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.pauseVideo();
      } catch {
        // Ignore
      }
    }

    if (isYouTubeLiveMode && !project?.localVideoUrl) {
      onNotify(
        'Browser security blocks recording raw pixels from YouTube iframes. Attach your downloaded MP4/MOV via "Attach MP4/MOV" below the player to bake full 1080p YouTube footage!',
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
        voiceoverBlob: voiceover?.blob,
        resolution: exportRes,
        onProgress: (pct) => setExportPercent(pct),
        signal: controller.signal,
      });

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
        `Exported ${exportRes} HD Short (${clip.aspectRatio}) with captions, SFX & mixed audio.`,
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

  if (!clip) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-[#11141B] border border-[#222733] flex items-center justify-center mx-auto">
          <Scissors className="w-5 h-5 text-[#E11D48]" />
        </div>
        <h2 className="text-lg font-semibold text-white">No clip loaded in the Pro Studio yet</h2>
        <p className="text-sm text-[#94A3B8]">
          Discover a YouTube video, paste a link, or upload an MP4/MOV file first to edit it here with AI voiceover, sound effects, animated captions, and 1080p export.
        </p>
        <button
          type="button"
          onClick={onGoToClipper}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#FAFAFA] hover:bg-[#E4E4E7] text-[#090B0F] transition-colors"
        >
          <span>Open Viral Clipper</span>
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto space-y-6">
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
      {voiceover && (
        <audio ref={voiceAudioRef} src={voiceover.blobUrl} preload="auto" className="hidden" />
      )}

      {/* Top Studio Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 bg-[#11141B] border border-[#222733] rounded-xl px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <select
            value={clip.id}
            onChange={(e) => {
              const found = allClips.find((c) => c.id === e.target.value);
              if (found) onSelectClip(found);
            }}
            className="px-3 py-2 text-xs font-medium bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48] max-w-xs truncate"
          >
            {allClips.map((c) => (
              <option key={c.id} value={c.id}>
                [{c.viralScore}] {c.title.slice(0, 48)}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2 text-xs text-[#94A3B8] font-mono tabular-nums">
            <span>{clip.aspectRatio}</span>
            <span aria-hidden="true">·</span>
            <span>{clipDuration}s</span>
            <span aria-hidden="true">·</span>
            <span>{playbackSpeed}x</span>
            <span aria-hidden="true">·</span>
            <span className={captionsEnabled ? 'text-emerald-400' : 'text-[#64748B]'}>
              CC {captionsEnabled ? 'ON' : 'OFF'}
            </span>
            <span aria-hidden="true">·</span>
            <span className={sfxPack !== 'off' ? 'text-[#E11D48]' : 'text-[#64748B]'}>
              SFX {sfxPack === 'off' ? 'OFF' : 'ON'}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={
                isYouTubePlayerActive
                  ? 'text-emerald-400'
                  : voiceover
                    ? 'text-emerald-400'
                    : browserSpeechEnabled
                      ? 'text-amber-300'
                      : 'text-[#94A3B8]'
              }
            >
              {project?.localVideoUrl
                ? 'Local MP4 HD'
                : isYouTubePlayerActive
                  ? 'Live YouTube Video'
                  : voiceover
                    ? `Voice (${voiceover.voiceName})`
                    : browserSpeechEnabled
                      ? 'Browser Voice'
                      : 'Studio Canvas'}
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
            {isAutoEditing || isGeneratingVoice ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{isAutoEditing ? 'AI Auto-Editing...' : '1-Click AI Auto-Edit'}</span>
          </button>

          <div className="flex items-center p-0.5 bg-[#090B0F] border border-[#222733] rounded-lg">
            {(['1080p', '720p'] as const).map((res) => (
              <button
                key={res}
                type="button"
                onClick={() => setExportRes(res)}
                className={`px-2.5 py-1.5 text-[11px] font-mono rounded-md transition-colors ${
                  exportRes === res ? 'bg-[#1C212C] text-white' : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {res}
              </button>
            ))}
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
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#222733] bg-[#090B0F] hover:border-[#343C4E] text-[#CBD5E1] hover:text-white transition-colors whitespace-nowrap"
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
            <span>{youtubeConnected ? 'Publish / Schedule' : 'Publish Short'}</span>
          </button>
        </div>
      </div>

      {isExporting && (
        <div className="bg-[#11141B] border border-[#E11D48]/35 rounded-xl px-5 py-3.5 flex items-center justify-between gap-4">
          <div className="flex-1 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-white">
              <span>
                Rendering {exportRes} ({clip.aspectRatio}) with LUT, animated captions, SFX, and mixed audio...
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
            className="px-3 py-1.5 text-xs text-[#94A3B8] hover:text-white border border-[#222733] rounded-lg whitespace-nowrap"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Main Split Studio Grid: Mobile 9:16 Stage Left + Pro Inspector Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live 9:16 Video Monitor & Playback Scrubber */}
        <section className="lg:col-span-5 bg-[#11141B] border border-[#222733] rounded-xl p-5 flex flex-col items-center space-y-4">
          <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
            <div className="flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-[#E11D48]" />
              <span>{isYouTubePlayerActive ? 'Real YouTube Cut' : 'Mobile Preview'} ({clip.aspectRatio})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                role="switch"
                aria-checked={captionsEnabled}
                onClick={() =>
                  onUpdateClip(clip.id, { captionsEnabled: !captionsEnabled }, 'studio')
                }
                title="Toggle animated captions on or off"
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap ${
                  captionsEnabled
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                }`}
              >
                <Captions className="w-3 h-3" />
                <span>CC {captionsEnabled ? 'ON' : 'OFF'}</span>
              </button>

              <div className="flex items-center gap-1 p-0.5 bg-[#090B0F] border border-[#222733] rounded-md">
                {(
                  [
                    { id: 'youtube_shorts', label: 'Shorts' },
                    { id: 'instagram_reels', label: 'Reels' },
                    { id: 'none', label: 'Clean' },
                  ] as const
                ).map((z) => (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => setSafeZone(z.id)}
                    className={`px-2 py-1 text-[11px] rounded transition-colors whitespace-nowrap ${
                      safeZone === z.id
                        ? 'bg-[#1C212C] text-white'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {z.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Crisp Aspect-Locked Live Video + Transparent Overlay Canvas Stage */}
          {(() => {
            const activeLayout = clip.layoutMode || 'smart_crop';
            const liveZoom = computeDynamicZoom(clip.zoom, elapsedSec, clip.autoZoom ?? true);
            const liveLutFilter = getColorGradeFilter(clip.colorGrade || 'viral_punch');
            const panOffsetPct = (0.5 - clip.focalX) * 44;

            const viewportStyle: React.CSSProperties =
              activeLayout === 'split_cinema'
                ? {
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    height: '54%',
                    overflow: 'hidden',
                  }
                : activeLayout === 'blur_fill'
                  ? {
                      position: 'absolute',
                      top: '50%',
                      left: '50%',
                      width: '92%',
                      aspectRatio: '16 / 9',
                      transform: 'translate(-50%, -50%)',
                      borderRadius: '12px',
                      overflow: 'hidden',
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      boxShadow: '0 14px 36px rgba(0, 0, 0, 0.75)',
                    }
                  : {
                      position: 'absolute',
                      inset: 0,
                      overflow: 'hidden',
                    };

            const playerTransformStyle: React.CSSProperties =
              activeLayout === 'blur_fill'
                ? {
                    width: '100%',
                    height: '100%',
                    transform: `scale(${(1 + (liveZoom - 1) * 0.45).toFixed(3)})`,
                    transformOrigin: 'center center',
                    filter: liveLutFilter,
                    transition: 'transform 120ms linear',
                  }
                : {
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    height: '100%',
                    aspectRatio: '16 / 9',
                    transform: `translate(calc(-50% + ${panOffsetPct.toFixed(1)}%), -50%) scale(${liveZoom.toFixed(3)})`,
                    transformOrigin: 'center center',
                    filter: liveLutFilter,
                    transition: 'transform 120ms linear',
                  };

            return (
              <div
                className="relative bg-black rounded-xl overflow-hidden border border-[#222733] w-full flex items-center justify-center"
                style={{
                  maxWidth: clip.aspectRatio === '9:16' ? '305px' : '380px',
                  aspectRatio:
                    clip.aspectRatio === '1:1'
                      ? '1 / 1'
                      : clip.aspectRatio === '4:5'
                        ? '4 / 5'
                        : '9 / 16',
                }}
              >
                {/* Blurred ambient backdrop for Blur-Fill Cinema mode over real YouTube video */}
                {isYouTubePlayerActive && activeLayout === 'blur_fill' && validYoutubeId && (
                  <img
                    src={`https://i.ytimg.com/vi/${validYoutubeId}/hqdefault.jpg`}
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 w-full h-full object-cover scale-125 blur-xl brightness-50 pointer-events-none select-none"
                  />
                )}

                {/* Real YouTube IFrame Video Layer (live 9:16 Smart Crop / Blur-Fill / Split Cinema + Pan + Auto-Zoom + Color LUT) */}
                {isYouTubePlayerActive && (
                  <div style={viewportStyle} className="z-0 pointer-events-none bg-black">
                    <div style={playerTransformStyle}>
                      <div ref={ytMountRef} className="w-full h-full pointer-events-none" />
                    </div>
                  </div>
                )}

                {/* Top Transparent Overlay Canvas (Hook Banner, Captions ON/OFF, Split Audio Theater, Progress Bar, Safe Zone HUD) */}
                <canvas
                  ref={canvasRef}
                  onClick={togglePlay}
                  className="relative z-10 w-full h-full object-contain cursor-pointer"
                />

                {isYouTubePlayerActive && !ytReady && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/65 pointer-events-none">
                    <Loader2 className="w-5 h-5 text-[#E11D48] animate-spin" />
                    <span className="text-[11px] font-medium text-white">
                      Loading real YouTube footage...
                    </span>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Playback & Timeline Scrubber */}
          <div className="w-full space-y-2.5 pt-1">
            <input
              type="range"
              min={0}
              max={clipDuration}
              step={0.1}
              value={Math.min(elapsedSec, clipDuration)}
              onChange={(e) => handleSeek(Number(e.target.value))}
              aria-label="Clip playback timeline"
              className="w-full accent-[#E11D48] cursor-pointer"
            />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FAFAFA] hover:bg-[#E4E4E7] text-[#090B0F] text-xs font-semibold transition-colors"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isPlaying ? 'Pause' : 'Play Preview'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleRestart}
                  title="Restart clip"
                  className="p-2 rounded-lg bg-[#090B0F] border border-[#222733] text-[#94A3B8] hover:text-white transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  title={isMuted ? 'Unmute preview' : 'Mute preview'}
                  className="p-2 rounded-lg bg-[#090B0F] border border-[#222733] text-[#94A3B8] hover:text-white transition-colors"
                >
                  {isMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-[#E11D48]" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#94A3B8]">
                {formatTime(elapsedSec)} / {formatTime(clipDuration)}
              </span>
            </div>

            {/* Real YouTube Source Strip + Optional Local MP4 Attach for Pixel-Burned 1080p Export */}
            {(isYouTubeLiveMode || project?.localVideoUrl) && project && (
              <div className="pt-2 border-t border-[#222733] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className={ytEmbedError ? 'text-amber-300' : 'text-[#94A3B8]'}>
                  {ytEmbedError
                    ? ytEmbedError
                    : project.localVideoUrl
                      ? `Local HD Source · Cut ${formatTime(clip.startSec)} – ${formatTime(clip.endSec)}`
                      : `Live YouTube Cut · ${formatTime(clip.startSec)} – ${formatTime(clip.endSec)}`}
                </span>
                {onAttachLocalVideo && (
                  <>
                    <input
                      ref={localFileInputRef}
                      type="file"
                      accept="video/mp4,video/quicktime,video/webm"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file && project) {
                          onAttachLocalVideo(project.id, file);
                        }
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => localFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#222733] bg-[#090B0F] hover:border-[#E11D48]/60 text-[#CBD5E1] hover:text-white transition-colors whitespace-nowrap"
                    >
                      <FileVideo className="w-3 h-3 text-[#E11D48]" />
                      <span>
                        {project.localVideoUrl ? 'Replace MP4/MOV' : 'Attach MP4/MOV'}
                      </span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right: 4-Tab Pro Viral Editing Inspector */}
        <section className="lg:col-span-7 bg-[#11141B] border border-[#222733] rounded-xl overflow-hidden">
          <div className="flex items-center border-b border-[#222733] overflow-x-auto">
            {(
              [
                { id: 'visual', label: 'Visual & Cut', icon: Sliders },
                { id: 'voice', label: 'Voice & Captions', icon: Mic },
                { id: 'music', label: 'Music & SFX', icon: Music },
                { id: 'seo', label: 'Score & SEO', icon: BarChart3 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = inspectorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={`flex items-center gap-2 px-4 py-3.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#E11D48] text-white bg-[#090B0F]/60'
                      : 'border-transparent text-[#94A3B8] hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-6 space-y-6">
            {/* TAB 1: VISUAL, TRANSFORMATIVE FRAMING & CUT TIMING */}
            {inspectorTab === 'visual' && (
              <>
                <div className="space-y-2.5">
                  <label className="block text-xs font-medium text-[#CBD5E1]">
                    Transformative Framing Layout (No-Copyright Visual Style)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {LAYOUT_MODES.map((m) => {
                      const active = (clip.layoutMode || 'smart_crop') === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onUpdateClip(clip.id, { layoutMode: m.id }, 'studio')}
                          className={`p-3 rounded-lg border text-left transition-colors ${
                            active
                              ? 'bg-[#E11D48]/12 border-[#E11D48] text-white'
                              : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                          }`}
                        >
                          <div className="text-xs font-semibold text-white">{m.label}</div>
                          <div className="text-[11px] text-[#94A3B8] mt-0.5">{m.hint}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-[#CBD5E1]">Aspect Ratio</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['9:16', '4:5', '1:1'] as AspectRatioOption[]).map((ratio) => (
                        <button
                          key={ratio}
                          type="button"
                          onClick={() => onUpdateClip(clip.id, { aspectRatio: ratio }, 'studio')}
                          className={`py-2 text-xs font-mono rounded-lg border transition-colors ${
                            clip.aspectRatio === ratio
                              ? 'bg-[#FAFAFA] border-[#FAFAFA] text-[#090B0F] font-semibold'
                              : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                          }`}
                        >
                          {ratio}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-[#CBD5E1]">
                      Viral Pacing Speed
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[1.0, 1.05, 1.12].map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => onUpdateClip(clip.id, { playbackSpeed: spd }, 'studio')}
                          className={`py-2 text-xs font-mono rounded-lg border transition-colors ${
                            Math.abs(playbackSpeed - spd) < 0.01
                              ? 'bg-[#FAFAFA] border-[#FAFAFA] text-[#090B0F] font-semibold'
                              : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                          }`}
                        >
                          {spd.toFixed(2).replace(/0$/, '')}x
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-[#CBD5E1]">Color Grade LUT</label>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {COLOR_GRADES.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => onUpdateClip(clip.id, { colorGrade: g.id }, 'studio')}
                        className={`px-2.5 py-2 text-xs rounded-lg border transition-colors whitespace-nowrap ${
                          (clip.colorGrade || 'viral_punch') === g.id
                            ? 'bg-[#E11D48]/15 border-[#E11D48] text-white font-medium'
                            : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={clip.autoZoom ?? true}
                    onClick={() =>
                      onUpdateClip(clip.id, { autoZoom: !(clip.autoZoom ?? true) }, 'studio')
                    }
                    className={`flex items-center justify-between px-4 py-3 rounded-lg border text-left transition-colors ${
                      clip.autoZoom ?? true
                        ? 'bg-[#E11D48]/10 border-[#E11D48]/50 text-white'
                        : 'bg-[#090B0F] border-[#222733] text-[#94A3B8]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">Dynamic Auto-Zoom Cuts</div>
                      <div className="text-[11px] text-[#94A3B8]">
                        Rhythmic punch-in motion every 3.6s
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-[#E11D48]">
                      {clip.autoZoom ?? true ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={clip.hookBanner ?? true}
                    onClick={() =>
                      onUpdateClip(clip.id, { hookBanner: !(clip.hookBanner ?? true) }, 'studio')
                    }
                    className={`flex items-center justify-between px-4 py-3 rounded-lg border text-left transition-colors ${
                      clip.hookBanner ?? true
                        ? 'bg-[#E11D48]/10 border-[#E11D48]/50 text-white'
                        : 'bg-[#090B0F] border-[#222733] text-[#94A3B8]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">
                        3.5s Opening Hook Banner
                      </div>
                      <div className="text-[11px] text-[#94A3B8]">
                        Top headline card to stop scrolling
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-[#E11D48]">
                      {clip.hookBanner ?? true ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#222733]">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#CBD5E1]">Horizontal Focal Pan</span>
                      <span className="font-mono tabular-nums text-[#94A3B8]">
                        {Math.round(clip.focalX * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={clip.focalX}
                      onChange={(e) =>
                        onUpdateClip(clip.id, { focalX: Number(e.target.value) }, 'studio')
                      }
                      className="w-full accent-[#E11D48]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#CBD5E1]">Base Crop Zoom</span>
                      <span className="font-mono tabular-nums text-[#94A3B8]">
                        {clip.zoom.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={2.2}
                      step={0.05}
                      value={clip.zoom}
                      onChange={(e) =>
                        onUpdateClip(clip.id, { zoom: Number(e.target.value) }, 'studio')
                      }
                      className="w-full accent-[#E11D48]"
                    />
                  </div>
                </div>

                {/* Trim Start / End Seconds */}
                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-[#222733]">
                  <div>
                    <label className="block text-xs text-[#94A3B8] mb-1">Trim Start (sec)</label>
                    <input
                      type="number"
                      min={0}
                      max={Math.max(0, clip.endSec - 4)}
                      value={clip.startSec}
                      onChange={(e) => {
                        const nextStart = Math.max(
                          0,
                          Math.min(Number(e.target.value) || 0, clip.endSec - 4)
                        );
                        onUpdateClip(clip.id, { startSec: nextStart }, 'studio');
                      }}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#94A3B8] mb-1">Trim End (sec)</label>
                    <input
                      type="number"
                      min={clip.startSec + 4}
                      max={Math.max(clip.startSec + 60, project?.durationSec || 3600)}
                      value={clip.endSec}
                      onChange={(e) => {
                        const nextEnd = Math.max(
                          clip.startSec + 4,
                          Number(e.target.value) || clip.startSec + 15
                        );
                        onUpdateClip(clip.id, { endSec: nextEnd }, 'studio');
                      }}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48]"
                    />
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: AI VOICEOVER & ANIMATED VIRAL CAPTIONS */}
            {inspectorTab === 'voice' && (
              <>
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-[#CBD5E1]">
                      Audio Source Mode (Copyright Safety)
                    </label>
                    {voiceover ? (
                      <span className="text-[11px] font-mono text-emerald-400">
                        {voiceover.provider || 'Sarvam WAV'} · {voiceover.durationSec.toFixed(1)}s
                      </span>
                    ) : browserSpeechEnabled ? (
                      <span className="text-[11px] font-mono text-amber-300">
                        Browser Speech Preview Ready
                      </span>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        {
                          id: 'ai_voiceover',
                          label: 'AI Voiceover',
                          desc: '100% original narration',
                        },
                        {
                          id: 'original_voice',
                          label: 'Original Audio',
                          desc: 'Keep real YouTube / video voice',
                        },
                        { id: 'music_only', label: 'Music Only', desc: 'Silent voice + beats' },
                      ] as Array<{ id: AudioModeOption; label: string; desc: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateClip(clip.id, { audioMode: opt.id }, 'studio')}
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          audioMode === opt.id
                            ? 'bg-[#E11D48]/12 border-[#E11D48] text-white'
                            : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        <div className="text-xs font-semibold text-white">{opt.label}</div>
                        <div className="text-[11px] text-[#94A3B8]">{opt.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Sarvam Multilingual TTS Voice Persona & Language Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-[#94A3B8] mb-1.5">Language</label>
                    <select
                      value={clip.language || 'en'}
                      onChange={(e) =>
                        onUpdateClip(
                          clip.id,
                          { language: e.target.value as ScriptLanguageOption },
                          'studio'
                        )
                      }
                      className="w-full px-3 py-2 text-xs bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48]"
                    >
                      <option value="en">English</option>
                      <option value="hinglish">Hinglish (India Viral)</option>
                      <option value="hi">Hindi</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-[#94A3B8] mb-1.5">AI Voice Persona</label>
                    <select
                      value={clip.voiceName || 'Puck'}
                      onChange={(e) =>
                        onUpdateClip(
                          clip.id,
                          { voiceName: e.target.value as VoiceNameOption },
                          'studio'
                        )
                      }
                      className="w-full px-3 py-2 text-xs bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48]"
                    >
                      {VOICE_PERSONAS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} — {v.tone}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-[#94A3B8] mb-1.5">Delivery Style</label>
                    <select
                      value={clip.voiceStyle || VOICE_STYLE_PRESETS[0]}
                      onChange={(e) =>
                        onUpdateClip(clip.id, { voiceStyle: e.target.value }, 'studio')
                      }
                      className="w-full px-3 py-2 text-xs bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48]"
                    >
                      {VOICE_STYLE_PRESETS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-[#090B0F] border border-[#222733]">
                  <div className="text-xs text-[#94A3B8] max-w-md">
                    Synthesize studio Hindi, Hinglish, or English narration via Sarvam AI Bulbul v3 with instant caption sync and automatic browser fallback.
                  </div>
                  <button
                    type="button"
                    disabled={isGeneratingVoice}
                    onClick={() => void handleGenerateVoiceover()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] hover:bg-[#E4E4E7] text-[#090B0F] transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    {isGeneratingVoice ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Mic className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isGeneratingVoice
                        ? 'Generating Voiceover...'
                        : voiceover
                          ? 'Regenerate AI Voiceover'
                          : 'Generate AI Voiceover'}
                    </span>
                  </button>
                </div>

                {/* Caption ON / OFF, Style & Vertical Position */}
                <div className="space-y-3 pt-2 border-t border-[#222733]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <label className="text-xs font-medium text-[#CBD5E1]">
                        Animated Captions
                      </label>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={captionsEnabled}
                        onClick={() =>
                          onUpdateClip(clip.id, { captionsEnabled: !captionsEnabled }, 'studio')
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                          captionsEnabled
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        <Captions className="w-3 h-3" />
                        <span>{captionsEnabled ? 'Captions ON' : 'Captions OFF'}</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-1 p-0.5 bg-[#090B0F] border border-[#222733] rounded-md">
                      {(['top', 'middle', 'bottom'] as CaptionPositionOption[]).map((pos) => (
                        <button
                          key={pos}
                          type="button"
                          disabled={!captionsEnabled}
                          onClick={() => onUpdateClip(clip.id, { captionPosition: pos }, 'studio')}
                          className={`px-2 py-1 text-[11px] capitalize rounded transition-colors disabled:opacity-40 ${
                            (clip.captionPosition || 'bottom') === pos
                              ? 'bg-[#1C212C] text-white'
                              : 'text-[#94A3B8] hover:text-white'
                          }`}
                        >
                          {pos}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div
                    className={`grid grid-cols-2 sm:grid-cols-3 gap-2 transition-opacity ${
                      captionsEnabled ? 'opacity-100' : 'opacity-45'
                    }`}
                  >
                    {(
                      [
                        { id: 'hormozi', name: 'Hormozi Bold', desc: 'Yellow/Cyan word pop' },
                        { id: 'beast_pop', name: 'Beast Pop', desc: 'Bouncy tilt & green active' },
                        { id: 'karaoke', name: 'Karaoke Sweep', desc: 'Progressive bar highlight' },
                        { id: 'boxed', name: 'Boxed Active', desc: 'Highlight block card' },
                        { id: 'neon', name: 'Electric Neon', desc: 'High-contrast glow' },
                        { id: 'clean', name: 'Clean Bar', desc: 'Minimal subtitle card' },
                      ] as Array<{ id: CaptionStyleOption; name: string; desc: string }>
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          onUpdateClip(
                            clip.id,
                            { captionStyle: st.id, captionsEnabled: true },
                            'studio'
                          )
                        }
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          clip.captionStyle === st.id
                            ? 'bg-[#E11D48]/12 border-[#E11D48] text-white'
                            : 'bg-[#090B0F] border-[#222733] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        <div className="text-xs font-semibold text-white">{st.name}</div>
                        <div className="text-[11px] text-[#94A3B8] mt-0.5">{st.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Editable Spoken Script & Re-Sync */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-[#CBD5E1]">
                      Spoken Script & Word-Synced Captions
                    </label>
                    <button
                      type="button"
                      onClick={handleApplyScriptCaptions}
                      className="text-xs font-medium text-[#E11D48] hover:text-[#F43F5E]"
                    >
                      Re-sync Captions
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={draftTranscript}
                    onChange={(e) => setDraftTranscript(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48] resize-none leading-relaxed"
                  />
                </div>
              </>
            )}

            {/* TAB 3: SOUND EFFECTS (SFX), ROYALTY-FREE MUSIC & AUTO-DUCKING */}
            {inspectorTab === 'music' && (
              <>
                {/* Pro Sound Effects Pack & Live Audition Pad */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Zap className="w-3.5 h-3.5 text-[#E11D48]" />
                      <label className="text-xs font-medium text-[#CBD5E1]">
                        Viral Sound Effects Pack (Auto-Synced to Cuts & Captions)
                      </label>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-[#94A3B8]">
                      SFX {Math.round(sfxVolume * 100)}%
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {SFX_PACKS.map((pack) => {
                      const active = sfxPack === pack.id;
                      return (
                        <button
                          key={pack.id}
                          type="button"
                          onClick={() => onUpdateClip(clip.id, { sfxPack: pack.id }, 'studio')}
                          className={`p-3 rounded-lg border text-left transition-colors ${
                            active
                              ? 'bg-[#E11D48]/12 border-[#E11D48] text-white'
                              : 'bg-[#090B0F] border-[#222733] text-[#CBD5E1] hover:border-[#343C4E]'
                          }`}
                        >
                          <div className="text-xs font-semibold text-white">{pack.name}</div>
                          <div className="text-[11px] text-[#94A3B8] mt-0.5">{pack.desc}</div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Live SFX Audition Pad */}
                  <div className="p-3.5 rounded-lg bg-[#090B0F] border border-[#222733] space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                      <span>Live SFX Audition Pad (Baked into 1080p HD Export)</span>
                      <span className="font-mono">Click to test</span>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {SFX_AUDITION_BUTTONS.map((fx) => (
                        <button
                          key={fx.id}
                          type="button"
                          onClick={() => studioBeatEngine.playSfx(fx.id, Math.max(0.35, sfxVolume))}
                          className="px-2 py-2 rounded-lg bg-[#11141B] border border-[#222733] hover:border-[#E11D48] hover:text-white text-center transition-colors"
                        >
                          <div className="text-xs font-semibold text-white">{fx.label}</div>
                          <div className="text-[10px] text-[#64748B] truncate">{fx.hint}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Automatic Voice Ducking */}
                <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[#090B0F] border border-[#222733]">
                  <div>
                    <div className="text-xs font-semibold text-white">Automatic Voice Ducking</div>
                    <div className="text-[11px] text-[#94A3B8]">
                      Automatically lowers background music volume whenever voiceover or dialogue plays.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoDucking}
                    onClick={() => onUpdateClip(clip.id, { autoDucking: !autoDucking }, 'studio')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                      autoDucking
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#11141B] border-[#222733] text-[#94A3B8]'
                    }`}
                  >
                    {autoDucking ? 'Ducking ON' : 'Ducking OFF'}
                  </button>
                </div>

                {/* Copyright-Free Built-In Music Tracks */}
                <div className="space-y-2.5">
                  <label className="block text-xs font-medium text-[#CBD5E1]">
                    100% Copyright-Free Built-In Beat Tracks
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {ROYALTY_FREE_TRACKS.map((track) => {
                      const active = clip.musicTrackId === track.id;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => onUpdateClip(clip.id, { musicTrackId: track.id }, 'studio')}
                          className={`p-3.5 rounded-lg border text-left transition-colors ${
                            active
                              ? 'bg-[#E11D48]/12 border-[#E11D48] text-white'
                              : 'bg-[#090B0F] border-[#222733] text-[#CBD5E1] hover:border-[#343C4E]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-white">{track.name}</span>
                            <span className="text-[11px] font-mono tabular-nums text-[#94A3B8]">
                              {track.bpm} BPM
                            </span>
                          </div>
                          <div className="text-[11px] text-[#94A3B8] mt-1">
                            {track.genre} · {track.mood}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3-Channel Mixer: Music, SFX, Voice */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#222733]">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#CBD5E1]">Music Bed</span>
                      <span className="font-mono tabular-nums text-[#94A3B8]">
                        {Math.round(clip.musicVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={clip.musicVolume}
                      onChange={(e) =>
                        onUpdateClip(clip.id, { musicVolume: Number(e.target.value) }, 'studio')
                      }
                      className="w-full accent-[#E11D48]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#CBD5E1]">SFX Hits</span>
                      <span className="font-mono tabular-nums text-[#94A3B8]">
                        {Math.round(sfxVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={sfxVolume}
                      onChange={(e) =>
                        onUpdateClip(clip.id, { sfxVolume: Number(e.target.value) }, 'studio')
                      }
                      className="w-full accent-[#E11D48]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#CBD5E1]">Voiceover</span>
                      <span className="font-mono tabular-nums text-[#94A3B8]">
                        {Math.round(clip.voiceVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={clip.voiceVolume}
                      onChange={(e) =>
                        onUpdateClip(clip.id, { voiceVolume: Number(e.target.value) }, 'studio')
                      }
                      className="w-full accent-[#E11D48]"
                    />
                  </div>
                </div>
              </>
            )}

            {/* TAB 4: VIRAL SCORE & SEO OPTIMIZER */}
            {inspectorTab === 'seo' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#222733]">
                  <div className="flex items-center gap-6">
                    <div>
                      <div className="text-xs text-[#94A3B8]">Viral Score</div>
                      <div className="text-3xl font-bold font-mono tabular-nums text-emerald-400">
                        {clip.viralScore}
                        <span className="text-xs text-[#64748B] font-normal">/100</span>
                      </div>
                    </div>
                    <div className="h-9 w-px bg-[#222733]" />
                    <div>
                      <div className="text-xs text-[#94A3B8]">SEO Score</div>
                      <div className="text-3xl font-bold font-mono tabular-nums text-white">
                        {clip.seoScore}
                        <span className="text-xs text-[#64748B] font-normal">/100</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopySeoPack}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#222733] bg-[#090B0F] text-[#CBD5E1] hover:text-white transition-colors"
                    >
                      {copiedSeo ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedSeo ? 'Copied' : 'Copy SEO'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isOptimizingSeo}
                      onClick={handleOptimizeSeo}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] hover:bg-[#E4E4E7] text-[#090B0F] transition-colors disabled:opacity-50"
                    >
                      {isOptimizingSeo ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>{isOptimizingSeo ? 'Optimizing...' : 'AI Optimize SEO'}</span>
                    </button>
                  </div>
                </div>

                {/* Compact Viral Sub-Scores */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Hook Power', value: clip.hookScore },
                    { label: 'Pacing', value: clip.pacingScore },
                    { label: 'Trend Velocity', value: clip.topicVelocity },
                    { label: 'Shareability', value: clip.shareability },
                  ].map((m) => (
                    <div
                      key={m.label}
                      className="p-3 rounded-lg bg-[#090B0F] border border-[#222733] space-y-1.5"
                    >
                      <div className="text-[11px] text-[#94A3B8]">{m.label}</div>
                      <div className="text-base font-bold font-mono tabular-nums text-white">
                        {m.value}
                      </div>
                      <div className="h-1 w-full bg-[#222733] rounded-full overflow-hidden">
                        <div className="h-full bg-[#E11D48]" style={{ width: `${m.value}%` }} />
                      </div>
                    </div>
                  ))}
                </div>

                {seoVariants.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#CBD5E1]">High-CTR Title Variants</div>
                    <div className="space-y-1.5">
                      {seoVariants.map((variant, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => onUpdateClip(clip.id, { seoTitle: variant }, 'seo')}
                          className={`w-full text-left px-3 py-2 text-xs rounded-lg border transition-colors ${
                            clip.seoTitle === variant
                              ? 'bg-[#E11D48]/12 border-[#E11D48] text-white'
                              : 'bg-[#090B0F] border-[#222733] text-[#CBD5E1] hover:border-[#343C4E]'
                          }`}
                        >
                          {variant}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                      SEO Title
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={clip.seoTitle}
                      onChange={(e) => onUpdateClip(clip.id, { seoTitle: e.target.value }, 'seo')}
                      className="w-full px-3 py-2 text-sm bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#CBD5E1] mb-1">
                      SEO Description
                    </label>
                    <textarea
                      rows={3}
                      value={clip.seoDescription}
                      onChange={(e) =>
                        onUpdateClip(clip.id, { seoDescription: e.target.value }, 'seo')
                      }
                      className="w-full px-3 py-2 text-xs bg-[#090B0F] border border-[#222733] rounded-lg text-white focus:outline-none focus:border-[#E11D48] resize-none leading-relaxed"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-[#CBD5E1]">Hashtags</label>
                    <div className="flex flex-wrap gap-1.5">
                      {clip.hashtags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            onUpdateClip(
                              clip.id,
                              { hashtags: clip.hashtags.filter((t) => t !== tag) },
                              'seo'
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono text-[#CBD5E1] bg-[#090B0F] border border-[#222733] rounded-md hover:border-[#E11D48]/60 hover:text-white"
                          title="Click to remove hashtag"
                        >
                          <span>{tag}</span>
                          <X className="w-3 h-3 text-[#64748B]" />
                        </button>
                      ))}
                    </div>
                    <form onSubmit={handleAddHashtag} className="flex gap-2">
                      <input
                        type="text"
                        value={newTagInput}
                        onChange={(e) => setNewTagInput(e.target.value)}
                        placeholder="Add hashtag (e.g. youtubeShorts)"
                        className="flex-1 px-3 py-1.5 text-xs bg-[#090B0F] border border-[#222733] rounded-lg text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#E11D48]"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#222733] bg-[#090B0F] text-[#CBD5E1] hover:text-white"
                      >
                        Add
                      </button>
                    </form>
                  </div>
                </div>

                {clip.retentionTips.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[#222733]">
                    <div className="text-xs font-medium text-[#CBD5E1]">Retention Coaching</div>
                    <ul className="space-y-1.5">
                      {clip.retentionTips.map((tip, i) => (
                        <li key={i} className="text-xs text-[#94A3B8] flex items-start gap-2">
                          <span className="font-mono text-[#E11D48] shrink-0">0{i + 1}.</span>
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
