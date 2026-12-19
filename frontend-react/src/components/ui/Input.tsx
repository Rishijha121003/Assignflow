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
          <label htmlFor={inputId} className="text-xs font-semibold text-[#181A33]">
            {label}
          </label>
        ) : null}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error && errorId ? errorId : undefined}
          className={cn(
            "h-11 sm:h-10 w-full rounded-[12px] border bg-[#F4F6FB]/70 px-3.5 text-base sm:text-sm text-[#181A33] placeholder:text-[#5C6278]/70 outline-none transition-all focus:bg-white",
            error
              ? "border-red-400 focus:ring-3 focus:ring-red-500/20"
              : "border-[#E4E8F2] focus:border-[#5B52E5] focus:ring-3 focus:ring-[#5B52E5]/15",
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
