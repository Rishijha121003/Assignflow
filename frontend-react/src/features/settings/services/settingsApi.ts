import { apiFetch } from "@/lib/api/client";
import { API_BASE } from "@/lib/api/endpoints";
import type {
  NotificationPreferences,
  NotificationPreferencesUpdate,
} from "../types/settings";

export function getNotificationPreferences(): Promise<NotificationPreferences> {
  return apiFetch<NotificationPreferences>(`${API_BASE}/api/notifications/preferences`);
}

export function updateNotificationPreferences(
  payload: NotificationPreferencesUpdate
): Promise<NotificationPreferences> {
  return apiFetch<NotificationPreferences>(`${API_BASE}/api/notifications/preferences`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

