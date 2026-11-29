import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "@/features/auth/useAuth";
import { NotificationBell } from "@/features/notifications/components/NotificationBell";
import { SettingsPage } from "@/features/settings/pages/SettingsPage";
import { SemestersPage } from "./pages/SemestersPage";

function wrapWithProviders(ui: React.ReactNode, role: "teacher" | "student" = "teacher") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const authValue: AuthContextValue = {
    status: "authenticated",
    user: {
      id: 1,
      email: `${role}@edu.test`,
      full_name: "Dr. Foster",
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
        <MemoryRouter>{ui}</MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

describe("Semesters, Notifications & Settings behaviors", () => {
  it("requires confirmation before Archiving or permanently Finalizing a semester", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/semesters")) {
        return new Response(
          JSON.stringify([
            {
              id: 1,
              name: "Fall 2026",
              code: "FALL26",
              start_date: "2026-08-01",
              end_date: "2026-12-20",
              status: "active",
              is_current: true,
              teacher_id: 1,
              class_count: 2,
              created_at: "2026-07-01T00:00:00Z",
            },
          ]),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/semesters/1/finalize") && init?.method === "POST") {
        return new Response(JSON.stringify({ status: "finalized" }), { status: 200 });
      }
      return new Response("[]", { status: 200 });
    });

    wrapWithProviders(<SemestersPage />, "teacher");
    expect(await screen.findByText("Fall 2026")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /finalize/i }));
    expect(await screen.findByText(/permanent/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /confirm finalize/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/semesters/1/finalize",
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("marks notifications read and saves notification preferences in SettingsPage", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/notifications")) {
        return new Response(
          JSON.stringify([
            {
              id: 42,
              title: "New submission",
              message: "Lab 1 uploaded",
              type: "submission_received",
              is_read: false,
              created_at: "2026-11-29T10:00:00Z",
            },
          ]),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/notifications/read-all") && init?.method === "PUT") {
        return new Response(JSON.stringify({ message: "Marked read" }), { status: 200 });
      }
      if (url.endsWith("/api/notifications/preferences") && !init?.method) {
        return new Response(
          JSON.stringify({
            in_app_enabled: true,
            email_enabled: false,
            email_on_grade_released: true,
            email_on_deadline: true,
            email_on_reevaluation: false,
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/notifications/preferences") && init?.method === "PUT") {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });

    wrapWithProviders(
      <>
        <NotificationBell />
        <SettingsPage />
      </>,
      "teacher"
    );

    const bellBtn = await screen.findByRole("button", { name: /notifications/i });
    await user.click(bellBtn);
    expect(await screen.findByText("New submission")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /mark all read/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/notifications/read-all",
        expect.objectContaining({ method: "PUT" })
      );
    });

    await user.click(screen.getByRole("button", { name: /save preferences/i }));
    expect(await screen.findByText("Notification preferences saved.")).toBeInTheDocument();
  });
});

