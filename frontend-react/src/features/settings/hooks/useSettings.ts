import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getNotificationPreferences,
  updateNotificationPreferences,
} from "../services/settingsApi";
import type { NotificationPreferencesUpdate } from "../types/settings";

export function useNotificationPreferences(enabled: boolean) {
  return useQuery({
    queryKey: ["notification-preferences"],
    queryFn: () => getNotificationPreferences(),
    enabled,
  });
}

export function useUpdateNotificationPreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: NotificationPreferencesUpdate) =>
      updateNotificationPreferences(payload),
    onSuccess: (updated) => {
      qc.setQueryData(["notification-preferences"], updated);
      void qc.invalidateQueries({ queryKey: ["notification-preferences"] });
    },
  });
}

