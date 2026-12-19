import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "soft";
type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[#5B52E5] text-white border border-[#5B52E5] hover:bg-[#4B42D6] shadow-xs",
  secondary:
    "bg-white text-[#181A33] border border-[#E4E8F2] hover:bg-[#EEF1F8] shadow-xs",
  soft:
    "bg-[#EAE8FE] text-[#5B52E5] border border-[#E4E8F2] hover:bg-[#5B52E5] hover:text-white",
  ghost: "bg-transparent text-[#5C6278] hover:bg-[#EEF1F8] hover:text-[#181A33]",
  danger: "bg-red-600 text-white border border-red-600 hover:bg-red-700 shadow-xs",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-10 sm:min-h-0 sm:h-8 px-3.5 py-2 sm:py-0 text-xs rounded-full gap-1.5",
  md: "min-h-11 sm:min-h-0 sm:h-10 px-4 py-2 sm:py-0 text-sm rounded-full gap-2",
  lg: "h-11 px-5 text-sm rounded-full gap-2",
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
        "inline-flex items-center justify-center font-semibold transition-colors duration-150 ease-out cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B52E5] focus-visible:ring-offset-1",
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
