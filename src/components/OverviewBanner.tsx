import React from 'react';
import { ArrowRight } from 'lucide-react';

interface OverviewBannerProps {
  onExploreInsights: () => void;
  onQuickAdd: () => void;
}

export const OverviewBanner: React.FC<OverviewBannerProps> = ({
  onExploreInsights,
  onQuickAdd,
}) => {
  return (
    <section
      aria-label="SpendMate focus banner"
      className="relative overflow-hidden rounded-2xl border border-amber-200/80 bg-gradient-to-r from-[#FFFBEB] via-[#FEF3C7]/60 to-[#FFEDD5]/70 px-7 py-7 flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
    >
      <div className="space-y-2.5 max-w-xl">
        <p className="text-xs font-semibold tracking-wide text-[#B45309]">
          A little clarity. A lot more control.
        </p>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Your money, in focus.
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Type a quick note in plain English or Hinglish—SpendMate converts amounts to INR and categorizes every rupee automatically.
        </p>
        <div className="pt-1 flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={onQuickAdd}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#C2410C] hover:text-[#9A3412] transition-colors cursor-pointer"
          >
            Add expense from text
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onExploreInsights}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors cursor-pointer"
          >
            Explore your insights
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Crisp Geometric MateOne Mini-Card Illustration */}
      <div className="hidden sm:block shrink-0" aria-hidden="true">
        <svg
          width="210"
          height="136"
          viewBox="0 0 210 136"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <g transform="rotate(-6 105 68)">
            <rect
              x="36"
              y="14"
              width="138"
              height="104"
              rx="16"
              fill="#FFFFFF"
              stroke="#FDE68A"
              strokeWidth="1.5"
            />
            <text
              x="52"
              y="35"
              fill="#94A3B8"
              fontSize="7.5"
              fontWeight="600"
              fontFamily="Plus Jakarta Sans, sans-serif"
              letterSpacing="0.8"
            >
              SMARTER EVERY DAY
            </text>
            <rect x="54" y="66" width="14" height="24" rx="4" fill="#FDE68A" />
            <rect x="74" y="54" width="14" height="36" rx="4" fill="#FCD34D" />
            <rect x="94" y="60" width="14" height="30" rx="4" fill="#FBBF24" />
            <rect x="114" y="46" width="14" height="44" rx="4" fill="#F59E0B" />
            <rect x="134" y="40" width="14" height="50" rx="4" fill="#E57339" />
            <text
              x="52"
              y="106"
              fill="#94A3B8"
              fontSize="7"
              fontFamily="Plus Jakarta Sans, sans-serif"
            >
              Small steps. Big picture.
            </text>
          </g>
          {/* Floating ₹ Coin */}
          <circle
            cx="32"
            cy="104"
            r="17"
            fill="#F9C145"
            stroke="#FFFFFF"
            strokeWidth="2.5"
          />
          <text
            x="32"
            y="109"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="15"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            ₹
          </text>
        </svg>
      </div>
    </section>
  );
};
