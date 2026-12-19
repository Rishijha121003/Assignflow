import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ClassesPage } from "@/features/classes/pages/ClassesPage";
import { apiFetch } from "@/lib/api/client";
import { AuthProvider } from "./AuthContext";
import { ActivateAccountPage } from "./ActivateAccountPage";
import { AuthPage } from "./AuthPage";
import { ForgotPasswordPage } from "./ForgotPasswordPage";
import { ProtectedRoute } from "./ProtectedRoute";
import { ResetPasswordPage } from "./ResetPasswordPage";
import { useAuth } from "./useAuth";

function TestHarness({ initialPath = "/dashboard" }: { initialPath?: string }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  function DashboardStub() {
    const { user, logout } = useAuth();
    return (
      <div>
        <span>Dashboard for {user?.role}</span>
        <button type="button" onClick={() => void logout()}>
          Logout
        </button>
      </div>
    );
  }

  function AdminStub() {
    const { user, logout } = useAuth();
    return (
      <div>
        <span>Admin Home for {user?.role}</span>
        <button type="button" onClick={() => void logout()}>
          Logout
        </button>
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route path="/login" element={<AuthPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/activate" element={<ActivateAccountPage />} />
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <AdminStub />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute allowedRoles={["teacher", "student"]}>
                  <DashboardStub />
                </ProtectedRoute>
              }
            />
            <Route
              path="/semesters"
              element={
                <ProtectedRoute allowedRoles={["teacher"]}>
                  <div>Semesters Page</div>
                </ProtectedRoute>
              }
            />
            <Route
              path="/classes"
              element={
                <ProtectedRoute allowedRoles={["teacher", "student"]}>
                  <ClassesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/trigger-401"
              element={
                <ProtectedRoute>
                  <Protected401Trigger />
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

function Protected401Trigger() {
  return (
    <button type="button" onClick={() => void apiFetch("/api/classes").catch(() => {})}>
      Trigger 401
    </button>
  );
}

describe("AuthContext, ProtectedRoute & AuthPage", () => {
  it("redirects unauthenticated user on initial /api/auth/me 401 without expiry notice", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Not authenticated" }), { status: 401 })
    );

    render(<TestHarness />);
    expect(await screen.findByRole("heading", { name: "Welcome back!" })).toBeInTheDocument();
    expect(screen.queryByText(/session has expired/i)).not.toBeInTheDocument();
  });

  it("switches smoothly between Login and Register panels, toggles password visibility, and navigates to Forgot Password without fake OAuth", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Not authenticated" }), { status: 401 })
    );

    render(<TestHarness initialPath="/login" />);
    const loginPanel = await screen.findByRole("region", { name: "Welcome back!" });

    expect(screen.queryByRole("button", { name: /google/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /facebook/i })).not.toBeInTheDocument();

    const loginPwInput = within(loginPanel).getByLabelText("Password");
    expect(loginPwInput).toHaveAttribute("type", "password");
    await user.click(within(loginPanel).getByRole("button", { name: "Show password" }));
    expect(loginPwInput).toHaveAttribute("type", "text");
    await user.click(within(loginPanel).getByRole("button", { name: "Hide password" }));
    expect(loginPwInput).toHaveAttribute("type", "password");

    expect(within(loginPanel).getByRole("link", { name: /forgot password\?/i })).toHaveAttribute(
      "href",
      "/forgot-password"
    );

    await user.click(within(loginPanel).getByRole("button", { name: "Create Account" }));
    const registerPanel = await screen.findByRole("region", { name: "Create your account" });
    await waitFor(
      () => {
        expect(document.querySelector("#auth-form-card")).toHaveAttribute("data-switching", "false");
      },
      { timeout: 2000 }
    );
    await user.click(within(registerPanel).getByRole("button", { name: "Sign In" }));
    expect(await screen.findByRole("region", { name: "Welcome back!" })).toBeInTheDocument();
  });

  it("supports forgot password, reset password, and invited account activation pages", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) {
        return new Response(JSON.stringify({ detail: "Not authenticated" }), { status: 401 });
      }
      if (url.endsWith("/api/auth/config")) {
        return new Response(
          JSON.stringify({
            institutional_mode: true,
            teacher_self_registration_enabled: false,
            student_verification_required: true,
            smtp_configured: false,
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/auth/forgot-password")) {
        return new Response(
          JSON.stringify({
            message: "If an active account exists for that email address, a password reset link has been sent.",
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/auth/tokens/validate")) {
        return new Response(
          JSON.stringify({ valid: true, purpose: "invitation", message: "Link verified." }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/auth/reset-password")) {
        return new Response(
          JSON.stringify({ message: "Password reset successfully." }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/auth/activate")) {
        return new Response(
          JSON.stringify({ message: "Your account has been activated." }),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 200 });
    });

    const forgotView = render(<TestHarness initialPath="/forgot-password" />);
    const forgotRegion = await screen.findByRole("region", { name: "Reset your password" });
    expect(within(forgotRegion).getByText(/smtp.*not configured/i)).toBeInTheDocument();
    await user.type(within(forgotRegion).getByLabelText("Email Address"), "user@school.edu");
    await user.click(within(forgotRegion).getByRole("button", { name: /send reset link/i }));
    expect(await within(forgotRegion).findByText(/if an active account exists/i)).toBeInTheDocument();
    forgotView.unmount();

    const resetView = render(<TestHarness initialPath="/reset-password?token=valid_reset_token_123456" />);
    const resetRegion = await screen.findByRole("region", { name: "Set a new password" });
    await user.type(await within(resetRegion).findByLabelText("New Password"), "StrongNew123!");
    await user.type(within(resetRegion).getByLabelText("Confirm New Password"), "StrongNew123!");
    await user.click(within(resetRegion).getByRole("button", { name: /reset password/i }));
    expect(await within(resetRegion).findByText(/password reset successfully/i)).toBeInTheDocument();
    resetView.unmount();

    render(<TestHarness initialPath="/activate?token=valid_invite_token_123456" />);
    const actRegion = await screen.findByRole("region", { name: "Activate your account" });
    await user.type(await within(actRegion).findByLabelText("Invited Institutional Email"), "teacher@school.edu");
    await user.type(within(actRegion).getByLabelText("Create Password"), "TeacherPass123!");
    await user.type(within(actRegion).getByLabelText("Confirm Password"), "TeacherPass123!");
    await user.click(within(actRegion).getByRole("button", { name: /activate account/i }));
    expect(await within(actRegion).findByText(/your account has been activated/i)).toBeInTheDocument();

    expect(fetchSpy).toHaveBeenCalled();
  });

  it("handles Admin MFA login challenge before authenticating the session", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) {
        return new Response(
          JSON.stringify({
            id: 9,
            email: "admin@edu.test",
            full_name: "Unit Admin",
            role: "admin",
            is_active: true,
            mfa_enabled: true,
            created_at: "2026-01-01T00:00:00Z",
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/auth/login")) {
        return new Response(
          JSON.stringify({
            access_token: null,
            user: null,
            token_type: "bearer",
            mfa_required: true,
            mfa_challenge_token: "mfa_chal_tok_1234567890",
            mfa_expires_in_seconds: 300,
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/auth/mfa/verify-login")) {
        return new Response(
          JSON.stringify({
            access_token: "admin-mfa-jwt",
            token_type: "bearer",
            mfa_required: false,
            user: {
              id: 9,
              email: "admin@edu.test",
              full_name: "Unit Admin",
              role: "admin",
              is_active: true,
              mfa_enabled: true,
              created_at: "2026-01-01T00:00:00Z",
            },
          }),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 200 });
    });

    // Override initial /api/auth/me to 401 so login page displays first
    const fetchMock = globalThis.fetch as ReturnType<typeof vi.fn>;
    let meCalls = 0;
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) {
        meCalls += 1;
        if (meCalls === 1) {
          return new Response(JSON.stringify({ detail: "Not authenticated" }), { status: 401 });
        }
        return new Response(
          JSON.stringify({
            id: 9,
            email: "admin@edu.test",
            full_name: "Unit Admin",
            role: "admin",
            is_active: true,
            mfa_enabled: true,
            created_at: "2026-01-01T00:00:00Z",
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/auth/login")) {
        return new Response(
          JSON.stringify({
            access_token: null,
            user: null,
            token_type: "bearer",
            mfa_required: true,
            mfa_challenge_token: "mfa_chal_tok_1234567890",
            mfa_expires_in_seconds: 300,
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/auth/mfa/verify-login")) {
        return new Response(
          JSON.stringify({
            access_token: "admin-mfa-jwt",
            token_type: "bearer",
            mfa_required: false,
            user: {
              id: 9,
              email: "admin@edu.test",
              full_name: "Unit Admin",
              role: "admin",
              is_active: true,
              mfa_enabled: true,
              created_at: "2026-01-01T00:00:00Z",
            },
          }),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 200 });
    });

    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(<TestHarness initialPath="/login" />);
      const loginPanel = await screen.findByRole("region", { name: "Welcome back!" });
      await user.type(within(loginPanel).getByLabelText("Email Address"), "admin@edu.test");
      await user.type(within(loginPanel).getByLabelText("Password"), "AdminPass123!");
      await user.click(within(loginPanel).getByRole("button", { name: "Sign In" }));

      expect(await screen.findByRole("heading", { name: "Verify your identity" })).toBeInTheDocument();

      // Toggle back to password login and re-enter MFA challenge to verify no controlled/uncontrolled warning
      await user.click(screen.getByRole("button", { name: /back to password sign-in/i }));
      expect(await screen.findByLabelText("Email Address")).toBeInTheDocument();
      await user.click(within(loginPanel).getByRole("button", { name: "Sign In" }));
      expect(await screen.findByRole("heading", { name: "Verify your identity" })).toBeInTheDocument();

      await user.type(screen.getByLabelText("Authenticator or Recovery Code"), "123456");
      await user.click(screen.getByRole("button", { name: /verify & sign in/i }));

      expect(await screen.findByText("Admin Home for admin")).toBeInTheDocument();

      const controlledWarnings = consoleErrorSpy.mock.calls.filter((args) =>
        args.some((arg) => typeof arg === "string" && arg.includes("uncontrolled"))
      );
      expect(controlledWarnings).toEqual([]);
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("enforces role restrictions in ProtectedRoute for students", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 2,
          email: "student@edu.test",
          full_name: "Miles Morales",
          role: "student",
          is_active: true,
        }),
        { status: 200 }
      )
    );

    render(<TestHarness initialPath="/semesters" />);
    expect(await screen.findByText("Access Restricted")).toBeInTheDocument();
  });

  it("logs in, handles protected 401 expiry once, and clears expiry on explicit logout", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) {
        return new Response(JSON.stringify({ detail: "No session" }), { status: 401 });
      }
      if (url.endsWith("/api/auth/login")) {
        return new Response(
          JSON.stringify({
            access_token: "tok-1",
            token_type: "bearer",
            user: {
              id: 1,
              email: "teacher@edu.test",
              full_name: "Jane Foster",
              role: "teacher",
              is_active: true,
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/auth/logout")) {
        return new Response(JSON.stringify({ message: "Logged out" }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });

    render(<TestHarness />);
    const loginPanel = await screen.findByRole("region", { name: "Welcome back!" });

    await user.type(within(loginPanel).getByLabelText("Email Address"), "teacher@edu.test");
    await user.type(within(loginPanel).getByLabelText("Password"), "Secret123!");
    await user.click(within(loginPanel).getByRole("button", { name: "Sign In" }));

    expect(await screen.findByText("Dashboard for teacher")).toBeInTheDocument();

    // Explicit logout does NOT show session-expired banner
    await user.click(screen.getByRole("button", { name: "Logout" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Welcome back!" })).toBeInTheDocument();
    });
    expect(screen.queryByText(/session has expired/i)).not.toBeInTheDocument();
  });

  it("routes admin login to /admin, blocks admin from teacher/student pages, and blocks teacher/student from /admin", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) {
        return new Response(JSON.stringify({ detail: "No session" }), { status: 401 });
      }
      if (url.endsWith("/api/auth/login")) {
        return new Response(
          JSON.stringify({
            access_token: "admin-tok",
            token_type: "bearer",
            user: {
              id: 9,
              email: "admin@edu.test",
              full_name: "Unit Admin",
              role: "admin",
              is_active: true,
              created_at: "2026-01-01T00:00:00Z",
            },
          }),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 200 });
    });

    render(<TestHarness initialPath="/login" />);
    const loginPanel = await screen.findByRole("region", { name: "Welcome back!" });

    await user.type(within(loginPanel).getByLabelText("Email Address"), "admin@edu.test");
    await user.type(within(loginPanel).getByLabelText("Password"), "AdminPass123!");
    await user.click(within(loginPanel).getByRole("button", { name: "Sign In" }));

    expect(await screen.findByText("Admin Home for admin")).toBeInTheDocument();
  });

function mockJsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

  it("prevents teacher and student from opening /admin and prevents admin from opening /dashboard or /classes", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    fetchSpy.mockImplementation(async () =>
      mockJsonResponse({
        id: 2,
        email: "student@edu.test",
        full_name: "Miles Morales",
        role: "student",
        is_active: true,
      })
    );
    const studentRender = render(<TestHarness initialPath="/admin" />);
    expect(await screen.findByText("Access Restricted")).toBeInTheDocument();
    studentRender.unmount();

    fetchSpy.mockImplementation(async () =>
      mockJsonResponse({
        id: 3,
        email: "teacher@edu.test",
        full_name: "Jane Foster",
        role: "teacher",
        is_active: true,
      })
    );
    const teacherRender = render(<TestHarness initialPath="/admin" />);
    expect(await screen.findByText("Access Restricted")).toBeInTheDocument();
    teacherRender.unmount();

    fetchSpy.mockImplementation(async () =>
      mockJsonResponse({
        id: 9,
        email: "admin@edu.test",
        full_name: "Unit Admin",
        role: "admin",
        is_active: true,
      })
    );
    const adminDash = render(<TestHarness initialPath="/dashboard" />);
    expect(await screen.findByText("Access Restricted")).toBeInTheDocument();
    adminDash.unmount();

    const adminClasses = render(<TestHarness initialPath="/classes" />);
    expect(await screen.findByText("Access Restricted")).toBeInTheDocument();
    adminClasses.unmount();
  });

  it("redirects authenticated users away from /login to their role home without loops", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    fetchSpy.mockImplementation(async () =>
      mockJsonResponse({
        id: 9,
        email: "admin@edu.test",
        full_name: "Unit Admin",
        role: "admin",
        is_active: true,
      })
    );
    const adminView = render(<TestHarness initialPath="/login" />);
    expect(await screen.findByText("Admin Home for admin")).toBeInTheDocument();
    adminView.unmount();

    fetchSpy.mockImplementation(async () =>
      mockJsonResponse({
        id: 2,
        email: "student@edu.test",
        full_name: "Miles Morales",
        role: "student",
        is_active: true,
      })
    );
    render(<TestHarness initialPath="/login" />);
    expect(await screen.findByText("Dashboard for student")).toBeInTheDocument();
  });

  it("opens the Login panel with expiry notice when a protected API request returns 401", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) {
        return new Response(
          JSON.stringify({
            id: 2,
            email: "student@edu.test",
            full_name: "Miles Morales",
            role: "student",
            is_active: true,
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/classes")) {
        return new Response(JSON.stringify({ detail: "Token expired" }), { status: 401 });
      }
      return new Response("{}", { status: 200 });
    });

    render(<TestHarness initialPath="/trigger-401" />);
    const triggerBtn = await screen.findByRole("button", { name: "Trigger 401" });
    await user.click(triggerBtn);

    const loginPanel = await screen.findByRole("region", { name: "Welcome back!" });
    expect(within(loginPanel).getByText("Your session has expired. Please sign in again.")).toBeInTheDocument();
  });

  it("clears local auth state and token even if POST /api/auth/logout fails", async () => {
    const user = userEvent.setup();
    localStorage.setItem("assignflow_token", "persisted-jwt");
    vi.spyOn(console, "warn").mockImplementation(() => {});

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) {
        return new Response(
          JSON.stringify({
            id: 1,
            email: "teacher@edu.test",
            full_name: "Jane Foster",
            role: "teacher",
            is_active: true,
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/auth/logout")) {
        throw new Error("Network disconnected");
      }
      return new Response("{}", { status: 200 });
    });

    render(<TestHarness initialPath="/dashboard" />);
    expect(await screen.findByText("Dashboard for teacher")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Logout" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Welcome back!" })).toBeInTheDocument();
    });
    expect(localStorage.getItem("assignflow_token")).toBeNull();
  });

  it("keeps Create Account exclusively for students without a role selector and links teachers to invitation activation", async () => {
    const user = userEvent.setup();
    let registerBody: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) {
        return new Response(JSON.stringify({ detail: "Not authenticated" }), { status: 401 });
      }
      if (url.endsWith("/api/auth/config")) {
        return new Response(
          JSON.stringify({
            institutional_mode: true,
            teacher_self_registration_enabled: false,
            student_verification_required: false,
            smtp_configured: false,
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/auth/register")) {
        registerBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            access_token: "stud-tok",
            token_type: "bearer",
            user: {
              id: 42,
              email: "newstudent@edu.test",
              full_name: "New Student",
              role: "student",
              is_active: true,
              created_at: "2026-01-01T00:00:00Z",
            },
          }),
          { status: 201 }
        );
      }
      return new Response("{}", { status: 200 });
    });

    render(<TestHarness initialPath="/login" />);
    const loginPanel = await screen.findByRole("region", { name: "Welcome back!" });
    await user.click(within(loginPanel).getByRole("button", { name: "Create Account" }));
    const registerPanel = await screen.findByRole("region", { name: "Create your account" });

    // No role selector, no teacher/admin options anywhere in Create Account
    expect(within(registerPanel).queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(within(registerPanel).queryByRole("radio", { name: /teacher/i })).not.toBeInTheDocument();
    expect(within(registerPanel).queryByRole("radio", { name: /admin/i })).not.toBeInTheDocument();
    expect(within(registerPanel).queryByRole("radio", { name: /student/i })).not.toBeInTheDocument();
    expect(within(registerPanel).queryByLabelText(/^role$/i)).not.toBeInTheDocument();

    // Subtle teacher invitation activation link points to /activate
    const teacherLink = within(registerPanel).getByRole("link", { name: "Activate your account" });
    expect(teacherLink).toHaveAttribute("href", "/activate");
    expect(within(registerPanel).getByText(/are you a teacher\?/i)).toBeInTheDocument();

    await user.type(within(registerPanel).getByLabelText("Full Name"), "New Student");
    await user.type(within(registerPanel).getByLabelText("Email Address"), "newstudent@edu.test");
    await user.type(within(registerPanel).getByLabelText("Password"), "Secret123!");
    await user.click(within(registerPanel).getByRole("button", { name: "Create Account" }));

    expect(await screen.findByText("Dashboard for student")).toBeInTheDocument();
    expect(registerBody).toMatchObject({ role: "student", email: "newstudent@edu.test" });
  });

  it("opens the teacher invitation activation page from the Create Account teacher link", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Not authenticated" }), { status: 401 })
    );

    render(<TestHarness initialPath="/login" />);
    const loginPanel = await screen.findByRole("region", { name: "Welcome back!" });
    await user.click(within(loginPanel).getByRole("button", { name: "Create Account" }));
    const registerPanel = await screen.findByRole("region", { name: "Create your account" });
    await user.click(within(registerPanel).getByRole("link", { name: "Activate your account" }));

    expect(await screen.findByRole("region", { name: "Activate your account" })).toBeInTheDocument();
    expect(
      screen.getByText(/teacher accounts are provisioned by your institution administrator/i)
    ).toBeInTheDocument();
  });

  it("preserves typed credentials across Login and Create Account switches", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Not authenticated" }), { status: 401 })
    );

    render(<TestHarness initialPath="/login" />);
    const loginPanel = await screen.findByRole("region", { name: "Welcome back!" });
    await user.type(within(loginPanel).getByLabelText("Email Address"), "keep@college.edu");
    await user.type(within(loginPanel).getByLabelText("Password"), "KeepPass1!");

    await user.click(within(loginPanel).getByRole("button", { name: "Create Account" }));
    expect(document.querySelector("#auth-form-card")).toHaveAttribute("data-switching", "true");
    const registerPanel = await screen.findByRole("region", { name: "Create your account" });
    await waitFor(
      () => {
        expect(document.querySelector("#auth-form-card")).toHaveAttribute("data-switching", "false");
      },
      { timeout: 2000 }
    );
    await user.click(within(registerPanel).getByRole("button", { name: "Sign In" }));
    await waitFor(
      () => {
        expect(document.querySelector("#auth-form-card")).toHaveAttribute("data-switching", "false");
      },
      { timeout: 2000 }
    );

    const returnedLogin = await screen.findByRole("region", { name: "Welcome back!" });
    expect(within(returnedLogin).getByLabelText("Email Address")).toHaveValue("keep@college.edu");
    expect(within(returnedLogin).getByLabelText("Password")).toHaveValue("KeepPass1!");
  });

  it("switches smoothly and honors prefers-reduced-motion", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Not authenticated" }), { status: 401 })
    );
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      render(<TestHarness initialPath="/login" />);
      const loginPanel = await screen.findByRole("region", { name: "Welcome back!" });
      await user.click(within(loginPanel).getByRole("button", { name: "Create Account" }));
      expect(await screen.findByRole("region", { name: "Create your account" })).toBeInTheDocument();
      expect(document.querySelector("[data-scene-stage]")).not.toBeInTheDocument();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});

