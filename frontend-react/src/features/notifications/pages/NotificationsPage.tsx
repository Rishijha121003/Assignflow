import { Bell, CheckCheck, ChevronRight, Inbox } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { useAuth } from "@/features/auth/useAuth";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from "../hooks/useNotifications";
import {
  canRoleAccessNotificationRoute,
  resolveNotificationRoute,
  type NotificationItem,
} from "../types/notification";

type NotificationTab = "all" | "unread" | "read";

export function NotificationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<NotificationTab>("all");

  const notificationsQuery = useNotifications(Boolean(user));
  const markReadMutation = useMarkNotificationRead();
  const markAllMutation = useMarkAllNotificationsRead();

  const notifications = useMemo(
    () => notificationsQuery.data ?? [],
    [notificationsQuery.data]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );
  const readCount = notifications.length - unreadCount;

  const filtered = useMemo(() => {
    if (tab === "unread") return notifications.filter((n) => !n.is_read);
    if (tab === "read") return notifications.filter((n) => n.is_read);
    return notifications;
  }, [notifications, tab]);

  const handleOpen = (item: NotificationItem) => {
    if (!item.is_read) {
      markReadMutation.mutate(item.id);
    }
    const target = resolveNotificationRoute(item.link_url);
    if (target && canRoleAccessNotificationRoute(user?.role, target)) {
      navigate(target);
    }
  };

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px] text-[#181A33]">
            Notifications Center
          </h1>
          <p className="text-sm text-[#5C6278] mt-0.5">
            Stay on top of submissions, grading updates, and institutional alerts.
          </p>
        </div>

        <Button
          type="button"
          variant="soft"
          size="sm"
          disabled={unreadCount === 0 || markAllMutation.isPending}
          onClick={() => markAllMutation.mutate()}
        >
          <CheckCheck className="h-4 w-4" />
          Mark all as read
        </Button>
      </div>

      {/* Filter Pill Bar */}
      <div
        className="flex flex-wrap gap-1.5 rounded-full bg-[#EEF1F8] p-1 w-fit border border-[#E4E8F2]"
        role="tablist"
        aria-label="Filter notifications"
      >
        {(
          [
            ["all", `All (${notifications.length})`],
            ["unread", `Unread (${unreadCount})`],
            ["read", `Read (${readCount})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              tab === key
                ? "bg-[#5B52E5] text-white shadow-2xs"
                : "text-[#5C6278] hover:text-[#181A33]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <Card>
        <CardContent>
          {notificationsQuery.isLoading ? (
            <LoadingState message="Loading notifications..." />
          ) : notificationsQuery.isError ? (
            <ErrorState
              message={notificationsQuery.error.message}
              onRetry={() => void notificationsQuery.refetch()}
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              title={
                tab === "unread"
                  ? "You're all caught up"
                  : notifications.length === 0
                  ? "No notifications yet"
                  : "No notifications in this view"
              }
              description={
                tab === "unread"
                  ? "Every notification has been read."
                  : "Activity updates for your classes, assignments, and grades will appear here."
              }
              icon={<Inbox className="h-6 w-6" />}
            />
          ) : (
            <div className="space-y-2.5">
              {filtered.map((item) => {
                const target = resolveNotificationRoute(item.link_url);
                const canNavigate = Boolean(
                  target && canRoleAccessNotificationRoute(user?.role, target)
                );
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleOpen(item)}
                    className={`w-full text-left rounded-[16px] border p-4 flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                      item.is_read
                        ? "border-[#E4E8F2] bg-[#F4F6FB]/50 hover:bg-[#EEF1F8]/70"
                        : "border-[#5B52E5]/30 bg-[#EAE8FE]/45 hover:bg-[#EAE8FE]/70"
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                          item.is_read
                            ? "bg-white text-[#5C6278] border border-[#E4E8F2]"
                            : "bg-[#5B52E5] text-white"
                        }`}
                      >
                        <Bell className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-sm font-semibold text-[#181A33] break-words">
                            {item.title}
                          </span>
                          {!item.is_read ? (
                            <span className="h-2 w-2 rounded-full bg-[#E9782D] shrink-0" />
                          ) : null}
                          <Badge tone={item.is_read ? "neutral" : "lavender"} className="capitalize">
                            {item.type.replace(/_/g, " ")}
                          </Badge>
                        </div>
                        <p className="text-xs sm:text-sm text-[#5C6278] mt-1 break-words">
                          {item.message}
                        </p>
                        <p className="text-[11px] font-mono text-[#5C6278] mt-1.5 tabular-nums">
                          {new Date(item.created_at).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    {canNavigate ? (
                      <ChevronRight className="h-4 w-4 text-[#5C6278] shrink-0 mt-1" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
