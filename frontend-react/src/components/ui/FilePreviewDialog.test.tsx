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
    expect(screen.queryByRole("link", { name: /open in new tab/i })).not.toBeInTheDocument();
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

  it("renders Open in New Tab and optional Download actions and handles missing previewUrl", async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(apiClient, "fetchAuthenticatedPreview").mockResolvedValueOnce({
      objectUrl: "blob:pdf-with-dl",
      contentType: "application/pdf",
    });
    const downloadSpy = vi
      .spyOn(apiClient, "downloadAuthenticatedFile")
      .mockResolvedValue("lab1.pdf");

    const { rerender } = render(
      <FilePreviewDialog
        open
        title="lab1.pdf"
        previewUrl="/api/preview/10"
        downloadUrl="/api/download/10"
        fileName="lab1.pdf"
        onClose={() => {}}
      />
    );

    const openLink = await screen.findByRole("link", { name: /open in new tab/i });
    expect(openLink).toHaveAttribute("href", "blob:pdf-with-dl");
    expect(openLink).toHaveAttribute("target", "_blank");
    expect(openLink).toHaveAttribute("rel", "noopener noreferrer");

    await user.click(screen.getByRole("button", { name: /^download$/i }));
    expect(downloadSpy).toHaveBeenCalledWith("/api/download/10", "lab1.pdf");

    rerender(
      <FilePreviewDialog
        open
        title="archive.zip"
        previewUrl={null}
        downloadUrl="/api/download/11"
        fileName="archive.zip"
        onClose={() => {}}
      />
    );

    expect(screen.getByText(/preview unavailable/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /download file/i }));
    expect(downloadSpy).toHaveBeenCalledWith("/api/download/11", "archive.zip");
  });

  it("sandboxes SVG and XHTML active previews and disables Open in New Tab while allowing raster images", async () => {
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(apiClient, "fetchAuthenticatedPreview")
      .mockResolvedValueOnce({
        objectUrl: "blob:untrusted-svg",
        contentType: "image/svg+xml",
      })
      .mockResolvedValueOnce({
        objectUrl: "blob:untrusted-xhtml",
        contentType: "application/xhtml+xml; charset=utf-8",
      })
      .mockResolvedValueOnce({
        objectUrl: "blob:safe-png",
        contentType: "image/png",
      });

    const { rerender } = render(
      <FilePreviewDialog
        open
        title="diagram.svg"
        previewUrl="/api/preview/svg"
        downloadUrl="/api/download/svg"
        onClose={() => {}}
      />
    );

    const svgFrame = await screen.findByTitle("diagram.svg");
    expect(svgFrame).toHaveAttribute("sandbox", "");
    expect(screen.queryByRole("link", { name: /open in new tab/i })).not.toBeInTheDocument();

    rerender(
      <FilePreviewDialog
        open
        title="doc.xhtml"
        previewUrl="/api/preview/xhtml"
        downloadUrl="/api/download/xhtml"
        onClose={() => {}}
      />
    );

    const xhtmlFrame = await screen.findByTitle("doc.xhtml");
    expect(xhtmlFrame).toHaveAttribute("sandbox", "");
    expect(screen.queryByRole("link", { name: /open in new tab/i })).not.toBeInTheDocument();

    rerender(
      <FilePreviewDialog
        open
        title="photo.png"
        previewUrl="/api/preview/png"
        downloadUrl="/api/download/png"
        onClose={() => {}}
      />
    );

    const img = await screen.findByRole("img", { name: "photo.png" });
    expect(img).toHaveAttribute("src", "blob:safe-png");
    expect(screen.getByRole("link", { name: /open in new tab/i })).toHaveAttribute(
      "href",
      "blob:safe-png"
    );
  });
});

