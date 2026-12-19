import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, CheckCircle2, Info, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { fetchAuthConfig, requestPasswordReset } from "./authApi";
import { AuthBrandLogo } from "./components/AuthBrandLogo";
import { AuthIllustrationPanel } from "./components/AuthIllustrationPanel";
import { AuthInput } from "./components/AuthInput";

const forgotSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

type ForgotValues = z.infer<typeof forgotSchema>;

export function ForgotPasswordPage() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);
  const [smtpConfigured, setSmtpConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAuthConfig()
      .then((cfg) => {
        if (!cancelled) setSmtpConfigured(cfg.smtp_configured);
      })
      .catch(() => {
        // Optional hint only
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const form = useForm<ForgotValues>({
    resolver: zodResolver(forgotSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = async (values: ForgotValues) => {
    setServerError(null);
    setSubmittedMsg(null);
    try {
      const res = await requestPasswordReset({ email: values.email.trim().toLowerCase() });
      setSubmittedMsg(res.message);
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : "Unable to submit password reset request."
      );
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-gradient-to-br from-[#F2EEFF] via-[#F7F6FF] to-[#E6F2FF] flex items-center justify-center p-4 sm:p-6 lg:p-8">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-32 -left-24 h-96 w-96 rounded-full bg-[#C4B5FD]/30 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-32 -right-24 h-[420px] w-[420px] rounded-full bg-[#BAE6FD]/35 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-[500px] lg:max-w-[1080px] lg:h-[704px] rounded-[26px] border border-white/90 bg-white shadow-[0_32px_80px_-24px_rgba(91,82,229,0.22)] overflow-hidden flex flex-col">
        <AuthIllustrationPanel compact />
        <AuthIllustrationPanel side="right" reducedMotion />

        <div className="relative z-10 flex-1 flex flex-col justify-between px-6 py-7 sm:px-10 sm:py-8 lg:absolute lg:inset-y-0 lg:left-0 lg:w-1/2 lg:px-12 lg:py-9 bg-white">
          <div className="hidden lg:block shrink-0">
            <AuthBrandLogo variant="light" showVersion />
          </div>

          <section
            role="region"
            aria-label="Reset your password"
            className="my-auto py-4 w-full max-w-[390px] mx-auto"
          >
            <h1 className="font-display text-[26px] sm:text-[30px] leading-tight font-bold tracking-[-0.025em] text-[#181A33]">
              Forgot your password?
            </h1>
            <p className="mt-1.5 text-[14px] text-[#5C6278]">
              Enter your registered email address and we will issue a single-use reset link if your
              account is active.
            </p>

            {smtpConfigured === false ? (
              <div
                role="status"
                className="mt-4 flex items-start gap-2 rounded-[12px] border border-[#DBD6FA] bg-[#F5F3FF] px-3.5 py-2.5 text-xs text-[#3C3578]"
              >
                <Info className="h-4 w-4 text-[#5B52E5] shrink-0 mt-0.5" />
                <span>
                  Outbound email delivery (SMTP) is not configured in this deployment. Password
                  reset tokens are created securely, but you must contact your institution
                  administrator if email delivery is unavailable.
                </span>
              </div>
            ) : null}

            {serverError ? (
              <div
                role="alert"
                className="mt-4 rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
              >
                {serverError}
              </div>
            ) : null}

            {submittedMsg ? (
              <div
                role="status"
                className="mt-5 rounded-[14px] border border-[#116530]/20 bg-[#E0F7E6] p-4 space-y-2"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-[#116530]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Request received</span>
                </div>
                <p className="text-xs text-[#184B2A] leading-relaxed">{submittedMsg}</p>
              </div>
            ) : (
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                noValidate
                className="mt-6 space-y-4"
              >
                <AuthInput
                  id="forgot-email"
                  label="Email Address"
                  type="email"
                  autoComplete="email"
                  placeholder="Enter your email address"
                  icon={<Mail className="h-4 w-4" />}
                  error={form.formState.errors.email?.message}
                  {...form.register("email")}
                />

                <button
                  type="submit"
                  disabled={form.formState.isSubmitting}
                  className="h-12 w-full inline-flex items-center justify-center gap-2 rounded-[14px] bg-gradient-to-r from-[#7C5DFA] via-[#6D5CE7] to-[#9B82FA] hover:brightness-[1.03] px-5 text-sm font-semibold text-white shadow-[0_12px_24px_-8px_rgba(109,92,231,0.58)] transition-all disabled:opacity-65 disabled:cursor-not-allowed cursor-pointer"
                >
                  <span>{form.formState.isSubmitting ? "Submitting..." : "Send Reset Link"}</span>
                  {!form.formState.isSubmitting ? <ArrowRight className="h-4 w-4" /> : null}
                </button>
              </form>
            )}

            <div className="mt-6 pt-4 border-t border-[#ECEFF7] text-center">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B52E5] hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Sign In
              </Link>
            </div>
          </section>

          <footer className="pt-2 flex items-center justify-center lg:justify-start gap-2.5 text-[11px] text-[#8B92A9] shrink-0">
            <Link to="/privacy" className="hover:text-[#5B52E5] transition-colors">
              Privacy Policy
            </Link>
            <span aria-hidden="true">&middot;</span>
            <Link to="/terms" className="hover:text-[#5B52E5] transition-colors">
              Terms &amp; Conditions
            </Link>
          </footer>
        </div>
      </div>
    </div>
  );
}
