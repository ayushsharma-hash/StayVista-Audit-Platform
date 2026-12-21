import type { AuditStatus } from "./status";

export type Role = "admin" | "auditor" | "qc";
export type Result = "pass" | "partial" | "fail" | "na";
export type QuestionScope = "property" | "bedroom" | "bathroom";
export type AuditMode = "live" | "prelive";
export type PropertyType = "villa" | "resort";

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
  bedrooms: number;
  bathrooms: number;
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
  photoId?: string;
  updatedAt: string;
}

export interface Closing {
  photoId?: string;
  signatureId?: string;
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
  bedroomsTotal: number;
  bathroomsTotal: number;
  rooms: Room[];
  roomsConfirmedAt?: string;
  answers: Record<string, Answer>;
  closing: Closing;
  qcRounds: QcRound[];
  /** Items QC marked in the latest rejection. Rework shows only these. */
  reworkItems: string[];
  /** Answers as they were when QC rejected, so rework can show "before". */
  reworkBefore: Record<string, Answer>;
  reworkClosingBefore?: Closing;
}

export interface AppState {
  version: number;
  currentUserId: string | null;
  users: User[];
  properties: Property[];
  audits: Audit[];
}
