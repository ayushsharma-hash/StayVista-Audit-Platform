"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase is used only when both public values are set (in .env.local, which is gitignored).
 * With them empty, the app runs on browser sample data with the role picker.
 * Only the public anon key is used; access is enforced by row-level security in the database.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const PHOTO_BUCKET = "stayvista-photos";

export function isSupabaseConfigured(): boolean {
  return url.trim().length > 0 && anonKey.trim().length > 0;
}

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!isSupabaseConfigured()) throw new Error("Supabase is not configured");
  if (!client) client = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  return client;
}
