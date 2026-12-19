import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAuth } from "@/features/auth/useAuth";
import { downloadAuthenticatedFile } from "@/lib/api/client";
import {
  invalidateSubmissionsRevocationCaches,
  isRevocationApiError,
  useSubmissionVersions,
} from "../hooks/useSubmissions";
import { formatSubmissionApiError } from "../services/submissionsApi";

export function SubmissionVersionHistory({ submissionId }: { submissionId: number }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const versionsQuery = useSubmissionVersions(submissionId, true, user?.id);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  if (versionsQuery.isLoading) {
    return <p className="text-xs text-slate-500 py-1">Loading version history...</p>;
  }

  if (versionsQuery.isError) {
    return (
      <div className="mt-2 rounded-lg border border-red-200 bg-red-50/75 px-3 py-2 text-xs text-red-700 space-y-1">
        <p>{formatSubmissionApiError(versionsQuery.error, "Unable to load version history.")}</p>
        {!isRevocationApiError(versionsQuery.error) ? (
          <button
            type="button"
            onClick={() => void versionsQuery.refetch()}
            className="font-semibold text-red-800 underline cursor-pointer"
          >
            Retry
          </button>
        ) : null}
      </div>
    );
  }

  if (!versionsQuery.data?.length) {
    return <p className="text-xs text-slate-500 py-1">No archived versions.</p>;
  }

  return (
    <div className="mt-2 space-y-1.5 border-t border-slate-200/70 pt-2">
      {downloadError ? <p className="text-xs font-medium text-red-600">{downloadError}</p> : null}
      {versionsQuery.data.map((ver) => (
        <div key={ver.id} className="flex items-center justify-between gap-2 text-xs text-slate-600">
          <span className="min-w-0 break-all">
            v{ver.version_number} &middot; {ver.file_name} (
            {Math.max(1, Math.round(ver.file_size / 1024))} KB)
            {ver.is_late ? " · Late" : ""}
          </span>
          {ver.download_url ? (
            <button
              type="button"
              onClick={() => {
                setDownloadError(null);
                void downloadAuthenticatedFile(ver.download_url!, ver.file_name).catch((err) => {
                  if (isRevocationApiError(err)) {
                    invalidateSubmissionsRevocationCaches(qc, { submissionId });
                  }
                  setDownloadError(
                    formatSubmissionApiError(err, "Failed to download version.")
                  );
                });
              }}
              className="inline-flex min-h-11 sm:min-h-0 items-center px-2 sm:px-0 shrink-0 font-semibold text-emerald-700 hover:underline cursor-pointer"
            >
              Download v{ver.version_number}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
