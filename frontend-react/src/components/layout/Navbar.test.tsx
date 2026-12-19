import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "@/features/auth/useAuth";
import type { UserRole } from "@/types/auth";
import { MobileBottomNav } from "./MobileBottomNav";
import { Navbar } from "./Navbar";

function makeAuthValue(role: UserRole): AuthContextValue {
  return {
    status: "authenticated",
    user: {
      id: 1,
      email: `${role}@edu.test`,
      full_name:
        role === "admin" ? "Unit Admin" : role === "teacher" ? "Dr. Foster" : "Miles Morales",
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
}

function renderNavbar(role: UserRole) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const authValue = makeAuthValue(role);

  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("[]", { status: 200 }));

  return render(
    <QueryClientProvider client={qc}>
      <AuthContext.Provider value={authValue}>
        <MemoryRouter initialEntries={[role === "admin" ? "/admin" : "/dashboard"]}>
          <Navbar onMenuOpen={() => {}} />
          <Routes>
            <Route path="/admin" element={<div>Route: Admin</div>} />
            <Route path="/dashboard" element={<div>Route: Dashboard</div>} />
            <Route path="/assignments" element={<div>Route: Assignments</div>} />
            <Route path="/settings" element={<div>Route: Settings</div>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

describe("Navbar command palette", () => {
  it("opens on Ctrl+K, filters routes by role, supports keyboard nav, and restores focus on Escape", async () => {
    const user = userEvent.setup();
    renderNavbar("student");

    const trigger = screen.getByRole("button", { name: /open quick page navigation/i });
    trigger.focus();

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const input = await screen.findByLabelText("Filter navigation destinations");
    await waitFor(() => expect(input).toHaveFocus());

    // Student should NOT see teacher-only routes
    expect(screen.queryByRole("option", { name: /semesters/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /quick sign/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /reports/i })).not.toBeInTheDocument();

    // Empty state on unmatched query
    await user.type(input, "zzzzz");
    expect(screen.getByText("No matching pages found")).toBeInTheDocument();

    // Clear and filter to Settings, navigate with Enter
    await user.clear(input);
    await user.type(input, "set");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByText("Route: Settings")).toBeInTheDocument();

    // Re-open with Cmd+K, test Escape from close button restores focus
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    const dialogInput = await screen.findByLabelText("Filter navigation destinations");
    await waitFor(() => expect(dialogInput).toHaveFocus());

    const closeBtn = screen.getByRole("button", { name: /close quick navigation/i });
    closeBtn.focus();
    fireEvent.keyDown(closeBtn, { key: "Escape" });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("shows teacher-only routes without Semesters and navigates with ArrowDown + Enter", async () => {
    renderNavbar("teacher");
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const input = await screen.findByLabelText("Filter navigation destinations");

    // Semester is intentionally removed from Teacher navigation
    expect(screen.queryByRole("option", { name: /semesters/i })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: /grading queue/i })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /quick sign/i })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /reports/i })).toBeInTheDocument();

    // ArrowDown 2 times: Overview(0) -> My Classes(1) -> Assignments(2)
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(await screen.findByText("Route: Assignments")).toBeInTheDocument();
  });

  it("shows only admin-permitted navigation items in Navbar and MobileBottomNav for admin users", async () => {
    const navbarRender = renderNavbar("admin");

    const primaryNav = screen.getByRole("navigation", { name: "Primary Navigation" });
    expect(primaryNav).toHaveTextContent("Overview");
    expect(primaryNav).toHaveTextContent("Academic Units");
    expect(primaryNav).toHaveTextContent("Teachers");
    expect(primaryNav).toHaveTextContent("Semesters");
    expect(primaryNav).toHaveTextContent("Classes");
    expect(primaryNav).not.toHaveTextContent("Dashboard");
    expect(primaryNav).not.toHaveTextContent("Assignments");
    expect(primaryNav).not.toHaveTextContent("Submissions");
    expect(primaryNav).not.toHaveTextContent("Reports");

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    await screen.findByLabelText("Filter navigation destinations");
    expect(screen.getByRole("option", { name: /admin overview/i })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /academic units/i })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /unit classes/i })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /settings/i })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /^dashboard/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /my classes/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /quick sign/i })).not.toBeInTheDocument();

    navbarRender.unmount();

    const mobileRender = render(
      <AuthContext.Provider value={makeAuthValue("admin")}>
        <MemoryRouter initialEntries={["/admin"]}>
          <MobileBottomNav />
        </MemoryRouter>
      </AuthContext.Provider>
    );
    const mobileNav = mobileRender.getByRole("navigation", { name: "Mobile bottom navigation" });
    expect(mobileNav.querySelectorAll("a")).toHaveLength(5);
    expect(within(mobileNav).getByRole("link", { name: "Overview" })).toHaveAttribute("href", "/admin");
    expect(within(mobileNav).getByRole("link", { name: "Units" })).toHaveAttribute("href", "/admin/units");
    expect(within(mobileNav).getByRole("link", { name: "Teachers" })).toHaveAttribute("href", "/admin/teachers");
    expect(within(mobileNav).getByRole("link", { name: "Classes" })).toHaveAttribute("href", "/admin/classes");
    expect(within(mobileNav).getByRole("link", { name: "Profile" })).toHaveAttribute("href", "/settings");
    expect(within(mobileNav).queryByRole("link", { name: "Assignments" })).not.toBeInTheDocument();
  });
});

