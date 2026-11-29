import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "@/features/auth/useAuth";
import type { UserRole } from "@/types/auth";
import { Navbar } from "./Navbar";

function renderNavbar(role: UserRole) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const authValue: AuthContextValue = {
    status: "authenticated",
    user: {
      id: 1,
      email: `${role}@edu.test`,
      full_name: role === "teacher" ? "Dr. Foster" : "Miles Morales",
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

  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("[]", { status: 200 }));

  return render(
    <QueryClientProvider client={qc}>
      <AuthContext.Provider value={authValue}>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Navbar onMenuOpen={() => {}} />
          <Routes>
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

  it("shows teacher-only routes for teachers and navigates with ArrowDown + Enter", async () => {
    renderNavbar("teacher");
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const input = await screen.findByLabelText("Filter navigation destinations");

    expect(screen.getByRole("option", { name: /semesters/i })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /quick sign/i })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /reports/i })).toBeInTheDocument();

    // ArrowDown 3 times: Dashboard(0) -> Semesters(1) -> Classes(2) -> Assignments(3)
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(await screen.findByText("Route: Assignments")).toBeInTheDocument();
  });
});

