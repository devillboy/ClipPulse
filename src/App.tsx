import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Compass,
  Scissors,
  Sliders,
  Flame,
  Youtube,
  FolderOpen,
  LogOut,
  Plus,
  Menu,
  X,
  CheckCircle2,
  AlertCircle,
  Info,
  Crown,
} from 'lucide-react';
import type {
  AiHealthStatus,
  AutomationRule,
  BillingCycle,
  CaptionStyleOption,
  GroundingSource,
  PlanTier,
  PrivacyStatus,
  ProjectItem,
  PublishJob,
  PublishPlatform,
  ScriptLanguageOption,
  TrendingTopicItem,
  UserSubscriptionProfile,
  ViralClip,
  VoiceoverAsset,
  WorkspaceView,
  YouTubeChannelInfo,
  YouTubeSearchVideo,
} from './types';
import {
  createPublishJobInCloud,
  deleteClipFromCloud,
  deletePublishJobFromCloud,
  logoutGoogle,
  markClipPublishedInCloud,
  saveAutomationRuleInCloud,
  saveProjectAndClipsToCloud,
  saveUserSubscriptionInCloud,
  signInWithGoogle,
  subscribeAuth,
  subscribeUserWorkspace,
  updateClipSeoInCloud,
  updateClipStudioEdits,
  updatePublishJobResultInCloud,
  updatePublishJobScheduleInCloud,
} from './lib/firebase';
import {
  createDefaultSubscription,
  formatLimitRemaining,
  normalizeSubscriptionForCurrentMonth,
  PLAN_CATALOG,
} from './lib/plans';
import { exportClipToHdVideo, pickBackdropForClip } from './lib/canvasRenderer';
import { extractCompactAudioFromVideoFile } from './lib/audioExtractor';
import { ErrorBoundary } from './components/ErrorBoundary';
import { YouTubeDiscoverView } from './components/YouTubeDiscoverView';
import { ClipperView } from './components/ClipperView';
import { StudioView } from './components/StudioView';
import { TrendsView } from './components/TrendsView';
import { AutoPublishView } from './components/AutoPublishView';
import { LibraryView } from './components/LibraryView';
import { PricingView } from './components/PricingView';
import { UpgradeModal } from './components/UpgradeModal';
import { PublishConfirmModal } from './components/PublishConfirmModal';

const DEFAULT_AUTOMATION: AutomationRule = {
  ownerId: 'local',
  enabled: true,
  minViralScore: 84,
  cadence: 'daily',
  defaultPrivacy: 'public',
  autoSeoEnabled: true,
  preferredCaptionStyle: 'hormozi',
  preferredMusicTrack: 'tech_pulse',
  updatedAtIso: new Date().toISOString(),
};

const VIEW_LABELS: Record<WorkspaceView, string> = {
  discover: 'Discover YouTube',
  clipper: 'Viral Clipper',
  studio: 'Pro Multi-Track Studio',
  trends: 'Trend Radar',
  autopublish: 'YouTube Automation',
  library: 'Saved Library',
  pricing: 'Plans & Billing',
};

interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

function computeUpcomingPeakSlots(count: number): string[] {
  const slots: string[] = [];
  const cursor = new Date();
  cursor.setMinutes(0, 0, 0);
  // Step forward in alternating creator peak windows (11:00 AM and 6:00 PM local time)
  for (let i = 0; i < count; i++) {
    const candidate = new Date(cursor.getTime());
    if (i === 0) {
      if (candidate.getHours() < 11) {
        candidate.setHours(11, 0, 0, 0);
      } else if (candidate.getHours() < 18) {
        candidate.setHours(18, 0, 0, 0);
      } else {
        candidate.setDate(candidate.getDate() + 1);
        candidate.setHours(11, 0, 0, 0);
      }
    } else {
      const prev = new Date(slots[i - 1]);
      if (prev.getHours() < 15) {
        prev.setHours(18, 0, 0, 0);
      } else {
        prev.setDate(prev.getDate() + 1);
        prev.setHours(11, 0, 0, 0);
      }
      candidate.setTime(prev.getTime());
    }
    // Guarantee at least 30 minutes in the future for YouTube API publishAt compliance
    if (candidate.getTime() < Date.now() + 30 * 60 * 1000) {
      candidate.setTime(Date.now() + (i + 1) * 3 * 60 * 60 * 1000);
    }
    slots.push(candidate.toISOString());
  }
  return slots;
}

function ClipPulseWorkspace() {
  const [activeView, setActiveView] = useState<WorkspaceView>('discover');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Firebase Auth & cloud persistence state
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  // Core workspace collections
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [clips, setClips] = useState<ViralClip[]>([]);
  const [publishQueue, setPublishQueue] = useState<PublishJob[]>([]);
  const [automationRule, setAutomationRule] = useState<AutomationRule>(DEFAULT_AUTOMATION);

  // SaaS Subscription & Monthly Usage Quotas
  const [subscription, setSubscription] = useState<UserSubscriptionProfile>(() =>
    createDefaultSubscription('local')
  );
  const [upgradePrompt, setUpgradePrompt] = useState<{
    feature: string;
    reason: string;
  } | null>(null);
  const planLimits = useMemo(() => PLAN_CATALOG[subscription.plan], [subscription.plan]);

  // Client-only media maps
  const [localVideoUrls, setLocalVideoUrls] = useState<Record<string, string>>({});
  const [voiceovers, setVoiceovers] = useState<Record<string, VoiceoverAsset>>({});

  // Multi-provider AI engine status
  const [aiHealth, setAiHealth] = useState<AiHealthStatus>({ checked: false, ok: true });

  // Selection state
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);

  // Extraction state
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractingVideoId, setExtractingVideoId] = useState<string | null>(null);
  const [extractionStage, setExtractionStage] = useState('');
  const [extractionError, setExtractionError] = useState<string | null>(null);

  // Trends Radar state
  const [trendsNiche, setTrendsNiche] = useState('Tech & AI');
  const [trendTopics, setTrendTopics] = useState<TrendingTopicItem[]>([]);
  const [trendSources, setTrendSources] = useState<GroundingSource[]>([]);
  const [isLoadingTrends, setIsLoadingTrends] = useState(false);
  const [trendsError, setTrendsError] = useState<string | null>(null);
  const [creatingTopicId, setCreatingTopicId] = useState<string | null>(null);

  // YouTube OAuth state
  const [youtubeConfigured, setYoutubeConfigured] = useState(false);
  const [youtubeConnected, setYoutubeConnected] = useState(false);
  const [youtubeChannel, setYoutubeChannel] = useState<YouTubeChannelInfo | null>(null);
  const [oauthRedirectUri, setOauthRedirectUri] = useState('');
  const [youtubeOAuthError, setYoutubeOAuthError] = useState<string | null>(null);
  const ytSessionTokenRef = useRef<string | null>(null);

  // Publish modal & autopilot batch runner state
  const [publishModalClip, setPublishModalClip] = useState<ViralClip | null>(null);
  const [publishModalJobId, setPublishModalJobId] = useState<string | null>(null);
  const [publishModalInitialSchedule, setPublishModalInitialSchedule] = useState<
    string | undefined
  >(undefined);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishProgressLabel, setPublishProgressLabel] = useState('');
  const [publishProgressPercent, setPublishProgressPercent] = useState(0);
  const [publishError, setPublishError] = useState<string | null>(null);

  const [isRunningBatch, setIsRunningBatch] = useState(false);
  const [batchStatusText, setBatchStatusText] = useState('');

  // Toast notification
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = (message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), message, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4600);
  };

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsub = subscribeAuth((u) => setUser(u));
    return unsub;
  }, []);

  // Subscribe to Firestore workspace when authenticated
  useEffect(() => {
    if (!user) return;
    const unsub = subscribeUserWorkspace(user.uid, {
      onProjects: (cloudProjects) => {
        setProjects(cloudProjects);
        setActiveProjectId((prev) => prev || cloudProjects[0]?.id || null);
      },
      onClips: (cloudClips) => {
        setClips(cloudClips);
        setActiveClipId((prev) => prev || cloudClips[0]?.id || null);
      },
      onJobs: (cloudJobs) => setPublishQueue(cloudJobs),
      onAutomation: (rule) => {
        if (rule) setAutomationRule(rule);
      },
      onBilling: (profile) => {
        if (profile) {
          setSubscription(normalizeSubscriptionForCurrentMonth(profile));
        } else {
          setSubscription(createDefaultSubscription(user.uid));
        }
      },
    });
    return unsub;
  }, [user]);

  const updateSubscriptionState = (
    updater: (prev: UserSubscriptionProfile) => UserSubscriptionProfile
  ) => {
    setSubscription((prev) => {
      const normalized = normalizeSubscriptionForCurrentMonth(prev);
      const next = {
        ...updater(normalized),
        ownerId: user?.uid || 'local',
        updatedAtIso: new Date().toISOString(),
      };
      if (user) {
        void saveUserSubscriptionInCloud(user.uid, next);
      }
      return next;
    });
  };

  const handleSelectPlan = (tier: PlanTier, cycle: BillingCycle) => {
    updateSubscriptionState((prev) => ({
      ...prev,
      plan: tier,
      billingCycle: cycle,
    }));
    setUpgradePrompt(null);
    notify(`Activated ${PLAN_CATALOG[tier].name} plan (${cycle}).`, 'success');
  };

  const handleUsageIncrement = (kind: 'extraction' | 'voiceover' | 'export') => {
    updateSubscriptionState((prev) => ({
      ...prev,
      extractionsUsed: prev.extractionsUsed + (kind === 'extraction' ? 1 : 0),
      voiceoversUsed: prev.voiceoversUsed + (kind === 'voiceover' ? 1 : 0),
      exportsUsed: prev.exportsUsed + (kind === 'export' ? 1 : 0),
    }));
  };

  const handleCreateManualVideoProject = async (file: File) => {
    try {
      const objectUrl = URL.createObjectURL(file);
      const durationSec = await readLocalVideoDuration(objectUrl);
      const nowIso = new Date().toISOString();
      const projectId = `proj_${Date.now()}`;
      const clipId = `clip_${Date.now()}_0`;
      const ownerId = user?.uid || 'local';
      const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Manual Short Edit';
      const clipEnd = Math.max(6, Math.min(45, durationSec));

      setLocalVideoUrls((prev) => ({ ...prev, [projectId]: objectUrl }));

      const manualClip: ViralClip = {
        id: clipId,
        projectId,
        ownerId,
        title: cleanName.slice(0, 140),
        hook: 'Watch this till the end!',
        transcript: 'Edit your captions or upload a Creator Facecam on Track V2.',
        startSec: 0,
        endSec: clipEnd,
        viralScore: 90,
        hookScore: 88,
        pacingScore: 90,
        topicVelocity: 86,
        shareability: 92,
        retentionTips: [
          'Drop a Zoom Punch or Boom SFX on Track FX every 3-4 seconds',
          'Add your Creator Facecam on Track V2 for 2x higher watch time',
        ],
        captions: [
          { word: 'WATCH', start: 0.2, end: 0.7, emphasis: true },
          { word: 'THIS', start: 0.7, end: 1.1, emphasis: false },
          { word: 'TILL', start: 1.1, end: 1.5, emphasis: false },
          { word: 'THE', start: 1.5, end: 1.8, emphasis: false },
          { word: 'END!', start: 1.8, end: 2.6, emphasis: true },
        ],
        aspectRatio: '9:16',
        captionsEnabled: true,
        captionStyle: 'hormozi',
        captionPosition: 'bottom',
        layoutMode: 'smart_crop',
        colorGrade: 'viral_punch',
        autoZoom: true,
        hookBanner: false,
        playbackSpeed: 1,
        audioMode: 'original_voice',
        voiceName: 'Puck',
        language: 'en',
        autoDucking: true,
        musicTrackId: 'tech_pulse',
        musicVolume: 0.38,
        voiceVolume: 0.95,
        sfxPack: 'viral_hits',
        sfxVolume: 0.72,
        focalX: 0.5,
        focalY: 0.5,
        zoom: 1.05,
        sfxEvents: [{ id: `sfx_${Date.now()}`, timeSec: 0.1, sfx: 'boom', volume: 0.8 }],
        zoomKeyframes: [],
        textOverlays: [],
        seoTitle: `${cleanName.slice(0, 80)} #shorts`,
        seoDescription: `Edited manually in ClipPulse Pro Studio.\n\n#shorts #viral`,
        hashtags: ['#shorts', '#viral', '#creator'],
        keywords: ['shorts', 'viral'],
        seoScore: 88,
        status: 'ready',
        backdropUrl: pickBackdropForClip(clipId),
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };

      const manualProject: ProjectItem = {
        id: projectId,
        ownerId,
        sourceType: 'upload',
        title: cleanName.slice(0, 220),
        channelName: 'Manual Studio Edit',
        durationSec,
        summary: 'Manual multi-track Short project.',
        clipCount: 1,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };

      await persistNewProjectAndClips(manualProject, [manualClip], false);
      setActiveClipId(clipId);
      setActiveView('studio');
      notify(`Loaded "${file.name}" into Pro Multi-Track Studio — all 5 tracks ready to edit!`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not open video file for manual editing.', 'error');
    }
  };

  // Check multi-provider AI Engine status on boot
  useEffect(() => {
    let active = true;
    fetch('/api/ai/health')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setAiHealth({
          checked: true,
          ok: Boolean(data.ok),
          activeEngine: data.activeEngine || 'Built-In Viral Engine',
          providers: data.providers,
          note: data.note,
        });
      })
      .catch(() => {
        if (!active) return;
        setAiHealth({
          checked: true,
          ok: true,
          activeEngine: 'Built-In Viral Engine',
        });
      });
    return () => {
      active = false;
    };
  }, []);

  const handleVoiceoverGenerated = (clipId: string, asset: VoiceoverAsset) => {
    setVoiceovers((prev) => {
      const existing = prev[clipId];
      if (existing?.blobUrl && existing.blobUrl !== asset.blobUrl) {
        URL.revokeObjectURL(existing.blobUrl);
      }
      return { ...prev, [clipId]: asset };
    });
  };

  // Load YouTube OAuth status & listen for popup completion
  const refreshYouTubeStatus = async (explicitToken?: string | null) => {
    try {
      const token = explicitToken !== undefined ? explicitToken : ytSessionTokenRef.current;
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/oauth/youtube/status', { headers });
      if (!res.ok) return;
      const data = await res.json();
      setYoutubeConfigured(Boolean(data.configured));
      setYoutubeConnected(Boolean(data.connected));
      setYoutubeChannel(data.channel || null);
      setOauthRedirectUri(
        String(data.redirectUri || `${window.location.origin}/api/oauth/youtube/callback`)
      );
    } catch {
      // Ignore network error during initial boot
    }
  };

  useEffect(() => {
    void refreshYouTubeStatus();
    const handleMessage = (event: MessageEvent) => {
      if (
        !event.origin.endsWith('.run.app') &&
        !event.origin.includes('localhost') &&
        event.origin !== window.location.origin
      ) {
        return;
      }
      if (event.data?.type === 'YOUTUBE_OAUTH_SUCCESS') {
        const token =
          typeof event.data?.sessionToken === 'string' ? event.data.sessionToken : null;
        if (token) ytSessionTokenRef.current = token;
        setYoutubeOAuthError(null);
        void refreshYouTubeStatus(token);
        notify('YouTube channel connected successfully.', 'success');
      } else if (event.data?.type === 'YOUTUBE_OAUTH_ERROR') {
        const msg = event.data?.message || 'YouTube authorization was blocked or cancelled.';
        setYoutubeOAuthError(msg);
        notify(msg, 'error');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const projectsWithVideo = useMemo(
    () =>
      projects.map((p) => ({
        ...p,
        localVideoUrl: localVideoUrls[p.id],
      })),
    [projects, localVideoUrls]
  );

  const activeClip = useMemo(
    () => clips.find((c) => c.id === activeClipId) || clips[0] || null,
    [clips, activeClipId]
  );

  const activeClipProject = useMemo(
    () =>
      activeClip
        ? projectsWithVideo.find((p) => p.id === activeClip.projectId) || null
        : null,
    [activeClip, projectsWithVideo]
  );

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    try {
      await signInWithGoogle();
      notify('Signed in — cloud workspace sync active.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Google sign-in failed.', 'error');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await logoutGoogle();
    notify('Signed out of cloud workspace.', 'info');
  };

  const persistNewProjectAndClips = async (
    project: ProjectItem,
    createdClips: ViralClip[],
    forceQueueTop = false
  ): Promise<number> => {
    if (user) {
      await saveProjectAndClipsToCloud(user.uid, project, createdClips);
    }
    // Always hydrate local state immediately (deduped by ID) so Studio & Auto-Publish
    // render the new clips with zero flicker while Firestore onSnapshot reconciles.
    setProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)]);
    setClips((prev) => {
      const createdIds = new Set(createdClips.map((c) => c.id));
      return [...createdClips, ...prev.filter((c) => !createdIds.has(c.id))];
    });
    setActiveProjectId(project.id);
    if (createdClips[0]) setActiveClipId(createdClips[0].id);

    const qualifying = forceQueueTop
      ? createdClips.slice(0, Math.min(2, createdClips.length))
      : automationRule.enabled
        ? createdClips.filter((c) => c.viralScore >= automationRule.minViralScore)
        : [];

    if (qualifying.length > 0) {
      const peakSlots = computeUpcomingPeakSlots(qualifying.length);
      for (let i = 0; i < qualifying.length; i++) {
        const clip = qualifying[i];
        const job: PublishJob = {
          id: `job_${Date.now()}_${i}`,
          ownerId: user?.uid || 'local',
          clipId: clip.id,
          clipTitle: clip.seoTitle || clip.title,
          platform: 'youtube_shorts',
          privacy: automationRule.defaultPrivacy,
          scheduledFor: peakSlots[i],
          status: 'queued',
          createdAtIso: new Date().toISOString(),
          updatedAtIso: new Date().toISOString(),
        };
        if (user) {
          await createPublishJobInCloud(user.uid, job);
        }
        setPublishQueue((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
      }
    }

    return qualifying.length;
  };

  const transcribeUploadedVideoFile = async (file: File): Promise<string> => {
    setExtractionStage('Extracting audio track from your video for speech transcription...');
    const audio = await extractCompactAudioFromVideoFile(file, 120);
    if (!audio) return '';

    setExtractionStage('Transcribing spoken words with Sarvam AI Speech-to-Text...');
    try {
      const form = new FormData();
      form.append('audio', audio.blob, 'source-audio.wav');
      const res = await fetch('/api/ai/transcribe-video', {
        method: 'POST',
        body: form,
      });
      if (!res.ok) return '';
      const data = await res.json();
      return typeof data.transcript === 'string' ? data.transcript : '';
    } catch {
      return '';
    }
  };

  const handleClipDiscoveredVideo = async (
    video: YouTubeSearchVideo,
    language: ScriptLanguageOption,
    autoPublish: boolean
  ) => {
    if (autoPublish && !planLimits.autopilotEnabled) {
      setUpgradePrompt({
        feature: 'YouTube Autopilot Queue',
        reason: `Autopilot scheduling is available on Creator Pro and Agency Studio. You can still Auto-Clip & Edit manually on your ${planLimits.name} plan.`,
      });
      return;
    }
    if (
      planLimits.extractionsPerMonth > 0 &&
      subscription.extractionsUsed >= planLimits.extractionsPerMonth
    ) {
      setUpgradePrompt({
        feature: 'Monthly AI Clip Quota',
        reason: `You've used all ${planLimits.extractionsPerMonth} AI video extractions included in your ${planLimits.name} plan this month.`,
      });
      return;
    }

    setIsExtracting(true);
    setExtractingVideoId(video.videoId);
    setExtractionError(null);
    setExtractionStage(`Analyzing "${video.title.slice(0, 48)}" and building viral Shorts...`);

    try {
      const extractRes = await fetch('/api/ai/extract-clips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: video.title,
          channelName: video.channelTitle,
          youtubeUrl: video.url,
          descriptionSnippet: video.descriptionSnippet || '',
          transcriptHint: '',
          durationSec: video.durationSec || 600,
          clipCount: Math.min(3, planLimits.maxClipsPerVideo),
          targetPlatform: 'youtube_shorts',
          captionStyle: automationRule.preferredCaptionStyle || 'hormozi',
          language,
          hasRealTranscript: false,
          hasLocalVideo: false,
        }),
      });
      const aiData = await extractRes.json();
      if (!extractRes.ok) {
        throw new Error(aiData.error || 'AI clip extraction failed.');
      }

      const nowIso = new Date().toISOString();
      const projectId = `proj_${Date.now()}`;
      const ownerId = user?.uid || 'local';

      const newClips: ViralClip[] = (aiData.clips || []).map(
        (c: Record<string, unknown>, idx: number) => {
          const clipId = `clip_${Date.now()}_${idx}`;
          return {
            ...(c as unknown as ViralClip),
            id: clipId,
            projectId,
            ownerId,
            sfxPack: 'viral_hits',
            sfxVolume: 0.65,
            status: 'ready',
            backdropUrl: pickBackdropForClip(clipId),
            createdAtIso: nowIso,
            updatedAtIso: nowIso,
          };
        }
      );

      const detectedDuration =
        typeof aiData.realVideoIntel?.durationSec === 'number' && aiData.realVideoIntel.durationSec > 0
          ? aiData.realVideoIntel.durationSec
          : video.durationSec || 600;

      const newProject: ProjectItem = {
        id: projectId,
        ownerId,
        sourceType: 'youtube',
        youtubeUrl: video.url,
        youtubeVideoId: video.videoId,
        title: video.title,
        channelName: video.channelTitle,
        thumbnailUrl: video.thumbnailUrl,
        durationSec: detectedDuration,
        summary: aiData.projectSummary,
        clipCount: newClips.length,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };

      const queuedCount = await persistNewProjectAndClips(newProject, newClips, autoPublish);
      handleUsageIncrement('extraction');
      const engineLabel = aiData.provider ? ` via ${aiData.provider}` : '';
      const peaksCount = aiData.realVideoIntel?.heatmapPeaksCount || 0;
      const chaptersCount = aiData.realVideoIntel?.chaptersCount || 0;
      const intelNote =
        peaksCount > 0
          ? ` (anchored to ${peaksCount} YouTube Most-Replayed peaks)`
          : chaptersCount > 0
            ? ` (anchored to ${chaptersCount} video chapters)`
            : '';

      if (autoPublish) {
        setActiveView('autopublish');
        notify(
          `Created ${newClips.length} real YouTube clips${intelNote}${engineLabel} and queued ${queuedCount} in Automation.`,
          'success'
        );
      } else {
        setActiveView('studio');
        notify(
          `Created ${newClips.length} real YouTube clips${intelNote}${engineLabel}. Opened live in Pro Studio.`,
          'success'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to clip YouTube video.';
      setExtractionError(msg);
      notify(msg, 'error');
    } finally {
      setIsExtracting(false);
      setExtractingVideoId(null);
      setExtractionStage('');
    }
  };

  const handleExtractFromYouTube = async (params: {
    url: string;
    localVideoFile: File | null;
    targetPlatform: PublishPlatform;
    clipCount: number;
    captionStyle: CaptionStyleOption;
    language: ScriptLanguageOption;
    transcriptHint: string;
  }) => {
    if (
      planLimits.extractionsPerMonth > 0 &&
      subscription.extractionsUsed >= planLimits.extractionsPerMonth
    ) {
      setUpgradePrompt({
        feature: 'Monthly AI Clip Quota',
        reason: `You've used all ${planLimits.extractionsPerMonth} AI video extractions included in your ${planLimits.name} plan this month.`,
      });
      return;
    }

    setIsExtracting(true);
    setExtractionError(null);
    setExtractionStage('Inspecting YouTube link metadata and chapters...');

    try {
      const inspectRes = await fetch('/api/youtube/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: params.url }),
      });
      const meta = await inspectRes.json();
      if (!inspectRes.ok) {
        throw new Error(meta.error || 'Could not inspect YouTube link.');
      }

      let realTranscript = '';
      if (params.localVideoFile) {
        realTranscript = await transcribeUploadedVideoFile(params.localVideoFile);
      }

      const combinedNotes = [realTranscript, params.transcriptHint].filter(Boolean).join('\n\n');
      setExtractionStage('Detecting viral hooks, word-timed captions, SFX cues & SEO scores...');
      const extractRes = await fetch('/api/ai/extract-clips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: meta.title,
          channelName: meta.channelName,
          youtubeUrl: meta.canonicalUrl,
          descriptionSnippet: meta.descriptionSnippet,
          transcriptHint: combinedNotes,
          durationSec: meta.durationSec,
          clipCount: Math.min(params.clipCount, planLimits.maxClipsPerVideo),
          targetPlatform: params.targetPlatform,
          captionStyle: params.captionStyle,
          language: params.language,
          hasRealTranscript: Boolean(realTranscript),
          hasLocalVideo: Boolean(params.localVideoFile),
        }),
      });
      const aiData = await extractRes.json();
      if (!extractRes.ok) {
        throw new Error(aiData.error || 'AI clip extraction failed.');
      }

      const nowIso = new Date().toISOString();
      const projectId = `proj_${Date.now()}`;
      const ownerId = user?.uid || 'local';

      if (params.localVideoFile) {
        const objectUrl = URL.createObjectURL(params.localVideoFile);
        setLocalVideoUrls((prev) => ({ ...prev, [projectId]: objectUrl }));
      }

      const newClips: ViralClip[] = (aiData.clips || []).map(
        (c: Record<string, unknown>, idx: number) => {
          const clipId = `clip_${Date.now()}_${idx}`;
          return {
            ...(c as unknown as ViralClip),
            id: clipId,
            projectId,
            ownerId,
            sfxPack: 'viral_hits',
            sfxVolume: 0.65,
            status: 'ready',
            backdropUrl: pickBackdropForClip(clipId),
            createdAtIso: nowIso,
            updatedAtIso: nowIso,
          };
        }
      );

      const detectedDuration =
        typeof aiData.realVideoIntel?.durationSec === 'number' && aiData.realVideoIntel.durationSec > 0
          ? aiData.realVideoIntel.durationSec
          : meta.durationSec;

      const newProject: ProjectItem = {
        id: projectId,
        ownerId,
        sourceType: 'youtube',
        youtubeUrl: meta.canonicalUrl,
        youtubeVideoId: meta.videoId,
        title: meta.title,
        channelName: meta.channelName,
        thumbnailUrl: meta.thumbnailUrl,
        durationSec: detectedDuration,
        summary: aiData.projectSummary,
        clipCount: newClips.length,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };

      const queuedCount = await persistNewProjectAndClips(newProject, newClips, false);
      handleUsageIncrement('extraction');
      const engineLabel = aiData.provider ? ` (${aiData.provider})` : '';
      const peaksCount = aiData.realVideoIntel?.heatmapPeaksCount || 0;
      const chaptersCount = aiData.realVideoIntel?.chaptersCount || 0;
      const intelNote =
        peaksCount > 0
          ? ` from ${peaksCount} Most-Replayed peaks`
          : chaptersCount > 0
            ? ` from ${chaptersCount} chapters`
            : '';
      notify(
        queuedCount > 0
          ? `Extracted ${newClips.length} real clips${intelNote}${engineLabel} · Autopilot queued ${queuedCount}.`
          : `Extracted ${newClips.length} real clips${intelNote}${engineLabel} ready in Studio.`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to extract clips.';
      setExtractionError(msg);
      notify(msg, 'error');
    } finally {
      setIsExtracting(false);
      setExtractionStage('');
    }
  };

  const handleExtractFromLocalUpload = async (params: {
    file: File;
    title: string;
    targetPlatform: PublishPlatform;
    clipCount: number;
    captionStyle: CaptionStyleOption;
    language: ScriptLanguageOption;
    transcriptHint: string;
  }) => {
    if (
      planLimits.extractionsPerMonth > 0 &&
      subscription.extractionsUsed >= planLimits.extractionsPerMonth
    ) {
      setUpgradePrompt({
        feature: 'Monthly AI Clip Quota',
        reason: `You've used all ${planLimits.extractionsPerMonth} AI video extractions included in your ${planLimits.name} plan this month.`,
      });
      return;
    }

    setIsExtracting(true);
    setExtractionError(null);
    setExtractionStage('Reading video timeline...');

    try {
      const objectUrl = URL.createObjectURL(params.file);
      const durationSec = await readLocalVideoDuration(objectUrl);

      const realTranscript = await transcribeUploadedVideoFile(params.file);
      const combinedNotes = [realTranscript, params.transcriptHint].filter(Boolean).join('\n\n');

      setExtractionStage('Auto-cutting highest-retention moments & building animated captions...');
      const extractRes = await fetch('/api/ai/extract-clips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: params.title,
          channelName: 'Local Upload',
          transcriptHint: combinedNotes,
          durationSec,
          clipCount: Math.min(params.clipCount, planLimits.maxClipsPerVideo),
          targetPlatform: params.targetPlatform,
          captionStyle: params.captionStyle,
          language: params.language,
          hasRealTranscript: Boolean(realTranscript),
          hasLocalVideo: true,
        }),
      });
      const aiData = await extractRes.json();
      if (!extractRes.ok) {
        throw new Error(aiData.error || 'AI clip extraction failed.');
      }

      const nowIso = new Date().toISOString();
      const projectId = `proj_${Date.now()}`;
      const ownerId = user?.uid || 'local';
      setLocalVideoUrls((prev) => ({ ...prev, [projectId]: objectUrl }));

      const newClips: ViralClip[] = (aiData.clips || []).map(
        (c: Record<string, unknown>, idx: number) => {
          const clipId = `clip_${Date.now()}_${idx}`;
          return {
            ...(c as unknown as ViralClip),
            id: clipId,
            projectId,
            ownerId,
            sfxPack: 'viral_hits',
            sfxVolume: 0.65,
            status: 'ready',
            backdropUrl: pickBackdropForClip(clipId),
            createdAtIso: nowIso,
            updatedAtIso: nowIso,
          };
        }
      );

      const newProject: ProjectItem = {
        id: projectId,
        ownerId,
        sourceType: 'upload',
        title: params.title,
        channelName: 'Direct Upload',
        durationSec,
        summary: aiData.projectSummary,
        clipCount: newClips.length,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };

      const queuedCount = await persistNewProjectAndClips(newProject, newClips, false);
      handleUsageIncrement('extraction');
      const engineLabel = aiData.provider ? ` (${aiData.provider})` : '';
      notify(
        queuedCount > 0
          ? `Extracted ${newClips.length} clips${engineLabel} · Autopilot queued ${queuedCount}.`
          : `Extracted ${newClips.length} clips${engineLabel} ready for 9:16 editing.`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to process uploaded video.';
      setExtractionError(msg);
      notify(msg, 'error');
    } finally {
      setIsExtracting(false);
      setExtractionStage('');
    }
  };

  const handleUpdateClip = (
    clipId: string,
    patch: Partial<ViralClip>,
    persistKind: 'studio' | 'seo'
  ) => {
    setClips((prev) =>
      prev.map((c) =>
        c.id === clipId ? { ...c, ...patch, updatedAtIso: new Date().toISOString() } : c
      )
    );

    if (!user) return;
    const current = clips.find((c) => c.id === clipId);
    if (!current) return;
    const merged = { ...current, ...patch };
    if (persistKind === 'seo') {
      void updateClipSeoInCloud(user.uid, clipId, {
        seoTitle: merged.seoTitle,
        seoDescription: merged.seoDescription,
        hashtags: merged.hashtags,
        keywords: merged.keywords,
        seoScore: merged.seoScore,
      });
    } else {
      void updateClipStudioEdits(user.uid, clipId, {
        title: merged.title,
        hook: merged.hook,
        transcript: merged.transcript,
        startSec: merged.startSec,
        endSec: merged.endSec,
        captions: merged.captions,
        aspectRatio: merged.aspectRatio,
        captionsEnabled: merged.captionsEnabled,
        captionStyle: merged.captionStyle,
        captionPosition: merged.captionPosition,
        layoutMode: merged.layoutMode,
        colorGrade: merged.colorGrade,
        colorAdjust: merged.colorAdjust,
        autoZoom: merged.autoZoom,
        hookBanner: merged.hookBanner,
        playbackSpeed: merged.playbackSpeed,
        audioMode: merged.audioMode,
        voiceName: merged.voiceName,
        voiceStyle: merged.voiceStyle,
        language: merged.language,
        autoDucking: merged.autoDucking,
        musicTrackId: merged.musicTrackId,
        musicVolume: merged.musicVolume,
        musicOffsetSec: merged.musicOffsetSec,
        voiceVolume: merged.voiceVolume,
        sfxPack: merged.sfxPack,
        sfxVolume: merged.sfxVolume,
        focalX: merged.focalX,
        focalY: merged.focalY,
        zoom: merged.zoom,
        facecam: merged.facecam,
        sfxEvents: merged.sfxEvents,
        zoomKeyframes: merged.zoomKeyframes,
        textOverlays: merged.textOverlays,
        status: merged.status,
      });
    }
  };

  const handleQueueClip = async (clip: ViralClip) => {
    const [nextSlot] = computeUpcomingPeakSlots(1);
    const job: PublishJob = {
      id: `job_${Date.now()}`,
      ownerId: user?.uid || 'local',
      clipId: clip.id,
      clipTitle: clip.seoTitle || clip.title,
      platform: 'youtube_shorts',
      privacy: automationRule.defaultPrivacy,
      scheduledFor: nextSlot,
      status: 'queued',
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    };
    if (user) {
      await createPublishJobInCloud(user.uid, job);
    } else {
      setPublishQueue((prev) => [job, ...prev]);
    }
    handleUpdateClip(clip.id, { status: 'scheduled' }, 'studio');
    notify(`Queued "${clip.title.slice(0, 36)}" for YouTube Automation.`, 'success');
  };

  const handleUpdateJobSchedule = async (jobId: string, scheduledForIso: string) => {
    setPublishQueue((prev) =>
      prev.map((j) =>
        j.id === jobId
          ? { ...j, scheduledFor: scheduledForIso, updatedAtIso: new Date().toISOString() }
          : j
      )
    );
    if (user) {
      await updatePublishJobScheduleInCloud(user.uid, jobId, { scheduledFor: scheduledForIso });
    }
  };

  const handleAutoAssignPeakSlots = async () => {
    const queuedJobs = publishQueue.filter((j) => j.status === 'queued');
    if (queuedJobs.length === 0) return;
    const peakSlots = computeUpcomingPeakSlots(queuedJobs.length);
    const updates = new Map<string, string>();
    queuedJobs.forEach((job, idx) => updates.set(job.id, peakSlots[idx]));

    setPublishQueue((prev) =>
      prev.map((j) =>
        updates.has(j.id)
          ? { ...j, scheduledFor: updates.get(j.id), updatedAtIso: new Date().toISOString() }
          : j
      )
    );
    if (user) {
      for (const [jobId, slotIso] of updates.entries()) {
        await updatePublishJobScheduleInCloud(user.uid, jobId, { scheduledFor: slotIso });
      }
    }
    notify(`Assigned optimal peak Shorts times to ${queuedJobs.length} queued clips.`, 'success');
  };

  const uploadSingleClipToYouTube = async (params: {
    clip: ViralClip;
    title: string;
    description: string;
    privacy: PrivacyStatus;
    tags: string[];
    publishAt?: string;
    onRenderProgress?: (pct: number) => void;
    onStage?: (label: string) => void;
  }) => {
    const parent = projectsWithVideo.find((p) => p.id === params.clip.projectId);
    params.onStage?.('Rendering 1080×1920 HD Short with captions, SFX & music...');
    const { blob, extension } = await exportClipToHdVideo({
      clip: params.clip,
      localVideoUrl: parent?.localVideoUrl,
      voiceoverBlob: voiceovers[params.clip.id]?.blob,
      resolution: '1080p',
      onProgress: (pct) => params.onRenderProgress?.(pct),
    });

    params.onStage?.(
      params.publishAt
        ? 'Uploading & scheduling Short on your YouTube channel...'
        : 'Uploading HD Short to your YouTube channel...'
    );

    const form = new FormData();
    form.append('video', blob, `clippulse-short.${extension}`);
    form.append('title', params.title);
    form.append('description', params.description);
    form.append('privacyStatus', params.privacy);
    form.append('tags', JSON.stringify(params.tags));
    if (params.publishAt) {
      form.append('publishAt', params.publishAt);
    }

    const publishHeaders: Record<string, string> = { 'X-Requested-With': 'ClipPulse' };
    if (ytSessionTokenRef.current) {
      publishHeaders.Authorization = `Bearer ${ytSessionTokenRef.current}`;
    }
    const res = await fetch('/api/youtube/publish', {
      method: 'POST',
      headers: publishHeaders,
      body: form,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'YouTube upload failed.');
    }
    return data as {
      youtubeVideoId: string;
      youtubeUrl: string;
      status: 'scheduled' | 'published';
      scheduledFor?: string;
    };
  };

  const handleRunAutopilotBatch = async () => {
    if (!planLimits.autopilotEnabled) {
      setUpgradePrompt({
        feature: 'YouTube Shorts Autopilot',
        reason: 'Batch YouTube Shorts scheduling is available on Creator Pro and Agency Studio.',
      });
      return;
    }
    if (!youtubeConnected) {
      notify('Connect your YouTube channel first to run Autopilot Scheduling.', 'error');
      return;
    }
    const queuedJobs = publishQueue.filter((j) => j.status === 'queued');
    if (queuedJobs.length === 0) return;

    setIsRunningBatch(true);
    let succeeded = 0;
    let failed = 0;
    const fallbackSlots = computeUpcomingPeakSlots(queuedJobs.length);

    try {
      for (let i = 0; i < queuedJobs.length; i++) {
        const job = queuedJobs[i];
        const linkedClip = clips.find((c) => c.id === job.clipId);
        if (!linkedClip) continue;

        let targetIso = job.scheduledFor || fallbackSlots[i];
        if (new Date(targetIso).getTime() < Date.now() + 15 * 60 * 1000) {
          targetIso = fallbackSlots[i];
        }

        setBatchStatusText(
          `[${i + 1}/${queuedJobs.length}] Rendering & scheduling "${linkedClip.title.slice(0, 34)}"...`
        );

        try {
          const tags = Array.from(
            new Set([
              ...linkedClip.hashtags.map((t) => t.replace(/^#/, '')),
              ...linkedClip.keywords,
              'Shorts',
            ])
          ).slice(0, 15);
          const description = `${linkedClip.seoDescription}\n\n${linkedClip.hashtags.join(' ')}`.trim();

          const data = await uploadSingleClipToYouTube({
            clip: linkedClip,
            title: (linkedClip.seoTitle || linkedClip.title).slice(0, 100),
            description,
            privacy: job.privacy || automationRule.defaultPrivacy,
            tags,
            publishAt: targetIso,
          });

          succeeded++;
          const finalStatus = data.status === 'scheduled' ? 'scheduled' : 'published';
          setClips((prev) =>
            prev.map((c) =>
              c.id === linkedClip.id
                ? { ...c, status: finalStatus, publishedUrl: data.youtubeUrl }
                : c
            )
          );
          setPublishQueue((prev) =>
            prev.map((j) =>
              j.id === job.id
                ? {
                    ...j,
                    status: finalStatus,
                    scheduledFor: targetIso,
                    youtubeVideoId: data.youtubeVideoId,
                    youtubeUrl: data.youtubeUrl,
                  }
                : j
            )
          );
          if (user) {
            await markClipPublishedInCloud(user.uid, linkedClip.id, data.youtubeUrl);
            await updatePublishJobResultInCloud(user.uid, job.id, {
              status: finalStatus,
              youtubeVideoId: data.youtubeVideoId,
              youtubeUrl: data.youtubeUrl,
            });
          }
        } catch (err) {
          failed++;
          const errMsg = err instanceof Error ? err.message : 'Batch upload failed.';
          setPublishQueue((prev) =>
            prev.map((j) =>
              j.id === job.id ? { ...j, status: 'failed', errorMessage: errMsg } : j
            )
          );
          if (user) {
            await updatePublishJobResultInCloud(user.uid, job.id, {
              status: 'failed',
              errorMessage: errMsg,
            });
          }
        }
      }

      notify(
        failed === 0
          ? `Autopilot scheduled ${succeeded} Shorts natively on YouTube!`
          : `Autopilot finished: ${succeeded} scheduled, ${failed} failed.`,
        failed === 0 ? 'success' : 'error'
      );
    } finally {
      setIsRunningBatch(false);
      setBatchStatusText('');
    }
  };

  const handleQuickExportClip = async (clip: ViralClip) => {
    if (
      planLimits.exportsPerMonth > 0 &&
      subscription.exportsUsed >= planLimits.exportsPerMonth
    ) {
      setUpgradePrompt({
        feature: 'Monthly Export Limit',
        reason: `You've used all ${planLimits.exportsPerMonth} monthly exports on the ${planLimits.name} plan.`,
      });
      return;
    }
    const targetRes = planLimits.allow1080p ? '1080p' : '720p';
    notify(`Rendering ${targetRes} Short with captions, beats & SFX...`, 'info');
    try {
      const parent = projectsWithVideo.find((p) => p.id === clip.projectId);
      const { blob, extension } = await exportClipToHdVideo({
        clip,
        localVideoUrl: parent?.localVideoUrl,
        voiceoverBlob: voiceovers[clip.id]?.blob,
        resolution: targetRes,
        showWatermark: planLimits.watermarkOnExport,
        onProgress: () => {},
      });
      handleUsageIncrement('export');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${clip.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 40)}-${targetRes}.${extension}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      notify(`${targetRes} Short downloaded.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Quick export failed.', 'error');
    }
  };

  const handleFetchTrends = async (niche: string, platform: PublishPlatform) => {
    setTrendsNiche(niche);
    setIsLoadingTrends(true);
    setTrendsError(null);
    try {
      const res = await fetch('/api/ai/trending-topics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ niche, platform }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load viral trends.');
      setTrendTopics(data.topics || []);
      setTrendSources(data.sources || []);
    } catch (err) {
      setTrendsError(err instanceof Error ? err.message : 'Failed to load viral trends.');
    } finally {
      setIsLoadingTrends(false);
    }
  };

  const handleBuildShortFromTrend = async (topic: TrendingTopicItem, niche: string) => {
    setCreatingTopicId(topic.id);
    try {
      const res = await fetch('/api/ai/script-from-trend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.topic,
          angle: topic.angle,
          hookExample: topic.hookExample,
          niche,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to build Short from trend.');

      const nowIso = new Date().toISOString();
      const projectId = `proj_${Date.now()}`;
      const clipId = `clip_${Date.now()}_0`;
      const ownerId = user?.uid || 'local';

      const newClip: ViralClip = {
        ...data,
        id: clipId,
        projectId,
        ownerId,
        sfxPack: 'viral_hits',
        sfxVolume: 0.65,
        status: 'ready',
        backdropUrl: pickBackdropForClip(clipId),
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };

      const newProject: ProjectItem = {
        id: projectId,
        ownerId,
        sourceType: 'trend',
        title: `Trend Short: ${topic.topic}`,
        channelName: `${niche} Radar`,
        durationSec: newClip.endSec,
        summary: topic.whyNow,
        clipCount: 1,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };

      await persistNewProjectAndClips(newProject, [newClip], false);
      setActiveClipId(newClip.id);
      setActiveView('studio');
      notify('Trend Short generated with viral hooks, captions & SFX.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to build Short.', 'error');
    } finally {
      setCreatingTopicId(null);
    }
  };

  const handleConnectYouTube = async () => {
    try {
      const res = await fetch('/api/oauth/youtube/url');
      const data = await res.json();
      if (!res.ok || !data.url) {
        notify(
          data.error ||
            'Add YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in Settings -> Secrets first.',
          'error'
        );
        return;
      }
      const popup = window.open(data.url, 'clippulse_youtube_oauth', 'width=560,height=680');
      if (!popup) {
        notify('Please allow popups for this site to connect your YouTube channel.', 'error');
      }
    } catch {
      notify('Unable to initiate YouTube channel sign-in.', 'error');
    }
  };

  const handleDisconnectYouTube = async () => {
    const headers: Record<string, string> = { 'X-Requested-With': 'ClipPulse' };
    if (ytSessionTokenRef.current) {
      headers.Authorization = `Bearer ${ytSessionTokenRef.current}`;
    }
    await fetch('/api/oauth/youtube/disconnect', {
      method: 'POST',
      headers,
    });
    ytSessionTokenRef.current = null;
    setYoutubeConnected(false);
    setYoutubeChannel(null);
    notify('Disconnected YouTube channel.', 'info');
  };

  const handleSaveAutomationRule = (nextRule: AutomationRule) => {
    const updated: AutomationRule = {
      ...nextRule,
      ownerId: user?.uid || 'local',
      updatedAtIso: new Date().toISOString(),
    };
    setAutomationRule(updated);
    if (user) {
      void saveAutomationRuleInCloud(user.uid, updated);
    }
  };

  const handleConfirmPublishToYouTube = async (opts: {
    title: string;
    description: string;
    privacy: PrivacyStatus;
    tags: string[];
    publishAt?: string;
  }) => {
    if (!publishModalClip) return;
    setIsPublishing(true);
    setPublishError(null);
    setPublishProgressLabel('Rendering 1080×1920 HD Short with captions, SFX and music...');
    setPublishProgressPercent(5);

    try {
      const data = await uploadSingleClipToYouTube({
        clip: publishModalClip,
        title: opts.title,
        description: opts.description,
        privacy: opts.privacy,
        tags: opts.tags,
        publishAt: opts.publishAt,
        onRenderProgress: (pct) => setPublishProgressPercent(Math.round(pct * 0.75)),
        onStage: (label) => {
          setPublishProgressLabel(label);
          if (label.startsWith('Uploading')) setPublishProgressPercent(84);
        },
      });

      setPublishProgressPercent(100);
      const ytUrl = data.youtubeUrl || '';
      const finalStatus = data.status === 'scheduled' ? 'scheduled' : 'published';

      setClips((prev) =>
        prev.map((c) =>
          c.id === publishModalClip.id ? { ...c, status: finalStatus, publishedUrl: ytUrl } : c
        )
      );
      if (user) {
        await markClipPublishedInCloud(user.uid, publishModalClip.id, ytUrl);
        if (publishModalJobId) {
          await updatePublishJobResultInCloud(user.uid, publishModalJobId, {
            status: finalStatus,
            youtubeVideoId: data.youtubeVideoId,
            youtubeUrl: ytUrl,
          });
        }
      } else if (publishModalJobId) {
        setPublishQueue((prev) =>
          prev.map((j) =>
            j.id === publishModalJobId
              ? {
                  ...j,
                  status: finalStatus,
                  scheduledFor: opts.publishAt || j.scheduledFor,
                  youtubeVideoId: data.youtubeVideoId,
                  youtubeUrl: ytUrl,
                }
              : j
          )
        );
      }

      notify(
        finalStatus === 'scheduled'
          ? 'Short scheduled on your YouTube channel! YouTube will auto-publish it at your selected time.'
          : 'Short published live to your YouTube channel!',
        'success'
      );
      setPublishModalClip(null);
      setPublishModalJobId(null);
      setPublishModalInitialSchedule(undefined);
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : 'Publishing failed.');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleDeleteClip = async (clipId: string) => {
    setClips((prev) => prev.filter((c) => c.id !== clipId));
    if (activeClipId === clipId) setActiveClipId(null);
    if (user) {
      await deleteClipFromCloud(user.uid, clipId);
    }
    notify('Clip removed from library.', 'info');
  };

  const handleDeleteJob = async (jobId: string) => {
    setPublishQueue((prev) => prev.filter((j) => j.id !== jobId));
    if (user) {
      await deletePublishJobFromCloud(user.uid, jobId);
    }
  };

  const navItems: Array<{
    id: WorkspaceView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'discover', label: 'Discover YouTube', icon: Compass },
    { id: 'clipper', label: 'Viral Clipper', icon: Scissors },
    { id: 'studio', label: 'Pro Studio', icon: Sliders },
    { id: 'trends', label: 'Trend Radar', icon: Flame },
    { id: 'autopublish', label: 'Auto-Publish', icon: Youtube },
    { id: 'library', label: 'Saved Library', icon: FolderOpen },
    { id: 'pricing', label: 'Plans & Billing', icon: Crown },
  ];

  return (
    <div className="min-h-screen bg-[#090B0F] text-[#F8FAFC] flex">
      {/* Left 240px Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[240px] bg-[#0D1016] border-r border-[#222733] flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-[#222733]">
          <button
            type="button"
            onClick={() => setActiveView('discover')}
            className="flex items-center gap-2 text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-[var(--font-display)]"
          >
            <span className="w-2 h-5 rounded-sm bg-[#E11D48] shrink-0" aria-hidden="true" />
            <span>ClipPulse</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-[#94A3B8] hover:text-white"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
                  setMobileMenuOpen(false);
                  if (item.id === 'trends' && trendTopics.length === 0 && !isLoadingTrends) {
                    void handleFetchTrends(trendsNiche, 'youtube_shorts');
                  }
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#161B26] text-white'
                    : 'text-[#94A3B8] hover:text-white hover:bg-[#11141B]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 ${active ? 'text-[#E11D48]' : 'text-[#64748B]'}`} />
                  <span>{item.label}</span>
                </span>
                {item.id === 'library' && clips.length > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
                    {clips.length}
                  </span>
                )}
                {item.id === 'autopublish' && publishQueue.length > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-[#E11D48]">
                    {publishQueue.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Compact Plan & Monthly Quota Meter */}
        <div className="px-4 py-3 border-t border-[#1A1F2B] space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white">{planLimits.name}</span>
            <button
              type="button"
              onClick={() => {
                setActiveView('pricing');
                setMobileMenuOpen(false);
              }}
              className="text-[11px] font-medium text-[#E11D48] hover:text-[#FB7185] transition-colors"
            >
              {subscription.plan === 'agency' ? 'Manage' : 'Upgrade'}
            </button>
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#94A3B8]">
            {formatLimitRemaining(subscription.extractionsUsed, planLimits.extractionsPerMonth)} AI clips
          </div>
          {planLimits.extractionsPerMonth > 0 && (
            <div className="h-1 w-full rounded-full bg-[#181C26] overflow-hidden">
              <div
                className="h-full bg-[#E11D48] transition-all"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((subscription.extractionsUsed / planLimits.extractionsPerMonth) * 100)
                  )}%`,
                }}
              />
            </div>
          )}
        </div>

        {/* Bottom Workspace Account / Cloud Sync */}
        <div className="p-4 border-t border-[#222733] space-y-3">
          {user ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Creator'}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover border border-[#222733] shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-[#1C212C] flex items-center justify-center text-xs font-semibold text-white shrink-0">
                    {(user.displayName || user.email || 'C').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white truncate">
                    {user.displayName || 'Creator'}
                  </div>
                  <div className="text-[11px] text-[#64748B] truncate">Cloud Sync Active</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleGoogleSignOut}
                title="Sign out"
                className="p-1.5 text-[#64748B] hover:text-white transition-colors shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] text-[#94A3B8] leading-snug">
                Sign in to save clips & autopilot schedules to the cloud.
              </p>
              <button
                type="button"
                disabled={isSigningIn}
                onClick={handleGoogleSignIn}
                className="w-full flex items-center justify-center gap-2.5 px-3 py-2 rounded-lg bg-[#FAFAFA] text-[#090B0F] hover:bg-[#E4E4E7] text-xs font-semibold transition-colors disabled:opacity-60"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-[240px] flex flex-col min-w-0">
        {/* Clean Contextual Top Bar */}
        <header className="sticky top-0 z-30 h-16 px-6 bg-[#090B0F]/92 backdrop-blur-sm border-b border-[#222733] flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#94A3B8] hover:text-white"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-[#64748B] whitespace-nowrap">Studio</span>
              <span className="text-[#343C4E]" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-white truncate">{VIEW_LABELS[activeView]}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {youtubeConnected && youtubeChannel && (
              <button
                type="button"
                onClick={() => setActiveView('autopublish')}
                className="hidden sm:inline-flex items-center gap-2 text-xs text-[#CBD5E1] hover:text-white whitespace-nowrap"
              >
                <Youtube className="w-3.5 h-3.5 text-[#E11D48]" />
                <span className="max-w-[160px] truncate">{youtubeChannel.title}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveView('clipper')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] hover:bg-[#E4E4E7] text-[#090B0F] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Viral Short</span>
            </button>
          </div>
        </header>

        {/* Active Workspace Viewport */}
        <main className="flex-1 p-6 lg:p-8">
          {activeView === 'discover' && (
            <YouTubeDiscoverView
              youtubeConnected={youtubeConnected}
              isExtracting={isExtracting}
              extractingVideoId={extractingVideoId}
              remainingExtractionsText={formatLimitRemaining(
                subscription.extractionsUsed,
                planLimits.extractionsPerMonth
              )}
              planName={planLimits.name}
              onOpenPricing={() => setActiveView('pricing')}
              onCreateManualVideoProject={handleCreateManualVideoProject}
              onClipVideo={handleClipDiscoveredVideo}
            />
          )}

          {activeView === 'clipper' && (
            <ClipperView
              projects={projectsWithVideo}
              clips={clips}
              activeProjectId={activeProjectId}
              aiHealth={aiHealth}
              isExtracting={isExtracting}
              extractionStage={extractionStage}
              extractionError={extractionError}
              onExtractFromYouTube={handleExtractFromYouTube}
              onExtractFromLocalUpload={handleExtractFromLocalUpload}
              onSelectProject={setActiveProjectId}
              onOpenClipInStudio={(clip) => {
                setActiveClipId(clip.id);
                setActiveView('studio');
              }}
              onQueueClip={handleQueueClip}
              onQuickExportClip={handleQuickExportClip}
              onGoToDiscover={() => setActiveView('discover')}
            />
          )}

          {activeView === 'studio' && (
            <StudioView
              clip={activeClip}
              project={activeClipProject}
              allClips={clips}
              youtubeConnected={youtubeConnected}
              voiceover={activeClip ? voiceovers[activeClip.id] || null : null}
              planLimits={planLimits}
              subscription={subscription}
              onUsageIncrement={(kind) => handleUsageIncrement(kind)}
              onRequestUpgrade={(reason, feature) => setUpgradePrompt({ feature, reason })}
              onVoiceoverGenerated={handleVoiceoverGenerated}
              onSelectClip={(c) => setActiveClipId(c.id)}
              onUpdateClip={handleUpdateClip}
              onAttachLocalVideo={(projectId, file) => {
                const objectUrl = URL.createObjectURL(file);
                setLocalVideoUrls((prev) => {
                  const existing = prev[projectId];
                  if (existing) URL.revokeObjectURL(existing);
                  return { ...prev, [projectId]: objectUrl };
                });
                notify(
                  `Attached "${file.name}" — full pixel-burned 1080p HD export unlocked for this project.`,
                  'success'
                );
              }}
              onCreateManualVideoProject={handleCreateManualVideoProject}
              onOpenPublishModal={(clip) => {
                setPublishError(null);
                setPublishModalJobId(null);
                setPublishModalInitialSchedule(undefined);
                setPublishModalClip(clip);
              }}
              onQueueClip={handleQueueClip}
              onGoToClipper={() => setActiveView('clipper')}
              onNotify={notify}
            />
          )}

          {activeView === 'trends' && (
            <TrendsView
              topics={trendTopics}
              sources={trendSources}
              activeNiche={trendsNiche}
              isLoading={isLoadingTrends}
              creatingTopicId={creatingTopicId}
              error={trendsError}
              onFetchTrends={handleFetchTrends}
              onBuildShortFromTrend={handleBuildShortFromTrend}
            />
          )}

          {activeView === 'autopublish' && (
            <AutoPublishView
              youtubeConfigured={youtubeConfigured}
              youtubeConnected={youtubeConnected}
              youtubeChannel={youtubeChannel}
              oauthRedirectUri={oauthRedirectUri}
              oauthError={youtubeOAuthError}
              automationRule={automationRule}
              publishQueue={publishQueue}
              clips={clips}
              isRunningBatch={isRunningBatch}
              batchStatusText={batchStatusText}
              onConnectYouTube={handleConnectYouTube}
              onDisconnectYouTube={handleDisconnectYouTube}
              onSaveAutomationRule={handleSaveAutomationRule}
              onUpdateJobSchedule={handleUpdateJobSchedule}
              onAutoAssignPeakSlots={handleAutoAssignPeakSlots}
              onRunAutopilotBatch={handleRunAutopilotBatch}
              onPublishJobNow={(job, openInScheduleMode) => {
                const linked = clips.find((c) => c.id === job.clipId);
                if (!linked) {
                  notify('Original clip was removed from library.', 'error');
                  return;
                }
                setPublishError(null);
                setPublishModalJobId(job.id);
                setPublishModalInitialSchedule(
                  openInScheduleMode
                    ? job.scheduledFor || computeUpcomingPeakSlots(1)[0]
                    : undefined
                );
                setPublishModalClip(linked);
              }}
              onDeleteJob={handleDeleteJob}
              onOpenClipInStudio={(clip) => {
                setActiveClipId(clip.id);
                setActiveView('studio');
              }}
            />
          )}

          {activeView === 'library' && (
            <LibraryView
              projects={projectsWithVideo}
              clips={clips}
              onOpenClipInStudio={(clip) => {
                setActiveClipId(clip.id);
                setActiveView('studio');
              }}
              onQuickExportClip={handleQuickExportClip}
              onDeleteClip={handleDeleteClip}
              onGoToClipper={() => setActiveView('clipper')}
            />
          )}

          {activeView === 'pricing' && (
            <PricingView
              subscription={subscription}
              isSignedIn={Boolean(user)}
              onSelectPlan={handleSelectPlan}
              onSignInPrompt={handleGoogleSignIn}
            />
          )}
        </main>
      </div>

      {/* Focused Plan Upgrade Modal */}
      {upgradePrompt && (
        <UpgradeModal
          feature={upgradePrompt.feature}
          reason={upgradePrompt.reason}
          currentPlan={subscription.plan}
          onClose={() => setUpgradePrompt(null)}
          onUpgrade={handleSelectPlan}
          onViewAllPlans={() => {
            setUpgradePrompt(null);
            setActiveView('pricing');
          }}
        />
      )}

      {/* Explicit YouTube Upload & Scheduling Confirmation Modal */}
      {publishModalClip && (
        <PublishConfirmModal
          clip={publishModalClip}
          channel={youtubeChannel}
          defaultPrivacy={automationRule.defaultPrivacy}
          initialScheduledFor={publishModalInitialSchedule}
          isBusy={isPublishing}
          progressLabel={publishProgressLabel}
          progressPercent={publishProgressPercent}
          error={publishError}
          onClose={() => {
            if (!isPublishing) {
              setPublishModalClip(null);
              setPublishModalJobId(null);
              setPublishModalInitialSchedule(undefined);
            }
          }}
          onConfirm={handleConfirmPublishToYouTube}
        />
      )}

      {/* Non-blocking Workspace Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm bg-[#11141B] border border-[#222733] rounded-lg px-4 py-3 shadow-xl flex items-center gap-2.5 text-xs text-white">
          {toast.tone === 'success' && (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          {toast.tone === 'error' && <AlertCircle className="w-4 h-4 text-[#E11D48] shrink-0" />}
          {toast.tone === 'info' && <Info className="w-4 h-4 text-[#94A3B8] shrink-0" />}
          <span className="leading-snug">{toast.message}</span>
        </div>
      )}
    </div>
  );
}

function readLocalVideoDuration(objectUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.src = objectUrl;
    v.onloadedmetadata = () => {
      const dur = Number.isFinite(v.duration) && v.duration > 0 ? Math.round(v.duration) : 180;
      resolve(dur);
    };
    v.onerror = () => resolve(180);
  });
}

export default function App() {
  return (
    <ErrorBoundary>
      <ClipPulseWorkspace />
    </ErrorBoundary>
  );
}
