import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils/cn";

const openDialogStack: symbol[] = [];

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
  const [dialogToken] = useState(() => Symbol("dialog"));

  useEffect(() => {
    if (!open) return;
    openDialogStack.push(dialogToken);
    return () => {
      const idx = openDialogStack.lastIndexOf(dialogToken);
      if (idx !== -1) {
        openDialogStack.splice(idx, 1);
      }
    };
  }, [open, dialogToken]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (openDialogStack[openDialogStack.length - 1] !== dialogToken) return;
      if (!dismissible || !onClose) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, dismissible, onClose, dialogToken]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#181A33]/40 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={() => {
        if (dismissible && onClose) onClose();
      }}
    >
      <div
        className={cn(
          "relative my-auto flex w-full max-w-md flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] rounded-[20px] border border-[#E4E8F2] bg-white p-4 sm:p-6 shadow-2xl",
          className
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {dismissible && onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="absolute right-2.5 top-2.5 sm:right-3.5 sm:top-3.5 inline-flex h-10 w-10 items-center justify-center rounded-full text-[#5C6278] hover:bg-[#EEF1F8] hover:text-[#181A33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B52E5] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
        {title ? (
          <h2 className="pr-10 font-display text-lg font-bold text-[#181A33] tracking-[-0.2px] break-words [overflow-wrap:anywhere]">
            {title}
          </h2>
        ) : null}
        {description ? (
          <p className="mt-1 pr-10 text-sm text-[#5C6278] break-words [overflow-wrap:anywhere]">
            {description}
          </p>
        ) : null}
        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto",
            title || description ? "mt-4 pt-3 border-t border-[#E4E8F2]" : "",
            bodyClassName
          )}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}
