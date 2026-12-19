import { motion } from "framer-motion";
import {
  Award,
  CircleUserRound,
  ClipboardCheck,
  FileText,
  Home,
  LayoutGrid,
  Network,
  School,
  Users,
} from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { isValidUserRole } from "@/features/auth/roleUtils";
import { useAuth } from "@/features/auth/useAuth";

interface NavTab {
  to: string;
  label: string;
  icon: typeof Home;
  matchPaths: string[];
  exact?: boolean;
}

const ADMIN_MOBILE_TABS: NavTab[] = [
  { to: "/admin", label: "Overview", icon: LayoutGrid, matchPaths: ["/admin"], exact: true },
  { to: "/admin/units", label: "Units", icon: Network, matchPaths: ["/admin/units"] },
  { to: "/admin/teachers", label: "Teachers", icon: Users, matchPaths: ["/admin/teachers"] },
  {
    to: "/admin/classes",
    label: "Classes",
    icon: School,
    matchPaths: ["/admin/classes", "/admin/semesters"],
  },
  { to: "/settings", label: "Profile", icon: CircleUserRound, matchPaths: ["/settings", "/profile"] },
];

const TEACHER_MOBILE_TABS: NavTab[] = [
  { to: "/dashboard", label: "Overview", icon: Home, matchPaths: ["/dashboard"] },
  { to: "/classes", label: "Classes", icon: School, matchPaths: ["/classes"] },
  { to: "/assignments", label: "Assignments", icon: FileText, matchPaths: ["/assignments"] },
  {
    to: "/grading",
    label: "Grading",
    icon: ClipboardCheck,
    matchPaths: ["/grading", "/submissions"],
  },
  { to: "/profile", label: "Profile", icon: CircleUserRound, matchPaths: ["/profile", "/settings"] },
];

const STUDENT_MOBILE_TABS: NavTab[] = [
  { to: "/dashboard", label: "Overview", icon: Home, matchPaths: ["/dashboard"] },
  { to: "/classes", label: "Classes", icon: School, matchPaths: ["/classes"] },
  { to: "/assignments", label: "Assignments", icon: FileText, matchPaths: ["/assignments"] },
  {
    to: "/grades",
    label: "Grades",
    icon: Award,
    matchPaths: ["/grades", "/submissions"],
  },
  { to: "/profile", label: "Profile", icon: CircleUserRound, matchPaths: ["/profile", "/settings"] },
];

export function MobileBottomNav() {
  const { user } = useAuth();
  const location = useLocation();

  if (!user || !isValidUserRole(user.role)) return null;

  const tabs: NavTab[] =
    user.role === "admin"
      ? ADMIN_MOBILE_TABS
      : user.role === "teacher"
      ? TEACHER_MOBILE_TABS
      : STUDENT_MOBILE_TABS;

  return (
    <div className="lg:hidden fixed inset-x-0 bottom-3 z-30 flex justify-center px-3 pb-[env(safe-area-inset-bottom)] pointer-events-none">
      <nav
        aria-label="Mobile bottom navigation"
        className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[#E4E8F2] bg-white/95 backdrop-blur-md p-1.5 shadow-[0_12px_32px_-8px_rgba(24,26,51,0.18)]"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.exact
            ? tab.matchPaths.includes(location.pathname)
            : tab.matchPaths.some((p) => location.pathname.startsWith(p));
          return (
            <Link
              key={tab.to}
              to={tab.to}
              aria-label={tab.label}
              title={tab.label}
              aria-current={isActive ? "page" : undefined}
              className={`relative flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full transition-colors ${
                isActive
                  ? "text-white"
                  : "bg-[#F4F6FB] text-[#5C6278] hover:bg-[#EEF1F8] hover:text-[#181A33]"
              }`}
            >
              {isActive ? (
                <motion.span
                  layoutId="mobile-floating-nav-active"
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  className="absolute inset-0 rounded-full bg-[#5B52E5] shadow-sm"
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
