import { LIVE_V1, PRELIVE_V1, PRELIVE_V1_HEADER_FIELDS } from "./checklist-data";
import type { AppState, Audit, AuditMode, ChecklistVersion, PropertyType, Question } from "./types";

/** Checklist versions bundled with the app, loaded from the client workbook. */
export const BUILTIN_CHECKLISTS: ChecklistVersion[] = [
  {
    id: "live-v1",
    mode: "live",
    version: 1,
    source: "STAYVISTA - Client Checklist.xlsx (bundled)",
    uploadedAt: "2026-12-21T00:00:00.000Z",
    uploadedBy: "system",
    questions: LIVE_V1,
    headerFields: [],
  },
  {
    id: "prelive-v1",
    mode: "prelive",
    version: 1,
    source: "STAYVISTA - Client Checklist.xlsx (bundled)",
    uploadedAt: "2026-12-21T00:00:00.000Z",
    uploadedBy: "system",
    questions: PRELIVE_V1,
    headerFields: PRELIVE_V1_HEADER_FIELDS,
  },
];

export const MODE_LABEL: Record<AuditMode, string> = { live: "Live", prelive: "Pre-live" };

/** The newest version for a mode. New audits use it; existing audits keep their own. */
export function activeChecklist(checklists: ChecklistVersion[], mode: AuditMode): ChecklistVersion | undefined {
  return checklists.filter((c) => c.mode === mode).sort((a, b) => b.version - a.version)[0];
}

export function checklistFor(state: Pick<AppState, "checklists">, audit: Pick<Audit, "checklistVersionId">): ChecklistVersion | undefined {
  return state.checklists.find((c) => c.id === audit.checklistVersionId);
}

/** Applicability from the sheet, matched against the property type. */
export function appliesTo(applicability: string, type: PropertyType): boolean {
  const parts = applicability
    .toLowerCase()
    .split("/")
    .map((p) => p.trim());
  if (parts.includes("all")) return true;
  if (type === "villa") return parts.includes("villa");
  return parts.includes("resort") || parts.includes("residency");
}

export function isPropertyScope(q: Question): boolean {
  return q.scope === "property" || q.scope === "property_bedroom";
}

export function isRoomScope(q: Question, kind: "bedroom" | "bathroom"): boolean {
  return q.scope === kind || (kind === "bedroom" && q.scope === "property_bedroom");
}

/** What the client workbook contains, compared with the requirement PDF. */
export const SHEET_SUMMARY = {
  live: {
    pdf: "95 general, 12 room",
    notes: [
      "48 mystery-only rows are excluded until the client approves them.",
      "MA-133 and MA-135 are the same question. MA-133 is loaded, MA-135 is left out.",
      "MA-046 and MA-048 are the same question. MA-046 is loaded, MA-048 is left out.",
      "So Live has 94 property and 11 room questions (9 bedroom, 2 bathroom).",
      "Room rows are marked “PROPOSED – 50% room sampling” in the sheet. Bedroom or bathroom comes from the note in column I.",
    ],
  },
  prelive: {
    pdf: "213 general, 16 room",
    notes: [
      "Every row is loaded and follows its column H scope.",
      "PL-094 (Wi-Fi) is asked for the property and again in each sampled bedroom.",
      "PL-130 (balconies) is asked in each sampled bedroom.",
      "PL-116 asks for every sellable room to be signed off. It is parked: asked once per property, and sampling stays at 50%.",
      "Counted this way the sheet matches the PDF: 213 general and 16 room-related rows.",
    ],
  },
} as const;
