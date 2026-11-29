import { apiFetch } from "@/lib/api/client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type { NotificationItem } from "../types/notification";

export function listNotifications(): Promise<NotificationItem[]> {
  return apiFetch<NotificationItem[]>(API_ENDPOINTS.notifications.list);
}

export function markNotificationRead(id: number): Promise<NotificationItem> {
  return apiFetch<NotificationItem>(API_ENDPOINTS.notifications.markRead(id), {
    method: "PUT",
  });
}

export function markAllNotificationsRead(): Promise<{ message: string }> {
  return apiFetch<{ message: string }>(API_ENDPOINTS.notifications.readAll, {
    method: "PUT",
  });
}

