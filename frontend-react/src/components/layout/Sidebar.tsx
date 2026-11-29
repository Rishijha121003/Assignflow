import { NavLink } from "react-router-dom";
import {
  BarChart3,
  BookOpen,
  Calendar,
  CheckSquare,
  FileText,
  FolderOpen,
  GraduationCap,
  Home,
  LineChart,
  LogOut,
  Settings,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useAuth } from "@/features/auth/useAuth";
import type { UserRole } from "@/types/auth";

interface NavItem {
  to: string;
  label: string;
  icon: typeof Home;
  roles?: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: Home },
  { to: "/semesters", label: "Semesters", icon: Calendar, roles: ["teacher"] },
  { to: "/classes", label: "My Classes", icon: BookOpen },
  { to: "/assignments", label: "Assignments", icon: FileText },
  { to: "/submissions", label: "Submissions", icon: Users },
  { to: "/quick-sign", label: "Quick Sign", icon: CheckSquare, roles: ["teacher"] },
  { to: "/resources", label: "Resources", icon: FolderOpen },
  { to: "/reports", label: "Reports", icon: BarChart3, roles: ["teacher"] },
  { to: "/analytics", label: "Analytics", icon: LineChart },
  { to: "/calendar", label: "Calendar", icon: GraduationCap },
  { to: "/settings", label: "Settings", icon: Settings },
];

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

export function Sidebar({ open, onClose }: SidebarProps) {
  const { user, logout } = useAuth();
  const role = user?.role ?? "student";
  const initials = (user?.full_name || "U")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const visibleItems = NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(role));

  return (
    <>
      {open ? (
        <div
          className="fixed inset-0 z-40 bg-slate-900/45 backdrop-blur-xs lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={cn(
          "af-sidebar-bg fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col border-r border-white/10 text-slate-300 transition-transform duration-200 lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-white/8">
          <NavLink to="/dashboard" onClick={onClose} className="flex items-center gap-2.5">
            <svg width="26" height="26" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M14 3L4 24H9.2L14 13.5L18.8 24H24L14 3Z" fill="url(#afReactLogo1)" />
              <path d="M10.5 18.5H19.5L17.5 22.5H8.5L10.5 18.5Z" fill="url(#afReactLogo2)" />
              <defs>
                <linearGradient id="afReactLogo1" x1="4" y1="3" x2="24" y2="24" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#38BDF8" />
                  <stop offset="1" stopColor="#10B981" />
                </linearGradient>
                <linearGradient id="afReactLogo2" x1="8.5" y1="18.5" x2="19.5" y2="22.5" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#60A5FA" />
                  <stop offset="1" stopColor="#34D399" />
                </linearGradient>
              </defs>
            </svg>
            <span className="text-lg font-bold tracking-tight text-white">AssignFlow</span>
          </NavLink>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1" aria-label="Primary Navigation">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onClose}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-[10px] px-3.5 py-2 text-[13.5px] font-medium transition-colors border",
                    isActive
                      ? "bg-[#223C3B] text-white font-semibold border-emerald-400/20 shadow-xs"
                      : "text-[#9BB0AF] border-transparent hover:bg-white/6 hover:text-slate-100"
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className={cn("h-4 w-4 shrink-0", isActive ? "text-emerald-400" : "text-[#9BB0AF]")} />
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-white/10 px-3.5 py-3.5 space-y-2.5">
          <div className="flex items-center gap-2.5 rounded-[14px] border border-white/10 bg-white/5 px-3 py-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#1E4D45] to-emerald-500 text-xs font-bold text-white border border-white/20">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-white">{user?.full_name ?? "User"}</div>
              <div className="text-[11px] capitalize text-slate-400">{role}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center justify-center gap-2 rounded-[10px] border border-white/12 bg-white/8 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>

          <div className="rounded-[14px] border border-white/8 bg-white/5 px-3 py-2">
            <div className="text-[11px] font-bold text-slate-200">v0.4.0</div>
            <div className="text-[10.5px] text-slate-400 mt-0.5">Build Better, Teach Smarter.</div>
          </div>
        </div>
      </aside>
    </>
  );
}

