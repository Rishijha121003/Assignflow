import { zodResolver } from "@hookform/resolvers/zod";
import { AnimatePresence, MotionConfig, motion, type Variants } from "framer-motion";
import { BookOpen, ChevronDown, ChevronLeft, Eye, EyeOff, GraduationCap } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import authWave from "@/assets/auth-wave.jpg";
import mobileWelcomeImg from "@/assets/mobile-welcome.jpg";
import { ApiError } from "@/lib/api/client";
import { useAuth } from "./useAuth";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

const registerSchema = z.object({
  full_name: z.string().min(2, "Full name must be at least 2 characters.").max(150),
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(6, "Password must be at least 6 characters.").max(128),
  role: z.enum(["student", "teacher"]),
});

type LoginFormValues = z.infer<typeof loginSchema>;
type RegisterFormValues = z.infer<typeof registerSchema>;

const SPLIT_EASE = [0.22, 1, 0.36, 1] as const;

const SPLIT_TRANSITION = {
  duration: 0.62,
  ease: SPLIT_EASE,
};

const MOBILE_PANEL_TRANSITION = {
  duration: 0.32,
  ease: SPLIT_EASE,
};

const PILL_TRANSITION = {
  duration: 0.28,
  ease: SPLIT_EASE,
};

const formContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.06,
    },
  },
};

const formItemVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.34,
      ease: SPLIT_EASE,
    },
  },
};

function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(min-width: 1024px)").matches
      : true
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return isDesktop;
}

function AssignFlowLogoMark() {
  return (
    <span className="inline-flex items-center gap-2">
      <svg
        width="28"
        height="28"
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill="#1B4D6B" />
        <path
          d="M6 21C10 17.5 13.5 23 18 19.5C21.5 16.8 24 18 26 16.5"
          stroke="#A8C9E8"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M11 15.5L16 8.5L21 15.5"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M13 13.5H19"
          stroke="#E5B869"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
      <span className="af-auth-display text-[16px] font-extrabold tracking-[-0.025em] text-[#1B4D6B]">
        AssignFlow
      </span>
    </span>
  );
}

export function AuthPage() {
  const [mode, setMode] = useState<"register" | "login">("register");
  const [serverError, setServerError] = useState<string | null>(null);
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const { login, register: registerUser, sessionExpired } = useAuth();
  const [showMobileWelcome, setShowMobileWelcome] = useState(() => !sessionExpired);
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();

  useEffect(() => {
    if (sessionExpired) {
      setShowMobileWelcome(false);
    }
  }, [sessionExpired]);

  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const registerForm = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { full_name: "", email: "", password: "", role: "student" },
  });

  const selectedRole = registerForm.watch("role");

  const switchMode = (nextMode: "register" | "login") => {
    if (nextMode === mode) return;
    setServerError(null);
    setMode(nextMode);
  };

  const onLoginSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      await login(values);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Unable to sign in.");
    }
  };

  const onRegisterSubmit = async (values: RegisterFormValues) => {
    setServerError(null);
    try {
      await registerUser(values);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Unable to create account.");
    }
  };

  const isRegister = mode === "register";
  const isLogin = mode === "login";

  return (
    <MotionConfig reducedMotion="user">
      <div className="af-auth-font relative min-h-screen w-full antialiased bg-gradient-to-br from-[#DCE8F8] via-[#E6EFFA] to-[#D4E3F6] flex flex-col items-center justify-center p-4 sm:p-6 lg:p-8 overflow-hidden">
        {/* Outer Wave Backdrop Illustrations */}
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          {/* Top-left layered wave */}
          <motion.svg
            animate={{ x: isRegister ? 0 : -18, y: isRegister ? 0 : 8 }}
            transition={{ duration: 0.9, ease: SPLIT_EASE }}
            viewBox="0 0 600 320"
            fill="none"
            className="absolute -top-8 -left-16 w-[440px] sm:w-[560px] opacity-35"
          >
            <path
              d="M0,0 L560,0 C470,95 390,75 310,145 C235,210 140,185 0,275 Z"
              fill="#A8C9E8"
            />
            <path
              d="M0,0 L430,0 C360,72 285,62 220,118 C155,172 80,152 0,210 Z"
              fill="#5D8AA8"
              fillOpacity="0.45"
            />
          </motion.svg>

          {/* Top-right subtle crest */}
          <motion.svg
            animate={{ x: isRegister ? 0 : 16, y: isRegister ? 0 : -8 }}
            transition={{ duration: 0.9, ease: SPLIT_EASE }}
            viewBox="0 0 420 260"
            fill="none"
            className="absolute -top-6 -right-12 w-[300px] sm:w-[380px] opacity-30"
          >
            <path
              d="M420,0 L80,0 C150,70 210,120 300,145 C365,163 395,195 420,240 Z"
              fill="#B8CFE5"
            />
            <circle cx="295" cy="115" r="10" fill="#FFFFFF" fillOpacity="0.7" />
            <circle cx="268" cy="102" r="5" fill="#FFFFFF" fillOpacity="0.6" />
          </motion.svg>

          {/* Bottom full-width sweeping ocean waves */}
          <motion.svg
            animate={{ x: isRegister ? -12 : 12 }}
            transition={{ duration: 1.1, ease: SPLIT_EASE }}
            viewBox="0 0 1440 260"
            fill="none"
            preserveAspectRatio="none"
            className="absolute -bottom-2 inset-x-0 w-[104%] -left-[2%] h-[160px] sm:h-[220px]"
          >
            <path
              d="M0,150 C180,90 340,210 540,155 C740,100 920,35 1120,105 C1270,155 1370,115 1440,85 L1440,260 L0,260 Z"
              fill="#A8C9E8"
              fillOpacity="0.55"
            />
            <path
              d="M0,190 C220,135 410,235 640,185 C860,138 1060,90 1260,150 C1350,178 1405,165 1440,145 L1440,260 L0,260 Z"
              fill="#3B6E8C"
              fillOpacity="0.28"
            />
            <path
              d="M0,222 C260,185 480,250 740,215 C980,182 1210,165 1440,205 L1440,260 L0,260 Z"
              fill="#1B4D6B"
              fillOpacity="0.22"
            />
          </motion.svg>
        </div>

        <AnimatePresence initial={false}>
          {showMobileWelcome ? (
            <motion.div
              key="mobile-welcome-shutter"
              initial={{ height: 0 }}
              animate={{ height: "100dvh" }}
              exit={{ height: 0 }}
              transition={{ duration: 0.62, ease: [0.22, 1, 0.36, 1] }}
              className="md:hidden fixed inset-x-0 top-0 z-30 w-full bg-[#F5F4FB] overflow-hidden shadow-[0_24px_60px_-8px_rgba(46,26,107,0.35)]"
            >
              <div className="h-[100dvh] w-full px-6 pt-12 pb-10 flex flex-col justify-between text-center">
              <div className="flex justify-center">
                <span className="inline-flex items-center gap-2.5">
                  <svg
                    width="32"
                    height="32"
                    viewBox="0 0 32 32"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <rect width="32" height="32" rx="9" fill="#2E1A6B" />
                    <path
                      d="M6 21C10 17.5 13.5 23 18 19.5C21.5 16.8 24 18 26 16.5"
                      stroke="#C4B5FD"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M11 15.5L16 8.5L21 15.5"
                      stroke="#FFFFFF"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M13 13.5H19"
                      stroke="#E5B869"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="af-auth-display text-xl font-extrabold tracking-tight text-[#111B3A]">
                    Assign<span className="text-[#6D55B5]">Flow</span>
                  </span>
                </span>
              </div>

              <div className="my-auto py-4 flex items-center justify-center">
                <img
                  src={mobileWelcomeImg}
                  alt="AssignFlow academic workspace"
                  className="w-full max-w-[300px] max-h-[38dvh] object-contain mix-blend-multiply select-none"
                />
              </div>

              <div className="space-y-6">
                <div className="space-y-2.5">
                  <h2 className="af-auth-display text-[32px] font-extrabold tracking-tight text-[#111B3A] leading-[1.12]">
                    Assignments,
                    <br />
                    Simplified.
                  </h2>
                  <p className="text-[13px] text-slate-600 leading-relaxed max-w-[280px] mx-auto">
                    One platform to manage classes, submissions and academic progress.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setShowMobileWelcome(false)}
                    className="w-full min-h-13 rounded-full bg-[#2E1A6B] px-6 text-base font-semibold text-white shadow-[0_12px_28px_-8px_rgba(46,26,107,0.45)] hover:bg-[#231354] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    Get Started
                  </button>
                  <div className="flex justify-center text-[#2E1A6B]/75" aria-hidden="true">
                    <ChevronDown className="h-4 w-4" />
                  </div>
                </div>
              </div>
              </div>
              {/* Bottom Rolling Shutter Cylinder Bar */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-3.5 bg-gradient-to-b from-[#ECE9FA] via-[#D8D2F2] to-[#B9AFDF] border-t border-white/80 shadow-[0_6px_18px_rgba(46,26,107,0.28)] flex items-center justify-center"
              >
                <span className="h-1 w-12 rounded-full bg-[#2E1A6B]/25" />
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <motion.div
          id="auth-form-card"
          initial={{ opacity: 0, y: 14, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.48, ease: SPLIT_EASE }}
          className="relative z-10 w-full max-w-[540px] lg:max-w-[960px] lg:min-h-[580px] rounded-2xl bg-[#F4F7FA] shadow-[0_28px_70px_-18px_rgba(27,77,107,0.22)] overflow-hidden flex flex-col lg:grid lg:grid-cols-2"
        >
          {/* Mobile Header & Segmented Switcher */}
          <header className="lg:hidden px-4 sm:px-6 pt-4 pb-3.5 flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200/70 bg-[#F4F7FA]">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setShowMobileWelcome(true)}
                aria-label="Back to welcome"
                className="md:hidden flex h-10 w-10 -ml-1 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200/60 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <AssignFlowLogoMark />
            </div>

            <div
              className="relative grid grid-cols-2 rounded-lg bg-[#E3ECF5] p-1 shrink-0"
              role="tablist"
              aria-label="Authentication mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={isRegister}
                onClick={() => switchMode("register")}
                className={`relative z-10 min-h-11 sm:min-h-0 rounded-md px-3 sm:px-3.5 py-2 sm:py-1.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6E8C] ${
                  isRegister ? "text-slate-900" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {isRegister ? (
                  <motion.span
                    layoutId="mobile-auth-pill"
                    transition={PILL_TRANSITION}
                    className="absolute inset-0 rounded-md bg-white shadow-xs -z-10"
                  />
                ) : null}
                Register
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isLogin}
                onClick={() => switchMode("login")}
                className={`relative z-10 min-h-11 sm:min-h-0 rounded-md px-3 sm:px-3.5 py-2 sm:py-1.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6E8C] ${
                  isLogin ? "text-slate-900" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {isLogin ? (
                  <motion.span
                    layoutId="mobile-auth-pill"
                    transition={PILL_TRANSITION}
                    className="absolute inset-0 rounded-md bg-white shadow-xs -z-10"
                  />
                ) : null}
                Sign In
              </button>
            </div>
          </header>

          {/* LEFT PANEL — REGISTER */}
          <motion.section
            aria-label="Create your account"
            aria-hidden={!isRegister}
            animate={
              isRegister
                ? { opacity: 1, x: 0, y: 0 }
                : isDesktop
                  ? { opacity: 0, x: -20, y: 0 }
                  : { opacity: 0, x: 0, y: 6 }
            }
            transition={isDesktop ? SPLIT_TRANSITION : MOBILE_PANEL_TRANSITION}
            className={`flex flex-col justify-between bg-[#F4F7FA] px-5 py-6 sm:px-10 sm:py-8 lg:px-12 lg:py-10 ${
              isRegister
                ? "relative flex-1 pointer-events-auto z-10"
                : "hidden lg:flex lg:static pointer-events-none z-0"
            }`}
          >
            <motion.div
              variants={formContainerVariants}
              initial={false}
              animate={isRegister ? "visible" : "hidden"}
              className="w-full max-w-[330px] mx-auto my-auto"
            >
              {isRegister && sessionExpired ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800"
                >
                  Your session has expired. Please sign in again.
                </div>
              ) : null}

              {isRegister && serverError ? (
                <div
                  role="alert"
                  className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                >
                  {serverError}
                </div>
              ) : null}

              <motion.div variants={formItemVariants} className="mb-6 text-center">
                <div className="hidden lg:inline-flex mb-3.5">
                  <AssignFlowLogoMark />
                </div>
                <h1 className="af-auth-display text-[28px] font-bold text-[#0F2437] tracking-[-0.025em] leading-[1.15]">
                  Create your account
                </h1>
                <p className="mt-1.5 text-[13px] font-normal text-slate-500 leading-relaxed">
                  Start managing classes, submissions, and grades.
                </p>
              </motion.div>

              <form
                onSubmit={registerForm.handleSubmit(onRegisterSubmit)}
                className="flex flex-col gap-3.5"
                noValidate
              >
                <motion.div variants={formItemVariants} className="flex flex-col gap-1.5">
                  <label htmlFor="register-full-name" className="text-xs font-semibold tracking-[0.01em] text-[#1B3A52]">
                    Full Name
                  </label>
                  <input
                    id="register-full-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Dr. Jane Foster"
                    tabIndex={isRegister ? 0 : -1}
                    aria-invalid={Boolean(registerForm.formState.errors.full_name) || undefined}
                    className={`h-11 sm:h-10 w-full rounded-md border bg-white px-3 text-base sm:text-sm font-medium text-[#0F2437] placeholder:font-normal placeholder:text-slate-400 outline-none transition-colors ${
                      registerForm.formState.errors.full_name
                        ? "border-red-400 focus:ring-3 focus:ring-red-500/15"
                        : "border-slate-300 focus:border-[#3B6E8C] focus:ring-3 focus:ring-[#3B6E8C]/15"
                    }`}
                    {...registerForm.register("full_name")}
                  />
                  {registerForm.formState.errors.full_name ? (
                    <p role="alert" className="text-xs font-medium text-red-600">
                      {registerForm.formState.errors.full_name.message}
                    </p>
                  ) : null}
                </motion.div>

                <motion.div variants={formItemVariants} className="flex flex-col gap-1.5">
                  <label htmlFor="register-email" className="text-xs font-semibold tracking-[0.01em] text-[#1B3A52]">
                    Email Address
                  </label>
                  <input
                    id="register-email"
                    type="email"
                    autoComplete="email"
                    placeholder="name@college.edu"
                    tabIndex={isRegister ? 0 : -1}
                    aria-invalid={Boolean(registerForm.formState.errors.email) || undefined}
                    className={`h-11 sm:h-10 w-full rounded-md border bg-white px-3 text-base sm:text-sm font-medium text-[#0F2437] placeholder:font-normal placeholder:text-slate-400 outline-none transition-colors ${
                      registerForm.formState.errors.email
                        ? "border-red-400 focus:ring-3 focus:ring-red-500/15"
                        : "border-slate-300 focus:border-[#3B6E8C] focus:ring-3 focus:ring-[#3B6E8C]/15"
                    }`}
                    {...registerForm.register("email")}
                  />
                  {registerForm.formState.errors.email ? (
                    <p role="alert" className="text-xs font-medium text-red-600">
                      {registerForm.formState.errors.email.message}
                    </p>
                  ) : null}
                </motion.div>

                <motion.div variants={formItemVariants} className="flex flex-col gap-1.5">
                  <label htmlFor="register-password" className="text-xs font-semibold tracking-[0.01em] text-[#1B3A52]">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="register-password"
                      type={showRegisterPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Minimum 6 characters"
                      tabIndex={isRegister ? 0 : -1}
                      aria-invalid={Boolean(registerForm.formState.errors.password) || undefined}
                      className={`h-11 sm:h-10 w-full rounded-md border bg-white pl-3 pr-11 sm:pr-9 text-base sm:text-sm font-medium text-[#0F2437] placeholder:font-normal placeholder:text-slate-400 outline-none transition-colors ${
                        registerForm.formState.errors.password
                          ? "border-red-400 focus:ring-3 focus:ring-red-500/15"
                          : "border-slate-300 focus:border-[#3B6E8C] focus:ring-3 focus:ring-[#3B6E8C]/15"
                      }`}
                      {...registerForm.register("password")}
                    />
                    <button
                      type="button"
                      tabIndex={isRegister ? 0 : -1}
                      onClick={() => setShowRegisterPassword((prev) => !prev)}
                      aria-label={
                        showRegisterPassword
                          ? "Hide registration password"
                          : "Show registration password"
                      }
                      className="absolute right-0.5 sm:right-1.5 top-1/2 -translate-y-1/2 flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6E8C] cursor-pointer"
                    >
                      {showRegisterPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {registerForm.formState.errors.password ? (
                    <p role="alert" className="text-xs font-medium text-red-600">
                      {registerForm.formState.errors.password.message}
                    </p>
                  ) : null}
                </motion.div>

                <motion.div variants={formItemVariants} className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-slate-600">Role</span>
                  <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Account role">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selectedRole === "student"}
                      tabIndex={isRegister ? 0 : -1}
                      onClick={() => registerForm.setValue("role", "student", { shouldValidate: true })}
                      className={`relative flex min-h-11 sm:min-h-0 items-center justify-center gap-1.5 rounded-md border py-2.5 sm:py-2 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6E8C] ${
                        selectedRole === "student"
                          ? "border-transparent text-[#1B4D6B]"
                          : "border-slate-300 bg-white/70 text-slate-500 hover:bg-white"
                      }`}
                    >
                      {selectedRole === "student" ? (
                        <motion.span
                          layoutId="role-selector-pill"
                          transition={PILL_TRANSITION}
                          className="absolute inset-0 rounded-md bg-[#E3EFF9] border border-[#5D8AA8]"
                        />
                      ) : null}
                      <GraduationCap className="relative z-10 h-3.5 w-3.5" />
                      <span className="relative z-10">Student</span>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={selectedRole === "teacher"}
                      tabIndex={isRegister ? 0 : -1}
                      onClick={() => registerForm.setValue("role", "teacher", { shouldValidate: true })}
                      className={`relative flex min-h-11 sm:min-h-0 items-center justify-center gap-1.5 rounded-md border py-2.5 sm:py-2 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6E8C] ${
                        selectedRole === "teacher"
                          ? "border-transparent text-[#1B4D6B]"
                          : "border-slate-300 bg-white/70 text-slate-500 hover:bg-white"
                      }`}
                    >
                      {selectedRole === "teacher" ? (
                        <motion.span
                          layoutId="role-selector-pill"
                          transition={PILL_TRANSITION}
                          className="absolute inset-0 rounded-md bg-[#E3EFF9] border border-[#5D8AA8]"
                        />
                      ) : null}
                      <BookOpen className="relative z-10 h-3.5 w-3.5" />
                      <span className="relative z-10">Teacher</span>
                    </button>
                  </div>
                </motion.div>

                <motion.div variants={formItemVariants} className="pt-1.5">
                  <button
                    type="submit"
                    tabIndex={isRegister ? 0 : -1}
                    disabled={registerForm.formState.isSubmitting}
                    className="h-11 sm:h-10 w-full rounded-md bg-[#B8CFE5] px-4 text-sm font-semibold text-[#1B3A52] transition-all hover:bg-[#A3C2DF] active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6E8C] focus-visible:ring-offset-2"
                  >
                    {registerForm.formState.isSubmitting ? "Creating account..." : "Create Account"}
                  </button>
                </motion.div>
              </form>

              <motion.p variants={formItemVariants} className="mt-5 text-center text-xs text-slate-500">
                Already have an account?{" "}
                <button
                  type="button"
                  tabIndex={isRegister ? 0 : -1}
                  onClick={() => switchMode("login")}
                  className="inline-flex min-h-11 sm:min-h-0 items-center px-1 font-semibold text-[#2D6483] hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6E8C] rounded"
                >
                  Sign In
                </button>
              </motion.p>
            </motion.div>

            <footer className="pt-3 flex items-center justify-center gap-4 text-[11px] text-slate-400">
              <Link to="/privacy" tabIndex={isRegister ? 0 : -1} className="inline-flex min-h-11 sm:min-h-0 items-center px-1 hover:text-slate-600">
                Privacy Policy
              </Link>
              <span aria-hidden="true">&middot;</span>
              <Link to="/terms" tabIndex={isRegister ? 0 : -1} className="inline-flex min-h-11 sm:min-h-0 items-center px-1 hover:text-slate-600">
                Terms &amp; Conditions
              </Link>
            </footer>
          </motion.section>

          {/* RIGHT PANEL — LOGIN */}
          <motion.section
            aria-label="Welcome back"
            aria-hidden={!isLogin}
            animate={
              isLogin
                ? { opacity: 1, x: 0, y: 0 }
                : isDesktop
                  ? { opacity: 0, x: 20, y: 0 }
                  : { opacity: 0, x: 0, y: 6 }
            }
            transition={isDesktop ? SPLIT_TRANSITION : MOBILE_PANEL_TRANSITION}
            className={`flex flex-col justify-between bg-[#F4F7FA] px-5 py-6 sm:px-10 sm:py-8 lg:px-12 lg:py-10 ${
              isLogin
                ? "relative flex-1 pointer-events-auto z-10"
                : "hidden lg:flex lg:static pointer-events-none z-0"
            }`}
          >
            <motion.div
              variants={formContainerVariants}
              initial={false}
              animate={isLogin ? "visible" : "hidden"}
              className="w-full max-w-[330px] mx-auto my-auto"
            >
              {isLogin && sessionExpired ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800"
                >
                  Your session has expired. Please sign in again.
                </div>
              ) : null}

              {isLogin && serverError ? (
                <div
                  role="alert"
                  className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                >
                  {serverError}
                </div>
              ) : null}

              <motion.div variants={formItemVariants} className="mb-7 text-center">
                <div className="hidden lg:inline-flex mb-3.5">
                  <AssignFlowLogoMark />
                </div>
                <h1 className="af-auth-display text-[28px] font-bold text-[#0F2437] tracking-[-0.025em] leading-[1.15]">
                  Welcome back
                </h1>
                <p className="mt-1.5 text-[13px] font-normal text-slate-500 leading-relaxed">
                  Sign in to continue to your AssignFlow workspace.
                </p>
              </motion.div>

              <form
                onSubmit={loginForm.handleSubmit(onLoginSubmit)}
                className="flex flex-col gap-4"
                noValidate
              >
                <motion.div variants={formItemVariants} className="flex flex-col gap-1.5">
                  <label htmlFor="login-email" className="text-xs font-semibold tracking-[0.01em] text-[#1B3A52]">
                    Email Address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="username email"
                    placeholder="name@college.edu"
                    tabIndex={isLogin ? 0 : -1}
                    aria-invalid={Boolean(loginForm.formState.errors.email) || undefined}
                    className={`h-11 sm:h-10 w-full rounded-md border bg-white px-3 text-base sm:text-sm font-medium text-[#0F2437] placeholder:font-normal placeholder:text-slate-400 outline-none transition-colors ${
                      loginForm.formState.errors.email
                        ? "border-red-400 focus:ring-3 focus:ring-red-500/15"
                        : "border-slate-300 focus:border-[#3B6E8C] focus:ring-3 focus:ring-[#3B6E8C]/15"
                    }`}
                    {...loginForm.register("email")}
                  />
                  {loginForm.formState.errors.email ? (
                    <p role="alert" className="text-xs font-medium text-red-600">
                      {loginForm.formState.errors.email.message}
                    </p>
                  ) : null}
                </motion.div>

                <motion.div variants={formItemVariants} className="flex flex-col gap-1.5">
                  <label htmlFor="login-password" className="text-xs font-semibold tracking-[0.01em] text-[#1B3A52]">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showLoginPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      tabIndex={isLogin ? 0 : -1}
                      aria-invalid={Boolean(loginForm.formState.errors.password) || undefined}
                      className={`h-11 sm:h-10 w-full rounded-md border bg-white pl-3 pr-11 sm:pr-9 text-base sm:text-sm font-medium text-[#0F2437] placeholder:font-normal placeholder:text-slate-400 outline-none transition-colors ${
                        loginForm.formState.errors.password
                          ? "border-red-400 focus:ring-3 focus:ring-red-500/15"
                          : "border-slate-300 focus:border-[#3B6E8C] focus:ring-3 focus:ring-[#3B6E8C]/15"
                      }`}
                      {...loginForm.register("password")}
                    />
                    <button
                      type="button"
                      tabIndex={isLogin ? 0 : -1}
                      onClick={() => setShowLoginPassword((prev) => !prev)}
                      aria-label={showLoginPassword ? "Hide password" : "Show password"}
                      className="absolute right-0.5 sm:right-1.5 top-1/2 -translate-y-1/2 flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6E8C] cursor-pointer"
                    >
                      {showLoginPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {loginForm.formState.errors.password ? (
                    <p role="alert" className="text-xs font-medium text-red-600">
                      {loginForm.formState.errors.password.message}
                    </p>
                  ) : null}
                </motion.div>

                <motion.div variants={formItemVariants} className="pt-2">
                  <button
                    type="submit"
                    tabIndex={isLogin ? 0 : -1}
                    disabled={loginForm.formState.isSubmitting}
                    className="h-11 sm:h-10 w-full rounded-md bg-[#B8CFE5] px-4 text-sm font-semibold text-[#1B3A52] transition-all hover:bg-[#A3C2DF] active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6E8C] focus-visible:ring-offset-2"
                  >
                    {loginForm.formState.isSubmitting ? "Signing in..." : "Sign In"}
                  </button>
                </motion.div>
              </form>

              <motion.p variants={formItemVariants} className="mt-6 text-center text-xs text-slate-500">
                New to AssignFlow?{" "}
                <button
                  type="button"
                  tabIndex={isLogin ? 0 : -1}
                  onClick={() => switchMode("register")}
                  className="inline-flex min-h-11 sm:min-h-0 items-center px-1 font-semibold text-[#2D6483] hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6E8C] rounded"
                >
                  Create Account
                </button>
              </motion.p>
            </motion.div>

            <footer className="pt-3 flex items-center justify-center gap-4 text-[11px] text-slate-400">
              <Link to="/privacy" tabIndex={isLogin ? 0 : -1} className="inline-flex min-h-11 sm:min-h-0 items-center px-1 hover:text-slate-600">
                Privacy Policy
              </Link>
              <span aria-hidden="true">&middot;</span>
              <Link to="/terms" tabIndex={isLogin ? 0 : -1} className="inline-flex min-h-11 sm:min-h-0 items-center px-1 hover:text-slate-600">
                Terms &amp; Conditions
              </Link>
            </footer>
          </motion.section>

          {/* SLIDING WAVE-CUT ILLUSTRATED SHOWCASE PANEL */}
          <motion.aside
            aria-hidden="true"
            animate={{ x: isRegister ? "100%" : "0%" }}
            transition={SPLIT_TRANSITION}
            className="hidden lg:block lg:absolute lg:inset-y-0 lg:left-0 lg:w-1/2 z-20 bg-[#F4F7FA] overflow-hidden"
          >
            <img
              src={authWave}
              alt=""
              className={`h-full w-full object-cover object-left select-none transition-transform duration-500 ${
                isRegister ? "-scale-x-100" : "scale-x-100"
              }`}
            />
          </motion.aside>
        </motion.div>
      </div>
    </MotionConfig>
  );
}
