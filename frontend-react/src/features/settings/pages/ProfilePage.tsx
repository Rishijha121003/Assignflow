import { ArrowRight, BookOpen, Building2, Mail, Settings, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/StateFeedback";
import { useAuth } from "@/features/auth/useAuth";
import { useClassesList } from "@/features/classes/hooks/useClasses";
import {
  useInstitutionOverview,
  useTeachingAssignments,
} from "@/features/institution/hooks/useInstitution";

export function ProfilePage() {
  const { user } = useAuth();
  const role = user?.role;

  const overviewQuery = useInstitutionOverview(role === "admin");
  const teachingQuery = useTeachingAssignments(role === "teacher");
  const classesQuery = useClassesList(role === "student" || role === "teacher");

  const initials = (user?.full_name || "U")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const roleBadgeLabel =
    role === "admin" ? "Administrator" : role === "teacher" ? "Teacher" : "Student";

  const avatarTint =
    role === "admin"
      ? "bg-[#181A33] text-white"
      : role === "teacher"
      ? "bg-[#5B52E5] text-white"
      : "bg-[#E9782D] text-white";

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {/* Stitch Profile Hero Card */}
      <section className="rounded-[20px] border border-[#E4E8F2] bg-gradient-to-r from-[#EAE8FE]/75 via-white to-[#E1F2FE]/65 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <div
            className={`flex h-16 w-16 sm:h-20 sm:w-20 shrink-0 items-center justify-center rounded-full text-xl sm:text-2xl font-bold shadow-sm ${avatarTint}`}
          >
            {initials}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px] text-[#181A33] truncate">
                {user?.full_name}
              </h1>
              <Badge tone="lavender">{roleBadgeLabel}</Badge>
              <Badge tone={user?.is_active ? "mint" : "red"}>
                {user?.is_active ? "Active" : "Inactive"}
              </Badge>
            </div>
            <p className="text-sm text-[#5C6278] flex items-center gap-1.5 mt-1 truncate">
              <Mail className="h-3.5 w-3.5 shrink-0" />
              {user?.email}
            </p>
          </div>
        </div>

        <Link to="/settings" className="shrink-0">
          <Button variant="secondary" size="sm">
            <Settings className="h-4 w-4" />
            Preferences &amp; Security
          </Button>
        </Link>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-5">
        {/* Account Details */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#5B52E5]" />
              <CardTitle>Academic Account Profile</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-3.5">
                <p className="text-[11px] font-medium text-[#5C6278]">Full Name</p>
                <p className="text-sm font-semibold text-[#181A33] mt-0.5">{user?.full_name}</p>
              </div>
              <div className="rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-3.5">
                <p className="text-[11px] font-medium text-[#5C6278]">Account ID</p>
                <p className="font-mono text-sm font-semibold text-[#181A33] mt-0.5 tabular-nums">
                  #{user?.id}
                </p>
              </div>
              <div className="rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-3.5">
                <p className="text-[11px] font-medium text-[#5C6278]">Role</p>
                <p className="text-sm font-semibold text-[#181A33] mt-0.5 capitalize">{role}</p>
              </div>
              <div className="rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-3.5">
                <p className="text-[11px] font-medium text-[#5C6278]">Member Since</p>
                <p className="font-mono text-sm font-semibold text-[#181A33] mt-0.5 tabular-nums">
                  {user?.created_at ? new Date(user.created_at).toLocaleDateString() : "—"}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Role Scope Summary */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              {role === "admin" ? (
                <Building2 className="h-4 w-4 text-[#5B52E5]" />
              ) : (
                <BookOpen className="h-4 w-4 text-[#5B52E5]" />
              )}
              <CardTitle>
                {role === "admin"
                  ? "Administrative Scope"
                  : role === "teacher"
                  ? "Teaching Summary"
                  : "Enrollment Summary"}
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {role === "admin" ? (
              <>
                <div className="rounded-[14px] bg-[#EAE8FE] border border-[#E4E8F2] p-4">
                  <p className="text-xs font-medium text-[#5C6278]">Institution</p>
                  <p className="font-display text-lg font-bold text-[#181A33] mt-0.5">
                    {overviewQuery.data?.institution?.name ?? "Loading..."}
                  </p>
                  <p className="text-xs text-[#5C6278] mt-1 tabular-nums">
                    {overviewQuery.data?.academic_units.length ?? 0} authorized academic unit(s)
                  </p>
                </div>
                <Link
                  to="/admin/units"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#5B52E5] hover:underline"
                >
                  Open Academic Units <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            ) : role === "teacher" ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-[14px] bg-[#EAE8FE] border border-[#E4E8F2] p-3.5">
                    <p className="text-xs font-medium text-[#5C6278]">Assigned Classes</p>
                    <p className="font-display text-2xl font-bold text-[#181A33] tabular-nums mt-0.5">
                      {classesQuery.data?.length ?? 0}
                    </p>
                  </div>
                  <div className="rounded-[14px] bg-[#E1F2FE] border border-[#E4E8F2] p-3.5">
                    <p className="text-xs font-medium text-[#5C6278]">Assigned Subjects</p>
                    <p className="font-display text-2xl font-bold text-[#181A33] tabular-nums mt-0.5">
                      {teachingQuery.data?.length ?? 0}
                    </p>
                  </div>
                </div>
                <Link
                  to="/classes"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#5B52E5] hover:underline"
                >
                  View My Classes <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            ) : (
              <>
                <div className="rounded-[14px] bg-[#E0F7E6] border border-[#E4E8F2] p-4">
                  <p className="text-xs font-medium text-[#5C6278]">Enrolled Classes</p>
                  <p className="font-display text-2xl font-bold text-[#116530] tabular-nums mt-0.5">
                    {classesQuery.data?.length ?? 0}
                  </p>
                </div>
                <Link
                  to="/classes"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#5B52E5] hover:underline"
                >
                  Browse My Classes <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
