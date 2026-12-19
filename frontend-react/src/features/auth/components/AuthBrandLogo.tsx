import { cn } from "@/lib/utils/cn";

interface AuthBrandLogoProps {
  variant?: "light" | "inverse";
  showVersion?: boolean;
  showTagline?: boolean;
  className?: string;
}

export function AuthBrandLogo({
  variant = "light",
  showVersion = false,
  showTagline = false,
  className,
}: AuthBrandLogoProps) {
  const isInverse = variant === "inverse";
  const iconColor = isInverse ? "#FFFFFF" : "#6D5CE7";

  return (
    <div
      className={cn(
        "inline-flex items-center",
        isInverse ? "gap-3.5" : "gap-2.5",
        className
      )}
    >
      {/* Open-book + graduation-cap academic emblem matching AssignFlow 2.0 */}
      <svg
        width={isInverse ? 48 : 34}
        height={isInverse ? 44 : 32}
        viewBox="0 0 48 44"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Graduation cap above book */}
        <path
          d="M24 3L39 9.5L24 16L9 9.5L24 3Z"
          fill={iconColor}
          fillOpacity={isInverse ? 1 : 0.92}
        />
        <path
          d="M15 12.2V16.8C15 18.8 19 20.5 24 20.5C29 20.5 33 18.8 33 16.8V12.2L24 16L15 12.2Z"
          fill={iconColor}
          fillOpacity={isInverse ? 0.85 : 0.78}
        />
        <path
          d="M38.5 10.2V17.5"
          stroke={iconColor}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="38.5" cy="18.8" r="1.8" fill={iconColor} />
        {/* Open book pages */}
        <path
          d="M6.5 19.5C11.5 19.5 18.5 20.8 24 24.5C29.5 20.8 36.5 19.5 41.5 19.5C42.3 19.5 43 20.2 43 21V36.5C43 37.3 42.3 38 41.5 38C36 38 29.2 39.2 24 42C18.8 39.2 12 38 6.5 38C5.7 38 5 37.3 5 36.5V21C5 20.2 5.7 19.5 6.5 19.5Z"
          stroke={iconColor}
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path
          d="M24 24.5V41.5"
          stroke={iconColor}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M10.5 26C14 26 17.5 26.8 20.5 28.4"
          stroke={iconColor}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeOpacity={isInverse ? 0.78 : 0.65}
        />
        <path
          d="M10.5 31.2C14 31.2 17.5 32 20.5 33.4"
          stroke={iconColor}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeOpacity={isInverse ? 0.78 : 0.65}
        />
        <path
          d="M37.5 26C34 26 30.5 26.8 27.5 28.4"
          stroke={iconColor}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeOpacity={isInverse ? 0.78 : 0.65}
        />
        <path
          d="M37.5 31.2C34 31.2 30.5 32 27.5 33.4"
          stroke={iconColor}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeOpacity={isInverse ? 0.78 : 0.65}
        />
      </svg>

      <div className="flex flex-col">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "font-display font-bold tracking-[-0.03em] leading-none",
              isInverse ? "text-[30px] text-white" : "text-[22px] text-[#181A33]"
            )}
          >
            AssignFlow
          </span>
          {showVersion && !isInverse ? (
            <span className="inline-flex items-center rounded-full bg-[#EAE8FE] px-2.5 py-0.5 text-[11px] font-semibold text-[#5B52E5]">
              2.0
            </span>
          ) : null}
        </div>
        {showTagline && isInverse ? (
          <span className="mt-1.5 text-[14px] font-medium tracking-[0.04em] text-white/90">
            Learn &bull; Submit &bull; Excel
          </span>
        ) : null}
      </div>
    </div>
  );
}
