import { zodResolver } from "@hookform/resolvers/zod";
import {
  BookOpen,
  Check,
  Copy,
  GraduationCap,
  MailPlus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { useAuth } from "@/features/auth/useAuth";
import { AcademicUnitSelector } from "../components/AcademicUnitSelector";
import {
  useAddUnitStudentRoster,
  useAdminUnits,
  useInviteUnitTeacher,
  useReinviteUnitTeacher,
  useRevokeUnitStudentRoster,
  useRevokeUnitTeacherInvite,
  useSecurityAuditLogs,
  useUnitStudentRoster,
  useUnitTeachers,
  useUpdateUnitTeacherStatus,
} from "../hooks/useInstitution";
import {
  inviteTeacherSchema,
  verifiedStudentSchema,
  type InviteTeacherFormValues,
  type VerifiedStudentFormValues,
} from "../schemas/institutionSchemas";
import type { InstitutionalTeacherResponse } from "../types/institution";

function teacherStatusMeta(t: InstitutionalTeacherResponse): {
  label: string;
  tone: "mint" | "amber" | "red";
  isInvited: boolean;
} {
  const status = t.account_status ?? (t.is_active ? "active" : "suspended");
  if (status === "invited" || status === "pending_activation") {
    return { label: "Invited", tone: "amber", isInvited: true };
  }
  if (status === "suspended" || !t.is_active) {
    return { label: "Suspended", tone: "red", isInvited: false };
  }
  return { label: "Active", tone: "mint", isInvited: false };
}

export function AdminTeachersPage() {
  const { user } = useAuth();
  const unitsQuery = useAdminUnits(Boolean(user));
  const units = useMemo(() => unitsQuery.data ?? [], [unitsQuery.data]);

  const [activeTab, setActiveTab] = useState<"teachers" | "roster" | "audit">("teachers");
  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);
  const [activeOnly, setActiveOnly] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [issuedInvite, setIssuedInvite] = useState<InstitutionalTeacherResponse | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusTarget, setStatusTarget] = useState<InstitutionalTeacherResponse | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [rosterError, setRosterError] = useState<string | null>(null);

  useEffect(() => {
    if (units.length === 0) {
      setSelectedUnitId(null);
      return;
    }
    if (selectedUnitId === null || !units.some((u) => u.id === selectedUnitId)) {
      setSelectedUnitId(units[0].id);
    }
  }, [units, selectedUnitId]);

  const teachersQuery = useUnitTeachers(selectedUnitId, activeOnly, selectedUnitId !== null);
  const rosterQuery = useUnitStudentRoster(
    selectedUnitId,
    selectedUnitId !== null && activeTab === "roster"
  );
  const auditLogsQuery = useSecurityAuditLogs(activeTab === "audit");
  const inviteMutation = useInviteUnitTeacher(selectedUnitId);
  const reinviteMutation = useReinviteUnitTeacher(selectedUnitId);
  const revokeInviteMutation = useRevokeUnitTeacherInvite(selectedUnitId);
  const statusMutation = useUpdateUnitTeacherStatus(selectedUnitId);
  const addRosterMutation = useAddUnitStudentRoster(selectedUnitId);
  const revokeRosterMutation = useRevokeUnitStudentRoster(selectedUnitId);

  const inviteForm = useForm<InviteTeacherFormValues>({
    resolver: zodResolver(inviteTeacherSchema),
    defaultValues: { full_name: "", email: "" },
  });

  const rosterForm = useForm<VerifiedStudentFormValues>({
    resolver: zodResolver(verifiedStudentSchema),
    defaultValues: { email: "", roll_number: "", full_name: "" },
  });

  const closeInviteDialog = () => {
    setInviteError(null);
    inviteForm.reset({ full_name: "", email: "" });
    setInviteOpen(false);
  };

  useEffect(() => {
    if (!inviteOpen) return;
    setInviteError(null);
    inviteForm.reset({ full_name: "", email: "" });
  }, [inviteOpen, inviteForm]);

  const teachers = useMemo(() => teachersQuery.data ?? [], [teachersQuery.data]);
  const filteredTeachers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter(
      (t) => t.full_name.toLowerCase().includes(q) || t.email.toLowerCase().includes(q)
    );
  }, [teachers, searchTerm]);

  const activeCount = teachers.filter((t) => teacherStatusMeta(t).label === "Active").length;
  const pendingCount = teachers.filter((t) => teacherStatusMeta(t).isInvited).length;
  const totalAssignedSubjects = teachers.reduce((sum, t) => sum + t.assigned_subject_count, 0);

  const handleInviteTeacher = async (values: InviteTeacherFormValues) => {
    setInviteError(null);
    setActionError(null);
    try {
      const invited = await inviteMutation.mutateAsync({
        full_name: values.full_name.trim(),
        email: values.email.trim().toLowerCase(),
      });
      setCopiedLink(false);
      setIssuedInvite(invited);
      closeInviteDialog();
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : "Failed to invite teacher.");
    }
  };

  const handleReinviteTeacher = async (teacher: InstitutionalTeacherResponse) => {
    setActionError(null);
    try {
      const refreshed = await reinviteMutation.mutateAsync(teacher.id);
      setCopiedLink(false);
      setIssuedInvite(refreshed);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to resend invitation.");
    }
  };

  const handleRevokeInvite = async (teacher: InstitutionalTeacherResponse) => {
    setActionError(null);
    try {
      await revokeInviteMutation.mutateAsync(teacher.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to revoke invitation.");
    }
  };

  const handleCopyInviteUrl = async () => {
    if (!issuedInvite?.invitation_url) return;
    try {
      await navigator.clipboard.writeText(issuedInvite.invitation_url);
      setCopiedLink(true);
    } catch {
      setCopiedLink(false);
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!statusTarget) return;
    setStatusError(null);
    try {
      await statusMutation.mutateAsync({
        teacherId: statusTarget.id,
        payload: { is_active: !statusTarget.is_active },
      });
      setStatusTarget(null);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Failed to update teacher status.");
    }
  };

  const handleAddRosterStudent = async (values: VerifiedStudentFormValues) => {
    setRosterError(null);
    try {
      await addRosterMutation.mutateAsync({
        email: values.email.trim().toLowerCase(),
        roll_number: values.roll_number?.trim() || null,
        full_name: values.full_name?.trim() || null,
      });
      rosterForm.reset({ email: "", roll_number: "", full_name: "" });
      setRosterOpen(false);
    } catch (err) {
      setRosterError(err instanceof Error ? err.message : "Failed to add verified student.");
    }
  };

  if (unitsQuery.isLoading) {
    return (
      <Card>
        <CardContent className="py-12">
          <LoadingState message="Loading academic unit scope..." />
        </CardContent>
      </Card>
    );
  }

  if (unitsQuery.isError) {
    return (
      <Card>
        <CardContent className="py-10">
          <ErrorState
            message={unitsQuery.error.message || "Unable to load academic units."}
            onRetry={() => void unitsQuery.refetch()}
          />
        </CardContent>
      </Card>
    );
  }

  const rosterRecords = rosterQuery.data ?? [];

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px] text-[#181A33]">
            Faculty &amp; Onboarding
          </h1>
          <p className="text-sm text-[#5C6278] mt-0.5">
            Invite teachers with single-use activation links and manage the verified student roster.
          </p>
        </div>

        {selectedUnitId !== null ? (
          activeTab === "teachers" ? (
            <Button type="button" onClick={() => setInviteOpen(true)}>
              <MailPlus className="h-4 w-4" />
              Invite Teacher
            </Button>
          ) : (
            <Button type="button" onClick={() => setRosterOpen(true)}>
              <GraduationCap className="h-4 w-4" />
              Add Verified Student
            </Button>
          )
        ) : null}
      </div>

      {units.length === 0 ? (
        <Card>
          <CardContent className="py-10">
            <EmptyState
              title="No academic units assigned"
              description="Teacher and roster management requires at least one assigned academic unit."
            />
          </CardContent>
        </Card>
      ) : (
        <>
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="rounded-[18px] bg-[#EAE8FE] border border-[#E4E8F2] p-4 flex items-center justify-between gap-2">
              <div>
                <p className="text-[12px] font-medium text-[#5C6278]">Total Faculty</p>
                <p className="font-display text-2xl font-bold tabular-nums text-[#181A33]">
                  {teachers.length}
                </p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-white text-[#5B52E5]">
                <Users className="h-5 w-5" />
              </span>
            </div>

            <div className="rounded-[18px] bg-[#E0F7E6] border border-[#E4E8F2] p-4 flex items-center justify-between gap-2">
              <div>
                <p className="text-[12px] font-medium text-[#5C6278]">Active</p>
                <p className="font-display text-2xl font-bold tabular-nums text-[#116530]">
                  {activeCount}
                </p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-white text-[#116530]">
                <UserCheck className="h-5 w-5" />
              </span>
            </div>

            <div className="rounded-[18px] bg-[#FCE9DC] border border-[#E4E8F2] p-4 flex items-center justify-between gap-2">
              <div>
                <p className="text-[12px] font-medium text-[#5C6278]">Pending Invite</p>
                <p className="font-display text-2xl font-bold tabular-nums text-[#181A33]">
                  {pendingCount}
                </p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-white text-[#E9782D]">
                <MailPlus className="h-5 w-5" />
              </span>
            </div>

            <div className="rounded-[18px] bg-[#E1F2FE] border border-[#E4E8F2] p-4 flex items-center justify-between gap-2">
              <div>
                <p className="text-[12px] font-medium text-[#5C6278]">Assigned Subjects</p>
                <p className="font-display text-2xl font-bold tabular-nums text-[#181A33]">
                  {totalAssignedSubjects}
                </p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-white text-[#4A80E8]">
                <BookOpen className="h-5 w-5" />
              </span>
            </div>
          </section>

          <Card>
            <CardContent className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <AcademicUnitSelector
                  units={units}
                  selectedUnitId={selectedUnitId}
                  onChange={setSelectedUnitId}
                />
                <div className="inline-flex rounded-full border border-[#E4E8F2] bg-[#F4F6FB] p-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab("teachers")}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      activeTab === "teachers"
                        ? "bg-white text-[#5B52E5] shadow-2xs"
                        : "text-[#5C6278] hover:text-[#181A33]"
                    }`}
                  >
                    Teachers
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("roster")}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      activeTab === "roster"
                        ? "bg-white text-[#5B52E5] shadow-2xs"
                        : "text-[#5C6278] hover:text-[#181A33]"
                    }`}
                  >
                    Student Roster
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("audit")}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      activeTab === "audit"
                        ? "bg-white text-[#5B52E5] shadow-2xs"
                        : "text-[#5C6278] hover:text-[#181A33]"
                    }`}
                  >
                    Security Logs
                  </button>
                </div>
              </div>

              {activeTab === "teachers" ? (
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex min-h-10 sm:min-h-0 items-center gap-2 rounded-full border border-[#E4E8F2] bg-[#F4F6FB] px-3.5 py-1.5 text-xs font-semibold text-[#181A33] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeOnly}
                      onChange={(e) => setActiveOnly(e.target.checked)}
                      className="h-4 w-4 rounded border-[#E4E8F2] accent-[#5B52E5]"
                    />
                    Active only
                  </label>

                  <div className="relative flex-1 sm:flex-initial">
                    <Search className="h-4 w-4 text-[#5C6278] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Search teacher..."
                      aria-label="Search teachers"
                      className="h-10 w-full sm:w-60 rounded-full border border-[#E4E8F2] bg-[#F4F6FB] pl-9 pr-3.5 text-sm text-[#181A33] placeholder:text-[#5C6278]/70 outline-none focus:bg-white focus:border-[#5B52E5]"
                    />
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {actionError ? (
            <div
              role="alert"
              className="rounded-[12px] border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
            >
              {actionError}
            </div>
          ) : null}

          {activeTab === "teachers" ? (
            <Card>
              <CardContent>
                {teachersQuery.isLoading ? (
                  <LoadingState message="Loading teachers..." />
                ) : teachersQuery.isError ? (
                  <ErrorState
                    message={teachersQuery.error.message || "Unable to load teachers."}
                    onRetry={() => void teachersQuery.refetch()}
                  />
                ) : filteredTeachers.length === 0 ? (
                  <EmptyState
                    title={teachers.length === 0 ? "No teacher accounts yet" : "No matching teachers"}
                    description={
                      teachers.length === 0
                        ? "Invite a teacher account to generate a single-use activation link."
                        : "Try adjusting your search or active-only filter."
                    }
                  />
                ) : (
                  <>
                    <div className="hidden md:block">
                      <Table>
                        <TableHead>
                          <TableRow>
                            <TableHeaderCell>Teacher</TableHeaderCell>
                            <TableHeaderCell>Status</TableHeaderCell>
                            <TableHeaderCell>Unit Subjects</TableHeaderCell>
                            <TableHeaderCell>Created</TableHeaderCell>
                            <TableHeaderCell className="text-right">Actions</TableHeaderCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {filteredTeachers.map((t) => {
                            const meta = teacherStatusMeta(t);
                            return (
                              <TableRow key={t.id}>
                                <TableCell>
                                  <div className="flex items-center gap-3">
                                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EAE8FE] text-[#5B52E5] text-xs font-bold">
                                      {t.full_name
                                        .split(/\s+/)
                                        .map((p) => p[0])
                                        .join("")
                                        .slice(0, 2)
                                        .toUpperCase()}
                                    </span>
                                    <div>
                                      <div className="font-semibold text-[#181A33]">{t.full_name}</div>
                                      <div className="text-xs text-[#5C6278]">{t.email}</div>
                                    </div>
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <Badge tone={meta.tone}>{meta.label}</Badge>
                                </TableCell>
                                <TableCell>
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#181A33] tabular-nums">
                                    <Users className="h-3.5 w-3.5 text-[#5B52E5]" />
                                    {t.assigned_subject_count}
                                  </span>
                                </TableCell>
                                <TableCell className="text-xs font-mono text-[#5C6278] tabular-nums">
                                  {new Date(t.created_at).toLocaleDateString()}
                                </TableCell>
                                <TableCell className="text-right">
                                  <div className="inline-flex items-center gap-2">
                                    {meta.isInvited ? (
                                      <>
                                        <Button
                                          type="button"
                                          variant="secondary"
                                          size="sm"
                                          disabled={reinviteMutation.isPending}
                                          onClick={() => void handleReinviteTeacher(t)}
                                        >
                                          <RefreshCw className="h-3.5 w-3.5" />
                                          Resend Invite
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="danger"
                                          size="sm"
                                          disabled={revokeInviteMutation.isPending}
                                          onClick={() => void handleRevokeInvite(t)}
                                        >
                                          Revoke
                                        </Button>
                                      </>
                                    ) : (
                                      <Button
                                        type="button"
                                        variant={t.is_active ? "secondary" : "primary"}
                                        size="sm"
                                        onClick={() => {
                                          setStatusError(null);
                                          setStatusTarget(t);
                                        }}
                                      >
                                        {t.is_active ? (
                                          <>
                                            <UserMinus className="h-3.5 w-3.5" />
                                            Suspend
                                          </>
                                        ) : (
                                          <>
                                            <UserCheck className="h-3.5 w-3.5" />
                                            Reactivate
                                          </>
                                        )}
                                      </Button>
                                    )}
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>

                    <div className="md:hidden space-y-3">
                      {filteredTeachers.map((t) => {
                        const meta = teacherStatusMeta(t);
                        return (
                          <div
                            key={t.id}
                            className="rounded-[16px] border border-[#E4E8F2] bg-[#F4F6FB] p-3.5 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#181A33] truncate">
                                  {t.full_name}
                                </p>
                                <p className="text-xs text-[#5C6278] truncate">{t.email}</p>
                              </div>
                              <Badge tone={meta.tone}>{meta.label}</Badge>
                            </div>
                            <div className="flex items-center justify-between text-xs text-[#5C6278]">
                              <span>Assigned subjects in unit: {t.assigned_subject_count}</span>
                              <span className="font-mono tabular-nums">
                                {new Date(t.created_at).toLocaleDateString()}
                              </span>
                            </div>
                            {meta.isInvited ? (
                              <div className="flex gap-2">
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  className="flex-1"
                                  onClick={() => void handleReinviteTeacher(t)}
                                >
                                  Resend Invite
                                </Button>
                                <Button
                                  type="button"
                                  variant="danger"
                                  size="sm"
                                  onClick={() => void handleRevokeInvite(t)}
                                >
                                  Revoke
                                </Button>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                variant={t.is_active ? "secondary" : "primary"}
                                size="sm"
                                className="w-full"
                                onClick={() => {
                                  setStatusError(null);
                                  setStatusTarget(t);
                                }}
                              >
                                {t.is_active ? "Suspend Teacher" : "Reactivate Teacher"}
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          ) : activeTab === "roster" ? (
            <Card>
              <CardContent>
                {rosterQuery.isLoading ? (
                  <LoadingState message="Loading verified student roster..." />
                ) : rosterQuery.isError ? (
                  <ErrorState
                    message={rosterQuery.error.message || "Unable to load student roster."}
                    onRetry={() => void rosterQuery.refetch()}
                  />
                ) : rosterRecords.length === 0 ? (
                  <EmptyState
                    title="No verified student records"
                    description="Add student emails (and optional roll numbers) so only authorized students can self-register."
                  />
                ) : (
                  <Table>
                    <TableHead>
                      <TableRow>
                        <TableHeaderCell>Email</TableHeaderCell>
                        <TableHeaderCell>Name</TableHeaderCell>
                        <TableHeaderCell>Roll Number</TableHeaderCell>
                        <TableHeaderCell>Status</TableHeaderCell>
                        <TableHeaderCell className="text-right">Action</TableHeaderCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {rosterRecords.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="font-medium text-[#181A33]">{r.email}</TableCell>
                          <TableCell className="text-[#5C6278]">{r.full_name || "—"}</TableCell>
                          <TableCell className="font-mono text-xs text-[#5C6278]">
                            {r.roll_number || "—"}
                          </TableCell>
                          <TableCell>
                            <Badge
                              tone={
                                r.status === "registered"
                                  ? "mint"
                                  : r.status === "revoked"
                                  ? "red"
                                  : "amber"
                              }
                            >
                              {r.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            {r.status === "pending" ? (
                              <Button
                                type="button"
                                variant="danger"
                                size="sm"
                                disabled={revokeRosterMutation.isPending}
                                onClick={() => void revokeRosterMutation.mutateAsync(r.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Revoke
                              </Button>
                            ) : (
                              <span className="text-xs text-[#8B92A9]">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent>
                {auditLogsQuery.isLoading ? (
                  <LoadingState message="Loading security audit logs..." />
                ) : auditLogsQuery.isError ? (
                  <ErrorState
                    message={auditLogsQuery.error.message || "Unable to load security logs."}
                    onRetry={() => void auditLogsQuery.refetch()}
                  />
                ) : (auditLogsQuery.data?.items ?? []).length === 0 ? (
                  <EmptyState
                    title="No security events recorded"
                    description="Authentication, invitation, MFA, and authorization events inside your scope appear here."
                  />
                ) : (
                  <Table>
                    <TableHead>
                      <TableRow>
                        <TableHeaderCell>Timestamp</TableHeaderCell>
                        <TableHeaderCell>Event</TableHeaderCell>
                        <TableHeaderCell>Outcome</TableHeaderCell>
                        <TableHeaderCell>Actor / Target</TableHeaderCell>
                        <TableHeaderCell>Detail</TableHeaderCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {(auditLogsQuery.data?.items ?? []).map((ev) => (
                        <TableRow key={ev.id}>
                          <TableCell className="text-xs font-mono text-[#5C6278] tabular-nums whitespace-nowrap">
                            {new Date(ev.created_at).toLocaleString()}
                          </TableCell>
                          <TableCell className="font-mono text-xs font-semibold text-[#181A33]">
                            {ev.event_type}
                          </TableCell>
                          <TableCell>
                            <Badge
                              tone={
                                ev.outcome === "success"
                                  ? "mint"
                                  : ev.outcome === "denied"
                                  ? "amber"
                                  : "red"
                              }
                            >
                              {ev.outcome}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs font-mono text-[#5C6278]">
                            {ev.actor_user_id ?? "—"} / {ev.target_user_id ?? "—"}
                          </TableCell>
                          <TableCell className="text-xs text-[#5C6278] max-w-xs truncate">
                            {ev.detail || "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}

      {/* Invite Teacher Dialog */}
      <Dialog
        open={inviteOpen}
        onClose={() => {
          if (!inviteMutation.isPending) closeInviteDialog();
        }}
        dismissible={!inviteMutation.isPending}
        title="Invite Teacher Account"
        description="Creates an invited Teacher account and issues a single-use expiring activation link so the Teacher sets their own password."
      >
        <form
          onSubmit={(e) => void inviteForm.handleSubmit(handleInviteTeacher)(e)}
          className="space-y-4"
          noValidate
        >
          {inviteError ? (
            <div
              role="alert"
              className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {inviteError}
            </div>
          ) : null}

          <Input
            label="Full Name"
            placeholder="e.g. Dr. Jane Foster"
            error={inviteForm.formState.errors.full_name?.message}
            {...inviteForm.register("full_name")}
          />

          <Input
            label="Email Address"
            type="email"
            placeholder="teacher@college.edu"
            error={inviteForm.formState.errors.email?.message}
            {...inviteForm.register("email")}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={inviteMutation.isPending}
              onClick={closeInviteDialog}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={inviteMutation.isPending}>
              {inviteMutation.isPending ? "Generating Invite..." : "Create Invitation"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* One-time Invitation Link Display Dialog */}
      <Dialog
        open={Boolean(issuedInvite)}
        onClose={() => setIssuedInvite(null)}
        title="Teacher Activation Link"
        description="This single-use link is displayed only once and expires automatically."
      >
        <div className="space-y-4">
          {issuedInvite?.invitation_email_sent === false ? (
            <div className="rounded-[12px] border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
              Outbound email (SMTP) is not configured in this deployment. Copy and share this link
              securely with {issuedInvite.email}.
            </div>
          ) : null}

          <div className="rounded-[12px] border border-[#E4E8F2] bg-[#F4F6FB] p-3">
            <p className="text-[11px] font-semibold text-[#5C6278] mb-1">One-time activation URL</p>
            <code className="block break-all text-xs text-[#181A33]">
              {issuedInvite?.invitation_url || "Link unavailable"}
            </code>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => void handleCopyInviteUrl()}>
              {copiedLink ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copiedLink ? "Copied" : "Copy Link"}
            </Button>
            <Button type="button" onClick={() => setIssuedInvite(null)}>
              Done
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Add Verified Student Roster Dialog */}
      <Dialog
        open={rosterOpen}
        onClose={() => {
          if (!addRosterMutation.isPending) setRosterOpen(false);
        }}
        dismissible={!addRosterMutation.isPending}
        title="Add Verified Student"
        description="Authorize a student email (and optional roll number) to register inside your institution."
      >
        <form
          onSubmit={(e) => void rosterForm.handleSubmit(handleAddRosterStudent)(e)}
          className="space-y-4"
          noValidate
        >
          {rosterError ? (
            <div
              role="alert"
              className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {rosterError}
            </div>
          ) : null}

          <Input
            label="Student Email"
            type="email"
            placeholder="student@college.edu"
            error={rosterForm.formState.errors.email?.message}
            {...rosterForm.register("email")}
          />

          <Input
            label="Roll Number (optional)"
            placeholder="e.g. CS2026-041"
            error={rosterForm.formState.errors.roll_number?.message}
            {...rosterForm.register("roll_number")}
          />

          <Input
            label="Full Name (optional)"
            placeholder="e.g. Riya Patel"
            error={rosterForm.formState.errors.full_name?.message}
            {...rosterForm.register("full_name")}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={addRosterMutation.isPending}
              onClick={() => setRosterOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={addRosterMutation.isPending}>
              {addRosterMutation.isPending ? "Saving..." : "Add to Roster"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Suspend / Reactivate Teacher Confirmation */}
      <Dialog
        open={Boolean(statusTarget)}
        onClose={() => {
          if (!statusMutation.isPending) setStatusTarget(null);
        }}
        dismissible={!statusMutation.isPending}
        title={statusTarget?.is_active ? "Suspend Teacher Account" : "Reactivate Teacher Account"}
        description={
          statusTarget
            ? statusTarget.is_active
              ? `Suspending ${statusTarget.full_name} will revoke all active sessions and block sign-in immediately.`
              : `Re-enable sign-in and teaching access for ${statusTarget.full_name}.`
            : undefined
        }
      >
        <div className="space-y-4">
          {statusError ? (
            <div
              role="alert"
              className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {statusError}
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={statusMutation.isPending}
              onClick={() => setStatusTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={statusTarget?.is_active ? "danger" : "primary"}
              disabled={statusMutation.isPending}
              onClick={() => void handleConfirmStatusChange()}
            >
              {statusMutation.isPending
                ? "Updating..."
                : statusTarget?.is_active
                ? "Confirm Suspend"
                : "Confirm Reactivate"}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
