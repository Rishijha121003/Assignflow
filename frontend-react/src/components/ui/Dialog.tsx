import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils/cn";

interface DialogProps {
  open: boolean;
  onClose?: () => void;
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  dismissible?: boolean;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  className,
  bodyClassName,
  dismissible = true,
}: DialogProps) {
  useEffect(() => {
    if (!open || !dismissible || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, dismissible, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => {
        if (dismissible && onClose) onClose();
      }}
    >
      <div
        className={cn(
          "af-glass-card relative my-auto flex w-full max-w-md flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] p-4 sm:p-6 shadow-2xl",
          className
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {dismissible && onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="absolute right-2 top-2 sm:right-3 sm:top-3 inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-[#F5F8FF] hover:text-[#111B3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3478F6] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
        {title ? (
          <h2 className="pr-10 text-lg font-bold text-slate-900 break-words [overflow-wrap:anywhere]">
            {title}
          </h2>
        ) : null}
        {description ? (
          <p className="mt-1 pr-10 text-sm text-slate-500 break-words [overflow-wrap:anywhere]">
            {description}
          </p>
        ) : null}
        <div className={cn("min-h-0 flex-1 overflow-y-auto", title || description ? "mt-4" : "", bodyClassName)}>
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}

