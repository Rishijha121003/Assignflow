import { Eye, EyeOff } from "lucide-react";
import { forwardRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

export interface AuthInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  id: string;
  icon: ReactNode;
  error?: string;
  passwordToggle?: boolean;
}

export const AuthInput = forwardRef<HTMLInputElement, AuthInputProps>(
  ({ label, id, icon, error, passwordToggle = false, type = "text", className, ...props }, ref) => {
    const [showPassword, setShowPassword] = useState(false);
    const resolvedType = passwordToggle ? (showPassword ? "text" : "password") : type;

    return (
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-[13px] font-semibold text-[#2A2D4F]">
          {label}
        </label>
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5C6278]"
          >
            {icon}
          </span>
          <input
            ref={ref}
            id={id}
            type={resolvedType}
            aria-invalid={error ? "true" : undefined}
            className={cn(
              "h-11 w-full rounded-[12px] border border-[#E2E6F2] bg-white pl-10 text-sm text-[#181A33] placeholder:text-[#8B92A9] transition-all shadow-[0_1px_2px_rgba(24,26,51,0.03)]",
              "focus:border-[#6D5CE7] focus:outline-none focus:ring-3 focus:ring-[#6D5CE7]/15",
              passwordToggle ? "pr-11" : "pr-3.5",
              error ? "border-red-400 focus:border-red-500 focus:ring-red-200/60" : "",
              className
            )}
            {...props}
          />
          {passwordToggle ? (
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-[#5C6278] hover:text-[#181A33] hover:bg-[#F4F6FB] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D5CE7]"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          ) : null}
        </div>
        {error ? (
          <p role="alert" className="text-xs font-medium text-red-600">
            {error}
          </p>
        ) : null}
      </div>
    );
  }
);

AuthInput.displayName = "AuthInput";
