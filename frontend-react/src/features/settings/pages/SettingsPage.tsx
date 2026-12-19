import { useQueryClient } from "@tanstack/react-query";
import { Bell, KeyRound, LogOut, Shield, Trash2, User } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Badge, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { changePassword } from "@/features/auth/authApi";
import { AdminMfaCard } from "@/features/auth/components/AdminMfaCard";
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
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdNotice, setPwdNotice] = useState<string | null>(null);
  const [pwdError, setPwdError] = useState<string | null>(null);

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

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdNotice(null);
    setPwdError(null);
    if (!currentPassword) {
      setPwdError("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setPwdError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwdError("New passwords do not match.");
      return;
    }
    setPwdSaving(true);
    try {
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPwdNotice("Password updated. All other active sessions have been signed out.");
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : "Failed to change password.");
    } finally {
      setPwdSaving(false);
    }
  };

  const initials = (user?.full_name || "U")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div>
        <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px] text-[#181A33]">
          Workspace &amp; Account Settings
        </h1>
        <p className="text-sm text-[#5C6278] mt-0.5">
          Customize notification preferences, inspect your account, and manage your active session.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 text-[#5B52E5]" />
              <CardTitle>Account Profile</CardTitle>
            </div>
            <Badge tone="lavender" className="capitalize">
              {user?.role}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#5B52E5] text-lg font-bold text-white shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="font-display text-base font-bold text-[#181A33] truncate">
                  {user?.full_name}
                </p>
                <p className="text-sm text-[#5C6278] truncate">{user?.email}</p>
              </div>
            </div>

            <div className="rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] divide-y divide-[#E4E8F2] text-xs">
              <div className="px-4 py-2.5 flex items-center justify-between">
                <span className="text-[#5C6278]">User ID</span>
                <span className="font-mono font-semibold text-[#181A33] tabular-nums">
                  #{user?.id}
                </span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between">
                <span className="text-[#5C6278]">Account Status</span>
                <Badge tone={user?.is_active ? "mint" : "red"}>
                  {user?.is_active ? "Active" : "Inactive"}
                </Badge>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between">
                <span className="text-[#5C6278]">Member Since</span>
                <span className="font-mono font-semibold text-[#181A33] tabular-nums">
                  {user?.created_at ? new Date(user.created_at).toLocaleDateString() : "—"}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#5B52E5]" />
              <CardTitle>Session &amp; Cache</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs sm:text-sm text-[#5C6278] leading-relaxed">
              Your session is authenticated using HTTP-only cookies and JWT tokens. Clearing local
              cache forces fresh requests from the server without signing you out.
            </p>
            {cacheNotice ? (
              <div
                role="status"
                className="rounded-[12px] border border-[#116530]/20 bg-[#E0F7E6] px-3.5 py-2 text-xs font-medium text-[#116530]"
              >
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
            <KeyRound className="h-4 w-4 text-[#5B52E5]" />
            <CardTitle>Change Password</CardTitle>
          </div>
          <Badge tone="neutral">Revokes other sessions</Badge>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-4">
            {pwdNotice ? (
              <div
                role="status"
                className="rounded-[12px] border border-[#116530]/20 bg-[#E0F7E6] px-3.5 py-2 text-xs font-medium text-[#116530]"
              >
                {pwdNotice}
              </div>
            ) : null}
            {pwdError ? (
              <div
                role="alert"
                className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700"
              >
                {pwdError}
              </div>
            ) : null}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Input
                label="Current Password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
              />
              <Input
                label="New Password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 8 characters"
              />
              <Input
                label="Confirm New Password"
                type="password"
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Re-enter new password"
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="primary" disabled={pwdSaving}>
                {pwdSaving ? "Updating..." : "Update Password"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {user?.role === "admin" ? <AdminMfaCard /> : null}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#5B52E5]" />
            <CardTitle>Notification Preferences</CardTitle>
          </div>
          <Badge tone="neutral">In-app active</Badge>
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
                <div
                  role="status"
                  className="rounded-[12px] border border-[#116530]/20 bg-[#E0F7E6] px-3.5 py-2 text-xs font-medium text-[#116530]"
                >
                  {saveNotice}
                </div>
              ) : null}
              {saveError ? (
                <div
                  role="alert"
                  className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700"
                >
                  {saveError}
                </div>
              ) : null}

              <div className="divide-y divide-[#E4E8F2] rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB]/70">
                {(
                  [
                    [
                      "in_app_enabled",
                      "In-App Notifications",
                      "Show notifications in the top bar bell dropdown and Notifications Center.",
                    ],
                    [
                      "email_enabled",
                      "Email Notifications",
                      "Saved preference for outbound email alerts (SMTP delivery deferred in this build).",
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
                    className="flex items-center justify-between gap-4 px-4 py-3.5 cursor-pointer hover:bg-white/70 transition-colors"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#181A33]">{title}</p>
                      <p className="text-xs text-[#5C6278]">{desc}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs[key]}
                      onChange={(e) =>
                        setPrefs((prev) => ({ ...prev, [key]: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-[#E4E8F2] accent-[#5B52E5]"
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
