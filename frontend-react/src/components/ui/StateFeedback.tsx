import type { ReactNode } from "react";
import { CloudOff, Inbox, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { Button } from "./Button";

export function LoadingState({ message = "Loading..." }: { message?: string }) {
  return (
    <div role="status" className="flex flex-col items-center justify-center gap-3 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#EAE8FE] text-[#5B52E5]">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
      <p className="text-sm font-medium text-[#5C6278]">{message}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 py-12 px-4 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#EAE8FE] text-[#5B52E5]">
        {icon ?? <Inbox className="h-6 w-6" />}
      </div>
      <h3 className="font-display text-[17px] font-semibold text-[#181A33]">{title}</h3>
      {description ? <p className="max-w-sm text-xs sm:text-sm text-[#5C6278]">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-2.5 py-12 px-4 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#FEF3C7] text-[#B45309]">
        <CloudOff className="h-6 w-6" />
      </div>
      <h3 className="font-display text-[17px] font-semibold text-[#181A33]">{title}</h3>
      <p className="max-w-md text-xs sm:text-sm text-[#5C6278]">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-2">
          Try Again
        </Button>
      ) : null}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "emerald" | "blue" | "amber" | "red" | "lavender" | "mint" | "peach";
  className?: string;
}) {
  const tones = {
    neutral: "bg-[#EEF1F8] text-[#5C6278]",
    emerald: "bg-[#E0F7E6] text-[#116530]",
    mint: "bg-[#E0F7E6] text-[#116530]",
    blue: "bg-[#E1F2FE] text-[#1E4E8C]",
    lavender: "bg-[#EAE8FE] text-[#5B52E5]",
    peach: "bg-[#FCE9DC] text-[#9A3D08]",
    amber: "bg-[#FEF3C7] text-[#B45309]",
    red: "bg-red-50 text-red-700 border border-red-200/80",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-medium leading-[16px] whitespace-nowrap",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
