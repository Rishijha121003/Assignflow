import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  FileText,
  FolderOpen,
  GraduationCap,
  Home,
  LayoutGrid,
  LineChart,
  LogOut,
  Menu,
  Search,
  Settings,
  Users,
  X,
} from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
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

const PRIMARY_NAV_ITEMS: Array<{
  to: string;
  label: string;
  icon: typeof Home;
  roles?: UserRole[];
}> = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutGrid },
  { to: "/classes", label: "Classes", icon: Users },
  { to: "/assignments", label: "Assignments", icon: FileText },
  { to: "/submissions", label: "Submissions", icon: CheckCircle2 },
  { to: "/reports", label: "Reports", icon: BarChart3, roles: ["teacher"] },
];

const SECONDARY_NAV_ITEMS: Array<{
  to: string;
  label: string;
  icon: typeof Home;
  roles?: UserRole[];
}> = [
  { to: "/semesters", label: "Semesters", icon: Calendar, roles: ["teacher"] },
  { to: "/quick-sign", label: "Quick Sign", icon: CheckSquare, roles: ["teacher"] },
  { to: "/resources", label: "Resources", icon: FolderOpen },
  { to: "/analytics", label: "Analytics", icon: LineChart },
  { to: "/calendar", label: "Calendar", icon: GraduationCap },
  { to: "/settings", label: "Settings", icon: Settings },
];

const COMMAND_ROUTES: CommandRoute[] = [
  {
    to: "/dashboard",
    label: "Dashboard",
    description: "Overview, deadlines, and recent activity",
    keywords: "home overview summary",
    icon: Home,
  },
  {
    to: "/semesters",
    label: "Semesters",
    description: "Manage academic terms, archive, and finalize",
    keywords: "terms academic archive finalize",
    icon: Calendar,
    roles: ["teacher"],
  },
  {
    to: "/classes",
    label: "My Classes",
    description: "View classes, rosters, policies, and join codes",
    keywords: "courses subjects policies join",
    icon: BookOpen,
  },
  {
    to: "/assignments",
    label: "Assignments",
    description: "Browse, create, and submit coursework",
    keywords: "tasks homework due pdf",
    icon: FileText,
  },
  {
    to: "/submissions",
    label: "Submissions",
    description: "Review submitted files, grades, and feedback",
    keywords: "grading review feedback versions",
    icon: Users,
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
  },
  {
    to: "/calendar",
    label: "Calendar",
    description: "Upcoming deadlines and schedule view",
    keywords: "schedule deadlines dates",
    icon: GraduationCap,
  },
  {
    to: "/settings",
    label: "Settings",
    description: "Account profile and notification preferences",
    keywords: "profile notifications preferences",
    icon: Settings,
  },
];

export function Navbar({ onMenuOpen }: NavbarProps) {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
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

  const role = user?.role ?? "student";

  const visiblePrimaryNav = useMemo(
    () => PRIMARY_NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(role)),
    [role]
  );

  const visibleSecondaryNav = useMemo(
    () => SECONDARY_NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(role)),
    [role]
  );

  const authorizedRoutes = useMemo(
    () => COMMAND_ROUTES.filter((item) => !item.roles || item.roles.includes(role)),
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
    setMoreOpen(false);
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen && !moreOpen && !mobileNavOpen) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setMoreOpen(false);
        setMobileNavOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !paletteOpen) {
        setMenuOpen(false);
        setMoreOpen(false);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("mousedown", onOutsideClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onOutsideClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen, moreOpen, mobileNavOpen, paletteOpen]);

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

  const firstName = (user?.full_name || "User").trim().split(/\s+/)[0];
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good Morning," : hour < 17 ? "Good Afternoon," : "Good Evening,";
  const isDashboard = location.pathname === "/dashboard";

  return (
    <header ref={headerRef} className="relative z-30">
      {isDashboard ? (
        <div className="md:hidden flex items-center justify-between gap-3 pt-1">
          <NavLink to="/settings" className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#5B47C5] to-[#2E1A6B] text-sm font-extrabold text-white shadow-xs">
              {initials}
            </div>
            <div className="min-w-0 leading-tight">
              <p className="text-xs text-slate-500">{greeting}</p>
              <p className="text-base font-extrabold text-[#111B3A] truncate">{firstName}</p>
            </div>
          </NavLink>
          <div className="flex items-center gap-2 shrink-0">
            <NotificationBell />
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen((prev) => !prev);
                setMenuOpen(false);
                onMenuOpen?.();
              }}
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-[#ECEAF6] bg-white text-[#111B3A] shadow-xs hover:bg-slate-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B47C5]"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      <div
        className={`${
          isDashboard ? "hidden md:flex" : "flex"
        } items-center justify-between gap-2 sm:gap-3 rounded-2xl border border-[#E5ECFA] bg-white/95 backdrop-blur-md px-2.5 sm:px-5 py-2 sm:py-2.5 shadow-[0_6px_24px_-6px_rgba(17,27,58,0.06)]`}
      >
        <div className="flex items-center gap-2 xl:gap-5 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              setMobileNavOpen((prev) => !prev);
              setMenuOpen(false);
              onMenuOpen?.();
            }}
            aria-label="Open navigation menu"
            aria-expanded={mobileNavOpen}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#E5ECFA] bg-[#F5F8FF] text-[#111B3A] lg:hidden shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3478F6]"
          >
            <Menu className="h-4 w-4" />
          </button>

          <NavLink
            to="/dashboard"
            className="flex items-center gap-1.5 sm:gap-2 min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3478F6]"
          >
            <svg width="26" height="26" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
              <path d="M14 3L4 24H9.2L14 13.5L18.8 24H24L14 3Z" fill="url(#afTopLogo1)" />
              <path d="M10.5 18.5H19.5L17.5 22.5H8.5L10.5 18.5Z" fill="url(#afTopLogo2)" />
              <defs>
                <linearGradient id="afTopLogo1" x1="4" y1="3" x2="24" y2="24" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#3478F6" />
                  <stop offset="1" stopColor="#7C3AED" />
                </linearGradient>
                <linearGradient id="afTopLogo2" x1="8.5" y1="18.5" x2="19.5" y2="22.5" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#60A5FA" />
                  <stop offset="1" stopColor="#3478F6" />
                </linearGradient>
              </defs>
            </svg>
            <span className="text-[15px] sm:text-[17px] font-extrabold tracking-tight text-[#111B3A] truncate">AssignFlow</span>
          </NavLink>

          <nav className="hidden lg:flex items-center gap-1" aria-label="Primary Navigation">
            {visiblePrimaryNav.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap",
                      isActive
                        ? "bg-[#E8F1FF] text-[#3478F6] font-semibold"
                        : "text-slate-600 hover:bg-[#F5F8FF] hover:text-[#111B3A]"
                    )
                  }
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}

            <div className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((prev) => !prev)}
                aria-expanded={moreOpen}
                className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[13px] font-medium text-slate-600 hover:bg-[#F5F8FF] hover:text-[#111B3A] transition-colors cursor-pointer"
              >
                <span>More</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-75" />
              </button>
              {moreOpen ? (
                <div className="af-glass-card absolute left-0 mt-2 w-48 p-1.5 shadow-xl z-40">
                  {visibleSecondaryNav.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={() => setMoreOpen(false)}
                        className={({ isActive }) =>
                          cn(
                            "flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors",
                            isActive
                              ? "bg-[#E8F1FF] text-[#3478F6] font-semibold"
                              : "text-slate-700 hover:bg-[#F5F8FF]"
                          )
                        }
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{item.label}</span>
                      </NavLink>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </nav>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <button
            ref={triggerRef}
            type="button"
            onClick={openPalette}
            aria-label="Open quick page navigation"
            aria-haspopup="dialog"
            aria-expanded={paletteOpen}
            className="flex min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 items-center justify-center sm:justify-start gap-2 rounded-full border border-[#E5ECFA] bg-[#F5F8FF] px-2.5 sm:px-3.5 py-2 sm:py-1.5 text-left transition-colors hover:border-[#3478F6]/50 focus-visible:outline-none focus-visible:border-[#3478F6] focus-visible:ring-3 focus-visible:ring-[#3478F6]/15 cursor-pointer sm:w-44 lg:w-48 xl:w-60"
          >
            <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <span className="hidden sm:inline w-full text-xs text-slate-400 truncate">
              Search anything...
            </span>
            <kbd className="hidden xl:inline-block text-[10px] font-medium text-slate-400 whitespace-nowrap">
              Ctrl+K
            </kbd>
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
              className="inline-flex h-11 sm:h-9 items-center gap-1.5 rounded-full bg-[#F5F8FF] border border-[#E5ECFA] pl-1.5 pr-2 text-[#111B3A] hover:border-[#3478F6]/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3478F6]"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#3478F6] text-white text-xs font-bold">
                {initials}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
            </button>

            {menuOpen ? (
              <div className="af-glass-card absolute right-0 mt-2 w-56 max-w-[calc(100vw-1.5rem)] p-2 shadow-xl z-40">
                <div className="px-3 py-2 border-b border-[#E5ECFA]">
                  <div className="text-sm font-bold text-[#111B3A] truncate">{user?.full_name}</div>
                  <div className="text-xs text-slate-500 truncate">{user?.email}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    navigate("/settings");
                  }}
                  className="mt-1 flex min-h-11 sm:min-h-0 w-full items-center gap-2 rounded-lg px-3 py-2.5 sm:py-2 text-xs font-semibold text-slate-700 hover:bg-[#F5F8FF] cursor-pointer"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span>Settings</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void logout();
                  }}
                  className="flex min-h-11 sm:min-h-0 w-full items-center gap-2 rounded-lg px-3 py-2.5 sm:py-2 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {mobileNavOpen ? (
        <nav
          aria-label="Mobile Navigation"
          className="af-glass-card mt-2 p-2.5 lg:hidden grid grid-cols-2 sm:grid-cols-3 gap-1.5"
        >
          {[...visiblePrimaryNav, ...visibleSecondaryNav].map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  cn(
                    "flex min-h-11 items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-medium transition-colors",
                    isActive
                      ? "bg-[#E8F1FF] text-[#3478F6] font-semibold"
                      : "text-slate-700 hover:bg-[#F5F8FF]"
                  )
                }
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      ) : null}

      {paletteOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/45 backdrop-blur-xs p-4 pt-20"
          onClick={() => closePalette(true)}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="command-palette-title"
            onKeyDown={handleDialogKeyDown}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E5ECFA] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="command-palette-title" className="sr-only">
              Quick Page Navigation
            </h2>
            <div className="flex items-center gap-2.5 border-b border-[#E5ECFA] px-4 py-3">
              <Search className="h-4 w-4 text-slate-400 shrink-0" />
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
                className="w-full bg-transparent text-sm text-[#111B3A] placeholder:text-slate-400 outline-none"
              />
              <button
                type="button"
                onClick={() => closePalette(true)}
                aria-label="Close quick navigation"
                className="inline-flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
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
                  <p className="text-sm font-semibold text-slate-700">No matching pages found</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Try searching for Dashboard, Assignments, Classes, or Settings.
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
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                        isActive ? "bg-[#E8F1FF] text-[#111B3A]" : "text-slate-700 hover:bg-[#F5F8FF]"
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          isActive ? "bg-[#3478F6] text-white" : "bg-[#F5F8FF] text-slate-600"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold truncate">{item.label}</div>
                        <div className="text-xs text-slate-500 truncate">{item.description}</div>
                      </div>
                      <span className="hidden sm:inline text-[11px] font-mono text-slate-400 shrink-0">
                        {item.to}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[#E5ECFA] bg-[#F5F8FF]/70 px-4 py-2 text-[11px] text-slate-500">
              <span>Navigate with ↑ ↓ and Enter</span>
              <span>Esc to close</span>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
