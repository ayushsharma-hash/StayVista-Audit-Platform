import { buildRooms, CLOSING_PHOTO, CLOSING_SIGNATURE, defaultPicks, isReworkFixed, lastRejection, submitBlockers } from "./audit";
import { canTransition, isLockedForAuditor, type AuditStatus } from "./status";
import type { Answer, AppState, Audit, Closing, GpsFix, Role, User } from "./types";

/**
 * Pure state changes. Each returns a new state, or the same state when the change
 * is not allowed. Status changes go through canTransition so the flow in status.ts holds.
 */

const nowIso = () => new Date().toISOString();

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

export function createAudit(state: AppState, propertyId: string, by: string, cycle: string): AppState {
  const property = state.properties.find((p) => p.id === propertyId);
  if (!property) return state;
  const seq = 1000 + state.audits.length + 1;
  const at = nowIso();
  const audit: Audit = {
    id: `aud-${Date.now().toString(36)}`,
    code: `SV-LIVE-${seq}`,
    propertyId,
    mode: "live",
    cycle,
    status: "created",
    createdAt: at,
    updatedAt: at,
    history: [{ status: "created", at, by }],
    bedroomsTotal: property.bedrooms,
    bathroomsTotal: property.bathrooms,
    rooms: buildRooms(defaultPicks(property.bedrooms), defaultPicks(property.bathrooms)),
    answers: {},
    closing: { managerName: property.managerName },
    qcRounds: [],
    reworkItems: [],
    reworkBefore: {},
  };
  return { ...state, audits: [audit, ...state.audits] };
}

export function allocate(state: AppState, auditId: string, auditorId: string, by: string): AppState {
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
  const user: User = {
    id: `u-${Date.now().toString(36)}`,
    name: input.name.trim(),
    email: input.email.trim(),
    role: input.role,
    city: "Bangalore",
  };
  return { ...state, users: [...state.users, user] };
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

export function setRoomTotals(state: AppState, auditId: string, bedrooms: number, bathrooms: number): AppState {
  return withAudit(state, auditId, (a) => {
    if (!editable(a) || a.roomsConfirmedAt) return null;
    a.bedroomsTotal = Math.max(0, Math.min(40, Math.floor(bedrooms)));
    a.bathroomsTotal = Math.max(0, Math.min(40, Math.floor(bathrooms)));
    a.rooms = buildRooms(defaultPicks(a.bedroomsTotal), defaultPicks(a.bathroomsTotal));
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
    if (!editable(a)) return null;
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

export function setAnswer(state: AppState, auditId: string, key: string, patch: Partial<Answer>): AppState {
  return withAudit(state, auditId, (a) => {
    if (!editable(a) || !reworkAllows(a, key)) return null;
    const prev = a.answers[key] ?? { updatedAt: nowIso() };
    a.answers[key] = { ...prev, ...patch, updatedAt: nowIso() };
    return a;
  });
}

export function setClosing(state: AppState, auditId: string, patch: Partial<Closing>): AppState {
  return withAudit(state, auditId, (a) => {
    if (!editable(a)) return null;
    if (a.status === "rework") {
      if (patch.photoId !== undefined && !a.reworkItems.includes(CLOSING_PHOTO)) return null;
      if ((patch.signatureId !== undefined || patch.managerName !== undefined) && !a.reworkItems.includes(CLOSING_SIGNATURE)) return null;
    }
    a.closing = { ...a.closing, ...patch, updatedAt: nowIso() };
    return a;
  });
}

export function submitAudit(state: AppState, auditId: string, by: string, propertyLookup = state.properties): AppState {
  const defaultQc = state.users.find((u) => u.role === "qc")?.id;
  return withAudit(state, auditId, (a) => {
    if (a.auditorId !== by) return null;
    const property = propertyLookup.find((p) => p.id === a.propertyId);
    if (!property) return null;
    if (a.status === "in_progress" && submitBlockers(a, property).length) return null;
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
    moved.qcRounds.push({ round: moved.qcRounds.length + 1, reviewerId: by, decision: "accepted", flagged: [], at: nowIso() });
    moved.completedAt = nowIso();
    moved.reworkItems = [];
    moved.reworkBefore = {};
    moved.reworkClosingBefore = undefined;
    return moved;
  });
}

export function qcReject(state: AppState, auditId: string, by: string, reason: string, flagged: string[]): AppState {
  if (!reason.trim() || flagged.length === 0) return state;
  return withAudit(state, auditId, (a) => {
    const moved = move(a, "rework", by);
    if (!moved) return null;
    moved.qcRounds.push({ round: moved.qcRounds.length + 1, reviewerId: by, decision: "rejected", reason: reason.trim(), flagged, at: nowIso() });
    applyRejection(moved, flagged, nowIso());
    return moved;
  });
}

export { lastRejection };

/**
 * Keeps a copy of what QC rejected, then clears those items so the auditor has to
 * re-select the answer and retake the photo. Used by QC reject and by the seed.
 */
export function applyRejection(a: Audit, flagged: string[], at: string): void {
  a.reworkItems = flagged;
  a.reworkBefore = Object.fromEntries(flagged.filter((k) => a.answers[k]).map((k) => [k, structuredClone(a.answers[k])]));
  a.reworkClosingBefore = structuredClone(a.closing);
  for (const k of flagged) {
    if (k === CLOSING_PHOTO) a.closing.photoId = undefined;
    else if (k === CLOSING_SIGNATURE) a.closing.signatureId = undefined;
    else a.answers[k] = { updatedAt: at };
  }
}

/**
 * Pilot shortcut for reviewers: fills every unanswered item with Pass and a sample photo,
 * and adds a sample closing photo and signature. Only while the audit is in progress.
 */
export function pilotFill(state: AppState, auditId: string, allKeys: string[]): AppState {
  return withAudit(state, auditId, (a) => {
    if (a.status !== "in_progress" || !a.roomsConfirmedAt) return null;
    const at = nowIso();
    for (const key of allKeys) {
      const cur = a.answers[key];
      if (cur?.result && (cur.result === "na" || cur.photoId)) continue;
      a.answers[key] = { result: cur?.result ?? "pass", photoId: cur?.photoId ?? `sample:${a.code}:${key}`, updatedAt: at };
    }
    a.closing = {
      managerName: a.closing.managerName || "Property manager",
      photoId: a.closing.photoId ?? `sample:${a.code}:closing`,
      signatureId: a.closing.signatureId ?? `sample-sig:${a.closing.managerName || "Property manager"}`,
      updatedAt: at,
    };
    return a;
  });
}
