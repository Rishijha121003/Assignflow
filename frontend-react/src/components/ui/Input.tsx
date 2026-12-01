import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, id, className, ...props }, ref) => {
    const inputId = id ?? props.name;
    const errorId = inputId ? `${inputId}-error` : undefined;
    return (
      <div className="flex flex-col gap-1.5">
        {label ? (
          <label htmlFor={inputId} className="text-xs font-semibold text-[#111B3A]">
            {label}
          </label>
        ) : null}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error && errorId ? errorId : undefined}
          className={cn(
            "h-11 sm:h-10 w-full rounded-[10px] border bg-white px-3.5 text-base sm:text-sm text-[#111B3A] placeholder:text-slate-400 outline-none transition-shadow",
            error
              ? "border-red-400 focus:ring-3 focus:ring-red-500/20"
              : "border-[#E5ECFA] focus:border-[#3478F6] focus:ring-3 focus:ring-[#3478F6]/20",
            className
          )}
          {...props}
        />
        {error ? (
          <p id={errorId} role="alert" className="text-xs font-medium text-red-600">
            {error}
          </p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = "Input";

