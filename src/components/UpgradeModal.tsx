import React from 'react';
import { X, Crown, Check, ArrowRight } from 'lucide-react';
import type { BillingCycle, PlanTier } from '../types';
import { PLAN_CATALOG } from '../lib/plans';

interface UpgradeModalProps {
  feature: string;
  reason: string;
  currentPlan: PlanTier;
  onClose: () => void;
  onUpgrade: (tier: PlanTier, cycle: BillingCycle) => void;
  onViewAllPlans: () => void;
}

export const UpgradeModal: React.FC<UpgradeModalProps> = ({
  feature,
  reason,
  currentPlan,
  onClose,
  onUpgrade,
  onViewAllPlans,
}) => {
  const targetTier: PlanTier = currentPlan === 'free' ? 'pro' : 'agency';
  const targetPlan = PLAN_CATALOG[targetTier];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#11141B] border border-[#222733] rounded-xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#222733] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Crown className="w-4 h-4 text-[#E11D48]" />
            <h2 className="text-sm font-semibold text-white">Unlock {feature}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upgrade dialog"
            className="p-1 text-[#94A3B8] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <p className="text-xs text-[#CBD5E1] leading-relaxed">{reason}</p>

          <div className="p-4 rounded-lg bg-[#090B0F] border border-[#E11D48]/45 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-white">{targetPlan.name}</div>
                <div className="text-[11px] text-[#94A3B8]">{targetPlan.audience}</div>
              </div>
              <div className="font-mono tabular-nums text-right">
                <span className="text-xl font-bold text-white">${targetPlan.monthlyPriceUsd}</span>
                <span className="text-[11px] text-[#64748B]">/mo</span>
              </div>
            </div>

            <ul className="space-y-1.5 text-xs text-[#CBD5E1]">
              {targetPlan.highlights.slice(0, 4).map((h) => (
                <li key={h} className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onViewAllPlans}
              className="px-3 py-2 text-xs font-medium text-[#94A3B8] hover:text-white"
            >
              Compare All Plans
            </button>
            <button
              type="button"
              onClick={() => onUpgrade(targetTier, 'monthly')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#E11D48] hover:bg-[#F43F5E] text-white text-xs font-semibold transition-colors"
            >
              <span>Activate {targetPlan.name}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
