import { canAccessRoles } from "@/features/auth/roleUtils";
import type { UserRole } from "@/types/auth";

export interface NotificationItem {
  id: number;
  user_id: number;
  title: string;
  message: string;
  type: string;
  link_url: string | null;
  is_read: boolean;
  created_at: string;
}

const NOTIFICATION_ROUTE_ROLES: Record<string, readonly UserRole[]> = {
  "/admin/units": ["admin"],
  "/admin/teachers": ["admin"],
  "/admin/semesters": ["admin"],
  "/admin/classes": ["admin"],
  "/admin": ["admin"],
  "/assignments": ["teacher", "student"],
  "/submissions": ["teacher", "student"],
  "/classes": ["teacher", "student"],
  "/semesters": ["teacher"],
  "/quick-sign": ["teacher"],
  "/analytics": ["teacher", "student"],
  "/calendar": ["teacher", "student"],
  "/dashboard": ["teacher", "student"],
  "/reports": ["teacher"],
  "/resources": ["teacher", "student"],
  "/grading": ["teacher"],
  "/grades": ["student"],
  "/notifications": ["admin", "teacher", "student"],
  "/profile": ["admin", "teacher", "student"],
  "/settings": ["admin", "teacher", "student"],
};

export function resolveNotificationRoute(linkUrl: string | null): string | null {
  if (!linkUrl) return null;
  const trimmed = linkUrl.trim();
  if (!trimmed || /^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith("//")) {
    return null;
  }

  const strippedHash = trimmed.replace(/^\/?#/, "/");
  const withLeadingSlash = strippedHash.startsWith("/") ? strippedHash : `/${strippedHash}`;
  const queryIndex = withLeadingSlash.indexOf("?");
  const rawPath = (queryIndex >= 0 ? withLeadingSlash.slice(0, queryIndex) : withLeadingSlash).toLowerCase();
  const search = queryIndex >= 0 ? withLeadingSlash.slice(queryIndex) : "";
  const cleanPath = rawPath.length > 1 ? rawPath.replace(/\/+$/, "") : rawPath;

  if (Object.prototype.hasOwnProperty.call(NOTIFICATION_ROUTE_ROLES, cleanPath)) {
    return `${cleanPath}${search}`;
  }
  return null;
}

export function canRoleAccessNotificationRoute(
  role: UserRole | null | undefined,
  route: string | null | undefined
): boolean {
  if (!route) return false;
  const queryIndex = route.indexOf("?");
  const pathname = (queryIndex >= 0 ? route.slice(0, queryIndex) : route).toLowerCase();
  const allowedRoles = Object.prototype.hasOwnProperty.call(NOTIFICATION_ROUTE_ROLES, pathname)
    ? NOTIFICATION_ROUTE_ROLES[pathname]
    : undefined;
  if (!allowedRoles) return false;
  return canAccessRoles(role, allowedRoles);
}

