import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  ProjectItem,
  ViralClip,
  PublishJob,
  AutomationRule,
  UserSubscriptionProfile,
  FacecamConfig,
  TimelineSfxEvent,
  TimelineZoomKeyframe,
  TimelineTextOverlay,
  ColorAdjustments,
} from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connectivity verification
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function subscribeAuth(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle() {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function logoutGoogle() {
  await signOut(auth);
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function toIso(ts: unknown): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toISOString();
  }
  if (typeof ts === 'string') return ts;
  return new Date().toISOString();
}

export function subscribeUserWorkspace(
  userId: string,
  callbacks: {
    onProjects: (projects: ProjectItem[]) => void;
    onClips: (clips: ViralClip[]) => void;
    onJobs: (jobs: PublishJob[]) => void;
    onAutomation: (rule: AutomationRule | null) => void;
    onBilling?: (profile: UserSubscriptionProfile | null) => void;
  }
) {
  const projectsPath = `users/${userId}/projects`;
  const clipsPath = `users/${userId}/clips`;
  const jobsPath = `users/${userId}/publishQueue`;
  const settingsPath = `users/${userId}/settings/autopilot`;
  const billingPath = `users/${userId}/billing/profile`;

  const unsubProjects = onSnapshot(
    query(collection(db, projectsPath), where('ownerId', '==', userId)),
    (snap) => {
      const items: ProjectItem[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            ownerId: String(data.ownerId),
            sourceType: data.sourceType || 'youtube',
            youtubeUrl: data.youtubeUrl,
            youtubeVideoId: data.youtubeVideoId,
            title: String(data.title || 'Untitled Project'),
            channelName: data.channelName,
            thumbnailUrl: data.thumbnailUrl,
            durationSec: Number(data.durationSec) || 0,
            summary: data.summary,
            clipCount: Number(data.clipCount) || 0,
            createdAtIso: toIso(data.createdAt),
            updatedAtIso: toIso(data.updatedAt),
          };
        })
        .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
      callbacks.onProjects(items);
    },
    (err) => {
      console.error('Projects listener error:', err);
      handleFirestoreError(err, OperationType.LIST, projectsPath);
    }
  );

  const unsubClips = onSnapshot(
    query(collection(db, clipsPath), where('ownerId', '==', userId)),
    (snap) => {
      const items: ViralClip[] = snap.docs
        .map((d) => {
          const data = d.data();
          const metrics = (data.metrics && typeof data.metrics === 'object' ? data.metrics : data) as Record<string, unknown>;
          const studio = (data.studio && typeof data.studio === 'object' ? data.studio : data) as Record<string, unknown>;
          const seo = (data.seo && typeof data.seo === 'object' ? data.seo : data) as Record<string, unknown>;
          return {
            id: String(data.id || d.id),
            projectId: String(data.projectId),
            ownerId: String(data.ownerId),
            title: String(data.title || 'Untitled Clip'),
            hook: String(data.hook || ''),
            transcript: String(data.transcript || ''),
            startSec: Number(data.startSec) || 0,
            endSec: Number(data.endSec) || 20,
            viralScore: Number(data.viralScore) || 80,
            hookScore: Number(metrics.hookScore) || 80,
            pacingScore: Number(metrics.pacingScore) || 80,
            topicVelocity: Number(metrics.topicVelocity) || 80,
            shareability: Number(metrics.shareability) || 80,
            retentionTips: Array.isArray(metrics.retentionTips) ? (metrics.retentionTips as string[]) : [],
            captions: Array.isArray(data.captions) ? data.captions : [],
            aspectRatio: (studio.aspectRatio as ViralClip['aspectRatio']) || '9:16',
            captionsEnabled: typeof studio.captionsEnabled === 'boolean' ? studio.captionsEnabled : true,
            captionStyle: (studio.captionStyle as ViralClip['captionStyle']) || 'hormozi',
            captionPosition: (studio.captionPosition as ViralClip['captionPosition']) || 'bottom',
            layoutMode: (studio.layoutMode as ViralClip['layoutMode']) || 'smart_crop',
            colorGrade: (studio.colorGrade as ViralClip['colorGrade']) || 'viral_punch',
            colorAdjust:
              studio.colorAdjust && typeof studio.colorAdjust === 'object'
                ? (studio.colorAdjust as ColorAdjustments)
                : undefined,
            autoZoom: typeof studio.autoZoom === 'boolean' ? studio.autoZoom : true,
            hookBanner: typeof studio.hookBanner === 'boolean' ? studio.hookBanner : true,
            playbackSpeed: typeof studio.playbackSpeed === 'number' ? studio.playbackSpeed : 1.05,
            audioMode: (studio.audioMode as ViralClip['audioMode']) || 'ai_voiceover',
            voiceName: (studio.voiceName as ViralClip['voiceName']) || 'Puck',
            voiceStyle: typeof studio.voiceStyle === 'string' ? studio.voiceStyle : 'High-energy viral Shorts narrator',
            language: (studio.language as ViralClip['language']) || 'en',
            autoDucking: typeof studio.autoDucking === 'boolean' ? studio.autoDucking : true,
            musicTrackId: String(studio.musicTrackId || 'tech_pulse'),
            musicVolume: typeof studio.musicVolume === 'number' ? studio.musicVolume : 0.4,
            musicOffsetSec: typeof studio.musicOffsetSec === 'number' ? studio.musicOffsetSec : 0,
            voiceVolume: typeof studio.voiceVolume === 'number' ? studio.voiceVolume : 0.95,
            sfxPack: (studio.sfxPack as ViralClip['sfxPack']) || 'viral_hits',
            sfxVolume: typeof studio.sfxVolume === 'number' ? studio.sfxVolume : 0.72,
            focalX: typeof studio.focalX === 'number' ? studio.focalX : 0.5,
            focalY: typeof studio.focalY === 'number' ? studio.focalY : 0.5,
            zoom: typeof studio.zoom === 'number' ? studio.zoom : 1.05,
            facecam:
              studio.facecam && typeof studio.facecam === 'object'
                ? (studio.facecam as FacecamConfig)
                : undefined,
            sfxEvents: Array.isArray(studio.sfxEvents)
              ? (studio.sfxEvents as TimelineSfxEvent[])
              : [],
            zoomKeyframes: Array.isArray(studio.zoomKeyframes)
              ? (studio.zoomKeyframes as TimelineZoomKeyframe[])
              : [],
            textOverlays: Array.isArray(studio.textOverlays)
              ? (studio.textOverlays as TimelineTextOverlay[])
              : [],
            seoTitle: String(seo.seoTitle || data.title || ''),
            seoDescription: String(seo.seoDescription || ''),
            hashtags: Array.isArray(seo.hashtags) ? (seo.hashtags as string[]) : [],
            keywords: Array.isArray(seo.keywords) ? (seo.keywords as string[]) : [],
            seoScore: Number(seo.seoScore) || 85,
            status: data.status || 'ready',
            publishedUrl: data.publishedUrl,
            createdAtIso: toIso(data.createdAt),
            updatedAtIso: toIso(data.updatedAt),
          };
        })
        .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
      callbacks.onClips(items);
    },
    (err) => {
      console.error('Clips listener error:', err);
      handleFirestoreError(err, OperationType.LIST, clipsPath);
    }
  );

  const unsubJobs = onSnapshot(
    query(collection(db, jobsPath), where('ownerId', '==', userId)),
    (snap) => {
      const items: PublishJob[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            ownerId: String(data.ownerId),
            clipId: String(data.clipId),
            clipTitle: String(data.clipTitle || 'Scheduled Short'),
            platform: data.platform || 'youtube_shorts',
            privacy: data.privacy || 'public',
            scheduledFor: data.scheduledFor,
            status: data.status || 'queued',
            youtubeVideoId: data.youtubeVideoId,
            youtubeUrl: data.youtubeUrl,
            errorMessage: data.errorMessage,
            createdAtIso: toIso(data.createdAt),
            updatedAtIso: toIso(data.updatedAt),
          };
        })
        .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
      callbacks.onJobs(items);
    },
    (err) => {
      console.error('Publish queue listener error:', err);
      handleFirestoreError(err, OperationType.LIST, jobsPath);
    }
  );

  const unsubSettings = onSnapshot(
    doc(db, settingsPath),
    (snap) => {
      if (!snap.exists()) {
        callbacks.onAutomation(null);
        return;
      }
      const data = snap.data();
      callbacks.onAutomation({
        ownerId: String(data.ownerId),
        enabled: Boolean(data.enabled),
        minViralScore: Number(data.minViralScore) || 82,
        cadence: data.cadence || 'daily',
        defaultPrivacy: data.defaultPrivacy || 'public',
        autoSeoEnabled: Boolean(data.autoSeoEnabled),
        preferredCaptionStyle: data.preferredCaptionStyle || 'hormozi',
        preferredMusicTrack: String(data.preferredMusicTrack || 'tech_pulse'),
        updatedAtIso: toIso(data.updatedAt),
      });
    },
    (err) => {
      console.error('Settings listener error:', err);
      handleFirestoreError(err, OperationType.GET, settingsPath);
    }
  );

  const unsubBilling = callbacks.onBilling
    ? onSnapshot(
        doc(db, billingPath),
        (snap) => {
          if (!snap.exists()) {
            callbacks.onBilling?.(null);
            return;
          }
          const data = snap.data();
          const plan = data.plan === 'pro' || data.plan === 'agency' ? data.plan : 'free';
          const billingCycle = data.billingCycle === 'yearly' ? 'yearly' : 'monthly';
          callbacks.onBilling?.({
            ownerId: String(data.ownerId || userId),
            plan,
            billingCycle,
            periodKey: String(data.periodKey || ''),
            extractionsUsed: Math.max(0, Number(data.extractionsUsed) || 0),
            voiceoversUsed: Math.max(0, Number(data.voiceoversUsed) || 0),
            exportsUsed: Math.max(0, Number(data.exportsUsed) || 0),
            updatedAtIso: toIso(data.updatedAt),
          });
        },
        (err) => {
          console.error('Billing listener error:', err);
          handleFirestoreError(err, OperationType.GET, billingPath);
        }
      )
    : () => {};

  return () => {
    unsubProjects();
    unsubClips();
    unsubJobs();
    unsubSettings();
    unsubBilling();
  };
}

const VALID_SOURCE_TYPES = new Set(['youtube', 'upload', 'trend']);
const VALID_ASPECT_RATIOS = new Set(['9:16', '1:1', '4:5']);
const VALID_CAPTION_STYLES = new Set(['hormozi', 'beast_pop', 'karaoke', 'neon', 'clean', 'boxed']);
const VALID_CAPTION_POSITIONS = new Set(['top', 'middle', 'bottom']);
const VALID_LAYOUT_MODES = new Set(['smart_crop', 'blur_fill', 'split_cinema']);
const VALID_COLOR_GRADES = new Set(['none', 'viral_punch', 'cinematic_teal', 'warm_creator', 'noir_contrast']);
const VALID_AUDIO_MODES = new Set(['ai_voiceover', 'original_voice', 'music_only']);
const VALID_VOICE_NAMES = new Set(['Puck', 'Kore', 'Fenrir', 'Charon', 'Zephyr']);
const VALID_LANGUAGES = new Set(['en', 'hi', 'hinglish']);
const VALID_SFX_PACKS = new Set(['viral_hits', 'cinematic_whoosh', 'creator_pops', 'off']);
const VALID_CLIP_STATUSES = new Set(['draft', 'ready', 'scheduled', 'published']);

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeCaptions(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object')
    .slice(0, 380)
    .map((item) => {
      const rec = item as Record<string, unknown>;
      return {
        word: String(rec.word || '').slice(0, 80),
        start: clampNum(rec.start, 0, 86400, 0),
        end: clampNum(rec.end, 0, 86400, 0.5),
        emphasis: Boolean(rec.emphasis),
      };
    });
}

function buildClipMetricsMap(clip: Partial<ViralClip>) {
  const safeTips = Array.isArray(clip.retentionTips)
    ? clip.retentionTips
        .map((t) => String(t || '').trim().slice(0, 220))
        .filter(Boolean)
        .slice(0, 10)
    : [];
  return {
    hookScore: Math.round(clampNum(clip.hookScore, 0, 100, 85)),
    pacingScore: Math.round(clampNum(clip.pacingScore, 0, 100, 85)),
    topicVelocity: Math.round(clampNum(clip.topicVelocity, 0, 100, 85)),
    shareability: Math.round(clampNum(clip.shareability, 0, 100, 85)),
    retentionTips: safeTips,
  };
}

const VALID_SFX_TYPES = new Set(['boom', 'whoosh', 'pop', 'riser', 'ding', 'shutter', 'glitch']);
const VALID_FACECAM_SOURCES = new Set(['off', 'crop_same_video', 'upload_or_record']);
const VALID_FACECAM_LAYOUTS = new Set(['split_bottom', 'split_top', 'pip_circle', 'pip_card']);
const VALID_TEXT_STYLES = new Set(['hook_pill', 'bold_impact', 'neon_label']);

function buildClipStudioMap(clip: Partial<ViralClip>) {
  const studioMap: Record<string, unknown> = {
    aspectRatio: clip.aspectRatio && VALID_ASPECT_RATIOS.has(clip.aspectRatio) ? clip.aspectRatio : '9:16',
    captionsEnabled: clip.captionsEnabled === undefined ? true : Boolean(clip.captionsEnabled),
    captionStyle: clip.captionStyle && VALID_CAPTION_STYLES.has(clip.captionStyle) ? clip.captionStyle : 'hormozi',
    captionPosition:
      clip.captionPosition && VALID_CAPTION_POSITIONS.has(clip.captionPosition)
        ? clip.captionPosition
        : 'bottom',
    layoutMode:
      clip.layoutMode && VALID_LAYOUT_MODES.has(clip.layoutMode) ? clip.layoutMode : 'smart_crop',
    colorGrade:
      clip.colorGrade && VALID_COLOR_GRADES.has(clip.colorGrade) ? clip.colorGrade : 'viral_punch',
    autoZoom: clip.autoZoom === undefined ? true : Boolean(clip.autoZoom),
    hookBanner: clip.hookBanner === undefined ? true : Boolean(clip.hookBanner),
    playbackSpeed: clampNum(clip.playbackSpeed, 0.75, 1.5, 1.05),
    audioMode:
      clip.audioMode && VALID_AUDIO_MODES.has(clip.audioMode) ? clip.audioMode : 'ai_voiceover',
    voiceName: clip.voiceName && VALID_VOICE_NAMES.has(clip.voiceName) ? clip.voiceName : 'Puck',
    voiceStyle: String(clip.voiceStyle || 'High-energy viral Shorts narrator').slice(0, 160),
    language: clip.language && VALID_LANGUAGES.has(clip.language) ? clip.language : 'en',
    autoDucking: clip.autoDucking === undefined ? true : Boolean(clip.autoDucking),
    musicTrackId: String(clip.musicTrackId || 'tech_pulse').slice(0, 64),
    musicVolume: clampNum(clip.musicVolume, 0, 1, 0.4),
    musicOffsetSec: clampNum(clip.musicOffsetSec, 0, 3600, 0),
    voiceVolume: clampNum(clip.voiceVolume, 0, 1, 0.95),
    sfxPack: clip.sfxPack && VALID_SFX_PACKS.has(clip.sfxPack) ? clip.sfxPack : 'viral_hits',
    sfxVolume: clampNum(clip.sfxVolume, 0, 1, 0.72),
    focalX: clampNum(clip.focalX, 0, 1, 0.5),
    focalY: clampNum(clip.focalY, 0, 1, 0.5),
    zoom: clampNum(clip.zoom, 1, 2.5, 1.05),
  };

  if (clip.colorAdjust && typeof clip.colorAdjust === 'object') {
    studioMap.colorAdjust = {
      brightness: clampNum(clip.colorAdjust.brightness, 0.5, 1.6, 1),
      contrast: clampNum(clip.colorAdjust.contrast, 0.5, 1.7, 1),
      saturation: clampNum(clip.colorAdjust.saturation, 0, 2.2, 1),
    };
  }

  if (clip.facecam && typeof clip.facecam === 'object') {
    studioMap.facecam = {
      enabled: Boolean(clip.facecam.enabled),
      sourceMode: VALID_FACECAM_SOURCES.has(clip.facecam.sourceMode)
        ? clip.facecam.sourceMode
        : 'crop_same_video',
      layout: VALID_FACECAM_LAYOUTS.has(clip.facecam.layout)
        ? clip.facecam.layout
        : 'split_bottom',
      pipX: clampNum(clip.facecam.pipX, 0.05, 0.95, 0.78),
      pipY: clampNum(clip.facecam.pipY, 0.05, 0.95, 0.24),
      pipScale: clampNum(clip.facecam.pipScale, 0.16, 0.6, 0.34),
      cropX: clampNum(clip.facecam.cropX, 0, 1, 0.82),
      cropY: clampNum(clip.facecam.cropY, 0, 1, 0.78),
      cropZoom: clampNum(clip.facecam.cropZoom, 1, 3.5, 2.1),
      mirror: Boolean(clip.facecam.mirror),
      borderHex: String(clip.facecam.borderHex || '#E11D48').slice(0, 16),
      volume: clampNum(clip.facecam.volume, 0, 1, 0.85),
      startOffsetSec: clampNum(clip.facecam.startOffsetSec, 0, 3600, 0),
    };
  }

  if (Array.isArray(clip.sfxEvents)) {
    studioMap.sfxEvents = clip.sfxEvents.slice(0, 32).map((ev) => ({
      id: sanitizeId(String(ev.id || 'sfx')),
      timeSec: clampNum(ev.timeSec, 0, 3600, 0),
      sfx: VALID_SFX_TYPES.has(ev.sfx) ? ev.sfx : 'boom',
      volume: clampNum(ev.volume, 0, 1, 0.75),
    }));
  }

  if (Array.isArray(clip.zoomKeyframes)) {
    studioMap.zoomKeyframes = clip.zoomKeyframes.slice(0, 24).map((kf) => ({
      id: sanitizeId(String(kf.id || 'zm')),
      timeSec: clampNum(kf.timeSec, 0, 3600, 0),
      durationSec: clampNum(kf.durationSec, 0.2, 15, 1.2),
      targetZoom: clampNum(kf.targetZoom, 1, 2.5, 1.25),
      shake: Boolean(kf.shake),
    }));
  }

  if (Array.isArray(clip.textOverlays)) {
    studioMap.textOverlays = clip.textOverlays.slice(0, 16).map((ov) => ({
      id: sanitizeId(String(ov.id || 'txt')),
      text: String(ov.text || '').slice(0, 80),
      startSec: clampNum(ov.startSec, 0, 3600, 0),
      endSec: clampNum(ov.endSec, 0.2, 3600, 2.5),
      yPercent: clampNum(ov.yPercent, 0.1, 0.9, 0.3),
      style: VALID_TEXT_STYLES.has(ov.style) ? ov.style : 'hook_pill',
    }));
  }

  return studioMap;
}

function buildClipSeoMap(seo: Partial<Pick<ViralClip, 'seoTitle' | 'seoDescription' | 'hashtags' | 'keywords' | 'seoScore'>>, fallbackTitle = 'Viral Short') {
  const safeHashtags = Array.isArray(seo.hashtags)
    ? seo.hashtags
        .map((h) => String(h || '').trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 20)
    : [];
  const safeKeywords = Array.isArray(seo.keywords)
    ? seo.keywords
        .map((k) => String(k || '').trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 25)
    : [];
  return {
    seoTitle: String(seo.seoTitle || fallbackTitle).slice(0, 120),
    seoDescription: String(seo.seoDescription || '').slice(0, 5000),
    hashtags: safeHashtags,
    keywords: safeKeywords,
    seoScore: Math.round(clampNum(seo.seoScore, 0, 100, 88)),
  };
}

export async function saveProjectAndClipsToCloud(
  userId: string,
  project: ProjectItem,
  clips: ViralClip[]
) {
  const projectId = sanitizeId(project.id);
  const projectPath = `users/${userId}/projects/${projectId}`;

  // Step 1: Create parent Project first so Firestore exists() parent-integrity checks always succeed
  try {
    const safeTitle = (String(project.title || '').trim() || 'Untitled Project').slice(0, 240);
    const projectPayload: Record<string, unknown> = {
      id: projectId,
      ownerId: userId,
      sourceType: VALID_SOURCE_TYPES.has(project.sourceType) ? project.sourceType : 'youtube',
      title: safeTitle,
      durationSec: Math.round(clampNum(project.durationSec, 0, 86400, 0)),
      clipCount: Math.round(clampNum(clips.length, 0, 100, 0)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (project.youtubeUrl) projectPayload.youtubeUrl = String(project.youtubeUrl).slice(0, 500);
    if (project.youtubeVideoId) {
      projectPayload.youtubeVideoId = String(project.youtubeVideoId).slice(0, 32);
    }
    if (project.channelName) projectPayload.channelName = String(project.channelName).slice(0, 140);
    if (project.thumbnailUrl) {
      projectPayload.thumbnailUrl = String(project.thumbnailUrl).slice(0, 500);
    }
    if (project.summary) projectPayload.summary = String(project.summary).slice(0, 2000);

    await setDoc(doc(db, projectPath), projectPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, projectPath);
  }

  // Step 2: Write each ViralClip via its own setDoc in parallel with structured metrics/studio/seo maps
  const clipsPath = `users/${userId}/clips`;
  await Promise.all(
    clips.map(async (clip) => {
      const clipId = sanitizeId(clip.id);
      const clipPath = `${clipsPath}/${clipId}`;
      try {
        const safeStart = Math.round(clampNum(clip.startSec, 0, 86390, 0));
        const safeEnd = Math.round(clampNum(clip.endSec, safeStart + 1, 86400, safeStart + 20));
        const safeTitle = (String(clip.title || '').trim() || 'Viral Short').slice(0, 160);

        const clipPayload: Record<string, unknown> = {
          id: clipId,
          projectId,
          ownerId: userId,
          title: safeTitle,
          hook: String(clip.hook || '').slice(0, 320),
          transcript: String(clip.transcript || '').slice(0, 4000),
          startSec: safeStart,
          endSec: safeEnd,
          viralScore: Math.round(clampNum(clip.viralScore, 0, 100, 85)),
          captions: sanitizeCaptions(clip.captions),
          metrics: buildClipMetricsMap(clip),
          studio: buildClipStudioMap(clip),
          seo: buildClipSeoMap(clip, safeTitle),
          status: VALID_CLIP_STATUSES.has(clip.status) ? clip.status : 'ready',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (clip.publishedUrl) clipPayload.publishedUrl = String(clip.publishedUrl).slice(0, 300);
        await setDoc(doc(db, clipPath), clipPayload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, clipPath);
      }
    })
  );
}

export async function updateClipStudioEdits(
  userId: string,
  clipId: string,
  patch: Partial<
    Pick<
      ViralClip,
      | 'title'
      | 'hook'
      | 'transcript'
      | 'startSec'
      | 'endSec'
      | 'captions'
      | 'aspectRatio'
      | 'captionsEnabled'
      | 'captionStyle'
      | 'captionPosition'
      | 'layoutMode'
      | 'colorGrade'
      | 'colorAdjust'
      | 'autoZoom'
      | 'hookBanner'
      | 'playbackSpeed'
      | 'audioMode'
      | 'voiceName'
      | 'voiceStyle'
      | 'language'
      | 'autoDucking'
      | 'musicTrackId'
      | 'musicVolume'
      | 'musicOffsetSec'
      | 'voiceVolume'
      | 'sfxPack'
      | 'sfxVolume'
      | 'focalX'
      | 'focalY'
      | 'zoom'
      | 'facecam'
      | 'sfxEvents'
      | 'zoomKeyframes'
      | 'textOverlays'
      | 'status'
    >
  >
) {
  const path = `users/${userId}/clips/${sanitizeId(clipId)}`;
  try {
    const safeStart = Math.round(clampNum(patch.startSec, 0, 86390, 0));
    const safeEnd = Math.round(clampNum(patch.endSec, safeStart + 1, 86400, safeStart + 20));
    const clean: Record<string, unknown> = {
      studio: buildClipStudioMap(patch),
      updatedAt: serverTimestamp(),
    };
    if (patch.title !== undefined) {
      clean.title = (String(patch.title).trim() || 'Viral Short').slice(0, 160);
    }
    if (patch.hook !== undefined) clean.hook = String(patch.hook).slice(0, 320);
    if (patch.transcript !== undefined) clean.transcript = String(patch.transcript).slice(0, 4000);
    if (patch.startSec !== undefined) clean.startSec = safeStart;
    if (patch.endSec !== undefined) clean.endSec = safeEnd;
    if (patch.captions !== undefined) clean.captions = sanitizeCaptions(patch.captions);
    if (patch.status !== undefined && VALID_CLIP_STATUSES.has(patch.status)) {
      clean.status = patch.status;
    }
    await updateDoc(doc(db, path), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateClipSeoInCloud(
  userId: string,
  clipId: string,
  seo: Pick<ViralClip, 'seoTitle' | 'seoDescription' | 'hashtags' | 'keywords' | 'seoScore'>
) {
  const path = `users/${userId}/clips/${sanitizeId(clipId)}`;
  try {
    await updateDoc(doc(db, path), {
      seo: buildClipSeoMap(seo),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markClipPublishedInCloud(
  userId: string,
  clipId: string,
  publishedUrl: string
) {
  const path = `users/${userId}/clips/${sanitizeId(clipId)}`;
  try {
    await updateDoc(doc(db, path), {
      status: 'published',
      publishedUrl: publishedUrl.slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createPublishJobInCloud(userId: string, job: PublishJob) {
  const jobId = sanitizeId(job.id);
  const path = `users/${userId}/publishQueue/${jobId}`;
  try {
    const payload: Record<string, unknown> = {
      id: jobId,
      ownerId: userId,
      clipId: sanitizeId(job.clipId),
      clipTitle: job.clipTitle.slice(0, 160),
      platform: job.platform,
      privacy: job.privacy,
      status: job.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (job.scheduledFor) payload.scheduledFor = job.scheduledFor.slice(0, 64);
    if (job.youtubeVideoId) payload.youtubeVideoId = job.youtubeVideoId.slice(0, 64);
    if (job.youtubeUrl) payload.youtubeUrl = job.youtubeUrl.slice(0, 300);
    if (job.errorMessage) payload.errorMessage = job.errorMessage.slice(0, 500);
    await setDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePublishJobResultInCloud(
  userId: string,
  jobId: string,
  result: {
    status: 'queued' | 'publishing' | 'scheduled' | 'published' | 'failed';
    scheduledFor?: string;
    youtubeVideoId?: string;
    youtubeUrl?: string;
    errorMessage?: string;
  }
) {
  const path = `users/${userId}/publishQueue/${sanitizeId(jobId)}`;
  try {
    const payload: Record<string, unknown> = {
      status: result.status,
      updatedAt: serverTimestamp(),
    };
    if (result.scheduledFor) payload.scheduledFor = result.scheduledFor.slice(0, 64);
    if (result.youtubeVideoId) payload.youtubeVideoId = result.youtubeVideoId.slice(0, 64);
    if (result.youtubeUrl) payload.youtubeUrl = result.youtubeUrl.slice(0, 300);
    if (result.errorMessage) payload.errorMessage = result.errorMessage.slice(0, 500);
    await updateDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updatePublishJobScheduleInCloud(
  userId: string,
  jobId: string,
  patch: { scheduledFor?: string; privacy?: PublishJob['privacy'] }
) {
  const path = `users/${userId}/publishQueue/${sanitizeId(jobId)}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.scheduledFor !== undefined) payload.scheduledFor = patch.scheduledFor.slice(0, 64);
    if (patch.privacy !== undefined) payload.privacy = patch.privacy;
    await updateDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteClipFromCloud(userId: string, clipId: string) {
  const path = `users/${userId}/clips/${sanitizeId(clipId)}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deletePublishJobFromCloud(userId: string, jobId: string) {
  const path = `users/${userId}/publishQueue/${sanitizeId(jobId)}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAutomationRuleInCloud(userId: string, rule: AutomationRule) {
  const path = `users/${userId}/settings/autopilot`;
  try {
    await setDoc(doc(db, path), {
      ownerId: userId,
      enabled: Boolean(rule.enabled),
      minViralScore: Math.max(0, Math.min(100, Math.round(rule.minViralScore))),
      cadence: rule.cadence,
      defaultPrivacy: rule.defaultPrivacy,
      autoSeoEnabled: Boolean(rule.autoSeoEnabled),
      preferredCaptionStyle: rule.preferredCaptionStyle,
      preferredMusicTrack: rule.preferredMusicTrack.slice(0, 64),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveUserSubscriptionInCloud(
  userId: string,
  profile: UserSubscriptionProfile
) {
  const path = `users/${userId}/billing/profile`;
  try {
    const safePlan = profile.plan === 'pro' || profile.plan === 'agency' ? profile.plan : 'free';
    const safeCycle = profile.billingCycle === 'yearly' ? 'yearly' : 'monthly';
    await setDoc(doc(db, path), {
      ownerId: userId,
      plan: safePlan,
      billingCycle: safeCycle,
      periodKey: String(profile.periodKey || '').slice(0, 16),
      extractionsUsed: Math.max(0, Math.min(100000, Math.round(profile.extractionsUsed || 0))),
      voiceoversUsed: Math.max(0, Math.min(100000, Math.round(profile.voiceoversUsed || 0))),
      exportsUsed: Math.max(0, Math.min(100000, Math.round(profile.exportsUsed || 0))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
