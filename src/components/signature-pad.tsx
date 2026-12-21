"use client";

import { useEffect, useRef, useState } from "react";
import { storeImage } from "@/lib/photos";
import { Button } from "./ui";

/** Signature drawn with a finger, stylus or mouse. Saved as a PNG in local photo storage. */
export function SignaturePad({ auditId, onSave, disabled }: { auditId: string; onSave: (id: string) => void; disabled?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [hasInk, setHasInk] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ratio = window.devicePixelRatio || 1;
    const rect = c.getBoundingClientRect();
    c.width = Math.round(rect.width * ratio);
    c.height = Math.round(rect.height * ratio);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, rect.width, rect.height);
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1E2320";
  }, []);

  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = point(e);
  }

  function moveTo(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || !last.current) return;
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
    if (!hasInk) setHasInk(true);
  }

  function up() {
    drawing.current = false;
    last.current = null;
  }

  function clear() {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const rect = c.getBoundingClientRect();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, rect.width, rect.height);
    setHasInk(false);
  }

  async function save() {
    const c = canvas.current;
    if (!c || !hasInk) return;
    setSaving(true);
    setError(null);
    try {
      const blob = await new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/png"));
      const id = await storeImage(blob, auditId, "sig");
      onSave(id);
      clear();
    } catch {
      setError("The signature couldn’t be saved. Check the connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="relative rounded-xl border border-line bg-white">
        <canvas
          ref={canvas}
          className="block h-44 w-full touch-none rounded-xl"
          onPointerDown={down}
          onPointerMove={moveTo}
          onPointerUp={up}
          onPointerLeave={up}
          aria-label="Signature area"
        />
        {!hasInk && (
          <span className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-muted/70">Manager signs here</span>
        )}
        <div className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-line" />
      </div>
      <div className="mt-2 flex gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={clear} disabled={!hasInk || disabled}>
          Clear
        </Button>
        <Button type="button" size="sm" onClick={save} disabled={!hasInk || saving || disabled}>
          {saving ? "Saving…" : "Save signature"}
        </Button>
      </div>
      {error && <p className="mt-2 text-xs text-fail">{error}</p>}
    </div>
  );
}
