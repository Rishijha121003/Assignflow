import { Check, Copy, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Badge, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import {
  confirmMfaEnrollment,
  disableMfa,
  fetchMfaStatus,
  regenerateMfaRecoveryCodes,
  startMfaEnrollment,
} from "../authApi";
import type { MFAEnrollStartResponse, MFAStatusResponse } from "@/types/auth";

export function AdminMfaCard() {
  const [status, setStatus] = useState<MFAStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [enrollData, setEnrollData] = useState<MFAEnrollStartResponse | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setStatus(await fetchMfaStatus());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load MFA status.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const handleStartEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setRecoveryCodes(null);
    if (!password) {
      setError("Enter your current password to begin MFA enrollment.");
      return;
    }
    setBusy(true);
    try {
      const res = await startMfaEnrollment(password);
      setEnrollData(res);
      setPassword("");
      setCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start MFA enrollment.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!code.trim()) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setBusy(true);
    try {
      const res = await confirmMfaEnrollment(code.trim());
      setEnrollData(null);
      setCode("");
      setRecoveryCodes(res.recovery_codes);
      setCopiedCodes(false);
      setNotice(res.message);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid verification code.");
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateCodes = async () => {
    setError(null);
    setNotice(null);
    if (!password || !code.trim()) {
      setError("Enter your current password and a valid 6-digit TOTP code.");
      return;
    }
    setBusy(true);
    try {
      const res = await regenerateMfaRecoveryCodes(password, code.trim());
      setPassword("");
      setCode("");
      setRecoveryCodes(res.recovery_codes);
      setCopiedCodes(false);
      setNotice(res.message);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to regenerate recovery codes.");
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    setError(null);
    setNotice(null);
    if (!password || !code.trim()) {
      setError("Enter your current password and a valid TOTP or recovery code.");
      return;
    }
    setBusy(true);
    try {
      await disableMfa(password, code.trim());
      setPassword("");
      setCode("");
      setRecoveryCodes(null);
      setNotice("MFA disabled and prior sessions revoked.");
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to disable MFA.");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCodes = async () => {
    if (!recoveryCodes) return;
    try {
      await navigator.clipboard.writeText(recoveryCodes.join("\n"));
      setCopiedCodes(true);
    } catch {
      setCopiedCodes(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#5B52E5]" />
          <CardTitle>Admin Two-Factor Authentication (MFA)</CardTitle>
        </div>
        <Badge tone={status?.enabled ? "mint" : "amber"}>
          {status?.enabled ? "Enabled" : "Not enrolled"}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <LoadingState message="Loading MFA status..." />
        ) : loadError ? (
          <ErrorState message={loadError} onRetry={() => void loadStatus()} />
        ) : (
          <>
            {notice ? (
              <div
                role="status"
                className="rounded-[12px] border border-[#116530]/20 bg-[#E0F7E6] px-3.5 py-2 text-xs font-medium text-[#116530]"
              >
                {notice}
              </div>
            ) : null}
            {error ? (
              <div
                role="alert"
                className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700"
              >
                {error}
              </div>
            ) : null}

            {recoveryCodes ? (
              <div className="rounded-[14px] border border-amber-200 bg-amber-50 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-amber-900">
                    One-Time Recovery Codes (shown once)
                  </p>
                  <Button type="button" variant="secondary" size="sm" onClick={() => void handleCopyCodes()}>
                    {copiedCodes ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedCodes ? "Copied" : "Copy Codes"}
                  </Button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {recoveryCodes.map((c) => (
                    <code
                      key={c}
                      className="rounded-[8px] border border-amber-200 bg-white px-2 py-1.5 text-center text-xs font-mono text-[#181A33]"
                    >
                      {c}
                    </code>
                  ))}
                </div>
              </div>
            ) : null}

            {!status?.enabled ? (
              enrollData ? (
                <form onSubmit={(e) => void handleConfirmEnroll(e)} className="space-y-4">
                  <div className="rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-3.5 space-y-2">
                    <p className="text-xs font-semibold text-[#181A33]">
                      Add this setup key to your authenticator app (TOTP, 6 digits, 30s):
                    </p>
                    <code className="block break-all rounded-[8px] bg-white px-3 py-2 text-xs font-mono text-[#181A33] border border-[#E4E8F2]">
                      {enrollData.secret}
                    </code>
                    <p className="text-[11px] text-[#5C6278] break-all">
                      URI: {enrollData.otpauth_uri}
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 items-end">
                    <div className="flex-1 w-full">
                      <Input
                        label="6-Digit Authenticator Code"
                        placeholder="123456"
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                      />
                    </div>
                    <Button type="submit" disabled={busy}>
                      {busy ? "Verifying..." : "Confirm & Enable MFA"}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => setEnrollData(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : (
                <form onSubmit={(e) => void handleStartEnroll(e)} className="space-y-3">
                  <p className="text-xs sm:text-sm text-[#5C6278]">
                    Protect your Admin account with TOTP two-factor authentication and single-use
                    recovery codes.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-3 items-end">
                    <div className="flex-1 w-full">
                      <Input
                        label="Current Password"
                        type="password"
                        autoComplete="current-password"
                        placeholder="Confirm your password to set up MFA"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </div>
                    <Button type="submit" disabled={busy}>
                      {busy ? "Preparing..." : "Enable MFA"}
                    </Button>
                  </div>
                </form>
              )
            ) : (
              <div className="space-y-4">
                <p className="text-xs sm:text-sm text-[#5C6278]">
                  MFA is active. Unused recovery codes remaining:{" "}
                  <strong className="text-[#181A33] tabular-nums">
                    {status.recovery_codes_remaining}
                  </strong>
                  . Disabling or regenerating codes requires your password and a valid code.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Current Password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Enter current password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <Input
                    label="TOTP or Recovery Code"
                    placeholder="123456 or ABCDE-12345"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleRegenerateCodes()}
                  >
                    Regenerate Recovery Codes
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleDisable()}
                  >
                    Disable MFA
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
