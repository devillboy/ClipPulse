import type { PlanTier, UserSubscriptionProfile } from '../types';

export interface PlanDefinition {
  id: PlanTier;
  name: string;
  audience: string;
  tagline: string;
  monthlyPriceUsd: number;
  yearlyPriceUsd: number;
  extractionsPerMonth: number; // -1 = unlimited
  maxClipsPerVideo: number;
  voiceoversPerMonth: number; // -1 = unlimited
  exportsPerMonth: number; // -1 = unlimited
  allow1080p: boolean;
  watermarkOnExport: boolean;
  autopilotEnabled: boolean;
  maxQueuedJobs: number; // -1 = unlimited
  aiRewriteEnabled: boolean;
  recommended?: boolean;
  highlights: string[];
}

export type PlanLimits = PlanDefinition;

export const PLAN_CATALOG: Record<PlanTier, PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Starter',
    audience: 'For solo creators',
    tagline: 'Test AI viral clipping, 5-track manual editing, and Creator Facecam free.',
    monthlyPriceUsd: 0,
    yearlyPriceUsd: 0,
    extractionsPerMonth: 3,
    maxClipsPerVideo: 3,
    voiceoversPerMonth: 2,
    exportsPerMonth: 5,
    allow1080p: false,
    watermarkOnExport: true,
    autopilotEnabled: false,
    maxQueuedJobs: 2,
    aiRewriteEnabled: false,
    highlights: [
      '3 AI YouTube clip extractions / month',
      'Up to 3 viral clips per source video',
      '5-track manual editor, Facecam studio & MP3 beats',
      '720p HD vertical export (5 / month)',
      '2 Sarvam Bulbul v3 AI voiceovers / month',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Creator Pro',
    audience: 'For growing channels',
    tagline: 'Watermark-free 1080p exports, AI viral hook rewrites, and YouTube Autopilot.',
    monthlyPriceUsd: 19,
    yearlyPriceUsd: 15,
    extractionsPerMonth: 30,
    maxClipsPerVideo: 5,
    voiceoversPerMonth: 25,
    exportsPerMonth: 60,
    allow1080p: true,
    watermarkOnExport: false,
    autopilotEnabled: true,
    maxQueuedJobs: 20,
    aiRewriteEnabled: true,
    recommended: true,
    highlights: [
      '30 AI YouTube clip extractions / month',
      'Up to 5 viral clips per source video',
      '60 watermark-free 1080p Full HD exports / month',
      '25 Sarvam Bulbul v3 multilingual voiceovers / month',
      'AI Viral Hook Rewriter + YouTube Autopilot (20 queue)',
    ],
  },
  agency: {
    id: 'agency',
    name: 'Agency Studio',
    audience: 'For clipping teams',
    tagline: 'Unlimited extractions, exports, voiceovers, and scheduled Shorts queues.',
    monthlyPriceUsd: 49,
    yearlyPriceUsd: 39,
    extractionsPerMonth: -1,
    maxClipsPerVideo: 5,
    voiceoversPerMonth: -1,
    exportsPerMonth: -1,
    allow1080p: true,
    watermarkOnExport: false,
    autopilotEnabled: true,
    maxQueuedJobs: -1,
    aiRewriteEnabled: true,
    highlights: [
      'Unlimited AI YouTube clip extractions',
      'Unlimited watermark-free 1080p Full HD exports',
      'Unlimited Sarvam Bulbul v3 multilingual voiceovers',
      'Unlimited YouTube Autopilot queue & peak slot batching',
      'Full AI Viral Hook Rewriter & priority frontier models',
    ],
  },
};

export const PLAN_ORDER: PlanTier[] = ['free', 'pro', 'agency'];

export function getCurrentPeriodKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function createDefaultSubscription(ownerId = 'local'): UserSubscriptionProfile {
  return {
    ownerId,
    plan: 'free',
    billingCycle: 'monthly',
    periodKey: getCurrentPeriodKey(),
    extractionsUsed: 0,
    voiceoversUsed: 0,
    exportsUsed: 0,
    updatedAtIso: new Date().toISOString(),
  };
}

export function normalizeSubscriptionForCurrentMonth(
  profile: UserSubscriptionProfile
): UserSubscriptionProfile {
  const currentPeriod = getCurrentPeriodKey();
  if (profile.periodKey !== currentPeriod) {
    return {
      ...profile,
      periodKey: currentPeriod,
      extractionsUsed: 0,
      voiceoversUsed: 0,
      exportsUsed: 0,
    };
  }
  return profile;
}

export function formatLimitRemaining(used: number, max: number): string {
  if (max < 0) return 'Unlimited';
  const left = Math.max(0, max - used);
  return `${left} / ${max} left`;
}
