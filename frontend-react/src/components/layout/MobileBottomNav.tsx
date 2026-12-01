import { motion } from "framer-motion";
import { Activity, BookOpen, CircleUserRound, FileText, Home } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/features/auth/useAuth";

interface NavTab {
  to: string;
  label: string;
  icon: typeof Home;
  matchPaths: string[];
}

export function MobileBottomNav() {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) return null;

  const tabs: NavTab[] = [
    {
      to: "/dashboard",
      label: "Home",
      icon: Home,
      matchPaths: ["/dashboard"],
    },
    {
      to: "/classes",
      label: "Classes",
      icon: BookOpen,
      matchPaths: ["/classes"],
    },
    {
      to: "/analytics",
      label: "Overview",
      icon: Activity,
      matchPaths: ["/analytics"],
    },
    {
      to: "/assignments",
      label: "Assignments",
      icon: FileText,
      matchPaths: ["/assignments", "/submissions"],
    },
    {
      to: "/settings",
      label: "Profile",
      icon: CircleUserRound,
      matchPaths: ["/settings"],
    },
  ];

  return (
    <div className="md:hidden fixed inset-x-0 bottom-3 z-30 flex justify-center px-4 pb-[env(safe-area-inset-bottom)] pointer-events-none">
      <nav
        aria-label="Mobile bottom navigation"
        className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-slate-200/70 bg-white/95 backdrop-blur-md p-1.5 shadow-[0_12px_36px_-8px_rgba(17,27,58,0.18)]"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.matchPaths.some((p) => location.pathname.startsWith(p));
          return (
            <Link
              key={tab.to}
              to={tab.to}
              aria-label={tab.label}
              title={tab.label}
              aria-current={isActive ? "page" : undefined}
              className={`relative flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
                isActive
                  ? "text-white"
                  : "bg-[#F4F5F7] text-[#374151] hover:bg-[#EAECEF]"
              }`}
            >
              {isActive ? (
                <motion.span
                  layoutId="mobile-floating-nav-active"
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  className="absolute inset-0 rounded-full bg-[#1A1A1A] shadow-sm"
                />
              ) : null}
              <Icon className="relative z-10 h-5 w-5" strokeWidth={1.9} />
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
