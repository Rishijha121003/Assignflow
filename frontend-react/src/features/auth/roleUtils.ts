import type { UserRole } from "@/types/auth";

export const VALID_USER_ROLES: readonly UserRole[] = ["admin", "teacher", "student"];

export const ADMIN_HOME_PATH = "/admin";
export const WORKSPACE_HOME_PATH = "/dashboard";

export function isValidUserRole(role: unknown): role is UserRole {
  return typeof role === "string" && (VALID_USER_ROLES as readonly string[]).includes(role);
}

export function getRoleHomePath(role?: UserRole | null): string {
  if (role === "admin") return ADMIN_HOME_PATH;
  if (role === "teacher" || role === "student") return WORKSPACE_HOME_PATH;
  return "/login";
}

export function canAccessRoles(
  role: UserRole | undefined | null,
  allowedRoles?: readonly UserRole[]
): boolean {
  if (!isValidUserRole(role)) return false;
  if (!allowedRoles || allowedRoles.length === 0) return true;
  return allowedRoles.includes(role);
}
