import { useEffect, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { fetchAuthenticatedPreview } from "@/lib/api/client";

interface FilePreviewDialogProps {
  open: boolean;
  title: string;
  previewUrl: string | null;
  onClose: () => void;
}

export function FilePreviewDialog({
  open,
  title,
  previewUrl,
  onClose,
}: FilePreviewDialogProps) {
  const [preview, setPreview] = useState<{
    objectUrl: string;
    contentType: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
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

  const isHtmlPreview = preview?.contentType.toLowerCase().includes("text/html") ?? false;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Preview — ${title}`}
      className="flex flex-col w-full max-w-5xl h-[88vh] max-h-[90vh] p-4 sm:p-6 overflow-hidden"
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
      ) : preview ? (
        isHtmlPreview ? (
          <iframe
            src={preview.objectUrl}
            title={title}
            sandbox=""
            className="w-full flex-1 min-h-0 h-full rounded-xl border border-slate-200 bg-white"
          />
        ) : (
          <iframe
            src={preview.objectUrl}
            title={title}
            className="w-full flex-1 min-h-0 h-full rounded-xl border border-slate-200 bg-white"
          />
        )
      ) : null}
    </Dialog>
  );
}

