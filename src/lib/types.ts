import type { AuditStatus } from "./status";

export type Role = "admin" | "auditor" | "qc";
export type Result = "pass" | "partial" | "fail" | "na";
/** property_bedroom: asked once for the property and again in each sampled bedroom (PL-094). */
export type QuestionScope = "property" | "bedroom" | "bathroom" | "property_bedroom";
export type AuditMode = "live" | "prelive";
export type PropertyType = "villa" | "resort" | "residency";

export function propertyTypeLabel(type: PropertyType): string {
  if (type === "villa") return "Villa";
  if (type === "residency") return "Residency";
  return "Resort";
}

export interface User {
  id: string;
  name: string;
  role: Role;
  email: string;
  city: string;
}

export interface Property {
  id: string;
  code: string;
  name: string;
  type: PropertyType;
  city: string;
  locality: string;
  managerName: string;
}

export interface Question {
  id: string;
  section: string;
  text: string;
  scope: QuestionScope;
  /** As written in the sheet's Applicability column: All, Villa/Resort, Resort/Residency. */
  applicability: string;
  criticality: "Standard" | "Critical";
  /** Column H as written in the sheet. */
  sheetScope: string;
  /** Set when a client decision is still open for this row. */
  parked?: string;
}

export interface ChecklistVersion {
  id: string;
  mode: AuditMode;
  version: number;
  source: string;
  uploadedAt: string;
  uploadedBy: string;
  questions: Question[];
  headerFields: string[];
}

export interface Room {
  id: string;
  kind: "bedroom" | "bathroom";
  number: number;
  /** Optional name the auditor adds, e.g. "Ground floor, garden view". */
  note: string;
}

export interface Answer {
  result?: Result;
  /** When the answer was last selected. Rework checks this against the rejection time. */
  resultAt?: string;
  photoId?: string;
  photoAt?: string;
  updatedAt: string;
}

export interface Closing {
  photoId?: string;
  photoAt?: string;
  signatureId?: string;
  signatureAt?: string;
  managerName: string;
  updatedAt?: string;
}

export interface QcRound {
  round: number;
  reviewerId: string;
  decision: "accepted" | "rejected";
  reason?: string;
  flagged: string[];
  at: string;
}

export interface GpsFix {
  lat: number;
  lng: number;
  accuracy?: number;
  at: string;
}

export interface HistoryEntry {
  status: AuditStatus;
  at: string;
  by: string;
}

export interface Audit {
  id: string;
  code: string;
  propertyId: string;
  mode: AuditMode;
  /** The checklist version the audit was created with. Later uploads do not change it. */
  checklistVersionId: string;
  cycle: string;
  status: AuditStatus;
  auditorId?: string;
  qcId?: string;
  createdAt: string;
  updatedAt: string;
  history: HistoryEntry[];
  startedAt?: string;
  submittedAt?: string;
  completedAt?: string;
  gps?: GpsFix;
  gpsNote?: string;
  /** Typed by the auditor on site. Null until entered. */
  bedroomsTotal: number | null;
  bathroomsTotal: number | null;
  rooms: Room[];
  roomsConfirmedAt?: string;
  answers: Record<string, Answer>;
  closing: Closing;
  qcRounds: QcRound[];
  /** Items QC marked in the latest rejection. Rework shows only these. */
  reworkItems: string[];
  /** Answers as they were when QC rejected, so rework can show "before". */
  reworkBefore: Record<string, Answer>;
}

export interface AppState {
  version: number;
  currentUserId: string | null;
  users: User[];
  properties: Property[];
  checklists: ChecklistVersion[];
  audits: Audit[];
  /** Supabase only: accounts that exist but have no role yet. */
  pendingUsers?: { id: string; name: string; email: string }[];
}
