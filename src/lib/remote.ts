"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Answer, AppState, Audit, ChecklistVersion, Closing, Property, Question, QcRound, User } from "./types";
import type { AuditStatus } from "./status";

/* ------------------------------------------------------------------ */
/* Load                                                                 */
/* ------------------------------------------------------------------ */

type Row = Record<string, unknown>;

async function all<T = Row>(q: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}

const s = (v: unknown) => (v === null || v === undefined ? undefined : String(v));

export async function loadRemoteState(db: SupabaseClient, userId: string): Promise<AppState> {
  const [profiles, properties, versions, questions, audits] = await Promise.all([
    all(db.from("profiles").select("id,name,email,role,city").order("created_at")),
    all(db.from("properties").select("*").order("name")),
    all(db.from("checklist_versions").select("*").order("version")),
    all(db.from("checklist_questions").select("*").order("position").range(0, 9999)),
    all(db.from("audits").select("*").order("created_at", { ascending: false })),
  ]);
  const ids = audits.map((a) => a.id as string);
  const [answers, rounds, history] = ids.length
    ? await Promise.all([
        all(db.from("audit_answers").select("*").in("audit_id", ids).range(0, 49999)),
        all(db.from("qc_rounds").select("*").in("audit_id", ids).order("round")),
        all(db.from("audit_history").select("*").in("audit_id", ids).order("at")),
      ])
    : [[], [], []];

  const users: User[] = profiles
    .filter((p) => p.role)
    .map((p) => ({ id: p.id as string, name: (p.name as string) || (p.email as string), email: p.email as string, role: p.role as User["role"], city: (p.city as string) ?? "" }));
  // Accounts without a role are kept so the admin can assign one.
  const pending = profiles.filter((p) => !p.role).map((p) => ({ id: p.id as string, name: (p.name as string) || (p.email as string), email: p.email as string }));

  const props: Property[] = properties.map((p) => ({
    id: p.id as string,
    code: p.code as string,
    name: p.name as string,
    type: p.type as Property["type"],
    city: p.city as string,
    locality: p.locality as string,
    managerName: (p.manager_name as string) ?? "",
  }));

  const checklists: ChecklistVersion[] = versions.map((v) => ({
    id: v.id as string,
    mode: v.mode as ChecklistVersion["mode"],
    version: v.version as number,
    source: v.source as string,
    uploadedAt: v.uploaded_at as string,
    uploadedBy: s(v.uploaded_by) ?? "",
    headerFields: (v.header_fields as string[]) ?? [],
    questions: questions
      .filter((q) => q.version_id === v.id)
      .map((q) => {
        const out: Question = {
          id: q.question_id as string,
          section: q.section as string,
          text: q.text as string,
          scope: q.scope as Question["scope"],
          sheetScope: q.sheet_scope as string,
          applicability: q.applicability as string,
          criticality: q.criticality as Question["criticality"],
        };
        if (q.parked) out.parked = q.parked as string;
        return out;
      }),
  }));

  const mapped: Audit[] = audits.map((a) => {
    const id = a.id as string;
    const ans: Record<string, Answer> = {};
    for (const r of answers.filter((x) => x.audit_id === id)) {
      ans[r.item_key as string] = {
        result: (s(r.result) as Answer["result"]) ?? undefined,
        resultAt: s(r.result_at),
        photoId: r.photo_path ? `sb:${r.photo_path}` : undefined,
        photoAt: s(r.photo_at),
        updatedAt: (r.updated_at as string) ?? "",
      };
    }
    return {
      id,
      code: a.code as string,
      propertyId: a.property_id as string,
      mode: a.mode as Audit["mode"],
      checklistVersionId: a.checklist_version_id as string,
      cycle: (a.cycle as string) ?? "",
      status: a.status as AuditStatus,
      auditorId: s(a.auditor_id),
      qcId: s(a.qc_id),
      createdAt: a.created_at as string,
      updatedAt: a.updated_at as string,
      startedAt: s(a.started_at),
      submittedAt: s(a.submitted_at),
      completedAt: s(a.completed_at),
      gps: (a.gps as Audit["gps"]) ?? undefined,
      gpsNote: s(a.gps_note),
      bedroomsTotal: (a.bedrooms_total as number | null) ?? null,
      bathroomsTotal: (a.bathrooms_total as number | null) ?? null,
      rooms: (a.rooms as Audit["rooms"]) ?? [],
      roomsConfirmedAt: s(a.rooms_confirmed_at),
      answers: ans,
      closing: { ...({ managerName: "" } as Closing), ...((a.closing as Partial<Closing>) ?? {}) },
      qcRounds: rounds
        .filter((r) => r.audit_id === id)
        .map((r) => ({
          round: r.round as number,
          reviewerId: r.reviewer_id as string,
          decision: r.decision as QcRound["decision"],
          reason: s(r.reason),
          flagged: (r.flagged as string[]) ?? [],
          at: r.at as string,
        })),
      reworkItems: (a.rework_items as string[]) ?? [],
      reworkBefore: (a.rework_before as Record<string, Answer>) ?? {},
      history: history.filter((h) => h.audit_id === id).map((h) => ({ status: h.status as AuditStatus, at: h.at as string, by: s(h.by) ?? "" })),
    };
  });

  return { version: 0, currentUserId: userId, users, pendingUsers: pending, properties: props, checklists, audits: mapped } as AppState;
}

/* ------------------------------------------------------------------ */
/* Save: turns a local state change into the matching database writes  */
/* ------------------------------------------------------------------ */

const photoPath = (id?: string) => (id?.startsWith("sb:") ? id.slice(3) : null);

function check(res: { error: { message: string } | null }) {
  if (res.error) throw new Error(res.error.message);
}

function answerRow(auditId: string, key: string, a: Answer) {
  return {
    audit_id: auditId,
    item_key: key,
    result: a.result ?? null,
    result_at: a.resultAt ?? null,
    photo_path: photoPath(a.photoId),
    photo_at: a.photoAt ?? null,
    updated_at: a.updatedAt,
  };
}

function auditFields(a: Audit) {
  return {
    status: a.status,
    auditor_id: a.auditorId ?? null,
    qc_id: a.qcId ?? null,
    started_at: a.startedAt ?? null,
    submitted_at: a.submittedAt ?? null,
    gps: a.gps ?? null,
    gps_note: a.gpsNote ?? null,
    bedrooms_total: a.bedroomsTotal,
    bathrooms_total: a.bathroomsTotal,
    rooms: a.rooms,
    rooms_confirmed_at: a.roomsConfirmedAt ?? null,
    closing: a.closing,
  };
}

export async function persistChange(db: SupabaseClient, prev: AppState, next: AppState): Promise<void> {
  // Role changes (admin only; enforced by RLS).
  for (const u of next.users) {
    const before = prev.users.find((p) => p.id === u.id);
    if (before && before.role !== u.role) check(await db.from("profiles").update({ role: u.role }).eq("id", u.id));
  }
  for (const u of next.users) {
    if (!prev.users.some((p) => p.id === u.id) && prev.pendingUsers?.some((p) => p.id === u.id)) {
      check(await db.from("profiles").update({ role: u.role, name: u.name }).eq("id", u.id));
    }
  }

  // New properties (admin only).
  for (const p of next.properties) {
    if (prev.properties.some((x) => x.id === p.id)) continue;
    check(
      await db.from("properties").insert({
        id: p.id,
        code: p.code,
        name: p.name,
        type: p.type,
        city: p.city,
        locality: p.locality,
        manager_name: p.managerName,
      }),
    );
  }

  // New checklist versions (admin only).
  for (const v of next.checklists) {
    if (prev.checklists.some((c) => c.id === v.id)) continue;
    check(await db.from("checklist_versions").insert({ id: v.id, mode: v.mode, version: v.version, source: v.source, header_fields: v.headerFields }));
    const rows = v.questions.map((q, i) => ({
      version_id: v.id,
      position: i + 1,
      question_id: q.id,
      section: q.section,
      text: q.text,
      scope: q.scope,
      sheet_scope: q.sheetScope,
      applicability: q.applicability,
      criticality: q.criticality,
      parked: q.parked ?? null,
    }));
    for (let i = 0; i < rows.length; i += 200) check(await db.from("checklist_questions").insert(rows.slice(i, i + 200)));
  }

  for (const a of next.audits) {
    const before = prev.audits.find((p) => p.id === a.id);
    if (before === a) continue;
    if (!before) {
      check(
        await db.from("audits").insert({
          id: a.id,
          code: a.code,
          property_id: a.propertyId,
          mode: a.mode,
          checklist_version_id: a.checklistVersionId,
          cycle: a.cycle,
          status: a.status,
          closing: a.closing,
        }),
      );
      continue;
    }

    const changed = Object.keys(a.answers).filter((k) => a.answers[k] !== before.answers[k]);
    if (changed.length) check(await db.from("audit_answers").upsert(changed.map((k) => answerRow(a.id, k, a.answers[k]))));

    const decided = before.status === "qc_pending" && (a.status === "rework" || a.status === "completed");
    if (decided) {
      const round = a.qcRounds[a.qcRounds.length - 1];
      check(
        await db.rpc("qc_decide", {
          p_audit: a.id,
          p_decision: round.decision,
          p_reason: round.reason ?? null,
          p_flagged: round.flagged,
          p_at: round.at,
        }),
      );
      continue;
    }
    check(await db.from("audits").update(auditFields(a)).eq("id", a.id));
  }
}

/* ------------------------------------------------------------------ */
/* Auth                                                                 */
/* ------------------------------------------------------------------ */

export async function signInWithPassword(db: SupabaseClient, email: string, password: string): Promise<string> {
  let res;
  try {
    res = await db.auth.signInWithPassword({ email, password });
  } catch {
    throw new Error("Couldn’t reach the sign-in service. Check your connection and try again.");
  }
  const { data, error } = res;
  if (error) {
    if (error.message === "Invalid login credentials") throw new Error("Email or password is incorrect.");
    if (/fetch|network/i.test(error.message)) throw new Error("Couldn’t reach the sign-in service. Check your connection and try again.");
    throw new Error(error.message);
  }
  return data.user.id;
}
