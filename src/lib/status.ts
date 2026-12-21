/**
 * The single source of truth for audit statuses.
 * created → allocated → in_progress → qc_pending → completed
 *                                         ↘ rework → qc_pending (QC reviews again)
 */
export const AUDIT_STATUSES = [
  "created",
  "allocated",
  "in_progress",
  "qc_pending",
  "rework",
  "completed",
] as const;

export type AuditStatus = (typeof AUDIT_STATUSES)[number];

export const STATUS_LABEL: Record<AuditStatus, string> = {
  created: "Created",
  allocated: "Allocated",
  in_progress: "In progress",
  qc_pending: "QC pending",
  rework: "Rework",
  completed: "Completed",
};

export const STATUS_HINT: Record<AuditStatus, string> = {
  created: "Waiting for an auditor",
  allocated: "Assigned, not started",
  in_progress: "Auditor on site",
  qc_pending: "Waiting for QC review",
  rework: "Sent back to the auditor",
  completed: "QC approved, report ready",
};

const TRANSITIONS: Record<AuditStatus, readonly AuditStatus[]> = {
  created: ["allocated"],
  allocated: ["in_progress", "created"],
  in_progress: ["qc_pending"],
  qc_pending: ["rework", "completed"],
  rework: ["qc_pending"],
  completed: [],
};

export function canTransition(from: AuditStatus, to: AuditStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** "In field" = allocated, in progress, or rework. */
export const IN_FIELD_STATUSES: readonly AuditStatus[] = ["allocated", "in_progress", "rework"];

export function isInField(status: AuditStatus): boolean {
  return IN_FIELD_STATUSES.includes(status);
}

/** The auditor cannot edit an audit while QC has it or after approval. */
export function isLockedForAuditor(status: AuditStatus): boolean {
  return status === "qc_pending" || status === "completed";
}

/** The report exists only after QC approval. */
export function isReportAvailable(status: AuditStatus): boolean {
  return status === "completed";
}

/** Dashboard buckets. Every audit falls in exactly one, so the tiles add up to the total. */
export type DashboardBucket = "not_allocated" | "in_field" | "qc_pending" | "completed";

export function bucketFor(status: AuditStatus): DashboardBucket {
  if (status === "created") return "not_allocated";
  if (isInField(status)) return "in_field";
  if (status === "qc_pending") return "qc_pending";
  return "completed";
}
