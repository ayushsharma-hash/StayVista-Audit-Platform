import { appliesTo, questionById, questionsFor } from "./checklist";
import type { Answer, Audit, Property, Question, Result, Room } from "./types";

/* ------------------------------------------------------------------ */
/* Room sampling                                                        */
/* ------------------------------------------------------------------ */

/** 50% of the rooms, rounded up. From the requirement PDF. */
export function sampleSize(total: number): number {
  return Math.ceil(Math.max(0, Math.floor(total)) / 2);
}

/**
 * ASSUMPTION: the default sample is every other room (1, 3, 5 …), which spreads the
 * sample across the property. The PDF does not say how rooms are chosen, so the auditor
 * sees the suggestion and can swap rooms before confirming.
 */
export function defaultPicks(total: number): number[] {
  const k = sampleSize(total);
  const picks: number[] = [];
  for (let n = 1; n <= total && picks.length < k; n += 2) picks.push(n);
  for (let n = 2; n <= total && picks.length < k; n += 2) picks.push(n);
  return picks.sort((a, b) => a - b);
}

export function roomId(kind: Room["kind"], n: number): string {
  return `${kind === "bedroom" ? "bed" : "bath"}-${n}`;
}

export function buildRooms(bedPicks: number[], bathPicks: number[], notes: Record<string, string> = {}): Room[] {
  return [
    ...bedPicks.map((n) => ({ id: roomId("bedroom", n), kind: "bedroom" as const, number: n, note: notes[roomId("bedroom", n)] ?? "" })),
    ...bathPicks.map((n) => ({ id: roomId("bathroom", n), kind: "bathroom" as const, number: n, note: notes[roomId("bathroom", n)] ?? "" })),
  ];
}

export function roomName(room: Pick<Room, "kind" | "number">): string {
  return `${room.kind === "bedroom" ? "Bedroom" : "Bathroom"} ${room.number}`;
}

/* ------------------------------------------------------------------ */
/* Items                                                                */
/* ------------------------------------------------------------------ */

export const CLOSING_PHOTO = "c:photo";
export const CLOSING_SIGNATURE = "c:signature";

export interface Item {
  key: string;
  question: Question;
  room?: Room;
}

export const propertyKey = (qid: string) => `p:${qid}`;
export const roomKey = (rid: string, qid: string) => `r:${rid}:${qid}`;

export function propertyItems(audit: Audit, property: Property): Item[] {
  return questionsFor(audit.mode)
    .filter((q) => q.scope === "property" && appliesTo(q.applicability, property.type))
    .map((q) => ({ key: propertyKey(q.id), question: q }));
}

export function itemsForRoom(audit: Audit, property: Property, room: Room): Item[] {
  return questionsFor(audit.mode)
    .filter((q) => q.scope === room.kind && appliesTo(q.applicability, property.type))
    .map((q) => ({ key: roomKey(room.id, q.id), question: q, room }));
}

export function roomItems(audit: Audit, property: Property): Item[] {
  return audit.rooms.flatMap((room) => itemsForRoom(audit, property, room));
}

export function allItems(audit: Audit, property: Property): Item[] {
  return [...propertyItems(audit, property), ...roomItems(audit, property)];
}

/** Decode any item key into something a person can read. */
export function describeKey(audit: Audit, key: string): { title: string; where: string; questionId?: string } {
  if (key === CLOSING_PHOTO) return { title: "Closing property photo", where: "Closing" };
  if (key === CLOSING_SIGNATURE) return { title: "Manager signature", where: "Closing" };
  const parts = key.split(":");
  if (parts[0] === "p") {
    const q = questionById(parts[1]);
    return { title: q?.text ?? parts[1], where: "Property", questionId: parts[1] };
  }
  if (parts[0] === "r") {
    const room = audit.rooms.find((r) => r.id === parts[1]);
    const q = questionById(parts[2]);
    return { title: q?.text ?? parts[2], where: room ? roomName(room) : parts[1], questionId: parts[2] };
  }
  return { title: key, where: "" };
}

/* ------------------------------------------------------------------ */
/* Completion rules                                                     */
/* ------------------------------------------------------------------ */

/**
 * ASSUMPTION: every answer needs its photo, except N/A. The sheets do not mark
 * photos as required, so this pilot treats one photo per question as the default.
 */
export function isComplete(a?: Answer): boolean {
  if (!a?.result) return false;
  return a.result === "na" || Boolean(a.photoId);
}

export function closingComplete(audit: Audit): boolean {
  const c = audit.closing;
  return Boolean(c.photoId && c.signatureId && c.managerName.trim());
}

export function progress(audit: Audit, property: Property) {
  const items = allItems(audit, property);
  const done = items.filter((i) => isComplete(audit.answers[i.key])).length;
  const closing = closingComplete(audit) ? 1 : 0;
  return { done: done + closing, total: items.length + 1, items: items.length, answered: done };
}

export function submitBlockers(audit: Audit, property: Property): string[] {
  const blockers: string[] = [];
  if (!audit.roomsConfirmedAt) blockers.push("Confirm the sampled rooms.");
  const props = propertyItems(audit, property);
  const missingProps = props.filter((i) => !isComplete(audit.answers[i.key])).length;
  if (missingProps) blockers.push(`${missingProps} property question${missingProps > 1 ? "s" : ""} need an answer and photo.`);
  if (audit.roomsConfirmedAt) {
    for (const room of audit.rooms) {
      const missing = itemsForRoom(audit, property, room).filter((i) => !isComplete(audit.answers[i.key])).length;
      if (missing) blockers.push(`${roomName(room)}: ${missing} question${missing > 1 ? "s" : ""} left.`);
    }
  }
  if (!audit.closing.photoId) blockers.push("Take the closing property photo.");
  if (!audit.closing.managerName.trim()) blockers.push("Enter the property manager’s name.");
  if (!audit.closing.signatureId) blockers.push("Get the manager’s signature.");
  return blockers;
}

/* ------------------------------------------------------------------ */
/* Rework                                                               */
/* ------------------------------------------------------------------ */

export function lastRejection(audit: Audit) {
  const r = audit.qcRounds[audit.qcRounds.length - 1];
  return r && r.decision === "rejected" ? r : undefined;
}

/** A flagged item is fixed once the auditor re-selects the answer and takes a new photo. */
export function isReworkFixed(audit: Audit, key: string): boolean {
  if (key === CLOSING_PHOTO) return Boolean(audit.closing.photoId);
  if (key === CLOSING_SIGNATURE) return Boolean(audit.closing.signatureId && audit.closing.managerName.trim());
  return isComplete(audit.answers[key]);
}

export function reworkRemaining(audit: Audit): number {
  return audit.reworkItems.filter((k) => !isReworkFixed(audit, k)).length;
}

/* ------------------------------------------------------------------ */
/* Results                                                              */
/* ------------------------------------------------------------------ */

export type Tally = Record<Result, number>;

export function tally(audit: Audit, items: Item[]): Tally {
  const t: Tally = { pass: 0, partial: 0, fail: 0, na: 0 };
  for (const i of items) {
    const r = audit.answers[i.key]?.result;
    if (r) t[r] += 1;
  }
  return t;
}

export const RESULT_LABEL: Record<Result, string> = { pass: "Pass", partial: "Partial", fail: "Fail", na: "N/A" };
export const RESULTS: Result[] = ["pass", "partial", "fail", "na"];
