import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  History,
  RotateCcw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { useAssignmentsList } from "@/features/assignments/hooks/useAssignments";
import { useClassesList } from "@/features/classes/hooks/useClasses";
import { downloadAssignmentCsv } from "@/features/reports/services/reportsApi";
import { RevokeVerificationDialog } from "../components/RevokeVerificationDialog";
import { VerificationHistoryDialog } from "../components/VerificationHistoryDialog";
import {
  useBulkVerifySubmissions,
  useQuickSignGrid,
  useVerifySubmission,
} from "../hooks/useVerification";
import type { QuickSignItem, VerificationType } from "../types/verification";

function getVerifBadgeTone(status: string): "emerald" | "amber" | "neutral" {
  if (status === "VERIFIED") return "emerald";
  if (status === "PENDING") return "amber";
  return "neutral";
}

export function QuickSignPage() {
  const classesQuery = useClassesList(true);
  const assignmentsQuery = useAssignmentsList(true);

  const classes = useMemo(() => classesQuery.data ?? [], [classesQuery.data]);
  const allAssignments = useMemo(() => assignmentsQuery.data ?? [], [assignmentsQuery.data]);

  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [assignmentFilter, setAssignmentFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [verificationType, setVerificationType] = useState<VerificationType>("lab_notebook");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const [revokeTarget, setRevokeTarget] = useState<QuickSignItem | null>(null);
  const [historyTarget, setHistoryTarget] = useState<QuickSignItem | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);

  useEffect(() => {
    if (selectedClassId === null && classes.length > 0) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  const classAssignments = useMemo(() => {
    if (selectedClassId === null) return [];
    return allAssignments.filter((a) => a.class_id === selectedClassId);
  }, [allAssignments, selectedClassId]);

  const selectedAssignmentId =
    assignmentFilter !== "all" ? Number(assignmentFilter) : undefined;

  const gridQuery = useQuickSignGrid(
    selectedClassId,
    selectedAssignmentId,
    statusFilter !== "all" ? statusFilter : undefined,
    selectedClassId !== null
  );

  const verifyMutation = useVerifySubmission();
  const bulkVerifyMutation = useBulkVerifySubmissions();

  const rows = useMemo(() => gridQuery.data ?? [], [gridQuery.data]);

  const filteredRows = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter(
      (r) =>
        r.student_name.toLowerCase().includes(query) ||
        r.student_email.toLowerCase().includes(query) ||
        r.assignment_title.toLowerCase().includes(query)
    );
  }, [rows, searchTerm]);

  const stats = useMemo(() => {
    const total = rows.length;
    const pending = rows.filter((r) => r.verification_status === "PENDING").length;
    const verified = rows.filter((r) => r.verification_status === "VERIFIED").length;
    const notRequired = rows.filter((r) => r.verification_status === "NOT_REQUIRED").length;
    return { total, pending, verified, notRequired };
  }, [rows]);

  const selectableIds = useMemo(
    () => filteredRows.filter((r) => r.verification_status !== "VERIFIED").map((r) => r.submission_id),
    [filteredRows]
  );

  useEffect(() => {
    setSelectedIds((prev) => prev.filter((id) => selectableIds.includes(id)));
  }, [selectableIds]);

  const toggleSelect = (submissionId: number) => {
    setSelectedIds((prev) =>
      prev.includes(submissionId)
        ? prev.filter((id) => id !== submissionId)
        : [...prev, submissionId]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === selectableIds.length && selectableIds.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectableIds);
    }
  };

  const handleSingleVerify = async (row: QuickSignItem) => {
    setActionNotice(null);
    setActionError(null);
    try {
      await verifyMutation.mutateAsync({
        submissionId: row.submission_id,
        verificationType,
      });
      setActionNotice(`Verified ${row.student_name} (${row.assignment_title}).`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to verify submission.");
    }
  };

  const handleBulkVerify = async () => {
    if (selectedIds.length === 0) return;
    setActionNotice(null);
    setActionError(null);
    try {
      const events = await bulkVerifyMutation.mutateAsync({
        submissionIds: selectedIds,
        verificationType,
      });
      setSelectedIds([]);
      setActionNotice(`Successfully signed ${events.length} submission(s).`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Bulk verification failed.");
    }
  };

  const handleExportCsv = async () => {
    if (!selectedAssignmentId) return;
    setExportingCsv(true);
    setActionNotice(null);
    setActionError(null);
    try {
      const filename = await downloadAssignmentCsv(selectedAssignmentId);
      setActionNotice(`Exported ${filename}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to export CSV.");
    } finally {
      setExportingCsv(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Quick Sign Grid
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Physical notebook sign-offs, lab verification, bulk approval, and audit history.
          </p>
          <div className="h-[3px] w-9 rounded-full bg-[#3478F6] mt-2.5" />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            disabled={!selectedAssignmentId || exportingCsv}
            onClick={() => void handleExportCsv()}
            title={selectedAssignmentId ? "Export selected assignment gradebook" : "Select an assignment to export"}
          >
            <Download className="h-4 w-4" />
            {exportingCsv ? "Exporting..." : "Export Gradebook CSV"}
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={selectedIds.length === 0 || bulkVerifyMutation.isPending}
            onClick={() => void handleBulkVerify()}
          >
            <CheckCircle2 className="h-4 w-4" />
            {bulkVerifyMutation.isPending
              ? "Signing..."
              : `Sign Selected (${selectedIds.length})`}
          </Button>
        </div>
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Quick Sign Summary">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Submissions</span>
            <ClipboardCheck className="h-4 w-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{stats.total}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Pending Sign-off</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{stats.pending}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Verified</span>
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{stats.verified}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Not Required</span>
            <CheckCircle2 className="h-4 w-4 text-slate-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{stats.notRequired}</div>
        </Card>
      </section>

      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <select
            aria-label="Select Class"
            value={selectedClassId ?? ""}
            onChange={(e) => {
              setSelectedClassId(e.target.value ? Number(e.target.value) : null);
              setAssignmentFilter("all");
              setSelectedIds([]);
            }}
            className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-700 outline-none focus:border-[#3478F6]"
          >
            {classes.length === 0 ? (
              <option value="">No classes</option>
            ) : (
              classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))
            )}
          </select>

          <select
            aria-label="Filter by Assignment"
            value={assignmentFilter}
            onChange={(e) => setAssignmentFilter(e.target.value)}
            className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-700 outline-none focus:border-[#3478F6]"
          >
            <option value="all">All Assignments</option>
            {classAssignments.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Verification Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-700 outline-none focus:border-[#3478F6]"
          >
            <option value="all">All Verification</option>
            <option value="PENDING">Pending Sign-off</option>
            <option value="VERIFIED">Verified</option>
            <option value="NOT_REQUIRED">Not Required</option>
          </select>

          <select
            aria-label="Verification Type"
            value={verificationType}
            onChange={(e) => setVerificationType(e.target.value as VerificationType)}
            className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-700 outline-none focus:border-[#3478F6]"
          >
            <option value="lab_notebook">Lab Notebook</option>
            <option value="physical_file">Physical File</option>
            <option value="viva">Viva</option>
            <option value="hardware_demo">Hardware Demo</option>
          </select>

          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search student..."
              aria-label="Search student"
              className="h-11 sm:h-10 w-full rounded-[10px] border border-slate-200 bg-white pl-9 pr-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#3478F6]"
            />
          </div>
        </div>
      </Card>

      {actionNotice ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {actionNotice}
        </div>
      ) : null}

      {actionError ? (
        <div className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-2.5 text-xs font-medium text-red-700">
          {actionError}
        </div>
      ) : null}

      <Card>
        <CardContent className="pt-5">
          {classesQuery.isLoading ? (
            <LoadingState message="Loading classes..." />
          ) : classes.length === 0 ? (
            <EmptyState
              title="No classes found"
              description="Create a class and receive submissions to perform physical sign-offs."
            />
          ) : gridQuery.isLoading ? (
            <LoadingState message="Loading Quick Sign Grid..." />
          ) : gridQuery.isError ? (
            <ErrorState
              message={gridQuery.error.message}
              onRetry={() => void gridQuery.refetch()}
            />
          ) : filteredRows.length === 0 ? (
            <EmptyState
              title="No matching submissions"
              description="No student submissions match the selected filters."
            />
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHead>
                    <tr>
                      <TableHeaderCell className="w-10">
                        <input
                          type="checkbox"
                          aria-label="Select all verifiable submissions"
                          checked={
                            selectableIds.length > 0 && selectedIds.length === selectableIds.length
                          }
                          onChange={toggleSelectAll}
                          disabled={selectableIds.length === 0}
                        />
                      </TableHeaderCell>
                      <TableHeaderCell>Student</TableHeaderCell>
                      <TableHeaderCell>Assignment</TableHeaderCell>
                      <TableHeaderCell>Submitted</TableHeaderCell>
                      <TableHeaderCell>Verification</TableHeaderCell>
                      <TableHeaderCell>Grading</TableHeaderCell>
                      <TableHeaderCell className="text-right">Actions</TableHeaderCell>
                    </tr>
                  </TableHead>
                  <TableBody>
                    {filteredRows.map((row) => {
                      const isVerified = row.verification_status === "VERIFIED";
                      return (
                        <TableRow key={row.submission_id}>
                          <TableCell>
                            <input
                              type="checkbox"
                              aria-label={`Select ${row.student_name}`}
                              checked={selectedIds.includes(row.submission_id)}
                              onChange={() => toggleSelect(row.submission_id)}
                              disabled={isVerified}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="font-semibold text-slate-900">{row.student_name}</div>
                            <div className="text-xs text-slate-500">{row.student_email}</div>
                          </TableCell>
                          <TableCell>
                            <div className="font-medium text-slate-900">{row.assignment_title}</div>
                            <div className="text-xs text-slate-500">Attempt #{row.attempt_number}</div>
                          </TableCell>
                          <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                            <div>{new Date(row.submitted_at).toLocaleDateString()}</div>
                            {row.is_late ? <Badge tone="red">Late</Badge> : null}
                          </TableCell>
                          <TableCell>
                            <Badge tone={getVerifBadgeTone(row.verification_status)}>
                              {row.verification_status}
                            </Badge>
                            {row.last_verifier_name ? (
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {row.last_verifier_name}
                              </div>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-xs">
                            <span className="font-semibold text-slate-800">{row.grading_status}</span>
                            {row.effective_score !== null ? (
                              <div className="text-slate-500">Score: {row.effective_score}</div>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-1.5 justify-end">
                              {!isVerified ? (
                                <Button
                                  variant="primary"
                                  size="sm"
                                  disabled={verifyMutation.isPending}
                                  onClick={() => void handleSingleVerify(row)}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Verify
                                </Button>
                              ) : (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => setRevokeTarget(row)}
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  Revoke
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`Audit log for ${row.student_name}`}
                                onClick={() => setHistoryTarget(row)}
                              >
                                <History className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              <div className="md:hidden space-y-3">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/90 px-3 py-1.5">
                  <label className="inline-flex min-h-11 items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      aria-label="Select all verifiable submissions (mobile)"
                      checked={
                        selectableIds.length > 0 && selectedIds.length === selectableIds.length
                      }
                      onChange={toggleSelectAll}
                      disabled={selectableIds.length === 0}
                      className="h-4 w-4 rounded border-slate-300 accent-[#3478F6]"
                    />
                    Select All ({selectableIds.length} verifiable)
                  </label>
                  <span className="text-xs font-medium text-slate-500">
                    {selectedIds.length} selected
                  </span>
                </div>

                {filteredRows.map((row) => {
                  const isVerified = row.verification_status === "VERIFIED";
                  return (
                    <div
                      key={row.submission_id}
                      className="rounded-xl border border-slate-200/80 bg-white/80 p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <label className="inline-flex h-11 w-11 -ml-2 -mt-2 shrink-0 items-center justify-center cursor-pointer">
                            <input
                              type="checkbox"
                              aria-label={`Select ${row.student_name} (mobile)`}
                              checked={selectedIds.includes(row.submission_id)}
                              onChange={() => toggleSelect(row.submission_id)}
                              disabled={isVerified}
                              className="h-4 w-4 rounded border-slate-300 accent-[#3478F6] disabled:opacity-40"
                            />
                          </label>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 break-words [overflow-wrap:anywhere]">
                              {row.student_name}
                            </p>
                            <p className="text-xs text-slate-500 break-words [overflow-wrap:anywhere]">
                              {row.student_email}
                            </p>
                            <p className="text-xs text-slate-600 mt-0.5 break-words [overflow-wrap:anywhere]">
                              {row.assignment_title} &middot; Attempt #{row.attempt_number}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <Badge tone={getVerifBadgeTone(row.verification_status)}>
                            {row.verification_status}
                          </Badge>
                          {row.is_late ? <Badge tone="red">Late</Badge> : null}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                        <span>{new Date(row.submitted_at).toLocaleDateString()}</span>
                        <span>
                          {row.grading_status}
                          {row.effective_score !== null ? ` · Score: ${row.effective_score}` : ""}
                        </span>
                      </div>
                      {row.last_verifier_name ? (
                        <p className="text-[11px] text-slate-500">
                          Verifier: {row.last_verifier_name}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap gap-2 pt-1">
                        {!isVerified ? (
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={verifyMutation.isPending}
                            onClick={() => void handleSingleVerify(row)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Verify
                          </Button>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setRevokeTarget(row)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Revoke
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setHistoryTarget(row)}
                        >
                          <History className="h-3.5 w-3.5" />
                          Audit Log
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <RevokeVerificationDialog
        item={revokeTarget}
        onClose={() => setRevokeTarget(null)}
        onSuccess={(msg) => {
          setActionError(null);
          setActionNotice(msg);
        }}
      />

      <VerificationHistoryDialog
        item={historyTarget}
        onClose={() => setHistoryTarget(null)}
      />
    </div>
  );
}

