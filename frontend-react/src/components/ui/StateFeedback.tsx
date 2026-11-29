import type { ReactNode } from "react";
import { AlertCircle, Inbox, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { Button } from "./Button";

export function LoadingState({ message = "Loading..." }: { message?: string }) {
  return (
    <div role="status" className="flex flex-col items-center justify-center gap-3 py-12 text-center">
      <Loader2 className="h-7 w-7 animate-spin text-[#3478F6]" />
      <p className="text-sm font-medium text-[#64748B]">{message}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF5FF] text-[#3478F6]">
        <Inbox className="h-6 w-6" />
      </div>
      <h3 className="text-base font-bold text-[#111B3A]">{title}</h3>
      {description ? <p className="max-w-sm text-sm text-[#64748B]">{description}</p> : null}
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
    <div role="alert" className="flex flex-col items-center justify-center gap-2.5 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
        <AlertCircle className="h-6 w-6" />
      </div>
      <h3 className="text-base font-bold text-[#111B3A]">{title}</h3>
      <p className="max-w-md text-sm text-[#64748B]">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-1">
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
  tone?: "neutral" | "emerald" | "blue" | "amber" | "red";
  className?: string;
}) {
  const tones = {
    neutral: "bg-slate-100 text-slate-700",
    emerald: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    blue: "bg-blue-50 text-blue-700 border border-blue-200",
    amber: "bg-amber-50 text-amber-800 border border-amber-200",
    red: "bg-red-50 text-red-700 border border-red-200",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

