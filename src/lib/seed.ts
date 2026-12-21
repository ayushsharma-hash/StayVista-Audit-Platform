import { applyRejection } from "./actions";
import { allItems, buildRooms, defaultPicks, photoRequired } from "./audit";
import { BUILTIN_CHECKLISTS } from "./checklist";
import type { Answer, AppState, Audit, Property, Result, User } from "./types";
import type { AuditStatus } from "./status";

/**
 * Bangalore pilot sample data, used when Supabase is not configured.
 * Names, people and coordinates are fictional.
 * Photo IDs starting with "sample:" render as labelled placeholders, not real photos.
 */

export const SEED_VERSION = 4;

export const SEED_USERS: User[] = [
  { id: "u-admin", name: "Meera Iyer", role: "admin", email: "meera.admin@example.com", city: "Bangalore" },
  { id: "u-anika", name: "Anika Rao", role: "auditor", email: "anika.auditor@example.com", city: "Bangalore" },
  { id: "u-rahul", name: "Rahul Menon", role: "auditor", email: "rahul.auditor@example.com", city: "Bangalore" },
  { id: "u-sanjay", name: "Sanjay Pillai", role: "qc", email: "sanjay.qc@example.com", city: "Bangalore" },
];

export const SEED_PROPERTIES: Property[] = [
  { id: "p-amber", code: "BLR-V-0142", name: "Amber Grove Villa", type: "villa", city: "Bangalore", locality: "Devanahalli", managerName: "Kiran Gowda" },
  { id: "p-riverbend", code: "BLR-R-0007", name: "Riverbend Resort", type: "resort", city: "Bangalore", locality: "Kanakapura Road", managerName: "Divya Shetty" },
];

const LIVE = BUILTIN_CHECKLISTS.find((c) => c.id === "live-v1")!;

const GPS = {
  "p-amber": { lat: 13.2468, lng: 77.7121 },
  "p-riverbend": { lat: 12.5481, lng: 77.4203 },
} as const;

function baseAudit(id: string, code: string, property: Property, cycle: string, createdAt: string): Audit {
  return {
    id,
    code,
    propertyId: property.id,
    mode: "live",
    checklistVersionId: LIVE.id,
    cycle,
    status: "created",
    createdAt,
    updatedAt: createdAt,
    history: [{ status: "created", at: createdAt, by: "u-admin" }],
    bedroomsTotal: null,
    bathroomsTotal: null,
    rooms: [],
    answers: {},
    closing: { managerName: property.managerName },
    qcRounds: [],
    reworkItems: [],
    reworkBefore: {},
  };
}

function step(a: Audit, status: AuditStatus, at: string, by: string) {
  a.status = status;
  a.history.push({ status, at, by });
  a.updatedAt = at;
}

/** Fills a whole audit as an auditor would: rooms typed on site, every question answered. */
function fillField(a: Audit, property: Property, at: string, rooms: { bedrooms: number; bathrooms: number }, overrides: Record<string, Result>) {
  a.bedroomsTotal = rooms.bedrooms;
  a.bathroomsTotal = rooms.bathrooms;
  a.rooms = buildRooms(defaultPicks(rooms.bedrooms), defaultPicks(rooms.bathrooms));
  a.roomsConfirmedAt = at;
  a.startedAt = at;
  a.gps = { ...GPS[property.id as keyof typeof GPS], accuracy: 12, at };
  for (const item of allItems(a, property, LIVE.questions)) {
    const result = overrides[item.key] ?? "pass";
    const answer: Answer = { result, resultAt: at, updatedAt: at };
    if (photoRequired(result)) {
      answer.photoId = `sample:${a.code}:${item.key}`;
      answer.photoAt = at;
    }
    a.answers[item.key] = answer;
  }
  a.closing = {
    managerName: property.managerName,
    photoId: `sample:${a.code}:closing`,
    photoAt: at,
    signatureId: `sample-sig:${property.managerName}`,
    signatureAt: at,
    updatedAt: at,
  };
}

export function buildSeed(): AppState {
  const [amber, riverbend] = SEED_PROPERTIES;

  // 1. Ready for the auditor: the golden path starts here.
  const ready = baseAudit("aud-1004", "SV-LIVE-1004", amber, "December 2026", "2026-12-18T09:30:00.000Z");
  step(ready, "allocated", "2026-12-18T10:00:00.000Z", "u-admin");
  ready.auditorId = "u-anika";

  // 2. Submitted and waiting for QC.
  const inQc = baseAudit("aud-1003", "SV-LIVE-1003", riverbend, "December 2026", "2026-12-15T08:00:00.000Z");
  inQc.auditorId = "u-rahul";
  inQc.qcId = "u-sanjay";
  step(inQc, "allocated", "2026-12-15T08:30:00.000Z", "u-admin");
  step(inQc, "in_progress", "2026-12-19T05:10:00.000Z", "u-rahul");
  fillField(inQc, riverbend, "2026-12-19T05:10:00.000Z", { bedrooms: 8, bathrooms: 9 }, {
    "p:MA-057": "partial",
    "p:MA-129": "fail",
    "p:MA-099": "partial",
    "r:bed-3:MA-112": "partial",
    "r:bed-5:MA-055": "fail",
    "r:bath-5:MA-040": "partial",
    "r:bed-7:MA-113": "na",
  });
  step(inQc, "qc_pending", "2026-12-19T08:40:00.000Z", "u-rahul");
  inQc.submittedAt = "2026-12-19T08:40:00.000Z";

  // 3. Rejected by QC and back with the auditor: rework shows only the marked items.
  const rework = baseAudit("aud-1002", "SV-LIVE-1002", riverbend, "November 2026", "2026-11-24T08:00:00.000Z");
  rework.auditorId = "u-anika";
  rework.qcId = "u-sanjay";
  step(rework, "allocated", "2026-11-24T08:20:00.000Z", "u-admin");
  step(rework, "in_progress", "2026-12-16T05:00:00.000Z", "u-anika");
  fillField(rework, riverbend, "2026-12-16T05:00:00.000Z", { bedrooms: 8, bathrooms: 9 }, {
    "p:MA-063": "partial",
    "r:bath-3:MA-039": "pass",
    "r:bed-1:MA-042": "partial",
    "p:MA-114": "partial",
  });
  step(rework, "qc_pending", "2026-12-16T09:15:00.000Z", "u-anika");
  rework.submittedAt = "2026-12-16T09:15:00.000Z";
  const rejectedAt = "2026-12-17T06:30:00.000Z";
  const flagged = ["p:MA-063", "r:bath-3:MA-039"];
  rework.qcRounds.push({
    round: 1,
    reviewerId: "u-sanjay",
    decision: "rejected",
    reason:
      "The chemical store photo is blurred, so the labels and storage can’t be checked. Bathroom 3 was marked Pass, but the common washroom next to it shows standing water. Please re-check both and re-select the answers.",
    flagged,
    at: rejectedAt,
  });
  step(rework, "rework", rejectedAt, "u-sanjay");
  applyRejection(rework, flagged);

  // 4. Approved after one rework round: the report is available.
  const done = baseAudit("aud-1001", "SV-LIVE-1001", amber, "November 2026", "2026-11-10T08:00:00.000Z");
  done.auditorId = "u-anika";
  done.qcId = "u-sanjay";
  step(done, "allocated", "2026-11-10T08:30:00.000Z", "u-admin");
  step(done, "in_progress", "2026-11-13T05:00:00.000Z", "u-anika");
  fillField(done, amber, "2026-11-13T05:00:00.000Z", { bedrooms: 4, bathrooms: 5 }, {
    "p:MA-057": "partial",
    "p:MA-051": "fail",
    "p:MA-123": "partial",
    "r:bed-1:MA-112": "partial",
    "r:bed-3:MA-055": "fail",
    "r:bath-3:MA-039": "partial",
    "r:bed-3:MA-113": "na",
  });
  step(done, "qc_pending", "2026-11-13T09:00:00.000Z", "u-anika");
  done.qcRounds.push({
    round: 1,
    reviewerId: "u-sanjay",
    decision: "rejected",
    reason: "Bathroom 3 photo is too dark to judge cleanliness. Please retake with the light on.",
    flagged: ["r:bath-3:MA-039"],
    at: "2026-11-14T07:00:00.000Z",
  });
  step(done, "rework", "2026-11-14T07:00:00.000Z", "u-sanjay");
  done.answers["r:bath-3:MA-039"] = {
    result: "partial",
    resultAt: "2026-11-15T05:30:00.000Z",
    photoId: `sample:${done.code}:r:bath-3:MA-039:retake`,
    photoAt: "2026-11-15T05:30:00.000Z",
    updatedAt: "2026-11-15T05:30:00.000Z",
  };
  step(done, "qc_pending", "2026-11-15T05:40:00.000Z", "u-anika");
  done.submittedAt = "2026-11-15T05:40:00.000Z";
  done.qcRounds.push({ round: 2, reviewerId: "u-sanjay", decision: "accepted", flagged: [], at: "2026-11-16T06:00:00.000Z" });
  step(done, "completed", "2026-11-16T06:00:00.000Z", "u-sanjay");
  done.completedAt = "2026-11-16T06:00:00.000Z";

  return {
    version: SEED_VERSION,
    currentUserId: null,
    users: SEED_USERS,
    properties: SEED_PROPERTIES,
    checklists: BUILTIN_CHECKLISTS,
    audits: [ready, inQc, rework, done],
  };
}
