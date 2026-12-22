import { appliesTo, isPropertyScope, isRoomScope } from "./checklist";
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
 * sample across the property. Who selects the sample is parked, so the auditor sees the
 * suggestion and can swap rooms before confirming.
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

export function propertyItems(property: Property, questions: Question[]): Item[] {
  return questions
    .filter((q) => isPropertyScope(q) && appliesTo(q.applicability, property.type))
    .map((q) => ({ key: propertyKey(q.id), question: q }));
}

export function itemsForRoom(property: Property, questions: Question[], room: Room, audit?: Audit): Item[] {
  const sampled = !audit || audit.rooms.some((r) => r.id === room.id);
  return questions
    .filter((q) => {
      if (!appliesTo(q.applicability, property.type)) return false;
      if (!sampled) return q.id === "PL-116" && room.kind === "bedroom";
      return isRoomScope(q, room.kind);
    })
    .map((q) => ({ key: roomKey(room.id, q.id), question: q, room }));
}

/** Sampled rooms, plus every other bedroom when PL-116 must be signed off for each sellable room. */
export function roomsToCheck(audit: Audit, questions: Question[]): Room[] {
  const needsEveryBedroom = questions.some((q) => q.id === "PL-116");
  if (!needsEveryBedroom || audit.bedroomsTotal === null) return audit.rooms;
  const bedrooms: Room[] = [];
  for (let n = 1; n <= audit.bedroomsTotal; n++) {
    const sampled = audit.rooms.find((r) => r.kind === "bedroom" && r.number === n);
    bedrooms.push(sampled ?? { id: roomId("bedroom", n), kind: "bedroom", number: n, note: "PL-116 sign-off" });
  }
  return [...bedrooms, ...audit.rooms.filter((r) => r.kind === "bathroom")];
}

export function roomItems(audit: Audit, property: Property, questions: Question[]): Item[] {
  return roomsToCheck(audit, questions).flatMap((room) => itemsForRoom(property, questions, room, audit));
}

export function allItems(audit: Audit, property: Property, questions: Question[]): Item[] {
  return [...propertyItems(property, questions), ...roomItems(audit, property, questions)];
}

/** Groups items by the sheet's section, keeping sheet order. */
export function bySection(items: Item[]): { section: string; items: Item[] }[] {
  const groups: { section: string; items: Item[] }[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last.section === item.question.section) last.items.push(item);
    else {
      const existing = groups.find((g) => g.section === item.question.section);
      if (existing) existing.items.push(item);
      else groups.push({ section: item.question.section, items: [item] });
    }
  }
  return groups;
}

/** Decode any item key into something a person can read. */
export function describeKey(audit: Audit, questions: Question[], key: string): { title: string; where: string; questionId?: string } {
  if (key === CLOSING_PHOTO) return { title: "Closing property photo", where: "Closing" };
  if (key === CLOSING_SIGNATURE) return { title: "Manager signature", where: "Closing" };
  const parts = key.split(":");
  const find = (id: string) => questions.find((q) => q.id === id);
  if (parts[0] === "p") return { title: find(parts[1])?.text ?? parts[1], where: "Property", questionId: parts[1] };
  if (parts[0] === "r") {
    const room = roomsToCheck(audit, questions).find((r) => r.id === parts[1]);
    return { title: find(parts[2])?.text ?? parts[2], where: room ? roomName(room) : parts[1], questionId: parts[2] };
  }
  return { title: key, where: "" };
}

/* ------------------------------------------------------------------ */
/* Completion rules                                                     */
/* ------------------------------------------------------------------ */

/** A photo is required only for Fail and Partial. Pass and N/A need no photo. */
export function photoRequired(result?: Result): boolean {
  return result === "fail" || result === "partial";
}

export function isComplete(a?: Answer): boolean {
  if (!a?.result) return false;
  return !photoRequired(a.result) || Boolean(a.photoId);
}

export function closingComplete(audit: Audit): boolean {
  const c = audit.closing;
  return Boolean(c.photoId && c.signatureId && c.managerName.trim());
}

export function roomsEntered(audit: Audit): boolean {
  return audit.bedroomsTotal !== null && audit.bathroomsTotal !== null;
}

export function progress(audit: Audit, property: Property, questions: Question[]) {
  const items = allItems(audit, property, questions);
  const done = items.filter((i) => isComplete(audit.answers[i.key])).length;
  const closing = closingComplete(audit) ? 1 : 0;
  return { done: done + closing, total: items.length + 1, items: items.length, answered: done };
}

export function submitBlockers(audit: Audit, property: Property, questions: Question[]): string[] {
  const blockers: string[] = [];
  if (!roomsEntered(audit)) blockers.push("Enter the number of bedrooms and bathrooms.");
  else if (!audit.roomsConfirmedAt) blockers.push("Confirm the sampled rooms.");
  const props = propertyItems(property, questions);
  const missingProps = props.filter((i) => !audit.answers[i.key]?.result).length;
  if (missingProps) blockers.push(`${missingProps} property question${missingProps > 1 ? "s" : ""} left.`);
  if (audit.roomsConfirmedAt) {
    for (const room of roomsToCheck(audit, questions)) {
      const missing = itemsForRoom(property, questions, room, audit).filter((i) => !audit.answers[i.key]?.result).length;
      if (missing) blockers.push(`${roomName(room)}: ${missing} question${missing > 1 ? "s" : ""} left.`);
    }
  }
  const keys = new Set(allItems(audit, property, questions).map((i) => i.key));
  const needPhoto = Object.entries(audit.answers).filter(([k, a]) => keys.has(k) && photoRequired(a.result) && !a.photoId).length;
  if (needPhoto) blockers.push(`${needPhoto} Fail or Partial answer${needPhoto > 1 ? "s need" : " needs"} a photo.`);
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

const after = (t: string | undefined, since: string) => Boolean(t && t > since);

/**
 * A marked item is fixed once the auditor selects the answer again after the rejection.
 * If the new answer is Fail or Partial, the photo must also be retaken.
 */
export function isReworkFixed(audit: Audit, key: string): boolean {
  const since = lastRejection(audit)?.at ?? "";
  if (key === CLOSING_PHOTO) return after(audit.closing.photoAt, since);
  if (key === CLOSING_SIGNATURE) return after(audit.closing.signatureAt, since) && Boolean(audit.closing.managerName.trim());
  const a = audit.answers[key];
  if (!a?.result || !after(a.resultAt, since)) return false;
  return !photoRequired(a.result) || after(a.photoAt, since);
}

/** The answer as the rework screen should show it: only what was redone after the rejection. */
export function reworkView(audit: Audit, key: string): Answer | undefined {
  const since = lastRejection(audit)?.at ?? "";
  const a = audit.answers[key];
  if (!a) return undefined;
  return {
    updatedAt: a.updatedAt,
    result: after(a.resultAt, since) ? a.result : undefined,
    resultAt: a.resultAt,
    photoId: after(a.photoAt, since) ? a.photoId : undefined,
    photoAt: a.photoAt,
  };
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
