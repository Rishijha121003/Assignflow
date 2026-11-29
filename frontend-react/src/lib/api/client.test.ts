import { describe, expect, it, vi } from "vitest";
import {
  ApiError,
  apiFetch,
  downloadAuthenticatedFile,
  fetchAuthenticatedPreview,
  registerUnauthorizedHandler,
  resolveApiUrl,
  setStoredToken,
} from "./client";

describe("API client", () => {
  it("resolves relative and absolute API URLs", () => {
    expect(resolveApiUrl("/api/classes")).toBe("/api/classes");
    expect(resolveApiUrl("api/classes")).toBe("/api/classes");
    expect(resolveApiUrl("https://api.example.com/v1/test")).toBe("https://api.example.com/v1/test");
  });

  it("parses JSON responses and sends stored Bearer token", async () => {
    setStoredToken("jwt-123");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const data = await apiFetch<{ ok: boolean }>("/api/classes");
    expect(data).toEqual({ ok: true });
    const [, init] = fetchSpy.mock.calls[0];
    expect((init?.headers as Headers).get("Authorization")).toBe("Bearer jwt-123");
    expect(init?.credentials).toBe("include");
  });

  it("throws structured ApiError for FastAPI detail payloads", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Class not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      })
    );

    await expect(apiFetch("/api/classes/999")).rejects.toMatchObject({
      name: "ApiError",
      status: 404,
      message: "Class not found",
    });
  });

  it("invokes unauthorized handler on protected 401 and isolates handler errors", async () => {
    const onUnauth = vi.fn(() => {
      throw new Error("handler boom");
    });
    const unregister = registerUnauthorizedHandler(onUnauth);

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Expired" }), { status: 401 })
    );

    await expect(apiFetch("/api/semesters")).rejects.toBeInstanceOf(ApiError);
    expect(onUnauth).toHaveBeenCalledTimes(1);
    unregister();
  });

  it("does not invoke unauthorized handler on 403 or excluded auth endpoints", async () => {
    const onUnauth = vi.fn();
    const unregister = registerUnauthorizedHandler(onUnauth);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/semesters")) {
        return new Response(JSON.stringify({ detail: "Forbidden" }), { status: 403 });
      }
      return new Response(JSON.stringify({ detail: "Unauthorized" }), { status: 401 });
    });

    await expect(apiFetch("/api/semesters")).rejects.toMatchObject({ status: 403 });
    await expect(apiFetch("/api/auth/login")).rejects.toMatchObject({ status: 401 });
    await expect(apiFetch("/api/auth/register")).rejects.toMatchObject({ status: 401 });
    await expect(apiFetch("/api/auth/logout")).rejects.toMatchObject({ status: 401 });
    await expect(apiFetch("/api/auth/me")).rejects.toMatchObject({ status: 401 });

    expect(onUnauth).not.toHaveBeenCalled();
    unregister();
  });

  it("invokes unauthorized handler on 401 in downloadAuthenticatedFile and fetchAuthenticatedPreview", async () => {
    const onUnauth = vi.fn();
    const unregister = registerUnauthorizedHandler(onUnauth);

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Unauthorized" }), { status: 401 })
    );

    await expect(downloadAuthenticatedFile("/api/assignments/1/download", "a.pdf")).rejects.toMatchObject({
      status: 401,
    });
    await expect(fetchAuthenticatedPreview("/api/assignments/1/submissions/2/preview")).rejects.toMatchObject({
      status: 401,
    });

    expect(onUnauth).toHaveBeenCalledTimes(2);
    unregister();
  });

  it("creates and revokes object URLs on authenticated download and preview", async () => {
    const createSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-url");
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(new Blob(["pdf"], { type: "application/pdf" }), {
          status: 200,
          headers: {
            "content-disposition": 'attachment; filename="syllabus.pdf"',
          },
        })
      )
      .mockResolvedValueOnce(
        new Response(new Blob(["<html>ok</html>"], { type: "text/html" }), {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        })
      );

    const filename = await downloadAuthenticatedFile("/api/resources/1/download", "fallback.pdf");
    expect(filename).toBe("syllabus.pdf");
    expect(clickSpy).toHaveBeenCalledTimes(1);

    const preview = await fetchAuthenticatedPreview("/api/assignments/1/submissions/2/preview");
    expect(preview.objectUrl).toBe("blob:mock-url");
    expect(preview.contentType).toContain("text/html");
    expect(createSpy).toHaveBeenCalledTimes(2);
    revokeSpy.mockRestore();
  });
});

