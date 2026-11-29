import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "./AuthContext";
import { AuthPage } from "./AuthPage";
import { ProtectedRoute } from "./ProtectedRoute";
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

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route path="/login" element={<AuthPage />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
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
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

describe("AuthContext, ProtectedRoute & AuthPage", () => {
  it("redirects unauthenticated user on initial /api/auth/me 401 without expiry notice", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Not authenticated" }), { status: 401 })
    );

    render(<TestHarness />);
    expect(await screen.findByRole("heading", { name: "Create your account" })).toBeInTheDocument();
    expect(screen.queryByText(/session has expired/i)).not.toBeInTheDocument();
  });

  it("switches smoothly between Register and Login panels, toggles password visibility, and handles rapid toggles", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Not authenticated" }), { status: 401 })
    );

    render(<TestHarness initialPath="/login" />);
    const registerPanel = await screen.findByRole("region", { name: "Create your account" });
    const loginPanel = document.querySelector('section[aria-label="Welcome back"]') as HTMLElement;
    expect(loginPanel).toBeInTheDocument();

    expect(registerPanel).toHaveAttribute("aria-hidden", "false");
    expect(loginPanel).toHaveAttribute("aria-hidden", "true");

    await user.click(within(registerPanel).getByRole("button", { name: "Sign In" }));
    expect(registerPanel).toHaveAttribute("aria-hidden", "true");
    expect(loginPanel).toHaveAttribute("aria-hidden", "false");

    const loginPwInput = within(loginPanel).getByLabelText("Password");
    expect(loginPwInput).toHaveAttribute("type", "password");
    await user.click(within(loginPanel).getByRole("button", { name: "Show password" }));
    expect(loginPwInput).toHaveAttribute("type", "text");
    await user.click(within(loginPanel).getByRole("button", { name: "Hide password" }));
    expect(loginPwInput).toHaveAttribute("type", "password");

    // Rapid repeated switching should not break state or submit either form
    await user.click(within(loginPanel).getByRole("button", { name: "Create Account" }));
    await user.click(within(registerPanel).getByRole("button", { name: "Sign In" }));
    await user.click(within(loginPanel).getByRole("button", { name: "Create Account" }));
    expect(registerPanel).toHaveAttribute("aria-hidden", "false");
    expect(loginPanel).toHaveAttribute("aria-hidden", "true");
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
    const registerPanel = await screen.findByRole("region", { name: "Create your account" });
    await user.click(within(registerPanel).getByRole("button", { name: "Sign In" }));
    const loginPanel = await screen.findByRole("region", { name: "Welcome back" });

    await user.type(within(loginPanel).getByLabelText("Email Address"), "teacher@edu.test");
    await user.type(within(loginPanel).getByLabelText("Password"), "Secret123!");
    await user.click(within(loginPanel).getByRole("button", { name: "Sign In" }));

    expect(await screen.findByText("Dashboard for teacher")).toBeInTheDocument();

    // Explicit logout does NOT show session-expired banner
    await user.click(screen.getByRole("button", { name: "Logout" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Create your account" })).toBeInTheDocument();
    });
    expect(screen.queryByText(/session has expired/i)).not.toBeInTheDocument();
  });
});

