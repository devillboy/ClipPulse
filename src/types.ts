export type AspectRatioOption = '9:16' | '1:1' | '4:5';
export type CaptionStyleOption = 'hormozi' | 'beast_pop' | 'karaoke' | 'neon' | 'clean' | 'boxed';
export type CaptionPositionOption = 'top' | 'middle' | 'bottom';
export type LayoutModeOption = 'smart_crop' | 'blur_fill' | 'split_cinema';
export type ColorGradeOption =
  | 'none'
  | 'viral_punch'
  | 'cinematic_teal'
  | 'warm_creator'
  | 'noir_contrast';
export type AudioModeOption = 'ai_voiceover' | 'original_voice' | 'music_only';
export type VoiceNameOption = 'Puck' | 'Kore' | 'Fenrir' | 'Charon' | 'Zephyr';
export type ScriptLanguageOption = 'en' | 'hi' | 'hinglish';
export type SfxPackOption = 'viral_hits' | 'cinematic_whoosh' | 'creator_pops' | 'off';
export type ClipStatus = 'draft' | 'ready' | 'scheduled' | 'published';
export type PublishPlatform = 'youtube_shorts' | 'instagram_reels';
export type PrivacyStatus = 'public' | 'unlisted' | 'private';
export type SafeZoneOverlay = 'none' | 'youtube_shorts' | 'instagram_reels';
export type WorkspaceView =
  | 'discover'
  | 'clipper'
  | 'studio'
  | 'trends'
  | 'autopublish'
  | 'library'
  | 'pricing';

export type PlanTier = 'free' | 'pro' | 'agency';
export type BillingCycle = 'monthly' | 'yearly';

export interface UserSubscriptionProfile {
  ownerId: string;
  plan: PlanTier;
  billingCycle: BillingCycle;
  periodKey: string;
  extractionsUsed: number;
  voiceoversUsed: number;
  exportsUsed: number;
  updatedAtIso: string;
}

export interface AiHealthStatus {
  checked: boolean;
  ok: boolean;
  activeEngine?: string;
  providers?: {
    openrouter: boolean;
    sarvam: boolean;
    builtInFallback: boolean;
  };
  note?: string;
}

export interface YouTubeSearchVideo {
  videoId: string;
  url: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  publishedText: string;
  viewCountText: string;
  durationText: string;
  durationSec: number;
  descriptionSnippet?: string;
  source: 'youtube_api' | 'youtube_public';
}

export interface VoiceoverAsset {
  blob: Blob;
  blobUrl: string;
  durationSec: number;
  voiceName: VoiceNameOption;
  provider?: string;
}

export interface WordCaption {
  word: string;
  start: number;
  end: number;
  emphasis?: boolean;
}

export interface ProjectItem {
  id: string;
  ownerId: string;
  sourceType: 'youtube' | 'upload' | 'trend';
  youtubeUrl?: string;
  youtubeVideoId?: string;
  title: string;
  channelName?: string;
  thumbnailUrl?: string;
  durationSec: number;
  summary?: string;
  clipCount: number;
  createdAtIso: string;
  updatedAtIso: string;
  /** Client-only object URL when user drops a local MP4/MOV for frame-accurate rendering */
  localVideoUrl?: string;
}

export type FacecamSourceMode = 'off' | 'crop_same_video' | 'upload_or_record';
export type FacecamLayoutOption = 'split_bottom' | 'split_top' | 'pip_circle' | 'pip_card';

export interface FacecamConfig {
  enabled: boolean;
  sourceMode: FacecamSourceMode;
  layout: FacecamLayoutOption;
  pipX: number; // 0..1 center X
  pipY: number; // 0..1 center Y
  pipScale: number; // 0.18..0.52 relative to canvas width
  cropX: number; // 0..1 horizontal focal crop when cropping same video
  cropY: number; // 0..1 vertical focal crop when cropping same video
  cropZoom: number; // 1..3.2 zoom on creator face region
  mirror: boolean;
  borderHex: string;
  volume: number; // 0..1
  startOffsetSec: number; // offset on timeline
}

export type TimelineSfxType = 'boom' | 'whoosh' | 'pop' | 'riser' | 'ding' | 'shutter' | 'glitch';

export interface TimelineSfxEvent {
  id: string;
  timeSec: number;
  sfx: TimelineSfxType;
  volume: number;
}

export interface TimelineZoomKeyframe {
  id: string;
  timeSec: number;
  durationSec: number;
  targetZoom: number;
  shake?: boolean;
}

export interface TimelineTextOverlay {
  id: string;
  text: string;
  startSec: number;
  endSec: number;
  yPercent: number; // 0.12..0.85
  style: 'hook_pill' | 'bold_impact' | 'neon_label';
}

export interface ColorAdjustments {
  brightness: number; // 0.6..1.5
  contrast: number; // 0.6..1.6
  saturation: number; // 0..2.0
}

export interface ViralClip {
  id: string;
  projectId: string;
  ownerId: string;
  title: string;
  hook: string;
  transcript: string;
  startSec: number;
  endSec: number;
  viralScore: number;
  hookScore: number;
  pacingScore: number;
  topicVelocity: number;
  shareability: number;
  retentionTips: string[];
  captions: WordCaption[];
  aspectRatio: AspectRatioOption;
  captionsEnabled?: boolean;
  captionStyle: CaptionStyleOption;
  captionPosition?: CaptionPositionOption;
  layoutMode?: LayoutModeOption;
  colorGrade?: ColorGradeOption;
  colorAdjust?: ColorAdjustments;
  autoZoom?: boolean;
  hookBanner?: boolean;
  playbackSpeed?: number;
  audioMode?: AudioModeOption;
  voiceName?: VoiceNameOption;
  voiceStyle?: string;
  language?: ScriptLanguageOption;
  autoDucking?: boolean;
  musicTrackId: string;
  musicVolume: number;
  musicOffsetSec?: number;
  voiceVolume: number;
  sfxPack?: SfxPackOption;
  sfxVolume?: number;
  focalX: number;
  focalY?: number;
  zoom: number;
  facecam?: FacecamConfig;
  sfxEvents?: TimelineSfxEvent[];
  zoomKeyframes?: TimelineZoomKeyframe[];
  textOverlays?: TimelineTextOverlay[];
  seoTitle: string;
  seoDescription: string;
  hashtags: string[];
  keywords: string[];
  seoScore: number;
  status: ClipStatus;
  publishedUrl?: string;
  backdropUrl?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface PublishJob {
  id: string;
  ownerId: string;
  clipId: string;
  clipTitle: string;
  platform: PublishPlatform;
  privacy: PrivacyStatus;
  scheduledFor?: string;
  status: 'queued' | 'publishing' | 'scheduled' | 'published' | 'failed';
  youtubeVideoId?: string;
  youtubeUrl?: string;
  errorMessage?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface AutomationRule {
  ownerId: string;
  enabled: boolean;
  minViralScore: number;
  cadence: 'daily' | 'twice_daily' | 'three_per_week' | 'manual';
  defaultPrivacy: PrivacyStatus;
  autoSeoEnabled: boolean;
  preferredCaptionStyle: CaptionStyleOption;
  preferredMusicTrack: string;
  updatedAtIso: string;
}

export interface YouTubeChannelInfo {
  id: string;
  title: string;
  customUrl?: string;
  thumbnailUrl?: string;
  subscriberCount: string;
  viewCount: string;
  videoCount: string;
}

export interface TrendingTopicItem {
  id: string;
  topic: string;
  angle: string;
  viralVelocity: number;
  competition: 'Low' | 'Medium' | 'High';
  hookExample: string;
  hashtags: string[];
  whyNow: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface MusicTrackDefinition {
  id: string;
  name: string;
  genre: string;
  bpm: number;
  mood: string;
  accentHex: string;
}

export interface SeoOptimizationResult {
  titleVariants: string[];
  seoTitle: string;
  seoDescription: string;
  hashtags: string[];
  keywords: string[];
  seoScore: number;
  breakdown: {
    titleCtr: number;
    tagVolume: number;
    hookAlignment: number;
  };
  provider?: string;
}
