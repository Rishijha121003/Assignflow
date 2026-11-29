import { History } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { useVerificationHistory } from "../hooks/useVerification";
import type { QuickSignItem } from "../types/verification";

interface VerificationHistoryDialogProps {
  item: QuickSignItem | null;
  onClose: () => void;
}

export function VerificationHistoryDialog({ item, onClose }: VerificationHistoryDialogProps) {
  const historyQuery = useVerificationHistory(item?.submission_id ?? null, Boolean(item));

  if (!item) return null;

  return (
    <Dialog
      open={Boolean(item)}
      onClose={onClose}
      title="Verification Audit Log"
      description={`${item.student_name} · ${item.assignment_title}`}
      className="max-w-lg max-h-[85vh] overflow-y-auto"
    >
      {historyQuery.isLoading ? (
        <LoadingState message="Loading audit events..." />
      ) : historyQuery.isError ? (
        <ErrorState
          message={historyQuery.error.message}
          onRetry={() => void historyQuery.refetch()}
        />
      ) : !historyQuery.data?.length ? (
        <EmptyState
          title="No verification events yet"
          description="Physical sign-off and revocation events will appear here."
        />
      ) : (
        <div className="space-y-2.5">
          {historyQuery.data.map((ev) => (
            <div
              key={ev.id}
              className="rounded-xl border border-slate-200/80 bg-white/85 px-3.5 py-3 space-y-1.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <History className="h-3.5 w-3.5 text-slate-500" />
                  <Badge tone={ev.event_type === "VERIFY" ? "emerald" : "red"}>
                    {ev.event_type}
                  </Badge>
                  <span className="font-semibold text-slate-800 capitalize">
                    {ev.verification_type.replace(/_/g, " ")}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {new Date(ev.created_at).toLocaleString()}
                </span>
              </div>
              <p className="text-slate-600">
                By: <strong className="text-slate-800">{ev.verifier_name || `Teacher #${ev.verifier_id}`}</strong>
              </p>
              {ev.reason ? (
                <p className="rounded-lg bg-red-50/70 border border-red-200/60 px-2.5 py-1.5 text-red-800">
                  Reason: {ev.reason}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}

