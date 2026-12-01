import type { ReactNode } from "react";
import { Calendar } from "lucide-react";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/Card";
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
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-[28px] font-extrabold text-[#111B3A] tracking-tight break-words [overflow-wrap:anywhere]">
          Welcome back, {firstName}! <span aria-hidden="true">👋</span>
        </h1>
        <p className="text-sm text-[#64748B] mt-1">{subtitle}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#E5ECFA] bg-white/95 px-3.5 py-2 text-xs font-semibold text-[#111B3A] shadow-xs">
          <Calendar className="h-3.5 w-3.5 text-[#3478F6]" />
          <span>{formattedDate}</span>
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
    waveColor: string;
  }
> = {
  blue: {
    cardBg: "bg-gradient-to-br from-white via-white to-[#E8F1FF]/70",
    iconBg: "bg-[#E8F1FF]",
    iconText: "text-[#3478F6]",
    pillBg: "bg-[#E8F1FF]",
    pillText: "text-[#3478F6]",
    waveColor: "#93C5FD",
  },
  green: {
    cardBg: "bg-gradient-to-br from-white via-white to-[#E7F8F0]/75",
    iconBg: "bg-[#E7F8F0]",
    iconText: "text-[#10B981]",
    pillBg: "bg-[#E7F8F0]",
    pillText: "text-[#059669]",
    waveColor: "#6EE7B7",
  },
  purple: {
    cardBg: "bg-gradient-to-br from-white via-white to-[#F1EAFE]/75",
    iconBg: "bg-[#F1EAFE]",
    iconText: "text-[#7C3AED]",
    pillBg: "bg-[#F1EAFE]",
    pillText: "text-[#7C3AED]",
    waveColor: "#C4B5FD",
  },
  orange: {
    cardBg: "bg-gradient-to-br from-white via-white to-[#FFF1E4]/80",
    iconBg: "bg-[#FFF1E4]",
    iconText: "text-[#F97316]",
    pillBg: "bg-[#FFF1E4]",
    pillText: "text-[#EA580C]",
    waveColor: "#FDBA74",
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
    <Card
      className={cn(
        "relative overflow-hidden p-5 h-full flex flex-col justify-center transition-all",
        palette.cardBg,
        to && "hover:border-[#3478F6]/40 hover:shadow-[0_12px_28px_-6px_rgba(52,120,246,0.14)]"
      )}
    >
      <div className="relative z-10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className={cn(
              "h-12 w-12 rounded-full flex items-center justify-center shrink-0",
              palette.iconBg,
              palette.iconText
            )}
          >
            {icon}
          </div>
          <div className="min-w-0">
            <div className="text-[28px] leading-tight font-extrabold text-[#111B3A] tracking-tight">
              {value}
            </div>
            <div className="text-xs font-medium text-[#64748B] truncate mt-0.5">{label}</div>
          </div>
        </div>
        {meta ? (
          <span
            className={cn(
              "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold shrink-0 self-start",
              palette.pillBg,
              palette.pillText
            )}
          >
            {meta}
          </span>
        ) : null}
      </div>

      <svg
        aria-hidden="true"
        viewBox="0 0 180 48"
        className="pointer-events-none absolute bottom-0 right-0 h-10 w-36 opacity-45"
        preserveAspectRatio="none"
      >
        <path
          d="M0,38 C35,28 55,10 95,22 C130,32 150,8 180,14 L180,48 L0,48 Z"
          fill={palette.waveColor}
          fillOpacity="0.35"
        />
        <path
          d="M0,42 C40,32 65,16 105,26 C138,34 156,14 180,20"
          fill="none"
          stroke={palette.waveColor}
          strokeWidth="2"
        />
      </svg>
    </Card>
  );

  if (to) {
    return (
      <Link
        to={to}
        className="block h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3478F6] rounded-[20px]"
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
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0">
      <svg width="152" height="152" viewBox="0 0 152 152" className="-rotate-90">
        <defs>
          <linearGradient id="afProgressGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3478F6" />
            <stop offset="100%" stopColor="#7C3AED" />
          </linearGradient>
        </defs>
        <circle
          cx="76"
          cy="76"
          r={radius}
          fill="none"
          stroke="#E8F1FF"
          strokeWidth="12"
        />
        <circle
          cx="76"
          cy="76"
          r={radius}
          fill="none"
          stroke="url(#afProgressGrad)"
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-500"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
        <span className="text-3xl font-extrabold text-[#111B3A] tracking-tight">{clamped}%</span>
        <span className="text-[11px] font-semibold text-[#64748B] mt-0.5">{label}</span>
        <span className="text-[10px] text-slate-400">{caption}</span>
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
    <div className="space-y-2">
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
          <span className="text-xs sm:text-sm font-semibold text-[#111B3A] truncate">{label}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-sm font-extrabold text-[#111B3A]">{valueLabel}</span>
          {badgeText ? (
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                palette.pillBg,
                palette.pillText
              )}
            >
              {badgeText}
            </span>
          ) : null}
        </div>
      </div>
      <div className="h-2 w-full rounded-full bg-[#EEF3FF] overflow-hidden">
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
      <div className="rounded-xl border border-dashed border-[#E5ECFA] bg-[#F5F8FF]/70 px-4 py-4 text-center text-xs text-[#64748B]">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="h-2.5 w-full rounded-full bg-[#EEF3FF] overflow-hidden flex">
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
            className="rounded-xl border border-[#E5ECFA] bg-white/80 px-3 py-2 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span className={cn("h-2 w-2 rounded-full shrink-0", seg.dotClass)} />
              <span className="text-xs font-medium text-[#64748B] truncate">{seg.label}</span>
            </div>
            <span className="text-xs font-bold text-[#111B3A]">{seg.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
