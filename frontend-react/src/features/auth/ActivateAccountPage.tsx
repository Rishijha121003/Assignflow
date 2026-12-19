import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Lock, Mail, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { activateAccount, validateAuthToken } from "./authApi";
import { AuthBrandLogo } from "./components/AuthBrandLogo";
import { AuthIllustrationPanel } from "./components/AuthIllustrationPanel";
import { AuthInput } from "./components/AuthInput";

const activateSchema = z
  .object({
    email: z.string().trim().email("Enter the institutional email address invited by your admin."),
    full_name: z.string().trim().max(150).optional(),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(128, "Password must be at most 128 characters."),
    confirm_password: z.string().min(1, "Please confirm your password."),
  })
  .refine((d) => d.password === d.confirm_password, {
    message: "Passwords do not match.",
    path: ["confirm_password"],
  });

type ActivateValues = z.infer<typeof activateSchema>;

export function ActivateAccountPage() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get("token") ?? "").trim();

  const [checking, setChecking] = useState(Boolean(token));
  const [tokenValid, setTokenValid] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(
    token
      ? null
      : "Teacher accounts are provisioned by your institution administrator. Open the single-use invitation link provided by your administrator to activate your account."
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setChecking(true);
    validateAuthToken(token, "invitation")
      .then((res) => {
        if (cancelled) return;
        setTokenValid(res.valid);
        setTokenError(res.valid ? null : res.message);
      })
      .catch((err) => {
        if (cancelled) return;
        setTokenValid(false);
        setTokenError(
          err instanceof ApiError ? err.message : "Unable to verify invitation link."
        );
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const form = useForm<ActivateValues>({
    resolver: zodResolver(activateSchema),
    defaultValues: { email: "", full_name: "", password: "", confirm_password: "" },
  });

  const onSubmit = async (values: ActivateValues) => {
    setServerError(null);
    const trimmedName = values.full_name?.trim();
    try {
      const res = await activateAccount({
        token,
        email: values.email.trim().toLowerCase(),
        password: values.password,
        ...(trimmedName && trimmedName.length >= 2 ? { full_name: trimmedName } : {}),
      });
      setDoneMessage(res.message);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Unable to activate account.");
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
        <AuthIllustrationPanel side="left" reducedMotion />

        <div className="relative z-10 flex-1 flex flex-col justify-between px-6 py-7 sm:px-10 sm:py-8 lg:absolute lg:inset-y-0 lg:right-0 lg:w-1/2 lg:px-12 lg:py-9 bg-white">
          <div className="hidden lg:block shrink-0">
            <AuthBrandLogo variant="light" showVersion />
          </div>

          <section
            role="region"
            aria-label="Activate your account"
            className="my-auto py-4 w-full max-w-[390px] mx-auto"
          >
            <h1 className="font-display text-[26px] sm:text-[30px] leading-tight font-bold tracking-[-0.025em] text-[#181A33]">
              Activate your account
            </h1>
            <p className="mt-1.5 text-[14px] text-[#5C6278]">
              Set your own password to finish activating your invited institutional account.
            </p>

            {checking ? (
              <p className="mt-6 text-sm text-[#5C6278]">Verifying your invitation link...</p>
            ) : doneMessage ? (
              <div
                role="status"
                className="mt-5 rounded-[14px] border border-[#116530]/20 bg-[#E0F7E6] p-4 space-y-2"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-[#116530]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Account activated</span>
                </div>
                <p className="text-xs text-[#184B2A] leading-relaxed">{doneMessage}</p>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B52E5] hover:underline pt-1"
                >
                  Continue to Sign In
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : !tokenValid ? (
              <div
                role="alert"
                className="mt-5 rounded-[14px] border border-red-200 bg-red-50 p-4 space-y-2"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>Invitation unavailable</span>
                </div>
                <p className="text-xs text-red-700 leading-relaxed">{tokenError}</p>
              </div>
            ) : (
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                noValidate
                className="mt-6 space-y-4"
              >
                {serverError ? (
                  <div
                    role="alert"
                    className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                  >
                    {serverError}
                  </div>
                ) : null}

                <AuthInput
                  id="activate-email"
                  label="Invited Institutional Email"
                  type="email"
                  autoComplete="email"
                  placeholder="Enter the email address on your invitation"
                  icon={<Mail className="h-4 w-4" />}
                  error={form.formState.errors.email?.message}
                  {...form.register("email")}
                />

                <AuthInput
                  id="activate-full-name"
                  label="Full Name (optional update)"
                  autoComplete="name"
                  placeholder="Leave blank to keep invited name"
                  icon={<UserRound className="h-4 w-4" />}
                  error={form.formState.errors.full_name?.message}
                  {...form.register("full_name")}
                />

                <AuthInput
                  id="activate-password"
                  label="Create Password"
                  autoComplete="new-password"
                  placeholder="Minimum 8 characters"
                  icon={<Lock className="h-4 w-4" />}
                  passwordToggle
                  error={form.formState.errors.password?.message}
                  {...form.register("password")}
                />

                <AuthInput
                  id="activate-confirm-password"
                  label="Confirm Password"
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  icon={<Lock className="h-4 w-4" />}
                  passwordToggle
                  error={form.formState.errors.confirm_password?.message}
                  {...form.register("confirm_password")}
                />

                <button
                  type="submit"
                  disabled={form.formState.isSubmitting}
                  className="h-12 w-full inline-flex items-center justify-center gap-2 rounded-[14px] bg-gradient-to-r from-[#7C5DFA] via-[#6D5CE7] to-[#9B82FA] hover:brightness-[1.03] px-5 text-sm font-semibold text-white shadow-[0_12px_24px_-8px_rgba(109,92,231,0.58)] transition-all disabled:opacity-65 disabled:cursor-not-allowed cursor-pointer"
                >
                  <span>{form.formState.isSubmitting ? "Activating..." : "Activate Account"}</span>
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
