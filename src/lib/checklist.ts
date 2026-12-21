import type { PropertyType, Question } from "./types";

/**
 * Pilot subset of the client's Live checklist ("Live Audit - Client Review" sheet).
 * IDs, sections, text, applicability and criticality are copied from the sheet.
 * Mystery-only questions are left out.
 *
 * Skipped on purpose: MA-046 / MA-048 and MA-133 / MA-135 are duplicate rows in the
 * sheet. None of the four are loaded until the client confirms which ID to keep.
 */
export const LIVE_QUESTIONS: Question[] = [
  // Property-level questions (answered once per property). Pilot subset of the 95.
  { id: "MA-011", section: "2. Arrival & Welcome", scope: "property", applicability: "All", criticality: "Standard",
    text: "Was the entrance, driveway, gate and arrival area clean, safe and presentable?" },
  { id: "MA-049", section: "6. Public Areas & Property Upkeep", scope: "property", applicability: "All", criticality: "Standard",
    text: "Were guest routes free from clutter, wet floors, exposed wires and trip hazards?" },
  { id: "MA-051", section: "6. Public Areas & Property Upkeep", scope: "property", applicability: "All", criticality: "Standard",
    text: "Were bulbs working, sockets functional and free of exposed or loose wiring in living/common areas?" },
  { id: "MA-057", section: "6. Public Areas & Property Upkeep", scope: "property", applicability: "All", criticality: "Standard",
    text: "Was Wi-Fi name and connectivity correct, and was usable speed available in guest areas?" },
  { id: "MA-063", section: "7. Cleaning SOP, Tools & Chemicals", scope: "property", applicability: "All", criticality: "Standard",
    text: "Were chemicals stored securely, away from food, linen, amenities and guest access?" },
  { id: "MA-114", section: "11. Maintenance & Physical Functionality", scope: "property", applicability: "All", criticality: "Critical",
    text: "Were visible leaks, dampness, mold, unusual noise or electrical hazards absent?" },
  { id: "MA-122", section: "12. Safety, Security & CCTV", scope: "property", applicability: "All", criticality: "Critical",
    text: "Were fire exits, escape routes and stairways clear and accessible during the audit?" },
  { id: "MA-129", section: "12. Safety, Security & CCTV", scope: "property", applicability: "All", criticality: "Critical",
    text: "Were CCTV cameras visibly operational in approved common/security areas?" },

  // Bedroom questions (repeated for each sampled bedroom).
  { id: "MA-041", section: "5. Room/Villa/Unit Cleanliness", scope: "bedroom", applicability: "All", criticality: "Standard",
    text: "Were windows, mirrors, glass doors and balcony doors free of streaks and fingerprints?" },
  { id: "MA-042", section: "5. Room/Villa/Unit Cleanliness", scope: "bedroom", applicability: "All", criticality: "Standard",
    text: "Were room amenities, toiletries, drinking water, tea/coffee and guest information replenished?" },
  { id: "MA-044", section: "5. Room/Villa/Unit Cleanliness", scope: "bedroom", applicability: "All", criticality: "Standard",
    text: "Were cabinets and drawers clean inside and outside, with no dust or leftover items?" },
  { id: "MA-047", section: "5. Room/Villa/Unit Cleanliness", scope: "bedroom", applicability: "All", criticality: "Standard",
    text: "Was the headboard wiped and clean, with no dust, marks or stains?" },
  { id: "MA-055", section: "6. Public Areas & Property Upkeep", scope: "bedroom", applicability: "All", criticality: "Standard",
    text: "Were curtains stain-free and were blackout curtains available where specified for the room?" },
  { id: "MA-056", section: "6. Public Areas & Property Upkeep", scope: "bedroom", applicability: "All", criticality: "Standard",
    text: "Were walls free from unpleasant odor, visible seepage and damp patches?" },
  { id: "MA-112", section: "11. Maintenance & Physical Functionality", scope: "bedroom", applicability: "All", criticality: "Standard",
    text: "Were AC/HVAC, fans, lights, sockets and switches functional during the stay?" },
  { id: "MA-113", section: "11. Maintenance & Physical Functionality", scope: "bedroom", applicability: "All", criticality: "Standard",
    text: "Was Wi-Fi available and did the shared password/connectivity work?" },

  // Bathroom questions (repeated for each sampled bathroom).
  { id: "MA-039", section: "5. Room/Villa/Unit Cleanliness", scope: "bathroom", applicability: "All", criticality: "Standard",
    text: "Were bathrooms spotless, sanitized and free from hair, residue, unpleasant odor or standing water?" },
  { id: "MA-040", section: "5. Room/Villa/Unit Cleanliness", scope: "bathroom", applicability: "All", criticality: "Standard",
    text: "Were toilets, basins, taps, shower screens, mirrors and fixtures clean and polished?" },
];

/** Pre-live questions are not loaded in this pilot build. */
export const PRELIVE_QUESTIONS: Question[] = [];

export function questionsFor(mode: "live" | "prelive"): Question[] {
  return mode === "live" ? LIVE_QUESTIONS : PRELIVE_QUESTIONS;
}

export function questionById(id: string): Question | undefined {
  return LIVE_QUESTIONS.find((q) => q.id === id) ?? PRELIVE_QUESTIONS.find((q) => q.id === id);
}

/** Applicability from the sheet, matched against the property type. */
export function appliesTo(applicability: string, type: PropertyType): boolean {
  const a = applicability.toLowerCase();
  if (a === "all") return true;
  return a.split("/").some((part) => part.trim() === type || (type === "resort" && part.trim() === "residency"));
}

/** What the client workbook contains, compared with the requirement PDF. */
export const SHEET_SUMMARY = {
  live: {
    sheet: "Live Audit - Client Review",
    rows: 155,
    pdfGeneral: 95,
    pdfRoom: 12,
    sheetGeneral: 95,
    sheetRoom: 12,
    mysteryExcluded: 48,
    bedroomRows: 10,
    bathroomRows: 2,
    notes: [
      "48 mystery-only rows are excluded until the client approves them.",
      "MA-133 and MA-135 are the same question (pool water and chemical balance). Neither is loaded yet.",
      "MA-046 and MA-048 are the same question (room properly aired). Neither is loaded yet.",
      "If both pairs are true duplicates, Live has 94 general and 11 room questions, not 95 and 12.",
      "Room rows are marked “PROPOSED – 50% room sampling” in the sheet.",
    ],
  },
  prelive: {
    sheet: "Pre-Live Checklist",
    rows: 229,
    pdfGeneral: 213,
    pdfRoom: 16,
    sheetGeneral: 212,
    sheetRoom: 14,
    mixedRows: 3,
    notes: [
      "212 rows are general, 14 are bedroom or bathroom, and 3 are partly room (PL-094, PL-116, PL-130).",
      "The PDF says 213 general and 16 room. The totals match (229); the split does not. Not resolved yet.",
      "PL-116 asks for every sellable room to be signed off, which conflicts with 50% sampling.",
    ],
  },
} as const;
