"use client";

import { isSupabaseConfigured, PHOTO_BUCKET, supabase } from "./supabase";

/**
 * Photo handling.
 * Photos are resized on the device before saving (long edge 1280 px, JPEG ~0.72),
 * which keeps each one around 150–300 KB, so uploads stay quick on site.
 * Demo: stored in this browser's IndexedDB. Supabase: uploaded to the private
 * "stayvista-photos" bucket under the audit's folder, and the ID becomes "sb:<path>".
 */

const DB = "stayvista-pilot-photos";
const STORE = "photos";
const MAX_EDGE = 1280;
const QUALITY = 0.72;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function newPhotoId(prefix = "ph"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function putPhoto(id: string, blob: Blob): Promise<void> {
  await tx("readwrite", (s) => s.put(blob, id));
}

export async function getPhoto(id: string): Promise<Blob | undefined> {
  return tx<Blob | undefined>("readonly", (s) => s.get(id) as IDBRequest<Blob | undefined>);
}

export async function clearPhotos(): Promise<void> {
  try {
    await tx("readwrite", (s) => s.clear());
  } catch {
    // nothing stored yet
  }
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number }> {
  if ("createImageBitmap" in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
      return { source: bmp, width: bmp.width, height: bmp.height };
    } catch {
      // fall back to <img>
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Stores an already-encoded image for an audit. Returns its photo ID. */
export async function storeImage(blob: Blob, auditId: string, prefix: "ph" | "sig"): Promise<string> {
  const id = newPhotoId(prefix);
  if (isSupabaseConfigured()) {
    const ext = blob.type === "image/png" ? "png" : "jpg";
    const path = `${auditId}/${id}.${ext}`;
    const { error } = await supabase().storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: blob.type, upsert: false });
    if (error) throw new Error(error.message);
    return `sb:${path}`;
  }
  await putPhoto(id, blob);
  return id;
}

const signed = new Map<string, { url: string; until: number }>();

/** Short-lived link for a stored Supabase photo. */
export async function remotePhotoUrl(id: string): Promise<string | undefined> {
  const hit = signed.get(id);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data, error } = await supabase().storage.from(PHOTO_BUCKET).createSignedUrl(id.slice(3), 3600);
  if (error || !data) return undefined;
  signed.set(id, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

/** Resize and compress, then store. Returns the new photo ID. */
export async function savePhotoFromFile(file: Blob, auditId: string): Promise<string> {
  const { source, width, height } = await decode(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not available");
  ctx.drawImage(source, 0, 0, w, h);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode photo"))), "image/jpeg", QUALITY),
  );
  return storeImage(blob, auditId, "ph");
}

/* ---------- Placeholders for seeded sample records ---------- */

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const TONES = [
  ["#E7DFD0", "#C9BBA2"],
  ["#DCE6DE", "#A9C0AF"],
  ["#E9E2D6", "#BFAF94"],
  ["#E1E4DA", "#B3BAA2"],
];

export function samplePhotoUrl(id: string): string {
  const label = id.replace(/^sample:/, "").split(":").slice(1).join(" · ") || "Sample";
  const [bg, fg] = TONES[hash(id) % TONES.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
<rect width="400" height="300" fill="${bg}"/>
<path d="M0 230 L110 150 L190 205 L270 130 L400 225 L400 300 L0 300 Z" fill="${fg}" opacity="0.7"/>
<rect x="150" y="95" width="100" height="70" rx="6" fill="none" stroke="#1F4D3A" stroke-width="5" opacity="0.55"/>
<circle cx="200" cy="130" r="18" fill="none" stroke="#1F4D3A" stroke-width="5" opacity="0.55"/>
<text x="200" y="272" font-family="system-ui, sans-serif" font-size="15" fill="#1E2320" opacity="0.75" text-anchor="middle">Sample photo · ${label.replace(/[<&>]/g, "")}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function sampleSignatureUrl(id: string): string {
  const name = id.replace(/^sample-sig:/, "").replace(/[<&>]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 140">
<rect width="400" height="140" fill="#ffffff"/>
<path d="M30 95 C60 30, 85 30, 95 80 S120 120, 140 70 S170 30, 185 85 S215 110, 235 60 C245 40, 260 45, 262 75 S285 100, 310 70 C325 55, 345 60, 370 72" fill="none" stroke="#1E2320" stroke-width="3" stroke-linecap="round"/>
<line x1="24" y1="112" x2="376" y2="112" stroke="#E4DDCF" stroke-width="2"/>
<text x="200" y="132" font-family="system-ui, sans-serif" font-size="12" fill="#5E645D" text-anchor="middle">Sample signature · ${name}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function isSampleId(id: string): boolean {
  return id.startsWith("sample:") || id.startsWith("sample-sig:");
}
