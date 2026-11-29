import { useQueryClient } from "@tanstack/react-query";
import { Bell, LogOut, Shield, Trash2, User } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { useAuth } from "@/features/auth/useAuth";
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from "../hooks/useSettings";
import type { NotificationPreferences } from "../types/settings";

export function SettingsPage() {
  const { user, logout } = useAuth();
  const qc = useQueryClient();

  const prefsQuery = useNotificationPreferences(Boolean(user));
  const updatePrefsMutation = useUpdateNotificationPreferences();

  const [prefs, setPrefs] = useState<NotificationPreferences>({
    in_app_enabled: true,
    email_enabled: true,
    email_on_grade_released: true,
    email_on_deadline: true,
    email_on_reevaluation: true,
  });
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);

  useEffect(() => {
    if (prefsQuery.data) {
      setPrefs(prefsQuery.data);
    }
  }, [prefsQuery.data]);

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveNotice(null);
    setSaveError(null);
    try {
      await updatePrefsMutation.mutateAsync(prefs);
      setSaveNotice("Notification preferences saved.");
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save preferences.");
    }
  };

  const handleClearCache = () => {
    qc.clear();
    setCacheNotice("Local React Query cache cleared.");
  };

  const initials = (user?.full_name || "U")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Settings
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Manage your account profile, notification preferences, and active session.
        </p>
        <div className="h-[3px] w-9 rounded-full bg-[#3478F6] mt-2.5" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 text-[#3478F6]" />
              <CardTitle>Account Profile</CardTitle>
            </div>
            <Badge tone="blue" className="capitalize">
              {user?.role}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#3478F6] text-lg font-bold text-white shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="text-base font-bold text-slate-900 truncate">{user?.full_name}</p>
                <p className="text-sm text-slate-500 truncate">{user?.email}</p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white/75 divide-y divide-slate-200/70 text-xs">
              <div className="px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-slate-500">User ID</span>
                <span className="font-semibold text-slate-900">#{user?.id}</span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-slate-500">Account Status</span>
                <Badge tone={user?.is_active ? "emerald" : "red"}>
                  {user?.is_active ? "Active" : "Inactive"}
                </Badge>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-slate-500">Member Since</span>
                <span className="font-semibold text-slate-900">
                  {user?.created_at ? new Date(user.created_at).toLocaleDateString() : "—"}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#3478F6]" />
              <CardTitle>Session &amp; Cache</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs text-slate-600">
              Your session is authenticated using secure HTTP-only cookies and JWT tokens.
            </p>
            {cacheNotice ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                {cacheNotice}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2.5">
              <Button variant="danger" size="sm" onClick={() => void logout()}>
                <LogOut className="h-4 w-4" />
                Sign Out
              </Button>
              <Button variant="secondary" size="sm" onClick={handleClearCache}>
                <Trash2 className="h-4 w-4" />
                Clear Local Cache
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#3478F6]" />
            <CardTitle>Notification Preferences</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {prefsQuery.isLoading ? (
            <LoadingState message="Loading notification preferences..." />
          ) : prefsQuery.isError ? (
            <ErrorState
              message={prefsQuery.error.message}
              onRetry={() => void prefsQuery.refetch()}
            />
          ) : (
            <form onSubmit={(e) => void handleSavePreferences(e)} className="space-y-4">
              {saveNotice ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
                  {saveNotice}
                </div>
              ) : null}
              {saveError ? (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700">
                  {saveError}
                </div>
              ) : null}

              <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-white/75">
                {(
                  [
                    [
                      "in_app_enabled",
                      "In-App Notifications",
                      "Show notifications in the top bar bell dropdown and unread badge.",
                    ],
                    [
                      "email_enabled",
                      "Email Notifications",
                      "Master toggle for receiving notification emails.",
                    ],
                    [
                      "email_on_grade_released",
                      "Grade Release Emails",
                      "Receive email when an assignment grade is officially released.",
                    ],
                    [
                      "email_on_deadline",
                      "Deadline Alert Emails",
                      "Receive email for approaching deadlines and extensions.",
                    ],
                    [
                      "email_on_reevaluation",
                      "Re-evaluation Emails",
                      "Receive email for re-evaluation requests and decisions.",
                    ],
                  ] as const
                ).map(([key, title, desc]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between gap-4 px-4 py-3 cursor-pointer"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{title}</p>
                      <p className="text-xs text-slate-500">{desc}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs[key]}
                      onChange={(e) =>
                        setPrefs((prev) => ({ ...prev, [key]: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-500"
                    />
                  </label>
                ))}
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={updatePrefsMutation.isPending}
                >
                  {updatePrefsMutation.isPending ? "Saving..." : "Save Preferences"}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

