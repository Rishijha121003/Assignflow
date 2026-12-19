import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "@/features/auth/useAuth";
import {
  canRoleAccessNotificationRoute,
  resolveNotificationRoute,
} from "@/features/notifications/types/notification";
import type { UserRole } from "@/types/auth";

vi.mock("@/components/layout/AppLayout", async () => {
  const { Outlet } = await import("react-router-dom");
  return {
    AppLayout: () => (
      <div data-testid="app-layout">
        <Outlet />
      </div>
    ),
  };
});

function MockRouteMarker({ label }: { label: string }) {
  const location = useLocation();
  return (
    <div data-testid="route-marker">
      {label}:{location.pathname}
      {location.search}
    </div>
  );
}

vi.mock("@/features/assignments/pages/AssignmentsPage", () => ({
  AssignmentsPage: () => <MockRouteMarker label="assignments" />,
}));
vi.mock("@/features/dashboard/DashboardPage", () => ({
  DashboardPage: () => <MockRouteMarker label="dashboard" />,
}));
vi.mock("@/features/institution/pages/AdminOverviewPage", () => ({
  AdminOverviewPage: () => <MockRouteMarker label="admin" />,
}));
vi.mock("@/features/institution/pages/AdminClassesPage", () => ({
  AdminClassesPage: () => <MockRouteMarker label="admin-classes" />,
}));
vi.mock("@/features/semesters/pages/SemestersPage", () => ({
  SemestersPage: () => <MockRouteMarker label="semesters" />,
}));

import { AppRoutes } from "@/app/router/AppRouter";

function renderAppRoute(initialEntry: string, role: UserRole) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const authValue: AuthContextValue = {
    status: "authenticated",
    user: {
      id: 7,
      email: `${role}@edu.test`,
      full_name: "Test User",
      role,
      is_active: true,
      created_at: "2026-01-01T00:00:00Z",
    },
    sessionExpired: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshSession: vi.fn(),
  };

  return render(
    <QueryClientProvider client={qc}>
      <AuthContext.Provider value={authValue}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

describe("Notification link resolution and AppRouter hash compatibility", () => {
  it("resolves backend hash/path notification links with query parameters and rejects unsafe URLs", () => {
    expect(resolveNotificationRoute("/#assignments")).toBe("/assignments");
    expect(resolveNotificationRoute("/#assignments?resubmit=42")).toBe(
      "/assignments?resubmit=42"
    );
    expect(resolveNotificationRoute("#submissions?assignment_id=9")).toBe(
      "/submissions?assignment_id=9"
    );
    expect(resolveNotificationRoute("/#semesters")).toBe("/semesters");
    expect(resolveNotificationRoute("/settings")).toBe("/settings");
    expect(resolveNotificationRoute("/admin/classes?unit_id=3")).toBe("/admin/classes?unit_id=3");

    // Rejects unknown routes, prefix lookalikes, and external/unsafe schemes
    expect(resolveNotificationRoute("/assignments-extra")).toBeNull();
    expect(resolveNotificationRoute("/#unknown")).toBeNull();
    expect(resolveNotificationRoute("https://evil.example/assignments")).toBeNull();
    expect(resolveNotificationRoute("//evil.example/assignments")).toBeNull();
    expect(resolveNotificationRoute("javascript:alert(1)")).toBeNull();
    expect(resolveNotificationRoute(null)).toBeNull();
  });

  it("enforces role boundaries for resolved notification routes", () => {
    expect(canRoleAccessNotificationRoute("teacher", "/assignments?resubmit=42")).toBe(true);
    expect(canRoleAccessNotificationRoute("student", "/assignments?resubmit=42")).toBe(true);
    expect(canRoleAccessNotificationRoute("teacher", "/semesters")).toBe(true);
    expect(canRoleAccessNotificationRoute("student", "/semesters")).toBe(false);
    expect(canRoleAccessNotificationRoute("admin", "/assignments")).toBe(false);
    expect(canRoleAccessNotificationRoute("admin", "/admin/classes")).toBe(true);
  });

  it("redirects direct /#assignments and /#assignments?resubmit=42 hits to /assignments for student and teacher", async () => {
    const studentView = renderAppRoute("/#assignments?resubmit=42", "student");
    expect(await screen.findByTestId("route-marker")).toHaveTextContent(
      "assignments:/assignments?resubmit=42"
    );
    studentView.unmount();

    renderAppRoute("/#assignments", "teacher");
    expect(await screen.findByTestId("route-marker")).toHaveTextContent(
      "assignments:/assignments"
    );
  });

  it("preserves role boundaries on root hash redirects for admin and student", async () => {
    const adminBlockedView = renderAppRoute("/#assignments", "admin");
    expect(await screen.findByTestId("route-marker")).toHaveTextContent("admin:/admin");
    adminBlockedView.unmount();

    const adminAllowedView = renderAppRoute("/#admin/classes", "admin");
    expect(await screen.findByTestId("route-marker")).toHaveTextContent(
      "admin-classes:/admin/classes"
    );
    adminAllowedView.unmount();

    renderAppRoute("/#semesters", "student");
    expect(await screen.findByTestId("route-marker")).toHaveTextContent("dashboard:/dashboard");
  });
});
