import type { ReactNode } from "react";
import { Calendar } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils/cn";

interface DashboardHeaderProps {
  firstName: string;
  subtitle: string;
  actions?: ReactNode;
}

export function DashboardHeader({
  firstName,
  subtitle,
  actions,
}: DashboardHeaderProps) {
  const formattedDate = new Date().toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5">
      <div className="min-w-0">
        <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px] text-[#181A33] break-words [overflow-wrap:anywhere]">
          Welcome back, {firstName}!
        </h1>
        <p className="text-sm text-[#5C6278] mt-0.5">{subtitle}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#E4E8F2] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#181A33]">
          <Calendar className="h-3.5 w-3.5 text-[#5B52E5]" />
          <span className="font-mono tabular-nums">{formattedDate}</span>
        </div>
        {actions}
      </div>
    </div>
  );
}

export type PastelTone = "blue" | "green" | "purple" | "orange";

const PASTEL_STYLES: Record<
  PastelTone,
  {
    cardBg: string;
    iconBg: string;
    iconText: string;
    pillBg: string;
    pillText: string;
  }
> = {
  purple: {
    cardBg: "bg-[#EAE8FE] border-[#E4E8F2]",
    iconBg: "bg-[#5B52E5]",
    iconText: "text-white",
    pillBg: "bg-white",
    pillText: "text-[#5B52E5]",
  },
  blue: {
    cardBg: "bg-[#E1F2FE] border-[#E4E8F2]",
    iconBg: "bg-[#4A80E8]",
    iconText: "text-white",
    pillBg: "bg-white",
    pillText: "text-[#1E4E8C]",
  },
  orange: {
    cardBg: "bg-[#FCE9DC] border-[#E4E8F2]",
    iconBg: "bg-[#E9782D]",
    iconText: "text-white",
    pillBg: "bg-white",
    pillText: "text-[#9A3D08]",
  },
  green: {
    cardBg: "bg-[#E0F7E6] border-[#E4E8F2]",
    iconBg: "bg-[#116530]",
    iconText: "text-white",
    pillBg: "bg-white",
    pillText: "text-[#116530]",
  },
};

interface KpiCardProps {
  label: string;
  value: number | string;
  icon: ReactNode;
  tone?: PastelTone;
  meta?: string;
  to?: string;
}

export function KpiCard({
  label,
  value,
  icon,
  tone = "blue",
  meta,
  to,
}: KpiCardProps) {
  const palette = PASTEL_STYLES[tone];

  const inner = (
    <div
      className={cn(
        "rounded-[18px] border p-4 h-full flex items-center justify-between gap-3 transition-all duration-150",
        palette.cardBg,
        to && "hover:-translate-y-0.5 hover:shadow-sm"
      )}
    >
      <div className="flex flex-col gap-0.5 min-w-0">
        <span
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-[11px] shrink-0 mb-1",
            palette.iconBg,
            palette.iconText
          )}
        >
          {icon}
        </span>
        <span className="text-[12px] font-medium text-[#5C6278] truncate">{label}</span>
        <span className="font-display text-[30px] leading-[36px] font-bold text-[#181A33] tabular-nums">
          {value}
        </span>
        {meta ? (
          <span className="text-[12px] font-medium text-[#116530] truncate">{meta}</span>
        ) : null}
      </div>
    </div>
  );

  if (to) {
    return (
      <Link
        to={to}
        className="block h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5B52E5] rounded-[18px]"
      >
        {inner}
      </Link>
    );
  }

  return inner;
}

interface CircularProgressRingProps {
  percentage: number;
  label?: string;
  caption?: string;
}

export function CircularProgressRing({
  percentage,
  label = "Overall Progress",
  caption = "Keep it up!",
}: CircularProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0">
      <svg width="136" height="136" viewBox="0 0 136 136" className="-rotate-90">
        <circle
          cx="68"
          cy="68"
          r={radius}
          fill="none"
          stroke="#E4E8F2"
          strokeWidth="11"
        />
        <circle
          cx="68"
          cy="68"
          r={radius}
          fill="none"
          stroke="#5B52E5"
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-500"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
        <span className="font-display text-2xl font-bold text-[#181A33] tabular-nums">
          {clamped}%
        </span>
        <span className="text-[11px] font-medium text-[#5C6278] mt-0.5">{label}</span>
        <span className="text-[10px] text-[#5C6278]/80">{caption}</span>
      </div>
    </div>
  );
}

interface ProgressMetricRowProps {
  icon: ReactNode;
  tone: PastelTone;
  label: string;
  valueLabel: string;
  percentage: number;
  barColorClass: string;
  badgeText?: string;
}

export function ProgressMetricRow({
  icon,
  tone,
  label,
  valueLabel,
  percentage,
  barColorClass,
  badgeText,
}: ProgressMetricRowProps) {
  const palette = PASTEL_STYLES[tone];
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={cn(
              "h-8 w-8 rounded-full flex items-center justify-center shrink-0",
              palette.iconBg,
              palette.iconText
            )}
          >
            {icon}
          </span>
          <span className="text-xs sm:text-sm font-semibold text-[#181A33] truncate">{label}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-sm font-bold text-[#181A33] tabular-nums">{valueLabel}</span>
          {badgeText ? (
            <span
              className={cn(
                "rounded-full border border-[#E4E8F2] px-2 py-0.5 text-[10px] font-semibold tabular-nums",
                palette.pillBg,
                palette.pillText
              )}
            >
              {badgeText}
            </span>
          ) : null}
        </div>
      </div>
      <div className="h-2 w-full rounded-full bg-[#EEF1F8] overflow-hidden">
        <div
          className={cn("h-full rounded-full transition-all duration-500", barColorClass)}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

export interface DistributionSegment {
  label: string;
  count: number;
  barClass: string;
  dotClass: string;
}

interface StatusDistributionBarProps {
  total: number;
  segments: DistributionSegment[];
  emptyMessage?: string;
}

export function StatusDistributionBar({
  total,
  segments,
  emptyMessage = "No activity recorded yet.",
}: StatusDistributionBarProps) {
  if (total <= 0) {
    return (
      <div className="rounded-[14px] border border-dashed border-[#E4E8F2] bg-[#F4F6FB] px-4 py-4 text-center text-xs text-[#5C6278]">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="h-2.5 w-full rounded-full bg-[#EEF1F8] overflow-hidden flex">
        {segments.map((seg) => {
          if (seg.count <= 0) return null;
          const pct = Math.max(4, Math.round((seg.count / total) * 100));
          return (
            <div
              key={seg.label}
              className={cn("h-full transition-all", seg.barClass)}
              style={{ width: `${pct}%` }}
              title={`${seg.label}: ${seg.count}`}
            />
          );
        })}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {segments.map((seg) => (
          <div
            key={seg.label}
            className="rounded-[12px] border border-[#E4E8F2] bg-white px-3 py-2 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span className={cn("h-2 w-2 rounded-full shrink-0", seg.dotClass)} />
              <span className="text-xs font-medium text-[#5C6278] truncate">{seg.label}</span>
            </div>
            <span className="text-xs font-bold text-[#181A33] tabular-nums">{seg.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
