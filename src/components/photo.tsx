"use client";

import { useEffect, useRef, useState } from "react";
import { getPhoto, isSampleId, remotePhotoUrl, samplePhotoUrl, sampleSignatureUrl, savePhotoFromFile } from "@/lib/photos";
import { cx, Icon } from "./ui";

export function usePhotoUrl(id?: string): string | undefined {
  const [url, setUrl] = useState<string | undefined>(() => (id && isSampleId(id) ? sampleUrl(id) : undefined));

  useEffect(() => {
    if (!id) {
      setUrl(undefined);
      return;
    }
    if (isSampleId(id)) {
      setUrl(sampleUrl(id));
      return;
    }
    let objectUrl: string | undefined;
    let cancelled = false;
    if (id.startsWith("sb:")) {
      remotePhotoUrl(id).then((u) => !cancelled && setUrl(u));
      return () => {
        cancelled = true;
      };
    }
    getPhoto(id)
      .then((blob) => {
        if (cancelled || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => setUrl(undefined));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);

  return url;
}

function sampleUrl(id: string) {
  return id.startsWith("sample-sig:") ? sampleSignatureUrl(id) : samplePhotoUrl(id);
}

export function Photo({ id, alt, className, onOpen }: { id?: string; alt: string; className?: string; onOpen?: (id: string) => void }) {
  const url = usePhotoUrl(id);
  if (!id) {
    return (
      <div className={cx("flex items-center justify-center rounded-xl bg-sand text-xs text-muted", className)}>
        No photo
      </div>
    );
  }
  const img = url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={alt} className="h-full w-full object-cover" />
  ) : (
    <div className="h-full w-full animate-pulse bg-sand" />
  );
  if (!onOpen) return <div className={cx("overflow-hidden rounded-xl bg-sand", className)}>{img}</div>;
  return (
    <button type="button" onClick={() => onOpen(id)} className={cx("overflow-hidden rounded-xl bg-sand ring-brand/40 focus:outline-none focus:ring-2", className)} aria-label={`Open ${alt}`}>
      {img}
    </button>
  );
}

/** One photo slot. Opens the rear camera on phones; on desktop it opens a file picker. */
export function PhotoSlot({
  auditId,
  photoId,
  onChange,
  disabled,
  label = "Add photo",
  required,
  compact,
}: {
  auditId: string;
  photoId?: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  label?: string;
  required?: boolean;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = usePhotoUrl(photoId);

  async function handle(file?: File) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const id = await savePhotoFromFile(file, auditId);
      onChange(id);
    } catch {
      setError("That photo couldn’t be saved. Check the connection and try again.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const size = compact ? "h-20 w-24" : "h-24 w-28 sm:h-28 sm:w-32";

  return (
    <div className="flex items-center gap-3">
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        disabled={disabled || busy}
        onChange={(e) => handle(e.target.files?.[0])}
      />
      {photoId ? (
        <>
          <div className={cx("relative overflow-hidden rounded-xl bg-sand", size)}>
            {url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt="Captured evidence" className="h-full w-full object-cover" />
            )}
            <span className="absolute bottom-1 left-1 inline-flex items-center gap-1 rounded-full bg-white/95 px-1.5 py-0.5 text-[11px] font-semibold text-pass">
              <Icon name="check" className="h-3 w-3" /> Saved
            </span>
          </div>
          {!disabled && (
            <button type="button" onClick={() => input.current?.click()} disabled={busy} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink hover:border-ink/30">
              <Icon name="refresh" className="h-4 w-4" /> {busy ? "Saving…" : "Retake"}
            </button>
          )}
        </>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={disabled || busy}
          className={cx(
            "flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed text-sm font-medium transition-colors disabled:opacity-50",
            size,
            required ? "border-brand/50 bg-brand-soft/60 text-brand hover:bg-brand-soft" : "border-line bg-canvas text-muted hover:border-ink/25",
          )}
        >
          <Icon name="camera" className="h-6 w-6" />
          <span className="text-[13px]">{busy ? "Saving…" : label}</span>
        </button>
      )}
      {error && <p className="text-xs text-fail">{error}</p>}
    </div>
  );
}

export function Lightbox({ id, caption, onClose }: { id: string | null; caption?: string; onClose: () => void }) {
  const url = usePhotoUrl(id ?? undefined);
  useEffect(() => {
    if (!id) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id, onClose]);
  if (!id) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/80 p-4" onClick={onClose} role="dialog" aria-modal>
      <div className="relative max-h-full w-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} className="absolute -top-11 right-0 inline-flex h-9 items-center gap-1 rounded-full bg-white/95 px-3 text-sm font-medium text-ink">
          <Icon name="x" className="h-4 w-4" /> Close
        </button>
        {url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={caption ?? "Evidence photo"} className="max-h-[80vh] w-full rounded-2xl bg-white object-contain" />
        )}
        {caption && <p className="mt-3 text-center text-sm text-white/90">{caption}</p>}
      </div>
    </div>
  );
}
