import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[#3478F6] text-white border border-[#3478F6] hover:bg-[#2563EB] shadow-xs",
  secondary:
    "bg-white text-[#111B3A] border border-[#E5ECFA] hover:bg-[#F5F8FF] shadow-xs",
  ghost: "bg-transparent text-slate-600 hover:bg-[#F5F8FF] hover:text-[#111B3A]",
  danger: "bg-red-600 text-white border border-red-600 hover:bg-red-700 shadow-xs",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-11 sm:min-h-0 sm:h-8 px-3 py-2 sm:py-0 text-xs rounded-lg gap-1.5",
  md: "min-h-11 sm:min-h-0 sm:h-10 px-4 py-2 sm:py-0 text-sm rounded-[10px] gap-2",
  lg: "h-11 px-5 text-sm rounded-xl gap-2",
};

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={cn(
        "inline-flex items-center justify-center font-semibold transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

