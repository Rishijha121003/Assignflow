import { Download, ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { downloadAuthenticatedFile, fetchAuthenticatedPreview } from "@/lib/api/client";

interface FilePreviewDialogProps {
  open: boolean;
  title: string;
  previewUrl: string | null;
  downloadUrl?: string | null;
  fileName?: string;
  onClose: () => void;
}

function normalizeMimeType(contentType: string): string {
  return contentType.split(";")[0]?.trim().toLowerCase() ?? "";
}

function isSafeRasterImageMime(mime: string): boolean {
  return mime.startsWith("image/") && mime !== "image/svg+xml";
}

export function FilePreviewDialog({
  open,
  title,
  previewUrl,
  downloadUrl,
  fileName,
  onClose,
}: FilePreviewDialogProps) {
  const [preview, setPreview] = useState<{
    objectUrl: string;
    contentType: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setDownloadError(null);
    if (!open || !previewUrl) {
      setPreview(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    setLoading(true);
    setError(null);
    setPreview(null);

    fetchAuthenticatedPreview(previewUrl)
      .then((res) => {
        if (cancelled) {
          URL.revokeObjectURL(res.objectUrl);
          return;
        }
        createdUrl = res.objectUrl;
        setPreview({
          objectUrl: res.objectUrl,
          contentType: res.contentType,
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to load preview.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [open, previewUrl, reloadKey]);

  const normalizedMime = preview ? normalizeMimeType(preview.contentType) : "";
  const isPdfPreview = normalizedMime === "application/pdf";
  const isRasterImagePreview = isSafeRasterImageMime(normalizedMime);
  const allowNewTab = isPdfPreview || isRasterImagePreview;

  const handleDownload = async () => {
    if (!downloadUrl) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      await downloadAuthenticatedFile(downloadUrl, fileName || title);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Unable to download file.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Preview — ${title}`}
      className="flex flex-col w-full max-w-5xl h-[88vh] supports-[height:100dvh]:h-[88dvh] max-h-[90vh] supports-[height:100dvh]:max-h-[90dvh] p-4 sm:p-6 overflow-hidden"
      bodyClassName="flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      {loading ? (
        <div className="flex-1 flex items-center justify-center py-12 overflow-y-auto">
          <LoadingState message="Loading authenticated preview..." />
        </div>
      ) : error ? (
        <div className="flex-1 flex items-center justify-center py-8 overflow-y-auto">
          <ErrorState
            message={error}
            onRetry={() => setReloadKey((k) => k + 1)}
          />
        </div>
      ) : !previewUrl ? (
        <div className="flex-1 flex items-center justify-center py-8 overflow-y-auto">
          <EmptyState
            title="Preview unavailable"
            description="No preview URL is available for this file."
            action={
              downloadUrl ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={downloading}
                  onClick={() => void handleDownload()}
                >
                  <Download className="h-4 w-4" />
                  {downloading ? "Downloading..." : "Download File"}
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : preview ? (
        <div className="flex-1 min-h-0 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/90 px-3 py-2">
            <span className="text-xs text-slate-600">
              {allowNewTab
                ? "Having trouble viewing inline? Open in a new tab or download."
                : "Sandboxed preview (active scripts disabled)."}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {allowNewTab ? (
                <a
                  href={preview.objectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 sm:min-h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3478F6]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open in New Tab
                </a>
              ) : null}
              {downloadUrl ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={downloading}
                  onClick={() => void handleDownload()}
                >
                  <Download className="h-3.5 w-3.5" />
                  {downloading ? "Downloading..." : "Download"}
                </Button>
              ) : null}
            </div>
          </div>

          {downloadError ? (
            <p role="alert" className="text-xs font-medium text-red-600">
              {downloadError}
            </p>
          ) : null}

          {isPdfPreview ? (
            <iframe
              src={preview.objectUrl}
              title={title}
              className="w-full flex-1 min-h-0 h-full rounded-xl border border-slate-200 bg-white"
            />
          ) : isRasterImagePreview ? (
            <div className="flex-1 min-h-0 flex items-center justify-center overflow-auto rounded-xl border border-slate-200 bg-white p-2">
              <img
                src={preview.objectUrl}
                alt={title}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : (
            <iframe
              src={preview.objectUrl}
              title={title}
              sandbox=""
              className="w-full flex-1 min-h-0 h-full rounded-xl border border-slate-200 bg-white"
            />
          )}
        </div>
      ) : null}
    </Dialog>
  );
}

