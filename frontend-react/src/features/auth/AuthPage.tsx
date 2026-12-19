import { zodResolver } from "@hookform/resolvers/zod";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  ArrowRight,
  Hash,
  Lock,
  Mail,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import { MfaChallengeRequiredError, verifyMfaLogin } from "./authApi";
import { AuthBrandLogo } from "./components/AuthBrandLogo";
import { AuthIllustrationPanel } from "./components/AuthIllustrationPanel";
import { AuthInput } from "./components/AuthInput";
import { getRoleHomePath } from "./roleUtils";
import { useAuth } from "./useAuth";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

const registerSchema = z.object({
  full_name: z.string().min(2, "Full name must be at least 2 characters.").max(150),
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(6, "Password must be at least 6 characters.").max(128),
  roll_number: z.string().trim().max(64).optional(),
});

type LoginFormValues = z.infer<typeof loginSchema>;
type RegisterFormValues = z.infer<typeof registerSchema>;

const FADE_DURATION_S = 0.18;
const SWITCH_LOCK_MS = 540;

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  return reduced;
}

export function AuthPage() {
  const { status, user, login, register: registerUser, refreshSession, sessionExpired } = useAuth();
  const prefersReducedMotion = usePrefersReducedMotion();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [isSwitching, setIsSwitching] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [studentVerificationRequired, setStudentVerificationRequired] = useState(false);
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaSubmitting, setMfaSubmitting] = useState(false);
  const switchTimerRef = useRef<number | null>(null);
  const navigate = useNavigate();

  const clearSwitchTimer = useCallback(() => {
    if (switchTimerRef.current !== null) {
      window.clearTimeout(switchTimerRef.current);
      switchTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearSwitchTimer();
    };
  }, [clearSwitchTimer]);

  useEffect(() => {
    if (sessionExpired) {
      clearSwitchTimer();
      setIsSwitching(false);
      setMode("login");
    }
  }, [sessionExpired, clearSwitchTimer]);

  useEffect(() => {
    let cancelled = false;
    fetch(API_ENDPOINTS.auth.config, { method: "GET", credentials: "omit" })
      .then(async (res) => {
        if (!res.ok) return;
        const payload = (await res.json().catch(() => null)) as {
          student_verification_required?: unknown;
        } | null;
        if (cancelled || !payload) return;
        if (typeof payload.student_verification_required === "boolean") {
          setStudentVerificationRequired(payload.student_verification_required);
        }
      })
      .catch(() => {
        // Optional capability probe; backend still enforces student verification strictly
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Preserve entered credentials when switching between Login and Create Account
  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
    shouldUnregister: false,
  });

  const registerForm = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { full_name: "", email: "", password: "", roll_number: "" },
    shouldUnregister: false,
  });

  const switchMode = useCallback(
    (nextMode: "login" | "register") => {
      if (isSwitching || nextMode === mode) return;
      setServerError(null);

      if (prefersReducedMotion) {
        setMode(nextMode);
        return;
      }

      clearSwitchTimer();
      setIsSwitching(true);
      setMode(nextMode);
      switchTimerRef.current = window.setTimeout(() => {
        setIsSwitching(false);
        switchTimerRef.current = null;
      }, SWITCH_LOCK_MS);
    },
    [isSwitching, mode, prefersReducedMotion, clearSwitchTimer]
  );

  const onLoginSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const signedInUser = await login(values);
      navigate(getRoleHomePath(signedInUser.role), { replace: true });
    } catch (err) {
      if (err instanceof MfaChallengeRequiredError) {
        setMfaChallengeToken(err.challengeToken);
        setMfaCode("");
        return;
      }
      setServerError(err instanceof ApiError ? err.message : "Unable to sign in.");
    }
  };

  const onMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallengeToken) return;
    setServerError(null);
    const trimmed = mfaCode.trim();
    if (!trimmed) {
      setServerError("Enter your 6-digit authenticator code or recovery code.");
      return;
    }
    setMfaSubmitting(true);
    try {
      const res = await verifyMfaLogin({
        challenge_token: mfaChallengeToken,
        code: trimmed,
      });
      setMfaChallengeToken(null);
      setMfaCode("");
      await refreshSession();
      if (res.user) {
        navigate(getRoleHomePath(res.user.role), { replace: true });
      }
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Invalid verification code.");
    } finally {
      setMfaSubmitting(false);
    }
  };

  const onRegisterSubmit = async (values: RegisterFormValues) => {
    setServerError(null);
    const trimmedRoll = values.roll_number?.trim();
    const payload = {
      full_name: values.full_name,
      email: values.email,
      password: values.password,
      role: "student" as const,
      ...(trimmedRoll ? { roll_number: trimmedRoll } : {}),
    };
    try {
      const registeredUser = await registerUser(payload);
      navigate(getRoleHomePath(registeredUser.role), { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Unable to create account.");
    }
  };

  if (status === "authenticated" && user) {
    return <Navigate to={getRoleHomePath(user.role)} replace />;
  }

  const isRegister = mode === "register";
  const duration = prefersReducedMotion ? 0 : FADE_DURATION_S;

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen w-full overflow-x-clip bg-gradient-to-br from-[#F2EEFF] via-[#F7F6FF] to-[#E6F2FF] flex items-center justify-center p-4 sm:p-6 lg:p-8">
        {/* Soft ambient pastel blobs behind card */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed -top-32 -left-24 h-96 w-96 rounded-full bg-[#C4B5FD]/30 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none fixed -bottom-32 -right-24 h-[420px] w-[420px] rounded-full bg-[#BAE6FD]/35 blur-3xl"
        />

        {/* Centered Split-Screen Card */}
        <div
          id="auth-form-card"
          data-auth-mode={mode}
          data-switching={isSwitching ? "true" : "false"}
          className="relative z-10 w-full max-w-[500px] lg:max-w-[1080px] lg:h-[704px] rounded-[26px] border border-white/90 bg-white shadow-[0_32px_80px_-24px_rgba(91,82,229,0.22)] overflow-hidden flex flex-col"
        >
          {/* Mobile & Tablet Compact Header */}
          <AuthIllustrationPanel compact />

          {/* Desktop Illustration Panel — straight, clean horizontal slide */}
          <AuthIllustrationPanel
            side={isRegister ? "left" : "right"}
            reducedMotion={prefersReducedMotion}
          />

          {/* Form Panel — synchronized straight horizontal slide */}
          <div
            style={{
              transitionProperty: "transform",
              transitionDuration: prefersReducedMotion ? "0ms" : "520ms",
              transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
            }}
            className={`relative z-10 flex-1 flex flex-col justify-between px-6 py-7 sm:px-10 sm:py-8 lg:absolute lg:inset-y-0 lg:left-0 lg:w-1/2 lg:px-12 lg:py-9 bg-white will-change-transform motion-reduce:transition-none ${isRegister ? "lg:translate-x-full" : "lg:translate-x-0"
              }`}
          >
            {/* Desktop Brand Mark */}
            <div className="hidden lg:block shrink-0">
              <AuthBrandLogo variant="light" showVersion />
            </div>

            <div className="my-auto py-3 lg:py-4">
              <AnimatePresence mode="wait" initial={false}>
                {mode === "login" ? (
                  <motion.section
                    key="login-panel"
                    role="region"
                    aria-label="Welcome back!"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration }}
                    className="w-full max-w-[390px] mx-auto"
                  >
                    <h1 className="font-display text-[28px] sm:text-[32px] leading-tight font-bold tracking-[-0.025em] text-[#181A33]">
                      {mfaChallengeToken ? "Verify your identity" : "Welcome back!"}
                    </h1>
                    <p className="mt-1.5 text-[14px] text-[#5C6278]">
                      {mfaChallengeToken
                        ? "Enter the 6-digit code from your authenticator app or a single-use recovery code."
                        : "Continue your academic journey with AssignFlow."}
                    </p>

                    {sessionExpired ? (
                      <div
                        role="status"
                        className="mt-4 rounded-[12px] border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800"
                      >
                        Your session has expired. Please sign in again.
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

                    {mfaChallengeToken ? (
                      <form
                        key="mfa-challenge-form"
                        onSubmit={(e) => void onMfaSubmit(e)}
                        noValidate
                        className="mt-6 space-y-4"
                      >
                        <AuthInput
                          key="login-mfa-code"
                          id="login-mfa-code"
                          label="Authenticator or Recovery Code"
                          autoComplete="one-time-code"
                          placeholder="123456 or ABCDE-12345"
                          icon={<ShieldCheck className="h-4 w-4" />}
                          value={mfaCode}
                          onChange={(e) => setMfaCode(e.target.value)}
                        />
                        <button
                          type="submit"
                          disabled={mfaSubmitting}
                          className="mt-2 h-12 w-full inline-flex items-center justify-center gap-2 rounded-[14px] bg-gradient-to-r from-[#7C5DFA] via-[#6D5CE7] to-[#9B82FA] hover:brightness-[1.03] px-5 text-sm font-semibold text-white shadow-[0_12px_24px_-8px_rgba(109,92,231,0.58)] transition-all disabled:opacity-65 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <span>{mfaSubmitting ? "Verifying..." : "Verify & Sign In"}</span>
                          {!mfaSubmitting ? <ArrowRight className="h-4 w-4" /> : null}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMfaChallengeToken(null);
                            setMfaCode("");
                            setServerError(null);
                          }}
                          className="w-full text-center text-xs font-semibold text-[#5B52E5] hover:underline cursor-pointer"
                        >
                          Back to password sign-in
                        </button>
                      </form>
                    ) : (
                    <form
                      key="password-login-form"
                      onSubmit={loginForm.handleSubmit(onLoginSubmit)}
                      noValidate
                      className="mt-6 space-y-4"
                    >
                      <AuthInput
                        key="login-email"
                        id="login-email"
                        label="Email Address"
                        type="email"
                        autoComplete="email"
                        placeholder="Enter your email address"
                        icon={<Mail className="h-4 w-4" />}
                        error={loginForm.formState.errors.email?.message}
                        {...loginForm.register("email")}
                      />

                      <div className="space-y-2">
                        <AuthInput
                          id="login-password"
                          label="Password"
                          autoComplete="current-password"
                          placeholder="Enter your password"
                          icon={<Lock className="h-4 w-4" />}
                          passwordToggle
                          error={loginForm.formState.errors.password?.message}
                          {...loginForm.register("password")}
                        />

                        <div className="flex justify-end">
                          <Link
                            to="/forgot-password"
                            className="text-xs font-semibold text-[#5B52E5] hover:underline"
                          >
                            Forgot password?
                          </Link>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={loginForm.formState.isSubmitting}
                        className="mt-2 h-12 w-full inline-flex items-center justify-center gap-2 rounded-[14px] bg-gradient-to-r from-[#7C5DFA] via-[#6D5CE7] to-[#9B82FA] hover:brightness-[1.03] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99] px-5 text-sm font-semibold text-white shadow-[0_12px_24px_-8px_rgba(109,92,231,0.58)] transition-all disabled:opacity-65 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D5CE7] focus-visible:ring-offset-2"
                      >
                        <span>
                          {loginForm.formState.isSubmitting ? "Signing In..." : "Sign In"}
                        </span>
                        {!loginForm.formState.isSubmitting ? (
                          <ArrowRight className="h-4 w-4" />
                        ) : null}
                      </button>
                    </form>
                    )}

                    <div className="mt-4 flex items-center justify-center gap-1.5 text-xs font-medium text-[#5B52E5]">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>Secure institutional access</span>
                    </div>

                    <div className="mt-5 pt-4 border-t border-[#ECEFF7] space-y-1.5 text-center">
                      <p className="text-xs text-[#5C6278]">
                        Don&apos;t have an account?{" "}
                        <span className="font-semibold text-[#5B52E5]">
                          Contact your administrator.
                        </span>
                      </p>
                      <p className="text-[11.5px] text-[#5C6278]">
                        New student?{" "}
                        <button
                          type="button"
                          disabled={isSwitching}
                          onClick={() => switchMode("register")}
                          className="font-semibold text-[#5B52E5] hover:underline disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Create Account
                        </button>
                      </p>
                    </div>
                  </motion.section>
                ) : (
                  <motion.section
                    key="register-panel"
                    role="region"
                    aria-label="Create your account"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration }}
                    className="w-full max-w-[390px] mx-auto"
                  >
                    <h1 className="font-display text-[26px] sm:text-[30px] leading-tight font-bold tracking-[-0.025em] text-[#181A33]">
                      Create your account
                    </h1>
                    <p className="mt-1.5 text-[14px] text-[#5C6278]">
                      Register your student account to join classes and submit assignments.
                    </p>

                    {serverError ? (
                      <div
                        role="alert"
                        className="mt-4 rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                      >
                        {serverError}
                      </div>
                    ) : null}

                    <form
                      onSubmit={registerForm.handleSubmit(onRegisterSubmit)}
                      noValidate
                      className="mt-4 space-y-3"
                    >
                      <AuthInput
                        id="register-name"
                        label="Full Name"
                        autoComplete="name"
                        placeholder="Enter your full name"
                        icon={<UserRound className="h-4 w-4" />}
                        error={registerForm.formState.errors.full_name?.message}
                        {...registerForm.register("full_name")}
                      />

                      <AuthInput
                        id="register-email"
                        label="Email Address"
                        type="email"
                        autoComplete="email"
                        placeholder="name@college.edu"
                        icon={<Mail className="h-4 w-4" />}
                        error={registerForm.formState.errors.email?.message}
                        {...registerForm.register("email")}
                      />

                      <AuthInput
                        id="register-password"
                        label="Password"
                        autoComplete="new-password"
                        placeholder="Minimum 6 characters"
                        icon={<Lock className="h-4 w-4" />}
                        passwordToggle
                        error={registerForm.formState.errors.password?.message}
                        {...registerForm.register("password")}
                      />

                      {studentVerificationRequired ? (
                        <AuthInput
                          id="register-roll-number"
                          label="Institutional Roll Number"
                          placeholder="Required if listed on your roster"
                          icon={<Hash className="h-4 w-4" />}
                          error={registerForm.formState.errors.roll_number?.message}
                          {...registerForm.register("roll_number")}
                        />
                      ) : null}

                      <button
                        type="submit"
                        disabled={registerForm.formState.isSubmitting}
                        className="mt-2 h-12 w-full inline-flex items-center justify-center gap-2 rounded-[14px] bg-gradient-to-r from-[#7C5DFA] via-[#6D5CE7] to-[#9B82FA] hover:brightness-[1.03] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99] px-5 text-sm font-semibold text-white shadow-[0_12px_24px_-8px_rgba(109,92,231,0.58)] transition-all disabled:opacity-65 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D5CE7] focus-visible:ring-offset-2"
                      >
                        <span>
                          {registerForm.formState.isSubmitting
                            ? "Creating Account..."
                            : "Create Account"}
                        </span>
                        {!registerForm.formState.isSubmitting ? (
                          <ArrowRight className="h-4 w-4" />
                        ) : null}
                      </button>
                    </form>

                    <div className="mt-5 pt-4 border-t border-[#ECEFF7] space-y-2 text-center">
                      <p className="text-xs text-[#5C6278]">
                        Already have an account?{" "}
                        <button
                          type="button"
                          disabled={isSwitching}
                          onClick={() => switchMode("login")}
                          className="font-semibold text-[#5B52E5] hover:underline disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Sign In
                        </button>
                      </p>
                      <p className="text-[11.5px] text-[#5C6278]">
                        Are you a teacher?{" "}
                        <Link
                          to="/activate"
                          className="font-semibold text-[#5B52E5] hover:underline"
                        >
                          Activate your account
                        </Link>
                      </p>
                    </div>
                  </motion.section>
                )}
              </AnimatePresence>
            </div>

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
    </MotionConfig>
  );
}
