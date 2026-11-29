import {
  Archive,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderKanban,
  GraduationCap,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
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
import {
  useClassesList,
  useClassSubjects,
  useSemestersList,
} from "@/features/classes/hooks/useClasses";
import { useSemesterReport } from "../hooks/useReports";
import {
  downloadAssignmentCsv,
  downloadAssignmentZip,
  downloadClassDetailedCsv,
  downloadClassSummaryCsv,
  downloadSemesterReportCsv,
} from "../services/reportsApi";

export function ReportsPage() {
  const assignmentsQuery = useAssignmentsList(true);
  const classesQuery = useClassesList(true);
  const semestersQuery = useSemestersList(true);

  const assignments = useMemo(() => assignmentsQuery.data ?? [], [assignmentsQuery.data]);
  const classes = useMemo(() => classesQuery.data ?? [], [classesQuery.data]);
  const semesters = useMemo(() => semestersQuery.data ?? [], [semestersQuery.data]);

  const [selectedAssignmentId, setSelectedAssignmentId] = useState<number | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<string>("");
  const [selectedSemesterId, setSelectedSemesterId] = useState<number | null>(null);

  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedAssignmentId === null && assignments.length > 0) {
      setSelectedAssignmentId(assignments[0].id);
    }
  }, [assignments, selectedAssignmentId]);

  useEffect(() => {
    if (selectedClassId === null && classes.length > 0) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  useEffect(() => {
    if (selectedSemesterId === null && semesters.length > 0) {
      setSelectedSemesterId(semesters[0].id);
    }
  }, [semesters, selectedSemesterId]);

  const subjectsQuery = useClassSubjects(selectedClassId, selectedClassId !== null);
  const subjects = useMemo(() => subjectsQuery.data ?? [], [subjectsQuery.data]);

  useEffect(() => {
    if (subjects.length > 0 && !subjects.some((s) => s.name === selectedSubject)) {
      setSelectedSubject(subjects[0].name);
    } else if (subjects.length === 0) {
      setSelectedSubject("");
    }
  }, [subjects, selectedSubject]);

  const semesterReportQuery = useSemesterReport(
    selectedSemesterId,
    selectedSemesterId !== null
  );

  const runDownload = async (key: string, fn: () => Promise<string>) => {
    setDownloadingKey(key);
    setDownloadNotice(null);
    setDownloadError(null);
    try {
      const filename = await fn();
      setDownloadNotice(`Downloaded ${filename}`);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Export download failed.");
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Reports &amp; Exports
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Export gradebooks, bulk student submissions, class summaries, and semester performance reports.
        </p>
        <div className="h-[3px] w-9 rounded-full bg-[#3478F6] mt-2.5" />
      </div>

      {downloadNotice ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {downloadNotice}
        </div>
      ) : null}

      {downloadError ? (
        <div className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-2.5 text-xs font-medium text-red-700">
          {downloadError}
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
              <CardTitle>Assignment Exports (CSV &amp; ZIP)</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {assignmentsQuery.isLoading ? (
              <LoadingState message="Loading assignments..." />
            ) : assignments.length === 0 ? (
              <EmptyState
                title="No assignments available"
                description="Create an assignment to export gradebook CSV or submission ZIP archives."
              />
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rep-asg" className="text-xs font-semibold text-slate-700">
                    Select Assignment
                  </label>
                  <select
                    id="rep-asg"
                    value={selectedAssignmentId ?? ""}
                    onChange={(e) => setSelectedAssignmentId(Number(e.target.value))}
                    className="h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#3478F6]"
                  >
                    {assignments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} ({a.class_name || a.subject})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!selectedAssignmentId || downloadingKey !== null}
                    onClick={() =>
                      selectedAssignmentId &&
                      void runDownload("asg-csv", () => downloadAssignmentCsv(selectedAssignmentId))
                    }
                  >
                    <Download className="h-4 w-4" />
                    {downloadingKey === "asg-csv" ? "Exporting..." : "Export Gradebook CSV"}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!selectedAssignmentId || downloadingKey !== null}
                    onClick={() =>
                      selectedAssignmentId &&
                      void runDownload("asg-zip", () => downloadAssignmentZip(selectedAssignmentId))
                    }
                  >
                    <Archive className="h-4 w-4" />
                    {downloadingKey === "asg-zip" ? "Packaging ZIP..." : "Download Submissions ZIP"}
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <FolderKanban className="h-4 w-4 text-emerald-700" />
              <CardTitle>Class Reports (CSV)</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {classesQuery.isLoading ? (
              <LoadingState message="Loading classes..." />
            ) : classes.length === 0 ? (
              <EmptyState
                title="No classes available"
                description="Create a class to generate class summary and subject-detailed CSV reports."
              />
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="rep-cls" className="text-xs font-semibold text-slate-700">
                      Select Class
                    </label>
                    <select
                      id="rep-cls"
                      value={selectedClassId ?? ""}
                      onChange={(e) => setSelectedClassId(Number(e.target.value))}
                      className="h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#3478F6]"
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="rep-subj" className="text-xs font-semibold text-slate-700">
                      Subject (for Detailed CSV)
                    </label>
                    <select
                      id="rep-subj"
                      value={selectedSubject}
                      onChange={(e) => setSelectedSubject(e.target.value)}
                      className="h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#3478F6]"
                    >
                      {subjects.length === 0 ? (
                        <option value="">No subjects</option>
                      ) : (
                        subjects.map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!selectedClassId || downloadingKey !== null}
                    onClick={() =>
                      selectedClassId &&
                      void runDownload("cls-sum", () => downloadClassSummaryCsv(selectedClassId))
                    }
                  >
                    <Download className="h-4 w-4" />
                    {downloadingKey === "cls-sum" ? "Exporting..." : "Class Summary CSV"}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!selectedClassId || !selectedSubject || downloadingKey !== null}
                    onClick={() =>
                      selectedClassId &&
                      selectedSubject &&
                      void runDownload("cls-det", () =>
                        downloadClassDetailedCsv(selectedClassId, selectedSubject)
                      )
                    }
                  >
                    <Download className="h-4 w-4" />
                    {downloadingKey === "cls-det" ? "Exporting..." : "Detailed Subject CSV"}
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3 w-full">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-emerald-700" />
              <CardTitle>Semester Performance Report</CardTitle>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Select semester"
                value={selectedSemesterId ?? ""}
                onChange={(e) =>
                  setSelectedSemesterId(e.target.value ? Number(e.target.value) : null)
                }
                className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs text-slate-800 outline-none focus:border-[#3478F6]"
              >
                {semesters.length === 0 ? (
                  <option value="">No semesters</option>
                ) : (
                  semesters.map((sem) => (
                    <option key={sem.id} value={sem.id}>
                      {sem.name}
                    </option>
                  ))
                )}
              </select>

              <Button
                variant="primary"
                size="sm"
                disabled={!selectedSemesterId || downloadingKey !== null}
                onClick={() =>
                  selectedSemesterId &&
                  void runDownload("sem-csv", () => downloadSemesterReportCsv(selectedSemesterId))
                }
              >
                <Download className="h-3.5 w-3.5" />
                {downloadingKey === "sem-csv" ? "Exporting..." : "Export Semester CSV"}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {semestersQuery.isLoading ? (
            <LoadingState message="Loading semesters..." />
          ) : semesters.length === 0 ? (
            <EmptyState
              title="No semesters found"
              description="Create a semester to view consolidated semester reports."
            />
          ) : semesterReportQuery.isLoading ? (
            <LoadingState message="Generating semester report..." />
          ) : semesterReportQuery.isError ? (
            <ErrorState
              message={semesterReportQuery.error.message}
              onRetry={() => void semesterReportQuery.refetch()}
            />
          ) : semesterReportQuery.data ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5">
                  <div className="text-xs text-slate-500">Total Students</div>
                  <div className="text-xl font-extrabold text-slate-900 mt-1">
                    {semesterReportQuery.data.summary.total_students}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5">
                  <div className="text-xs text-slate-500">Total Assignments</div>
                  <div className="text-xl font-extrabold text-slate-900 mt-1">
                    {semesterReportQuery.data.summary.total_assignments}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5">
                  <div className="text-xs text-slate-500">Average Score</div>
                  <div className="text-xl font-extrabold text-emerald-800 mt-1">
                    {semesterReportQuery.data.summary.average_score_label}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5">
                  <div className="text-xs text-slate-500">Completion Rate</div>
                  <div className="text-xl font-extrabold text-slate-900 mt-1">
                    {semesterReportQuery.data.summary.completion_rate_label}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Badge tone={semesterReportQuery.data.summary.is_finalized ? "emerald" : "amber"}>
                  {semesterReportQuery.data.summary.status_label}
                </Badge>
              </div>

              {semesterReportQuery.data.subject_performances.length > 0 ? (
                <Table>
                  <TableHead>
                    <tr>
                      <TableHeaderCell>Subject / Class</TableHeaderCell>
                      <TableHeaderCell>Class Average</TableHeaderCell>
                      <TableHeaderCell>Highest Score</TableHeaderCell>
                      <TableHeaderCell>Students</TableHeaderCell>
                      <TableHeaderCell>Assignments</TableHeaderCell>
                    </tr>
                  </TableHead>
                  <TableBody>
                    {semesterReportQuery.data.subject_performances.map((sp) => (
                      <TableRow key={sp.subject_id}>
                        <TableCell className="font-semibold text-slate-900">
                          {sp.subject_name}
                        </TableCell>
                        <TableCell>{sp.class_average}%</TableCell>
                        <TableCell className="font-semibold text-emerald-800">
                          {sp.highest_score}%
                        </TableCell>
                        <TableCell>{sp.student_count}</TableCell>
                        <TableCell>{sp.assignment_count}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

