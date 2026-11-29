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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => {
        if (dismissible && onClose) onClose();
      }}
    >
      <div
        className={cn(
          "af-glass-card w-full max-w-md p-6 shadow-2xl relative",
          className
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {dismissible && onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-[#F5F8FF] hover:text-[#111B3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3478F6] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
        {title ? <h2 className="pr-8 text-lg font-bold text-slate-900 break-words">{title}</h2> : null}
        {description ? <p className="mt-1 text-sm text-slate-500">{description}</p> : null}
        <div className={cn(title || description ? "mt-4" : "", bodyClassName)}>{children}</div>
      </div>
    </div>,
    document.body
  );
}

