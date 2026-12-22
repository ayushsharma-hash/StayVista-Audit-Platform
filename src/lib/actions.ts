import { buildRooms, defaultPicks, isReworkFixed, sampleSize, submitBlockers } from "./audit";
import { activeChecklist, checklistFor } from "./checklist";
import { canTransition, isLockedForAuditor, type AuditStatus } from "./status";
import type { Answer, AppState, Audit, AuditMode, ChecklistVersion, Closing, GpsFix, Property, PropertyType, Role, User } from "./types";

/**
 * Pure state changes. Each returns a new state, or the same state when the change
 * is not allowed. Status changes go through canTransition so the flow in status.ts holds.
 * The same rules are enforced again in the database when Supabase is connected.
 */

const nowIso = () => new Date().toISOString();

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function withAudit(state: AppState, auditId: string, fn: (a: Audit) => Audit | null): AppState {
  const idx = state.audits.findIndex((a) => a.id === auditId);
  if (idx < 0) return state;
  const next = fn(structuredClone(state.audits[idx]));
  if (!next) return state;
  next.updatedAt = nowIso();
  const audits = state.audits.slice();
  audits[idx] = next;
  return { ...state, audits };
}

function move(audit: Audit, to: AuditStatus, by: string): Audit | null {
  if (!canTransition(audit.status, to)) return null;
  audit.status = to;
  audit.history.push({ status: to, at: nowIso(), by });
  return audit;
}

/** Field edits are allowed only while the audit is with the auditor. */
function editable(audit: Audit): boolean {
  return !isLockedForAuditor(audit.status) && (audit.status === "in_progress" || audit.status === "rework");
}

export function signIn(state: AppState, userId: string | null): AppState {
  return { ...state, currentUserId: userId };
}

/* ---------------- Admin ---------------- */

export function addProperty(
  state: AppState,
  input: { code: string; name: string; type: PropertyType; city: string; locality: string; managerName: string },
): AppState {
  const code = input.code.trim().toUpperCase();
  const name = input.name.trim();
  const city = input.city.trim();
  const locality = input.locality.trim();
  const managerName = input.managerName.trim();
  if (!code || !name || !city || !locality || !managerName) return state;
  if (input.type !== "villa" && input.type !== "resort" && input.type !== "residency") return state;
  if (state.properties.some((p) => p.code.toUpperCase() === code)) return state;
  const property: Property = { id: newId(), code, name, type: input.type, city, locality, managerName };
  return { ...state, properties: [...state.properties, property].sort((a, b) => a.name.localeCompare(b.name)) };
}

export function createAudit(state: AppState, input: { propertyId: string; mode: AuditMode; cycle: string }, by: string): AppState {
  const property = state.properties.find((p) => p.id === input.propertyId);
  const checklist = activeChecklist(state.checklists, input.mode);
  if (!property || !checklist) return state;
  const at = nowIso();
  const suffix = Date.now().toString(36).slice(-5).toUpperCase();
  const audit: Audit = {
    id: newId(),
    code: `SV-${input.mode === "live" ? "LIVE" : "PRE"}-${suffix}`,
    propertyId: property.id,
    mode: input.mode,
    checklistVersionId: checklist.id,
    cycle: input.cycle,
    status: "created",
    createdAt: at,
    updatedAt: at,
    history: [{ status: "created", at, by }],
    bedroomsTotal: null,
    bathroomsTotal: null,
    rooms: [],
    answers: {},
    closing: { managerName: property.managerName },
    qcRounds: [],
    reworkItems: [],
    reworkBefore: {},
  };
  return { ...state, audits: [audit, ...state.audits] };
}

export function allocate(state: AppState, auditId: string, auditorId: string, by: string): AppState {
  if (!state.users.some((u) => u.id === auditorId && u.role === "auditor")) return state;
  return withAudit(state, auditId, (a) => {
    if (a.status === "allocated") {
      a.auditorId = auditorId;
      return a;
    }
    const moved = move(a, "allocated", by);
    if (moved) moved.auditorId = auditorId;
    return moved;
  });
}

export function unallocate(state: AppState, auditId: string, by: string): AppState {
  return withAudit(state, auditId, (a) => {
    const moved = move(a, "created", by);
    if (moved) moved.auditorId = undefined;
    return moved;
  });
}

export function assignQc(state: AppState, auditId: string, qcId: string): AppState {
  return withAudit(state, auditId, (a) => {
    if (a.status !== "qc_pending") return null;
    a.qcId = qcId;
    return a;
  });
}

export function addUser(state: AppState, input: { name: string; email: string; role: Role }): AppState {
  const user: User = { id: newId(), name: input.name.trim(), email: input.email.trim(), role: input.role, city: "Bangalore" };
  return { ...state, users: [...state.users, user] };
}

export function setUserRole(state: AppState, userId: string, role: Role): AppState {
  if (userId === state.currentUserId) return state;
  return { ...state, users: state.users.map((u) => (u.id === userId ? { ...u, role } : u)) };
}

/** Adds uploaded checklist versions. Audits already created keep the version they started with. */
export function addChecklistVersions(state: AppState, versions: Omit<ChecklistVersion, "version" | "id">[]): AppState {
  const added: ChecklistVersion[] = [];
  for (const v of versions) {
    const all = [...state.checklists, ...added].filter((c) => c.mode === v.mode);
    const version = Math.max(0, ...all.map((c) => c.version)) + 1;
    added.push({ ...v, id: `${v.mode}-v${version}-${newId().slice(0, 8)}`, version });
  }
  return { ...state, checklists: [...state.checklists, ...added] };
}

/* ---------------- Auditor ---------------- */

export function startAudit(state: AppState, auditId: string, by: string, gps?: GpsFix, gpsNote?: string): AppState {
  return withAudit(state, auditId, (a) => {
    if (a.auditorId !== by) return null;
    const moved = move(a, "in_progress", by);
    if (!moved) return null;
    moved.startedAt = nowIso();
    moved.gps = gps;
    moved.gpsNote = gps ? undefined : gpsNote;
    return moved;
  });
}

const clampRooms = (n: number | null) => (n === null || Number.isNaN(n) ? null : Math.max(0, Math.min(40, Math.floor(n))));

/** The auditor types both totals. The suggested sample appears once both are entered. */
export function setRoomTotals(state: AppState, auditId: string, bedrooms: number | null, bathrooms: number | null): AppState {
  return withAudit(state, auditId, (a) => {
    if (!editable(a) || a.roomsConfirmedAt) return null;
    a.bedroomsTotal = clampRooms(bedrooms);
    a.bathroomsTotal = clampRooms(bathrooms);
    a.rooms =
      a.bedroomsTotal !== null && a.bathroomsTotal !== null ? buildRooms(defaultPicks(a.bedroomsTotal), defaultPicks(a.bathroomsTotal)) : [];
    return a;
  });
}

export function setRoomPicks(state: AppState, auditId: string, bedPicks: number[], bathPicks: number[], notes: Record<string, string>): AppState {
  return withAudit(state, auditId, (a) => {
    if (!editable(a) || a.roomsConfirmedAt) return null;
    a.rooms = buildRooms([...bedPicks].sort((x, y) => x - y), [...bathPicks].sort((x, y) => x - y), notes);
    return a;
  });
}

export function confirmRooms(state: AppState, auditId: string): AppState {
  return withAudit(state, auditId, (a) => {
    if (!editable(a) || a.bedroomsTotal === null || a.bathroomsTotal === null) return null;
    const beds = a.rooms.filter((r) => r.kind === "bedroom").length;
    const baths = a.rooms.filter((r) => r.kind === "bathroom").length;
    if (beds !== sampleSize(a.bedroomsTotal) || baths !== sampleSize(a.bathroomsTotal)) return null;
    a.roomsConfirmedAt = nowIso();
    return a;
  });
}

/** Rooms can be reopened only while no room question has been answered. */
export function reopenRooms(state: AppState, auditId: string): AppState {
  return withAudit(state, auditId, (a) => {
    if (!editable(a) || a.status === "rework") return null;
    if (Object.keys(a.answers).some((k) => k.startsWith("r:"))) return null;
    a.roomsConfirmedAt = undefined;
    return a;
  });
}

function reworkAllows(a: Audit, key: string): boolean {
  return a.status !== "rework" || a.reworkItems.includes(key);
}

export function setAnswer(state: AppState, auditId: string, key: string, patch: Pick<Answer, "result"> | Pick<Answer, "photoId">): AppState {
  return withAudit(state, auditId, (a) => {
    if (!editable(a) || !reworkAllows(a, key)) return null;
    const at = nowIso();
    const prev = a.answers[key] ?? { updatedAt: at };
    const next: Answer = { ...prev, updatedAt: at };
    if ("result" in patch) {
      next.result = patch.result;
      next.resultAt = at;
    }
    if ("photoId" in patch) {
      next.photoId = patch.photoId;
      next.photoAt = at;
    }
    a.answers[key] = next;
    return a;
  });
}

export function setClosing(state: AppState, auditId: string, patch: Partial<Pick<Closing, "photoId" | "signatureId" | "managerName">>): AppState {
  return withAudit(state, auditId, (a) => {
    if (!editable(a)) return null;
    if (a.status === "rework") {
      if (patch.photoId !== undefined && !a.reworkItems.includes("c:photo")) return null;
      if ((patch.signatureId !== undefined || patch.managerName !== undefined) && !a.reworkItems.includes("c:signature")) return null;
    }
    const at = nowIso();
    a.closing = {
      ...a.closing,
      ...patch,
      ...(patch.photoId !== undefined ? { photoAt: at } : {}),
      ...(patch.signatureId !== undefined ? { signatureAt: at } : {}),
      updatedAt: at,
    };
    return a;
  });
}

export function submitAudit(state: AppState, auditId: string, by: string): AppState {
  const defaultQc = state.users.find((u) => u.role === "qc")?.id;
  return withAudit(state, auditId, (a) => {
    if (a.auditorId !== by) return null;
    const property = state.properties.find((p) => p.id === a.propertyId);
    const checklist = checklistFor(state, a);
    if (!property || !checklist) return null;
    if (a.status === "in_progress" && submitBlockers(a, property, checklist.questions).length) return null;
    if (a.status === "rework" && a.reworkItems.some((k) => !isReworkFixed(a, k))) return null;
    const moved = move(a, "qc_pending", by);
    if (!moved) return null;
    moved.submittedAt = nowIso();
    moved.qcId = moved.qcId ?? defaultQc;
    return moved;
  });
}

/* ---------------- QC ---------------- */

export function qcAccept(state: AppState, auditId: string, by: string): AppState {
  return withAudit(state, auditId, (a) => {
    const moved = move(a, "completed", by);
    if (!moved) return null;
    const at = nowIso();
    moved.qcRounds.push({ round: moved.qcRounds.length + 1, reviewerId: by, decision: "accepted", flagged: [], at });
    moved.completedAt = at;
    moved.reworkItems = [];
    moved.reworkBefore = {};
    return moved;
  });
}

export function qcReject(state: AppState, auditId: string, by: string, reason: string, flagged: string[]): AppState {
  if (!reason.trim() || flagged.length === 0) return state;
  return withAudit(state, auditId, (a) => {
    const moved = move(a, "rework", by);
    if (!moved) return null;
    const at = nowIso();
    moved.qcRounds.push({ round: moved.qcRounds.length + 1, reviewerId: by, decision: "rejected", reason: reason.trim(), flagged, at });
    applyRejection(moved, flagged);
    return moved;
  });
}

/**
 * Records which items QC marked and keeps a copy of what QC saw. Answers stay in place;
 * an item counts as fixed only once the auditor re-selects it after the rejection.
 */
export function applyRejection(a: Audit, flagged: string[]): void {
  a.reworkItems = flagged;
  a.reworkBefore = Object.fromEntries(flagged.filter((k) => a.answers[k]).map((k) => [k, structuredClone(a.answers[k])]));
  if (flagged.includes("c:photo")) a.reworkBefore["c:photo"] = { photoId: a.closing.photoId, updatedAt: a.closing.updatedAt ?? "" };
  if (flagged.includes("c:signature")) a.reworkBefore["c:signature"] = { photoId: a.closing.signatureId, updatedAt: a.closing.updatedAt ?? "" };
}

/** Supabase only: gives a role to an account that signed in without one. */
export function assignPendingRole(state: AppState, userId: string, role: Role): AppState {
  const p = state.pendingUsers?.find((u) => u.id === userId);
  if (!p) return state;
  return {
    ...state,
    pendingUsers: state.pendingUsers?.filter((u) => u.id !== userId),
    users: [...state.users, { id: p.id, name: p.name, email: p.email, role, city: "Bangalore" }],
  };
}
