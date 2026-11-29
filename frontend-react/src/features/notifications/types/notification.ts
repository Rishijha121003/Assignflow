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

export function resolveNotificationRoute(linkUrl: string | null): string | null {
  if (!linkUrl) return null;
  const normalized = linkUrl.trim().replace(/^\/?#/, "/").toLowerCase();
  if (normalized.startsWith("/assignments")) return "/assignments";
  if (normalized.startsWith("/submissions")) return "/submissions";
  if (normalized.startsWith("/classes")) return "/classes";
  if (normalized.startsWith("/analytics")) return "/analytics";
  if (normalized.startsWith("/calendar")) return "/calendar";
  if (normalized.startsWith("/dashboard")) return "/dashboard";
  if (normalized.startsWith("/reports")) return "/reports";
  if (normalized.startsWith("/resources")) return "/resources";
  return null;
}

