import React, { useState } from 'react';
import { Check, Crown, ArrowRight } from 'lucide-react';
import type { BillingCycle, PlanTier, UserSubscriptionProfile } from '../types';
import { formatLimitRemaining, PLAN_CATALOG, PLAN_ORDER } from '../lib/plans';

interface PricingViewProps {
  subscription: UserSubscriptionProfile;
  isSignedIn: boolean;
  onSelectPlan: (tier: PlanTier, cycle: BillingCycle) => void;
  onSignInPrompt: () => void;
}

const COMPARISON_ROWS: Array<{
  label: string;
  free: string;
  pro: string;
  agency: string;
}> = [
  {
    label: 'AI YouTube Clip Extractions / mo',
    free: '3 videos',
    pro: '30 videos',
    agency: 'Unlimited',
  },
  {
    label: 'Max Shorts Generated per Video',
    free: 'Up to 3 clips',
    pro: 'Up to 5 clips',
    agency: 'Up to 5 clips',
  },
  {
    label: 'Multi-Track Manual Editor & Facecam',
    free: 'Included (5 tracks)',
    pro: 'Included (5 tracks)',
    agency: 'Included (5 tracks)',
  },
  {
    label: 'Export Quality & Watermark',
    free: '720p · ClipPulse mark',
    pro: '1080p HD · Watermark-free',
    agency: '1080p HD · Watermark-free',
  },
  {
    label: 'HD Video Exports / mo',
    free: '5 exports',
    pro: '60 exports',
    agency: 'Unlimited',
  },
  {
    label: 'AI Studio Voiceovers (Sarvam v3)',
    free: '2 / month',
    pro: '25 / month',
    agency: 'Unlimited',
  },
  {
    label: 'AI Viral Hook & Script Rewriter',
    free: 'Locked',
    pro: 'Included',
    agency: 'Included',
  },
  {
    label: 'YouTube Shorts Autopilot Queue',
    free: 'Manual publish only',
    pro: '20 queued jobs',
    agency: 'Unlimited queue',
  },
];

export const PricingView: React.FC<PricingViewProps> = ({
  subscription,
  isSignedIn,
  onSelectPlan,
  onSignInPrompt,
}) => {
  const [cycle, setCycle] = useState<BillingCycle>(subscription.billingCycle || 'monthly');
  const activePlan = PLAN_CATALOG[subscription.plan];

  const quotaBars = [
    {
      label: 'AI Video Extractions',
      used: subscription.extractionsUsed,
      limit: activePlan.extractionsPerMonth,
    },
    {
      label: 'HD Video Exports',
      used: subscription.exportsUsed,
      limit: activePlan.exportsPerMonth,
    },
    {
      label: 'AI Studio Voiceovers',
      used: subscription.voiceoversUsed,
      limit: activePlan.voiceoversPerMonth,
    },
  ];

  return (
    <div className="max-w-[1200px] mx-auto space-y-8">
      {/* Header & Billing Cadence Switch */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#222733] pb-6">
        <div className="max-w-2xl space-y-1.5">
          <h1 className="text-2xl lg:text-[28px] font-bold text-white tracking-tight">
            Plans & Usage Limits
          </h1>
          <p className="text-sm text-[#94A3B8] leading-relaxed">
            Every plan includes the 5-track manual editor, Creator Facecam studio, and custom MP3 beats. Upgrade when you need higher monthly AI quotas, watermark-free 1080p HD exports, AI Viral Hook Rewrites, and YouTube Autopilot.
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-[#11141B] border border-[#222733] rounded-lg self-start shrink-0">
          {(
            [
              { id: 'monthly', label: 'Monthly' },
              { id: 'yearly', label: 'Yearly · Save 20%' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setCycle(opt.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                cycle === opt.id ? 'bg-[#FAFAFA] text-[#090B0F] font-semibold' : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>

      {/* Current Monthly Usage Strip */}
      <section className="bg-[#11141B] border border-[#222733] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Crown className="w-4 h-4 text-[#E11D48]" />
            <span>Current Plan: {activePlan.name}</span>
            <span className="text-xs font-mono text-[#64748B] font-normal">
              · Period {subscription.periodKey}
            </span>
          </div>
          {!isSignedIn && (
            <button
              type="button"
              onClick={onSignInPrompt}
              className="text-xs font-medium text-[#38BDF8] hover:underline"
            >
              Sign in with Google to sync plan across devices
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {quotaBars.map((item) => {
            const unlimited = item.limit < 0;
            const pct = unlimited ? 18 : Math.min(100, Math.round((item.used / Math.max(1, item.limit)) * 100));
            const nearCap = !unlimited && pct >= 85;
            return (
              <div key={item.label} className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#CBD5E1]">{item.label}</span>
                  <span className="font-mono tabular-nums text-[#94A3B8]">
                    {unlimited
                      ? `${item.used} used · Unlimited`
                      : `${item.used} / ${item.limit} (${formatLimitRemaining(item.used, item.limit)})`}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#090B0F] overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      nearCap ? 'bg-[#E11D48]' : unlimited ? 'bg-emerald-500' : 'bg-[#FAFAFA]'
                    }`}
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Audience-Named Plan Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
        {PLAN_ORDER.map((tierId) => {
          const plan = PLAN_CATALOG[tierId];
          const price = cycle === 'yearly' ? plan.yearlyPriceUsd : plan.monthlyPriceUsd;
          const isCurrent = subscription.plan === tierId;
          const isFeatured = Boolean(plan.recommended);

          return (
            <article
              key={tierId}
              className={`rounded-xl p-6 flex flex-col justify-between border transition-colors ${
                isFeatured
                  ? 'bg-[#131823] border-[#E11D48]/60'
                  : 'bg-[#11141B] border-[#222733]'
              }`}
            >
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#94A3B8]">
                    <span>{plan.audience}</span>
                    {isFeatured && <span className="font-medium text-[#FDA4AF]">Most Popular</span>}
                  </div>
                  <h2 className="text-xl font-bold text-white">{plan.name}</h2>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">{plan.tagline}</p>
                </div>

                <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                  <span className="text-3xl font-bold text-white">${price}</span>
                  <span className="text-xs text-[#64748B]">
                    / month{cycle === 'yearly' && price > 0 ? ' · billed yearly' : ''}
                  </span>
                </div>

                <ul className="space-y-2.5 pt-2 border-t border-[#1F2533] text-xs text-[#CBD5E1]">
                  {plan.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-6">
                <button
                  type="button"
                  disabled={isCurrent}
                  onClick={() => onSelectPlan(tierId, cycle)}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                    isCurrent
                      ? 'bg-[#1C212C] text-[#94A3B8] cursor-default'
                      : isFeatured
                        ? 'bg-[#E11D48] hover:bg-[#F43F5E] text-white'
                        : 'bg-[#FAFAFA] hover:bg-white text-[#090B0F]'
                  }`}
                >
                  <span>
                    {isCurrent ? 'Active Plan' : tierId === 'free' ? 'Switch to Starter' : `Activate ${plan.name}`}
                  </span>
                  {!isCurrent && <ArrowRight className="w-3.5 h-3.5" />}
                </button>
              </div>
            </article>
          );
        })}
      </section>

      {/* Concrete Comparison Matrix */}
      <section className="bg-[#11141B] border border-[#222733] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#222733]">
          <h3 className="text-sm font-semibold text-white">Plan Limits Comparison</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#222733] text-[#94A3B8] bg-[#0D1016]">
                <th className="py-3 px-5 font-medium">Capability</th>
                <th className="py-3 px-4 font-medium">Starter</th>
                <th className="py-3 px-4 font-medium text-white">Creator Pro</th>
                <th className="py-3 px-4 font-medium">Agency Studio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1F2B] font-mono tabular-nums">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.label} className="hover:bg-[#141924]/70">
                  <td className="py-3 px-5 font-sans text-[#CBD5E1]">{row.label}</td>
                  <td className="py-3 px-4 text-[#94A3B8]">{row.free}</td>
                  <td className="py-3 px-4 text-white font-medium">{row.pro}</td>
                  <td className="py-3 px-4 text-emerald-300">{row.agency}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
