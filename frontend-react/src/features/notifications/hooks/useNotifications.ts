import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../services/notificationsApi";
import type { NotificationItem } from "../types/notification";

export function useNotifications(enabled: boolean) {
  return useQuery({
    queryKey: ["notifications"],
    queryFn: () => listNotifications(),
    enabled,
  });
}

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => markNotificationRead(id),
    onSuccess: (updated) => {
      qc.setQueryData<NotificationItem[]>(["notifications"], (old) =>
        old ? old.map((n) => (n.id === updated.id ? updated : n)) : old
      );
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onSuccess: () => {
      qc.setQueryData<NotificationItem[]>(["notifications"], (old) =>
        old ? old.map((n) => ({ ...n, is_read: true })) : old
      );
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}

