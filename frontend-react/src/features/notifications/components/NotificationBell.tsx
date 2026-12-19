import { Bell, CheckCheck } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/features/auth/useAuth";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from "../hooks/useNotifications";
import { resolveNotificationRoute, type NotificationItem } from "../types/notification";

export function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (!open) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onOutsideClick);
    window.addEventListener("keydown", onEsc);
    return () => {
      window.removeEventListener("mousedown", onOutsideClick);
      window.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const handleSelect = (item: NotificationItem) => {
    if (!item.is_read) {
      markReadMutation.mutate(item.id);
    }
    const target = resolveNotificationRoute(item.link_url);
    if (target) {
      setOpen(false);
      navigate(target);
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="relative flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border border-[#E4E8F2] bg-white text-[#181A33] hover:bg-[#EEF1F8] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B52E5]"
      >
        <Bell className="h-4 w-4 sm:h-[18px] sm:w-[18px]" strokeWidth={1.9} />
        {unreadCount > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E9782D] px-1 text-[10px] font-bold text-white ring-2 ring-white tabular-nums">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="fixed inset-x-3 top-18 sm:inset-auto sm:absolute sm:right-0 sm:top-auto sm:mt-2 w-auto sm:w-96 max-w-[calc(100vw-1.5rem)] rounded-[18px] border border-[#E4E8F2] bg-white p-3 shadow-2xl z-40">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E4E8F2]">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#181A33]">Notifications</h3>
              <p className="text-[11px] text-[#5C6278]">
                {unreadCount > 0 ? `${unreadCount} unread` : "All caught up"}
              </p>
            </div>
            {unreadCount > 0 ? (
              <button
                type="button"
                disabled={markAllMutation.isPending}
                onClick={() => markAllMutation.mutate()}
                className="inline-flex min-h-9 sm:min-h-0 items-center gap-1 rounded-full bg-[#EAE8FE] px-2.5 py-1 text-xs font-semibold text-[#5B52E5] hover:bg-[#5B52E5] hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            ) : null}
          </div>

          <div className="mt-2 max-h-80 overflow-y-auto space-y-1.5">
            {notificationsQuery.isLoading ? (
              <p className="py-6 text-center text-xs text-[#5C6278]">Loading notifications...</p>
            ) : notificationsQuery.isError ? (
              <div className="py-4 text-center space-y-2">
                <p className="text-xs text-red-600">{notificationsQuery.error.message}</p>
                <button
                  type="button"
                  onClick={() => void notificationsQuery.refetch()}
                  className="inline-flex min-h-9 sm:min-h-0 items-center justify-center rounded-full border border-[#E4E8F2] px-3 py-1 text-xs font-semibold text-[#181A33] hover:bg-[#EEF1F8] cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#5C6278]">
                No notifications yet.
              </p>
            ) : (
              notifications.slice(0, 8).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item)}
                  className={`w-full text-left rounded-[12px] border px-3 py-2.5 transition-colors cursor-pointer ${item.is_read
                    ? "border-[#E4E8F2]/80 bg-[#F4F6FB]/50 hover:bg-[#EEF1F8]"
                    : "border-[#5B52E5]/25 bg-[#EAE8FE]/45 hover:bg-[#EAE8FE]/70"
                    }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-[#181A33] break-words [overflow-wrap:anywhere]">
                      {item.title}
                    </span>
                    {!item.is_read ? (
                      <span className="h-2 w-2 rounded-full bg-[#E9782D] shrink-0 mt-1" />
                    ) : null}
                  </div>
                  <p className="text-xs text-[#5C6278] mt-0.5 line-clamp-2 break-words [overflow-wrap:anywhere]">
                    {item.message}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5 text-[10px] text-[#5C6278]">
                    <span className="capitalize">{item.type.replace(/_/g, " ")}</span>
                    <span className="shrink-0 font-mono tabular-nums">
                      {new Date(item.created_at).toLocaleString()}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="mt-2 pt-2 border-t border-[#E4E8F2]">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate("/notifications");
              }}
              className="w-full rounded-full py-1.5 text-center text-xs font-semibold text-[#5B52E5] hover:bg-[#EAE8FE]/60 transition-colors cursor-pointer"
            >
              View all notifications &rarr;
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
