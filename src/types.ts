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
export type WorkspaceView = 'discover' | 'clipper' | 'studio' | 'trends' | 'autopublish' | 'library';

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
  voiceVolume: number;
  sfxPack?: SfxPackOption;
  sfxVolume?: number;
  focalX: number;
  zoom: number;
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
