import { Lock, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { ApiError } from "@/lib/api/client";
import { useClassPolicy, useUpdateClassPolicy } from "../hooks/usePolicies";
import { DEFAULT_CLASS_POLICY, type ClassPolicyUpdate } from "../types/policy";

interface ClassPolicyPanelProps {
  classId: number;
  isTeacher: boolean;
  isInstitutional?: boolean;
  canEdit?: boolean;
}

export function ClassPolicyPanel({
  classId,
  isTeacher,
  isInstitutional = false,
  canEdit,
}: ClassPolicyPanelProps) {
  const policyQuery = useClassPolicy(classId, true);
  const updateMutation = useUpdateClassPolicy(classId);

  const [form, setForm] = useState<ClassPolicyUpdate>(DEFAULT_CLASS_POLICY);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setNotice(null);
    setErrorMsg(null);
    if (policyQuery.data) {
      setForm({
        require_physical_sign: policyQuery.data.require_physical_sign,
        block_grading_until_verified: policyQuery.data.block_grading_until_verified,
        allow_late: policyQuery.data.allow_late,
        grace_period_minutes: policyQuery.data.grace_period_minutes,
        late_penalty_percent: policyQuery.data.late_penalty_percent,
        resubmission_policy: policyQuery.data.resubmission_policy,
        show_public_leaderboard: policyQuery.data.show_public_leaderboard,
        leaderboard_top_n: policyQuery.data.leaderboard_top_n,
      });
    } else {
      setForm(DEFAULT_CLASS_POLICY);
    }
  }, [classId, policyQuery.data]);

  if (policyQuery.isLoading) {
    return <LoadingState message="Loading class policy..." />;
  }

  if (policyQuery.isError) {
    const isForbidden =
      policyQuery.error instanceof ApiError && policyQuery.error.status === 403;
    return (
      <ErrorState
        message={
          isForbidden
            ? "Access restricted: You no longer have permission to view this class policy."
            : policyQuery.error.message
        }
        onRetry={() => void policyQuery.refetch()}
      />
    );
  }

  const policy = policyQuery.data;

  if (!isTeacher) {
    const active = policy ?? DEFAULT_CLASS_POLICY;
    return (
      <div className="rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-4 space-y-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[#181A33] flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-[#116530]" />
            Academic Policy
          </span>
          <Badge tone={policy ? "mint" : "neutral"}>
            {policy ? "Configured" : "System Defaults"}
          </Badge>
        </div>
        <div className="flex flex-wrap gap-2 text-slate-600">
          <span>Physical Sign: {active.require_physical_sign ? "Required" : "Not Required"}</span>
          <span>&middot;</span>
          <span>Late Submissions: {active.allow_late ? "Allowed" : "Disallowed"}</span>
          <span>&middot;</span>
          <span>Grace: {active.grace_period_minutes ?? 0} mins</span>
          <span>&middot;</span>
          <span>Resubmission: {String(active.resubmission_policy).replace(/_/g, " ")}</span>
        </div>
      </div>
    );
  }

  const isReadOnlyTeacher = isInstitutional || canEdit === false;
  if (isReadOnlyTeacher) {
    const active = policy ?? DEFAULT_CLASS_POLICY;
    return (
      <div className="rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-4 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-[#181A33] flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#5B52E5]" />
            Class Academic Policy
          </h3>
          <div className="flex items-center gap-1.5">
            <Badge tone={policy ? "mint" : "neutral"}>
              {policy ? "Configured" : "System Defaults"}
            </Badge>
            <Badge tone="lavender">Read-Only</Badge>
          </div>
        </div>

        <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5">
          <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          {isInstitutional
            ? "Institutional class policy is managed by your institution administrator."
            : "Only the owning class teacher can edit this class policy."}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-700 pt-0.5">
          <div>
            Physical Verification:{" "}
            <strong className="text-slate-900">
              {active.require_physical_sign ? "Required" : "Not Required"}
            </strong>
          </div>
          <div>
            Block Grading Until Verified:{" "}
            <strong className="text-slate-900">
              {active.block_grading_until_verified ? "Enabled" : "Disabled"}
            </strong>
          </div>
          <div>
            Late Submissions:{" "}
            <strong className="text-slate-900">
              {active.allow_late ? "Allowed" : "Disallowed"}
            </strong>
          </div>
          <div>
            Grace / Penalty:{" "}
            <strong className="text-slate-900">
              {active.grace_period_minutes ?? 0} mins / {active.late_penalty_percent ?? 0}%
            </strong>
          </div>
          <div>
            Resubmission:{" "}
            <strong className="text-slate-900 capitalize">
              {String(active.resubmission_policy).replace(/_/g, " ")}
            </strong>
          </div>
          <div>
            Public Leaderboard:{" "}
            <strong className="text-slate-900">
              {active.show_public_leaderboard ? `Top ${active.leaderboard_top_n ?? 10}` : "Hidden"}
            </strong>
          </div>
        </div>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    try {
      await updateMutation.mutateAsync({
        ...form,
        grace_period_minutes: Number(form.grace_period_minutes ?? 0),
        late_penalty_percent: Number(form.late_penalty_percent ?? 0),
        leaderboard_top_n: Number(form.leaderboard_top_n ?? 10),
      });
      setNotice("Class policy saved.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update class policy.");
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSave(e)}
      className="rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-sm font-semibold text-[#181A33] flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#5B52E5]" />
          Class Academic Policy
        </h3>
        <Badge tone={policy ? "mint" : "amber"}>
          {policy ? "Configured" : "Not Configured Yet"}
        </Badge>
      </div>

      {notice ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      ) : null}
      {errorMsg ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700">
          {errorMsg}
        </div>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(form.require_physical_sign)}
            onChange={(e) => {
              const checked = e.target.checked;
              setForm((prev) => ({
                ...prev,
                require_physical_sign: checked,
                block_grading_until_verified: checked ? prev.block_grading_until_verified : false,
              }));
            }}
          />
          Require physical notebook verification
        </label>

        <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(form.block_grading_until_verified)}
            disabled={!form.require_physical_sign}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, block_grading_until_verified: e.target.checked }))
            }
          />
          Block grading until verified
        </label>

        <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(form.allow_late)}
            onChange={(e) => setForm((prev) => ({ ...prev, allow_late: e.target.checked }))}
          />
          Allow late submissions
        </label>

        <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(form.show_public_leaderboard)}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, show_public_leaderboard: e.target.checked }))
            }
          />
          Show public Top-N leaderboard
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <Input
          label="Grace (mins)"
          type="number"
          min={0}
          value={form.grace_period_minutes ?? 0}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, grace_period_minutes: Number(e.target.value) }))
          }
        />
        <Input
          label="Late Penalty (%)"
          type="number"
          min={0}
          max={100}
          value={form.late_penalty_percent ?? 0}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, late_penalty_percent: Number(e.target.value) }))
          }
        />
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700">Resubmission</label>
          <select
            value={form.resubmission_policy ?? "approval_only"}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, resubmission_policy: e.target.value }))
            }
            className="h-10 rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-900 outline-none focus:border-[#3478F6]"
          >
            <option value="approval_only">Approval Only</option>
            <option value="until_due">Until Due Date</option>
            <option value="disallowed">Disallowed</option>
          </select>
        </div>
        <Input
          label="Top-N Limit"
          type="number"
          min={1}
          max={100}
          value={form.leaderboard_top_n ?? 10}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, leaderboard_top_n: Number(e.target.value) }))
          }
        />
      </div>

      <div className="flex justify-end">
        <Button type="submit" variant="primary" size="sm" disabled={updateMutation.isPending}>
          {updateMutation.isPending ? "Saving..." : "Save Policy"}
        </Button>
      </div>
    </form>
  );
}

