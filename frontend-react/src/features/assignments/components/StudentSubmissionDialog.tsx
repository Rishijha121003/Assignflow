import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileUp,
  History,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { FilePreviewDialog } from "@/components/ui/FilePreviewDialog";
import { Badge, LoadingState } from "@/components/ui/StateFeedback";
import { downloadAuthenticatedFile } from "@/lib/api/client";
import {
  useEffectivePolicy,
  useMyAssignmentSubmission,
  useSubmissionVersions,
  useSubmitAssignmentWork,
} from "../hooks/useAssignments";
import { validateSubmissionFile } from "../schemas/assignmentSchemas";
import type { AssignmentResponse } from "../types/assignment";

interface StudentSubmissionDialogProps {
  assignment: AssignmentResponse | null;
  onClose: () => void;
}

export function StudentSubmissionDialog({
  assignment,
  onClose,
}: StudentSubmissionDialogProps) {
  const assignmentId = assignment?.id ?? null;
  const mySubQuery = useMyAssignmentSubmission(assignmentId, Boolean(assignment));
  const policyQuery = useEffectivePolicy(assignmentId, Boolean(assignment));
  const versionsQuery = useSubmissionVersions(
    mySubQuery.data?.id ?? null,
    Boolean(mySubQuery.data?.id)
  );
  const submitMutation = useSubmitAssignmentWork(assignmentId);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [notes, setNotes] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [fileActionError, setFileActionError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    setSelectedFile(null);
    setNotes("");
    setFileError(null);
    setSubmitError(null);
    setSubmitSuccess(null);
    setFileActionError(null);
    setPreviewOpen(false);
  }, [assignmentId]);

  if (!assignment) return null;

  const existingSub = mySubQuery.data;
  const policy = policyQuery.data;
  const isReleased = existingSub?.status === "released";
  const isGraded = existingSub?.status === "graded" || isReleased;
  const isPastDue = new Date(assignment.due_date).getTime() < Date.now();
  const canResubmit =
    !existingSub ||
    existingSub.resubmission_allowed ||
    ((policy?.resubmission_policy ?? assignment.resubmission_policy) === "until_due" &&
      !isGraded &&
      !isPastDue);

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    const validationErr = validateSubmissionFile(selectedFile);
    if (validationErr || !selectedFile) {
      setFileError(validationErr ?? "Please select a valid file.");
      return;
    }

    try {
      await submitMutation.mutateAsync({ file: selectedFile, notes });
      setSelectedFile(null);
      setNotes("");
      setFileError(null);
      setSubmitSuccess("Your work was submitted successfully.");
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to submit work.");
    }
  };

  return (
    <Dialog
      open={Boolean(assignment)}
      onClose={onClose}
      title={assignment.title}
      description={`${assignment.class_name || assignment.subject} · Due ${new Date(assignment.due_date).toLocaleString()} · Max ${assignment.max_marks} marks`}
      className="max-w-2xl max-h-[90vh] overflow-y-auto"
    >
      <div className="space-y-4">
        {assignment.description ? (
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-sm text-slate-700 whitespace-pre-wrap">
            {assignment.description}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-2">
            {policy?.require_physical_sign ? (
              <Badge tone="amber">
                <ShieldCheck className="h-3 w-3 mr-1" /> Physical Sign Required
              </Badge>
            ) : null}
            <Badge tone={policy?.allow_late ?? assignment.allow_late ? "blue" : "red"}>
              {(policy?.allow_late ?? assignment.allow_late) ? "Late Allowed" : "No Late Submissions"}
            </Badge>
          </div>
          {assignment.download_url ? (
            <button
              type="button"
              onClick={() => {
                setFileActionError(null);
                void downloadAuthenticatedFile(
                  assignment.download_url!,
                  assignment.file_name || `assignment_${assignment.id}.pdf`
                ).catch((err) =>
                  setFileActionError(
                    err instanceof Error ? err.message : "Failed to download question PDF."
                  )
                );
              }}
              className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:underline cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Download Question PDF
            </button>
          ) : null}
        </div>

        {fileActionError ? (
          <div className="rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2 text-xs font-medium text-red-700">
            {fileActionError}
          </div>
        ) : null}

        {mySubQuery.isLoading ? (
          <LoadingState message="Checking submission status..." />
        ) : existingSub ? (
          <div className="rounded-xl border border-slate-200/80 bg-white/85 p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-bold text-slate-900">Your Submission</span>
                  <Badge tone={isReleased ? "emerald" : "amber"}>
                    {isReleased ? "Released" : "Pending Review"}
                  </Badge>
                  {existingSub.is_late ? <Badge tone="red">Late</Badge> : null}
                  {existingSub.verification_status === "VERIFIED" ? (
                    <Badge tone="emerald">Physically Verified</Badge>
                  ) : null}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {existingSub.file_name} ({Math.max(1, Math.round(existingSub.file_size / 1024))} KB)
                  &middot; Attempt #{existingSub.attempt_number} &middot;{" "}
                  {new Date(existingSub.submitted_at).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {existingSub.preview_url &&
                (existingSub.file_name.toLowerCase().endsWith(".pdf") ||
                  existingSub.file_name.toLowerCase().endsWith(".docx")) ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setPreviewOpen(true)}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Preview
                  </Button>
                ) : null}
                {existingSub.download_url ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setFileActionError(null);
                      void downloadAuthenticatedFile(
                        existingSub.download_url!,
                        existingSub.file_name
                      ).catch((err) =>
                        setFileActionError(
                          err instanceof Error ? err.message : "Failed to download submission."
                        )
                      );
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </Button>
                ) : null}
              </div>
            </div>

            {isReleased ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/75 px-3.5 py-2.5 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-emerald-900">Released Grade</span>
                  <span className="font-extrabold text-emerald-800">
                    {existingSub.grade !== null
                      ? `${existingSub.grade} / ${existingSub.max_marks ?? assignment.max_marks}`
                      : "Released"}
                  </span>
                </div>
                {existingSub.feedback ? (
                  <p className="text-xs text-slate-700">{existingSub.feedback}</p>
                ) : null}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Your submission is recorded. Grades and feedback appear here once released by your teacher.
              </p>
            )}

            {versionsQuery.data && versionsQuery.data.length > 0 ? (
              <div className="border-t border-slate-200/70 pt-2.5 space-y-1">
                <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <History className="h-3.5 w-3.5 text-emerald-700" />
                  Submission History ({versionsQuery.data.length})
                </p>
                {versionsQuery.data.map((ver) => (
                  <div
                    key={ver.id}
                    className="flex items-center justify-between text-xs text-slate-600"
                  >
                    <span>
                      Attempt #{ver.version_number} &middot; {ver.file_name} &middot;{" "}
                      {new Date(ver.submitted_at).toLocaleString()}
                    </span>
                    {ver.download_url ? (
                      <button
                        type="button"
                        onClick={() => {
                          setFileActionError(null);
                          void downloadAuthenticatedFile(ver.download_url!, ver.file_name).catch(
                            (err) =>
                              setFileActionError(
                                err instanceof Error ? err.message : "Failed to download version."
                              )
                          );
                        }}
                        className="font-semibold text-emerald-700 hover:underline cursor-pointer"
                      >
                        Download
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {canResubmit ? (
          <form
            onSubmit={(e) => void handleUploadSubmit(e)}
            className="rounded-xl border border-slate-200/80 bg-white/85 p-4 space-y-3"
          >
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileUp className="h-4 w-4 text-emerald-700" />
              {existingSub ? "Upload Resubmission" : "Submit Your Work"}
            </h3>

            {submitError ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {submitError}
              </div>
            ) : null}
            {submitSuccess ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" />
                {submitSuccess}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Completed Work File (PDF, DOCX, DOC, TXT, ZIP &middot; Max 10MB)
              </label>
              <input
                type="file"
                accept=".pdf,.docx,.doc,.txt,.zip"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  setSelectedFile(file);
                  setFileError(file ? validateSubmissionFile(file) : null);
                }}
                className="w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border file:border-slate-200 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-100"
              />
              {fileError ? <p className="text-xs font-medium text-red-600">{fileError}</p> : null}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sub-notes" className="text-xs font-semibold text-slate-700 block">
                Notes (Optional)
              </label>
              <textarea
                id="sub-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add any submission notes for your teacher..."
                className="w-full rounded-[10px] border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#3478F6]"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={onClose}>
                Close
              </Button>
              <Button type="submit" variant="primary" disabled={submitMutation.isPending}>
                <FileUp className="h-4 w-4" />
                {submitMutation.isPending
                  ? "Submitting..."
                  : existingSub
                    ? "Submit New Version"
                    : "Submit Work"}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex justify-end">
            <Button type="button" variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        )}
      </div>
      <FilePreviewDialog
        open={previewOpen}
        title={existingSub?.file_name || assignment.title}
        previewUrl={existingSub?.preview_url ?? null}
        onClose={() => setPreviewOpen(false)}
      />
    </Dialog>
  );
}
