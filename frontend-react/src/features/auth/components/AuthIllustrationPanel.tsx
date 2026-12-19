import authHero3d from "@/assets/auth-hero-3d.jpg";
import { AuthBrandLogo } from "./AuthBrandLogo";

interface AuthIllustrationPanelProps {
  side?: "left" | "right";
  reducedMotion?: boolean;
  compact?: boolean;
}

export function AuthIllustrationPanel({
  side = "right",
  reducedMotion = false,
  compact = false,
}: AuthIllustrationPanelProps) {
  const isLeft = side === "left";

  if (compact) {
    return (
      <div
        aria-label="AssignFlow academic workspace illustration"
        className="relative lg:hidden h-44 sm:h-52 w-full overflow-hidden bg-gradient-to-r from-[#7C5DFA] via-[#9D84F7] to-[#C8B8FD]"
      >
        <div
          style={{
            WebkitMaskImage: "linear-gradient(to right, transparent 0%, black 22%, black 100%)",
            maskImage: "linear-gradient(to right, transparent 0%, black 22%, black 100%)",
          }}
          className="absolute inset-y-0 right-0 w-[50%] sm:w-[54%] overflow-hidden"
        >
          <img
            src={authHero3d}
            alt="Student studying on a laptop with books, graduation cap, and backpack"
            className="h-full w-full object-cover object-[50%_76%] select-none pointer-events-none"
          />
        </div>

        <div className="relative z-10 h-full pl-4 pr-2 flex flex-col justify-center items-start max-w-[50%]">
          <AuthBrandLogo
            variant="inverse"
            showTagline
            className="scale-[0.66] sm:scale-[0.76] origin-left"
          />
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="AssignFlow academic workspace illustration"
      style={{
        transitionProperty: "transform",
        transitionDuration: reducedMotion ? "0ms" : "520ms",
        transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
      }}
      className={`hidden lg:flex absolute inset-y-0 left-0 w-1/2 z-20 flex-col items-center justify-start overflow-hidden bg-gradient-to-br from-[#C4B5FD] via-[#B49CFC] to-[#D8E7FF] will-change-transform motion-reduce:transition-none ${
        isLeft ? "translate-x-0" : "translate-x-full"
      }`}
    >
      {/* Static illustration — crisp straight edge, zero curves or parallax glitches */}
      <img
        src={authHero3d}
        alt="Student studying on a laptop with books, graduation cap, and backpack"
        className="absolute inset-0 h-full w-full object-cover object-bottom select-none pointer-events-none"
      />

      {/* Soft top gradient so white logo & tagline stay crisp */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[34%] bg-gradient-to-b from-[#9D84F7]/55 via-[#B9A4FA]/24 to-transparent"
      />

      {/* Clean Brand Overlay */}
      <div className="relative z-10 pt-10 xl:pt-12 px-6 flex flex-col items-center text-center">
        <AuthBrandLogo variant="inverse" showTagline />
      </div>
    </aside>
  );
}
