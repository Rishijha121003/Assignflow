import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  ClipboardCheck,
  FileText,
  FolderOpen,
  GraduationCap,
  Home,
  Inbox,
  LayoutGrid,
  LineChart,
  LogOut,
  Menu,
  Network,
  School,
  Search,
  Settings,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { getRoleHomePath, isValidUserRole } from "@/features/auth/roleUtils";
import { useAuth } from "@/features/auth/useAuth";
import { NotificationBell } from "@/features/notifications/components/NotificationBell";
import { cn } from "@/lib/utils/cn";
import type { UserRole } from "@/types/auth";

interface NavbarProps {
  onMenuOpen?: () => void;
}

interface CommandRoute {
  to: string;
  label: string;
  description: string;
  keywords: string;
  icon: typeof Home;
  roles?: UserRole[];
}

interface NavLinkItem {
  to: string;
  label: string;
  icon: typeof Home;
  roles: UserRole[];
  end?: boolean;
}

const PRIMARY_NAV_ITEMS: NavLinkItem[] = [
  // Admin (5 tiles)
  { to: "/admin", label: "Overview", icon: LayoutGrid, roles: ["admin"], end: true },
  { to: "/admin/units", label: "Academic Units", icon: Network, roles: ["admin"] },
  { to: "/admin/teachers", label: "Teachers", icon: Users, roles: ["admin"] },
  { to: "/admin/semesters", label: "Semesters", icon: CalendarDays, roles: ["admin"] },
  { to: "/admin/classes", label: "Classes", icon: School, roles: ["admin"] },
  // Teacher (5 tiles — Semester intentionally removed from Teacher navigation)
  { to: "/dashboard", label: "Overview", icon: Home, roles: ["teacher"] },
  { to: "/classes", label: "My Classes", icon: School, roles: ["teacher"] },
  { to: "/assignments", label: "Assignments", icon: FileText, roles: ["teacher"] },
  { to: "/submissions", label: "Submissions", icon: Inbox, roles: ["teacher"] },
  { to: "/grading", label: "Grading", icon: ClipboardCheck, roles: ["teacher"] },
  // Student (5 tiles)
  { to: "/dashboard", label: "Overview", icon: Home, roles: ["student"] },
  { to: "/classes", label: "My Classes", icon: School, roles: ["student"] },
  { to: "/assignments", label: "Assignments", icon: FileText, roles: ["student"] },
  { to: "/submissions", label: "Submissions", icon: Inbox, roles: ["student"] },
  { to: "/grades", label: "Grades & Feedback", icon: Award, roles: ["student"] },
];

const SECONDARY_NAV_ITEMS: NavLinkItem[] = [
  { to: "/quick-sign", label: "Quick Sign", icon: CheckSquare, roles: ["teacher"] },
  { to: "/resources", label: "Resources", icon: FolderOpen, roles: ["teacher", "student"] },
  { to: "/reports", label: "Reports", icon: BarChart3, roles: ["teacher"] },
  { to: "/analytics", label: "Analytics", icon: LineChart, roles: ["teacher", "student"] },
  { to: "/calendar", label: "Calendar", icon: GraduationCap, roles: ["teacher", "student"] },
  { to: "/notifications", label: "Notifications", icon: Bell, roles: ["admin", "teacher", "student"] },
  { to: "/profile", label: "Profile", icon: UserRound, roles: ["admin", "teacher", "student"] },
  { to: "/settings", label: "Settings", icon: Settings, roles: ["admin", "teacher", "student"] },
];

const COMMAND_ROUTES: CommandRoute[] = [
  {
    to: "/admin",
    label: "Admin Overview",
    description: "Institution identity and unit scope summary",
    keywords: "admin overview institution home",
    icon: Home,
    roles: ["admin"],
  },
  {
    to: "/admin/units",
    label: "Academic Units",
    description: "Manage schools and child departments",
    keywords: "units school department hierarchy",
    icon: Network,
    roles: ["admin"],
  },
  {
    to: "/admin/teachers",
    label: "Teachers",
    description: "Provision teacher accounts and manage active status",
    keywords: "teachers accounts provision status",
    icon: Users,
    roles: ["admin"],
  },
  {
    to: "/admin/semesters",
    label: "Unit Semesters",
    description: "Create and view academic unit semesters",
    keywords: "semesters terms academic year",
    icon: CalendarDays,
    roles: ["admin"],
  },
  {
    to: "/admin/classes",
    label: "Unit Classes",
    description: "Manage classes, subjects, teacher assignments, and students",
    keywords: "classes subjects teachers students enrollment",
    icon: School,
    roles: ["admin"],
  },
  {
    to: "/dashboard",
    label: "Overview",
    description: "Dashboard summary, deadlines, and recent activity",
    keywords: "home overview dashboard summary",
    icon: Home,
    roles: ["teacher", "student"],
  },
  {
    to: "/classes",
    label: "My Classes",
    description: "View classes, rosters, policies, and join codes",
    keywords: "courses subjects policies join",
    icon: School,
    roles: ["teacher", "student"],
  },
  {
    to: "/assignments",
    label: "Assignments",
    description: "Browse, create, and submit coursework",
    keywords: "tasks homework due pdf",
    icon: FileText,
    roles: ["teacher", "student"],
  },
  {
    to: "/submissions",
    label: "Submissions",
    description: "Review submitted files, versions, and status",
    keywords: "uploads history review versions",
    icon: Inbox,
    roles: ["teacher", "student"],
  },
  {
    to: "/grading",
    label: "Grading Queue",
    description: "Evaluate pending work and release student grades",
    keywords: "grading queue rubric release feedback",
    icon: ClipboardCheck,
    roles: ["teacher"],
  },
  {
    to: "/grades",
    label: "Grades & Feedback",
    description: "View released scores and instructor feedback",
    keywords: "grades feedback scores released results",
    icon: Award,
    roles: ["student"],
  },
  {
    to: "/quick-sign",
    label: "Quick Sign",
    description: "Verify physical-sign requirements in class grid",
    keywords: "verification sign physical",
    icon: CheckSquare,
    roles: ["teacher"],
  },
  {
    to: "/resources",
    label: "Resources",
    description: "Course materials, handouts, and external links",
    keywords: "files links materials handouts",
    icon: FolderOpen,
    roles: ["teacher", "student"],
  },
  {
    to: "/reports",
    label: "Reports",
    description: "Export CSV gradebooks and ZIP submission bundles",
    keywords: "csv zip export summary",
    icon: BarChart3,
    roles: ["teacher"],
  },
  {
    to: "/analytics",
    label: "Analytics",
    description: "Performance trends and subject leaderboards",
    keywords: "leaderboard trends performance charts",
    icon: LineChart,
    roles: ["teacher", "student"],
  },
  {
    to: "/calendar",
    label: "Calendar",
    description: "Upcoming deadlines and schedule view",
    keywords: "schedule deadlines dates",
    icon: GraduationCap,
    roles: ["teacher", "student"],
  },
  {
    to: "/notifications",
    label: "Notifications",
    description: "Review all alerts and activity updates",
    keywords: "notifications alerts unread updates",
    icon: Bell,
    roles: ["admin", "teacher", "student"],
  },
  {
    to: "/profile",
    label: "Profile",
    description: "Your account identity and academic scope",
    keywords: "profile account identity role",
    icon: UserRound,
    roles: ["admin", "teacher", "student"],
  },
  {
    to: "/settings",
    label: "Settings",
    description: "Account profile and notification preferences",
    keywords: "profile notifications preferences settings",
    icon: Settings,
    roles: ["admin", "teacher", "student"],
  },
];

export function Navbar({ onMenuOpen }: NavbarProps) {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();

  const headerRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const role = isValidUserRole(user?.role) ? user.role : null;
  const homePath = getRoleHomePath(role);

  const visiblePrimaryNav = useMemo(
    () => (role ? PRIMARY_NAV_ITEMS.filter((item) => item.roles.includes(role)) : []),
    [role]
  );

  const visibleSecondaryNav = useMemo(
    () => (role ? SECONDARY_NAV_ITEMS.filter((item) => item.roles.includes(role)) : []),
    [role]
  );

  const authorizedRoutes = useMemo(
    () =>
      role
        ? COMMAND_ROUTES.filter((item) => !item.roles || item.roles.includes(role))
        : [],
    [role]
  );

  const filteredRoutes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return authorizedRoutes;
    return authorizedRoutes.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q) ||
        item.to.toLowerCase().includes(q)
    );
  }, [authorizedRoutes, query]);

  const openPalette = useCallback(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : triggerRef.current;
    setQuery("");
    setActiveIndex(0);
    setPaletteOpen(true);
  }, []);

  const closePalette = useCallback((restoreFocus = true) => {
    setPaletteOpen(false);
    setQuery("");
    setActiveIndex(0);
    if (restoreFocus) {
      requestAnimationFrame(() => {
        const target = previousFocusRef.current ?? triggerRef.current;
        target?.focus();
      });
    }
  }, []);

  const selectRoute = useCallback(
    (to: string) => {
      closePalette(false);
      navigate(to);
    },
    [closePalette, navigate]
  );

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (paletteOpen) {
          closePalette(true);
        } else {
          openPalette();
        }
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [closePalette, openPalette, paletteOpen]);

  useEffect(() => {
    if (!paletteOpen) return;
    const frame = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [paletteOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    setMenuOpen(false);
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen && !mobileNavOpen) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setMobileNavOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !paletteOpen) {
        setMenuOpen(false);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("mousedown", onOutsideClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onOutsideClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen, mobileNavOpen, paletteOpen]);

  const handleDialogKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closePalette(true);
      return;
    }

    if (e.key === "Tab") {
      const container = dialogRef.current;
      if (!container) return;
      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null && !el.hasAttribute("disabled"));

      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (!active || !container.contains(active) || active === first) {
          e.preventDefault();
          last.focus();
        }
      } else if (!active || !container.contains(active) || active === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  const handlePaletteKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (filteredRoutes.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filteredRoutes.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filteredRoutes.length) % filteredRoutes.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filteredRoutes[activeIndex];
      if (target) {
        selectRoute(target.to);
      }
    }
  };

  const activeOptionId =
    filteredRoutes[activeIndex] ? `command-option-${filteredRoutes[activeIndex].to.slice(1)}` : undefined;

  const initials = (user?.full_name || "U")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const roleLabel =
    role === "admin" ? "Admin" : role === "teacher" ? "Teacher" : role === "student" ? "Student" : "User";

  const avatarTint =
    role === "admin"
      ? "bg-[#181A33] text-white"
      : role === "teacher"
        ? "bg-[#5B52E5] text-white"
        : "bg-[#E9782D] text-white";

  return (
    <header ref={headerRef} className="relative z-30 border-b border-[#E4E8F2] pb-3 sm:pb-4">
      <div className="flex items-center justify-between gap-1.5 sm:gap-4">
        {/* Left: Mobile menu button + Brand AssignFlow 2.0 */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => {
              setMobileNavOpen((prev) => !prev);
              setMenuOpen(false);
              onMenuOpen?.();
            }}
            aria-label="Open navigation menu"
            aria-expanded={mobileNavOpen}
            className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border border-[#E4E8F2] bg-white text-[#181A33] lg:hidden shrink-0 hover:bg-[#EEF1F8] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B52E5]"
          >
            <Menu className="h-4 w-4" />
          </button>

          <NavLink
            to={homePath}
            className="flex items-center gap-2 sm:gap-2.5 shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B52E5]"
          >
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-[11px] sm:rounded-[12px] bg-[#5B52E5] text-white shadow-xs shrink-0">
              <BookOpen className="h-4 w-4 sm:h-5 sm:w-5" strokeWidth={2.2} />
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-[17px] sm:text-[22px] leading-none font-bold tracking-[-0.3px] text-[#181A33]">
                AssignFlow
              </span>
              <span className="hidden sm:inline-flex font-mono text-[11px] font-medium bg-[#EAE8FE] text-[#181A33] px-2 py-0.5 rounded-full">
                2.0
              </span>
            </div>
          </NavLink>
        </div>

        {/* Center: Stitch Vertical-Icon-Over-Label Navigation Tiles */}
        <nav
          aria-label="Primary Navigation"
          className="hidden lg:flex items-center gap-2 overflow-x-auto py-0.5"
        >
          {visiblePrimaryNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    "flex flex-col items-center justify-center gap-1 px-4 py-2 rounded-[12px] min-w-[84px] transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B52E5]",
                    isActive
                      ? "bg-[#5B52E5] text-white shadow-xs"
                      : "bg-white text-[#5C6278] border border-[#E4E8F2] hover:bg-[#EEF1F8] hover:text-[#181A33]"
                  )
                }
              >
                <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} />
                <span className="text-[12px] leading-[14px] font-medium whitespace-nowrap">
                  {item.label}
                </span>
              </NavLink>
            );
          })}
        </nav>

        {/* Right: Utility Cluster (Search, Notifications, Profile Pill) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            ref={triggerRef}
            type="button"
            onClick={openPalette}
            aria-label="Open quick page navigation"
            aria-haspopup="dialog"
            aria-expanded={paletteOpen}
            title="Quick Navigation (Ctrl+K)"
            className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border border-[#E4E8F2] bg-white text-[#181A33] hover:bg-[#EEF1F8] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B52E5]"
          >
            <Search className="h-4 w-4 sm:h-[18px] sm:w-[18px]" strokeWidth={1.9} />
          </button>

          <NotificationBell />

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setMenuOpen((prev) => !prev);
                setMobileNavOpen(false);
              }}
              aria-expanded={menuOpen}
              aria-label="Open user menu"
              className="inline-flex h-9 sm:h-10 items-center gap-1.5 rounded-full border border-[#E4E8F2] bg-white p-0.5 sm:pl-1 sm:pr-2.5 text-[#181A33] hover:bg-[#EEF1F8] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B52E5]"
            >
              <span
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold",
                  avatarTint
                )}
              >
                {initials}
              </span>
              <ChevronDown className="hidden sm:block h-3.5 w-3.5 text-[#5C6278]" />
            </button>

            {menuOpen ? (
              <div className="absolute right-0 mt-2 w-60 max-w-[calc(100vw-1.5rem)] rounded-[18px] border border-[#E4E8F2] bg-white p-2 shadow-xl z-40">
                <div className="px-3 py-2 border-b border-[#E4E8F2]">
                  <div className="text-sm font-semibold text-[#181A33] truncate">{user?.full_name}</div>
                  <div className="text-xs text-[#5C6278] truncate">{user?.email}</div>
                  <span className="mt-1.5 inline-flex items-center rounded-full bg-[#EAE8FE] px-2 py-0.5 text-[11px] font-medium text-[#5B52E5]">
                    {roleLabel}
                  </span>
                </div>

                <div className="py-1 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      navigate("/profile");
                    }}
                    className="flex min-h-10 sm:min-h-0 w-full items-center gap-2 rounded-[10px] px-3 py-2 text-xs font-semibold text-[#181A33] hover:bg-[#EEF1F8] cursor-pointer"
                  >
                    <UserRound className="h-3.5 w-3.5 text-[#5C6278]" />
                    <span>Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      navigate("/notifications");
                    }}
                    className="flex min-h-10 sm:min-h-0 w-full items-center gap-2 rounded-[10px] px-3 py-2 text-xs font-semibold text-[#181A33] hover:bg-[#EEF1F8] cursor-pointer"
                  >
                    <Bell className="h-3.5 w-3.5 text-[#5C6278]" />
                    <span>Notifications</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      navigate("/settings");
                    }}
                    className="flex min-h-10 sm:min-h-0 w-full items-center gap-2 rounded-[10px] px-3 py-2 text-xs font-semibold text-[#181A33] hover:bg-[#EEF1F8] cursor-pointer"
                  >
                    <Settings className="h-3.5 w-3.5 text-[#5C6278]" />
                    <span>Settings</span>
                  </button>
                </div>

                {role === "teacher" || role === "student" ? (
                  <div className="border-t border-[#E4E8F2] py-1 space-y-0.5">
                    <p className="px-3 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#5C6278]">
                      Tools
                    </p>
                    {visibleSecondaryNav
                      .filter((i) => !["/notifications", "/profile", "/settings"].includes(i.to))
                      .map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.to}
                            type="button"
                            onClick={() => {
                              setMenuOpen(false);
                              navigate(item.to);
                            }}
                            className="flex min-h-10 sm:min-h-0 w-full items-center gap-2 rounded-[10px] px-3 py-2 text-xs font-medium text-[#5C6278] hover:bg-[#EEF1F8] hover:text-[#181A33] cursor-pointer"
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                  </div>
                ) : null}

                <div className="border-t border-[#E4E8F2] pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void logout();
                    }}
                    className="flex min-h-10 sm:min-h-0 w-full items-center gap-2 rounded-[10px] px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Collapsible Mobile / Tablet Navigation Drawer */}
      {mobileNavOpen ? (
        <nav
          aria-label="Mobile Navigation"
          className="mt-3 rounded-[18px] border border-[#E4E8F2] bg-white p-2.5 shadow-sm lg:hidden grid grid-cols-2 sm:grid-cols-3 gap-1.5"
        >
          {[...visiblePrimaryNav, ...visibleSecondaryNav].map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  cn(
                    "flex min-h-11 items-center gap-2 rounded-[12px] px-3 py-2 text-xs font-medium transition-colors",
                    isActive
                      ? "bg-[#5B52E5] text-white font-semibold"
                      : "text-[#5C6278] hover:bg-[#EEF1F8] hover:text-[#181A33]"
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      ) : null}

      {/* Quick Navigation Command Palette (Ctrl+K) */}
      {paletteOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#181A33]/40 backdrop-blur-xs p-4 pt-20"
          onClick={() => closePalette(true)}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="command-palette-title"
            onKeyDown={handleDialogKeyDown}
            className="w-full max-w-lg overflow-hidden rounded-[20px] border border-[#E4E8F2] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="command-palette-title" className="sr-only">
              Quick Page Navigation
            </h2>
            <div className="flex items-center gap-2.5 border-b border-[#E4E8F2] px-4 py-3">
              <Search className="h-4 w-4 text-[#5C6278] shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                role="combobox"
                aria-expanded="true"
                aria-controls="command-palette-list"
                aria-activedescendant={activeOptionId}
                aria-label="Filter navigation destinations"
                placeholder="Type a page name or keyword..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handlePaletteKeyDown}
                className="w-full bg-transparent text-sm text-[#181A33] placeholder:text-[#5C6278]/70 outline-none"
              />
              <button
                type="button"
                onClick={() => closePalette(true)}
                aria-label="Close quick navigation"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#5C6278] hover:bg-[#EEF1F8] hover:text-[#181A33] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              id="command-palette-list"
              role="listbox"
              aria-label="Available pages"
              className="max-h-80 overflow-y-auto p-2"
            >
              {filteredRoutes.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <p className="text-sm font-semibold text-[#181A33]">No matching pages found</p>
                  <p className="mt-1 text-xs text-[#5C6278]">
                    Try searching for Overview, Assignments, Classes, or Settings.
                  </p>
                </div>
              ) : (
                filteredRoutes.map((item, idx) => {
                  const Icon = item.icon;
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={item.to}
                      id={`command-option-${item.to.slice(1)}`}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => selectRoute(item.to)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left transition-colors cursor-pointer",
                        isActive ? "bg-[#EAE8FE] text-[#181A33]" : "text-[#5C6278] hover:bg-[#F4F6FB]"
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]",
                          isActive ? "bg-[#5B52E5] text-white" : "bg-[#EEF1F8] text-[#5C6278]"
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-[#181A33] truncate">
                          {item.label}
                        </div>
                        <div className="text-xs text-[#5C6278] truncate">{item.description}</div>
                      </div>
                      <span className="hidden sm:inline text-[11px] font-mono text-[#5C6278] shrink-0">
                        {item.to}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[#E4E8F2] bg-[#F4F6FB]/75 px-4 py-2 text-[11px] text-[#5C6278]">
              <span>Navigate with ↑ ↓ and Enter</span>
              <span>Esc to close</span>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
