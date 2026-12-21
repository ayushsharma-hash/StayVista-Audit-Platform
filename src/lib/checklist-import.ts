import type { AuditMode, Question, QuestionScope } from "./types";
import type { SheetRows } from "./xlsx";

/**
 * Validates the client checklist workbook and turns each sheet into questions.
 * Rules match the bundled checklist:
 * - Live: mystery-only rows are excluded; room rows are bedroom or bathroom from column I.
 * - Live divider rows (text in column A, no question) are skipped.
 * - Pre-live: rows under the questions with no Audit ID are audit header fields, not questions.
 * - A row whose question text repeats an earlier row is left out (the first ID is kept).
 */

export interface RowIssue {
  row: number;
  id?: string;
  message: string;
}

export interface SheetResult {
  sheet: string;
  mode: AuditMode;
  questions: Question[];
  counts: Record<QuestionScope, number>;
  mysteryExcluded: number;
  duplicatesSkipped: { id: string; keeps: string }[];
  dividers: string[];
  headerFields: string[];
  errors: RowIssue[];
}

export interface ImportResult {
  sheets: SheetResult[];
  fileErrors: string[];
}

const EXPECTED_HEADERS = ["audit id", "original section", "audit checkpoint / question", "applicability", "evidence / verification", "criticality", "result"];
const APPLICABILITY = /^(all|(villa|resort|residency)(\s*\/\s*(villa|resort|residency))*)$/i;

function modeFor(name: string): AuditMode | null {
  if (/pre[\s-]*live/i.test(name)) return "prelive";
  if (/live/i.test(name)) return "live";
  return null;
}

function prelivScope(h: string): QuestionScope | null {
  const v = h.toUpperCase();
  if (v === "GENERAL / PROPERTY LEVEL") return "property";
  if (v.startsWith("BEDROOM – PER SAMPLED ROOM") || v.startsWith("BEDROOM - PER SAMPLED ROOM")) return "bedroom";
  if (v.startsWith("BATHROOM – PER SAMPLED ROOM") || v.startsWith("BATHROOM - PER SAMPLED ROOM")) return "bathroom";
  if (v === "BEDROOM / ATTACHED OUTDOOR") return "bedroom";
  if (v === "PROPERTY + ROOM WI-FI COVERAGE") return "property_bedroom";
  if (v === "ROOM COVERAGE / 100% SIGN-OFF") return "property";
  return null;
}

export const PL116_PARKED =
  "Parked: the sheet asks for every sellable room to be signed off. The app keeps 50% sampling and asks this once per property until the client decides.";

function parseSheet(sheet: SheetRows, mode: AuditMode): SheetResult {
  const res: SheetResult = {
    sheet: sheet.name,
    mode,
    questions: [],
    counts: { property: 0, bedroom: 0, bathroom: 0, property_bedroom: 0 },
    mysteryExcluded: 0,
    duplicatesSkipped: [],
    dividers: [],
    headerFields: [],
    errors: [],
  };
  const header = (sheet.rows[0] ?? []).map((h) => h.toLowerCase());
  EXPECTED_HEADERS.forEach((h, i) => {
    if (header[i] !== h) res.errors.push({ row: 1, message: `Column ${String.fromCharCode(65 + i)} should be “${h}”, found “${sheet.rows[0]?.[i] ?? ""}”.` });
  });
  if (!header[7]) res.errors.push({ row: 1, message: "Column H (scope) has no header." });
  if (res.errors.length) return res;

  const prefix = mode === "live" ? "MA" : "PL";
  const idPattern = new RegExp(`^${prefix}-\\d{3}$`);
  const seenIds = new Set<string>();
  const seenText = new Map<string, string>();
  let lastQuestionRow = 0;

  sheet.rows.forEach((cells, i) => {
    if (i === 0) return;
    const row = i + 1;
    const [id, section, text, applicability, , criticality, , scopeH, note] = cells;
    if (!cells.some(Boolean)) return;

    if (!id) {
      if (mode === "prelive" && text && i > lastQuestionRow) {
        res.headerFields.push(cells.filter(Boolean).join(" "));
        return;
      }
      res.errors.push({ row, message: "Row has content but no Audit ID." });
      return;
    }
    if (!idPattern.test(id)) {
      if (!text && !scopeH) {
        res.dividers.push(id);
        return;
      }
      res.errors.push({ row, id, message: `Audit ID should look like ${prefix}-001.` });
      return;
    }
    lastQuestionRow = i;
    if (seenIds.has(id)) {
      res.errors.push({ row, id, message: "This Audit ID appears more than once." });
      return;
    }
    seenIds.add(id);

    const problems: string[] = [];
    if (!section) problems.push("section is empty");
    if (!text) problems.push("question text is empty");
    if (!APPLICABILITY.test(applicability ?? "")) problems.push(`applicability “${applicability}” is not All, Villa, Resort or Residency`);
    if (criticality !== "Standard" && criticality !== "Critical") problems.push(`criticality “${criticality}” should be Standard or Critical`);
    if (!scopeH) problems.push("column H scope is empty");

    let scope: QuestionScope | null = null;
    if (mode === "live" && scopeH) {
      if (scopeH.toUpperCase().startsWith("CLIENT DECISION")) {
        res.mysteryExcluded += 1;
        return;
      }
      if (scopeH.toUpperCase().startsWith("RETAIN")) scope = "property";
      else if (scopeH.toUpperCase().startsWith("PROPOSED")) {
        const n = (note ?? "").toUpperCase();
        scope = n.startsWith("BATHROOM") ? "bathroom" : n.startsWith("BEDROOM") ? "bedroom" : null;
        if (!scope) problems.push("room row needs a column I note starting with BEDROOM or BATHROOM");
      } else problems.push(`scope “${scopeH}” is not recognised`);
    } else if (scopeH) {
      scope = prelivScope(scopeH);
      if (!scope) problems.push(`scope “${scopeH}” is not recognised`);
    }

    if (problems.length || !scope) {
      res.errors.push({ row, id, message: problems.join("; ") || "Row could not be read." });
      return;
    }

    const textKey = text.toLowerCase().replace(/\s+/g, " ");
    const firstId = seenText.get(textKey);
    if (firstId) {
      res.duplicatesSkipped.push({ id, keeps: firstId });
      return;
    }
    seenText.set(textKey, id);

    const q: Question = { id, section, text, applicability, criticality: criticality as Question["criticality"], scope, sheetScope: scopeH };
    if (id === "PL-116") q.parked = PL116_PARKED;
    res.questions.push(q);
    res.counts[scope] += 1;
  });

  if (!res.questions.length && !res.errors.length) res.errors.push({ row: 0, message: "No questions found in this sheet." });
  return res;
}

export function validateWorkbook(sheets: SheetRows[]): ImportResult {
  const out: ImportResult = { sheets: [], fileErrors: [] };
  const seen = new Set<AuditMode>();
  for (const s of sheets) {
    const mode = modeFor(s.name);
    if (!mode || s.hidden || !s.rows.some((r) => r.some(Boolean))) continue;
    if (seen.has(mode)) {
      out.fileErrors.push(`More than one ${mode === "live" ? "Live" : "Pre-live"} sheet found (“${s.name}”).`);
      continue;
    }
    seen.add(mode);
    out.sheets.push(parseSheet(s, mode));
  }
  if (!out.sheets.length) out.fileErrors.push("No sheet named Live or Pre-live was found in this workbook.");
  return out;
}
