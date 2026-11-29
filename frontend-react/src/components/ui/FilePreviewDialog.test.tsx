import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import * as apiClient from "@/lib/api/client";
import { FilePreviewDialog } from "./FilePreviewDialog";

describe("FilePreviewDialog", () => {
  it("applies sandbox='' for DOCX HTML previews and omits sandbox for PDF previews", async () => {
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const fetchPreviewSpy = vi
      .spyOn(apiClient, "fetchAuthenticatedPreview")
      .mockResolvedValueOnce({
        objectUrl: "blob:docx-html",
        contentType: "text/html; charset=utf-8",
      })
      .mockResolvedValueOnce({
        objectUrl: "blob:pdf-doc",
        contentType: "application/pdf",
      });

    const { rerender, unmount } = render(
      <FilePreviewDialog open title="essay.docx" previewUrl="/api/preview/1" onClose={() => {}} />
    );

    const htmlFrame = await screen.findByTitle("essay.docx");
    expect(htmlFrame).toHaveAttribute("src", "blob:docx-html");
    expect(htmlFrame).toHaveAttribute("sandbox", "");
    expect(htmlFrame.className).toContain("w-full");
    expect(htmlFrame.className).toContain("flex-1");
    expect(htmlFrame.className).toContain("min-h-0");

    rerender(
      <FilePreviewDialog open title="sheet.pdf" previewUrl="/api/preview/2" onClose={() => {}} />
    );

    await waitFor(() => {
      expect(screen.getByTitle("sheet.pdf")).toHaveAttribute("src", "blob:pdf-doc");
    });
    expect(screen.getByTitle("sheet.pdf")).not.toHaveAttribute("sandbox");
    expect(revokeSpy).toHaveBeenCalledWith("blob:docx-html");

    unmount();
    expect(revokeSpy).toHaveBeenCalledWith("blob:pdf-doc");
    expect(fetchPreviewSpy).toHaveBeenCalledTimes(2);
  });

  it("handles error and retry states and revokes object URL if cancelled mid-fetch", async () => {
    const user = userEvent.setup();
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    let resolveLate!: (v: { objectUrl: string; contentType: string }) => void;

    vi.spyOn(apiClient, "fetchAuthenticatedPreview")
      .mockRejectedValueOnce(new Error("Preview failed"))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveLate = resolve;
          })
      );

    const { unmount } = render(
      <FilePreviewDialog open title="report.pdf" previewUrl="/api/preview/3" onClose={() => {}} />
    );

    expect(await screen.findByText("Preview failed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(screen.getByText(/loading authenticated preview/i)).toBeInTheDocument();

    unmount();
    resolveLate({ objectUrl: "blob:late-url", contentType: "application/pdf" });
    await waitFor(() => {
      expect(revokeSpy).toHaveBeenCalledWith("blob:late-url");
    });
  });
});

