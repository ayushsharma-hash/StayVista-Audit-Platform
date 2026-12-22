"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ClosingFields } from "@/components/closing-fields";
import { QuestionCard } from "@/components/question-card";
import { Shell } from "@/components/shell";
import { Assumption, Button, Card, Icon, Notice, ProgressBar, ResultPill, StatusBadge, cx, formatDate, inputClass } from "@/components/ui";
import {
  allItems,
  bySection,
  closingComplete,
  defaultPicks,
  isComplete,
  itemsForRoom,
  progress,
  propertyItems,
  roomName,
  roomsToCheck,
  roomsEntered,
  sampleSize,
  submitBlockers,
  tally,
} from "@/lib/audit";
import { confirmRooms, reopenRooms, setAnswer, setRoomPicks, setRoomTotals, startAudit, submitAudit } from "@/lib/actions";
import { checklistFor, MODE_LABEL } from "@/lib/checklist";
import { useStore } from "@/lib/store";
import { propertyTypeLabel, type Audit, type GpsFix, type Property, type Question, type Result } from "@/lib/types";

type Step = "rooms" | "property" | "roomqs" | "closing" | "submit";
const STEPS: { id: Step; label: string }[] = [
  { id: "rooms", label: "Rooms" },
  { id: "property", label: "Property" },
  { id: "roomqs", label: "Room checks" },
  { id: "closing", label: "Closing" },
  { id: "submit", label: "Submit" },
];

export default function AuditFlowPage() {
  return (
    <Shell roles={["auditor"]} wide={false}>
      <AuditFlow />
    </Shell>
  );
}

function AuditFlow() {
  const { id } = useParams<{ id: string }>();
  const { audit: getAudit, property: getProperty, me, questionsFor } = useStore();
  const router = useRouter();
  const audit = getAudit(id);
  const property = audit ? getProperty(audit.propertyId) : undefined;

  useEffect(() => {
    if (audit?.status === "rework") router.replace(`/auditor/audits/${audit.id}/rework`);
  }, [audit?.status, audit?.id, router]);

  if (!audit || !property || audit.auditorId !== me?.id) {
    return (
      <Notice title="Audit not found">
        This audit isn’t assigned to you.{" "}
        <Link className="font-medium text-brand" href="/auditor">
          Back to my audits
        </Link>
      </Notice>
    );
  }
  const qs = questionsFor(audit);

  if (audit.status === "allocated") return <StartScreen audit={audit} property={property} qs={qs} />;
  if (audit.status === "qc_pending" || audit.status === "completed") return <LockedScreen audit={audit} property={property} qs={qs} />;
  if (audit.status !== "in_progress") return null;
  return <InProgress audit={audit} property={property} qs={qs} />;
}

type P = { audit: Audit; property: Property; qs: Question[] };

/* ------------------------------------------------------------------ */

function AuditHeader({ audit, property }: { audit: Audit; property: Property }) {
  const { state } = useStore();
  const cl = checklistFor(state, audit);
  return (
    <div className="mb-5">
      <Link href="/auditor" className="inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-ink">
        <Icon name="chevron-left" className="h-4 w-4" /> My audits
      </Link>
      <div className="mt-2 flex items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-[26px] leading-tight text-ink">{property.name}</h1>
          <p className="mt-0.5 text-sm text-muted">
            {property.code} · {property.locality} · {MODE_LABEL[audit.mode]} audit · {audit.cycle}
            {cl && ` · Checklist v${cl.version}`}
          </p>
        </div>
        <StatusBadge status={audit.status} className="mt-1" />
      </div>
    </div>
  );
}

function StartScreen({ audit, property, qs }: P) {
  const { update, me } = useStore();
  const [locating, setLocating] = useState(false);
  const items = propertyItems(property, qs).length;

  function begin() {
    if (!me) return;
    const go = (gps?: GpsFix, note?: string) => {
      update((s) => startAudit(s, audit.id, me.id, gps, note));
      setLocating(false);
    };
    if (!("geolocation" in navigator)) return go(undefined, "Location not available on this device");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => go({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy), at: new Date().toISOString() }),
      (err) => go(undefined, err.code === err.PERMISSION_DENIED ? "Location permission denied" : "Location unavailable"),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  }

  return (
    <>
      <AuditHeader audit={audit} property={property} />
      <Card className="p-5">
        <h2 className="font-serif text-xl text-ink">Before you start</h2>
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div>
            <dt className="text-muted">Property type</dt>
            <dd className="font-medium text-ink">{propertyTypeLabel(property.type)}</dd>
          </div>
          <div>
            <dt className="text-muted">Property manager</dt>
            <dd className="font-medium text-ink">{property.managerName}</dd>
          </div>
        </dl>
        <ol className="mt-5 space-y-2 border-t border-line pt-4 text-[14px] text-ink">
          <li>1. Count the bedrooms and bathrooms on site, then confirm the sampled rooms.</li>
          <li>2. Answer {items} property questions.</li>
          <li>3. Check each sampled bedroom and bathroom. On a Pre-live audit, PL-116 is answered in every bedroom.</li>
          <li>4. Closing photo and the manager’s signature, then submit.</li>
        </ol>
        <p className="mt-4 text-xs text-muted">A photo is needed for every Fail or Partial answer. Pass and N/A need no photo.</p>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
          <Icon name="pin" className="h-4 w-4" /> Your location and the start time are recorded when you start.
        </p>
        <Button size="lg" className="mt-5 w-full" onClick={begin} disabled={locating}>
          {locating ? "Getting location…" : "Start audit"}
        </Button>
      </Card>
    </>
  );
}

function LockedScreen({ audit, property, qs }: P) {
  const t = tally(audit, allItems(audit, property, qs));
  return (
    <>
      <AuditHeader audit={audit} property={property} />
      <Card className="p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
            <Icon name={audit.status === "completed" ? "check" : "lock"} />
          </span>
          <div>
            <p className="font-serif text-lg text-ink">{audit.status === "completed" ? "Approved by QC" : "Submitted. QC is reviewing."}</p>
            <p className="text-sm text-muted">
              {audit.status === "completed"
                ? `Approved ${formatDate(audit.completedAt, true)}. No further changes.`
                : `Sent ${formatDate(audit.submittedAt, true)}. You can’t edit while QC has it. If anything is sent back, it shows up under Rework.`}
            </p>
          </div>
        </div>
        <ResultGrid t={t} />
      </Card>
    </>
  );
}

function ResultGrid({ t }: { t: Record<Result, number> }) {
  return (
    <div className="mt-5 grid grid-cols-4 gap-2 text-center">
      {(["pass", "partial", "fail", "na"] as Result[]).map((r) => (
        <div key={r} className="rounded-xl bg-canvas px-2 py-3">
          <p className="font-serif text-2xl text-ink">{t[r]}</p>
          <ResultPill result={r} className="mt-1" />
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function InProgress({ audit, property, qs }: P) {
  const [step, setStep] = useState<Step>(audit.roomsConfirmedAt ? "property" : "rooms");
  const prog = progress(audit, property, qs);
  const idx = STEPS.findIndex((s) => s.id === step);

  const stepDone: Record<Step, boolean> = {
    rooms: Boolean(audit.roomsConfirmedAt),
    property: propertyItems(property, qs).every((i) => isComplete(audit.answers[i.key])),
    roomqs: Boolean(audit.roomsConfirmedAt) && roomsToCheck(audit, qs).every((r) => itemsForRoom(property, qs, r, audit).every((i) => isComplete(audit.answers[i.key]))),
    closing: closingComplete(audit),
    submit: false,
  };

  function go(s: Step) {
    setStep(s);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <>
      <AuditHeader audit={audit} property={property} />

      <div className="sticky top-14 z-20 -mx-4 mb-5 border-b border-line bg-canvas/95 px-4 pb-3 pt-2 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border sm:px-4">
        <div className="mb-2 flex items-center justify-between text-xs text-muted">
          <span>
            {prog.done} of {prog.total} done
          </span>
          {audit.gps ? (
            <span className="inline-flex items-center gap-1">
              <Icon name="pin" className="h-3.5 w-3.5" /> Location recorded
            </span>
          ) : (
            <span>{audit.gpsNote ?? "No location"}</span>
          )}
        </div>
        <ProgressBar value={prog.done} total={prog.total} />
        <div className="mt-3 flex gap-1.5 overflow-x-auto">
          {STEPS.map((s, i) => (
            <button
              key={s.id}
              type="button"
              onClick={() => go(s.id)}
              className={cx(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors",
                step === s.id ? "bg-brand text-white" : stepDone[s.id] ? "bg-pass-soft text-pass" : "bg-white text-muted",
              )}
            >
              {stepDone[s.id] && step !== s.id ? <Icon name="check" className="h-3.5 w-3.5" /> : <span>{i + 1}</span>}
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {step === "rooms" && <RoomsStep audit={audit} onDone={() => go("property")} />}
      {step === "property" && <PropertyStep audit={audit} property={property} qs={qs} />}
      {step === "roomqs" && <RoomChecksStep audit={audit} property={property} qs={qs} onNeedRooms={() => go("rooms")} />}
      {step === "closing" && (
        <div className="space-y-3">
          <h2 className="font-serif text-xl text-ink">Closing</h2>
          <p className="-mt-1 text-sm text-muted">Last step before you submit.</p>
          <ClosingFields audit={audit} />
        </div>
      )}
      {step === "submit" && <SubmitStep audit={audit} property={property} qs={qs} onJump={go} />}

      {step !== "submit" && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-3xl gap-2">
            <Button variant="secondary" className="w-28" disabled={idx === 0} onClick={() => go(STEPS[idx - 1].id)}>
              Back
            </Button>
            <Button className="flex-1" onClick={() => go(STEPS[idx + 1].id)} disabled={step === "rooms" && !audit.roomsConfirmedAt}>
              Next: {STEPS[idx + 1].label}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------------- Step 1: rooms ---------------- */

function CountInput({ label, value, onChange }: { label: string; value: number | null; onChange: (n: number | null) => void }) {
  const [text, setText] = useState(value === null ? "" : String(value));
  useEffect(() => setText(value === null ? "" : String(value)), [value]);
  return (
    <label className="block">
      <span className="text-sm font-medium text-ink">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={40}
        value={text}
        placeholder="Type the count"
        onChange={(e) => {
          setText(e.target.value);
          const n = e.target.value === "" ? null : Number(e.target.value);
          onChange(n === null || Number.isNaN(n) ? null : n);
        }}
        className={cx(inputClass, "h-12 text-lg font-semibold")}
        aria-label={label}
      />
    </label>
  );
}

function RoomsStep({ audit, onDone }: { audit: Audit; onDone: () => void }) {
  const { update } = useStore();
  const confirmed = Boolean(audit.roomsConfirmedAt);
  const entered = roomsEntered(audit);
  const bedPicks = audit.rooms.filter((r) => r.kind === "bedroom").map((r) => r.number);
  const bathPicks = audit.rooms.filter((r) => r.kind === "bathroom").map((r) => r.number);
  const notes = Object.fromEntries(audit.rooms.map((r) => [r.id, r.note]));
  const bedTotal = audit.bedroomsTotal ?? 0;
  const bathTotal = audit.bathroomsTotal ?? 0;
  const bedNeed = sampleSize(bedTotal);
  const bathNeed = sampleSize(bathTotal);
  const ready = entered && bedPicks.length === bedNeed && bathPicks.length === bathNeed;
  const hasRoomAnswers = Object.keys(audit.answers).some((k) => k.startsWith("r:"));

  function toggle(kind: "bedroom" | "bathroom", n: number) {
    const cur = kind === "bedroom" ? bedPicks : bathPicks;
    const need = kind === "bedroom" ? bedNeed : bathNeed;
    let next = cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n];
    if (next.length > need) next = next.slice(1); // swap: drop the oldest pick
    update((s) => setRoomPicks(s, audit.id, kind === "bedroom" ? next : bedPicks, kind === "bathroom" ? next : bathPicks, notes));
  }

  function setNote(roomId: string, value: string) {
    update((s) => setRoomPicks(s, audit.id, bedPicks, bathPicks, { ...notes, [roomId]: value }));
  }

  if (confirmed) {
    return (
      <Card className="p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-serif text-xl text-ink">Sampled rooms</h2>
          {!hasRoomAnswers && (
            <Button variant="ghost" size="sm" onClick={() => update((s) => reopenRooms(s, audit.id))}>
              Change
            </Button>
          )}
        </div>
        <p className="mt-1 text-sm text-muted">
          {bedPicks.length} of {bedTotal} bedrooms and {bathPicks.length} of {bathTotal} bathrooms. Confirmed {formatDate(audit.roomsConfirmedAt, true)}.
        </p>
        <ul className="mt-4 divide-y divide-line rounded-xl border border-line">
          {audit.rooms.map((r) => (
            <li key={r.id} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
              <span className="font-medium text-ink">{roomName(r)}</span>
              <span className="text-muted">{r.note || "—"}</span>
            </li>
          ))}
        </ul>
        {hasRoomAnswers && <p className="mt-3 text-xs text-muted">Rooms are locked because room checks have started.</p>}
        <Button className="mt-5 w-full" onClick={onDone}>
          Continue to property questions
        </Button>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <h2 className="font-serif text-xl text-ink">How many bedrooms and bathrooms?</h2>
        <p className="mt-1 text-sm text-muted">Count them on site and type both numbers. The auditor enters these; they are not set when the property is added.</p>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <CountInput label="Bedrooms" value={audit.bedroomsTotal} onChange={(n) => update((s) => setRoomTotals(s, audit.id, n, audit.bathroomsTotal))} />
          <CountInput label="Bathrooms" value={audit.bathroomsTotal} onChange={(n) => update((s) => setRoomTotals(s, audit.id, audit.bedroomsTotal, n))} />
        </div>
        <p className="mt-2 text-xs text-muted">Up to 40 each.</p>
      </Card>

      {entered ? (
        <Card className="p-5">
          <h2 className="font-serif text-xl text-ink">Rooms to check</h2>
          <p className="mt-1 text-sm text-muted">Half of the bedrooms and half of the bathrooms, rounded up. Tap a room to swap it in. On a Pre-live audit, every bedroom still gets the PL-116 sign-off question.</p>
          <RoomPicker label="Bedrooms" total={bedTotal} picks={bedPicks} need={bedNeed} onToggle={(n) => toggle("bedroom", n)} />
          <RoomPicker label="Bathrooms" total={bathTotal} picks={bathPicks} need={bathNeed} onToggle={(n) => toggle("bathroom", n)} />

          {audit.rooms.length > 0 && (
            <div className="mt-5 space-y-2">
              <p className="text-sm font-medium text-ink">Room names (optional)</p>
              {audit.rooms.map((r) => (
                <div key={r.id} className="flex items-center gap-3">
                  <span className="w-24 shrink-0 text-sm text-muted">{roomName(r)}</span>
                  <input
                    className={cx(inputClass, "mt-0 h-10")}
                    defaultValue={r.note}
                    placeholder="e.g. Ground floor, garden view"
                    onBlur={(e) => e.target.value !== r.note && setNote(r.id, e.target.value)}
                  />
                </div>
              ))}
            </div>
          )}

          <Assumption className="mt-4">
            The app suggests every other room (1, 3, 5 …) so the sample is spread out. The auditor can swap rooms, then confirms. Who selects the sample is still to be decided.
          </Assumption>

          <Button
            size="lg"
            className="mt-5 w-full"
            disabled={!ready}
            onClick={() => {
              update((s) => confirmRooms(s, audit.id));
              onDone();
            }}
          >
            Confirm {bedPicks.length + bathPicks.length} rooms
          </Button>
          {!ready && (
            <p className="mt-2 text-center text-xs text-muted">
              Pick {bedNeed} bedroom{bedNeed === 1 ? "" : "s"} and {bathNeed} bathroom{bathNeed === 1 ? "" : "s"}.
            </p>
          )}
          {ready && (bedPicks.join() !== defaultPicks(bedTotal).join() || bathPicks.join() !== defaultPicks(bathTotal).join()) && (
            <p className="mt-2 text-center text-xs text-muted">You changed the suggested rooms. That’s fine.</p>
          )}
        </Card>
      ) : (
        <p className="px-1 text-sm text-muted">The rooms to check appear once both counts are entered.</p>
      )}
    </div>
  );
}

function RoomPicker({ label, total, picks, need, onToggle }: { label: string; total: number; picks: number[]; need: number; onToggle: (n: number) => void }) {
  return (
    <div className="mt-5">
      <div className="mb-2 flex items-baseline justify-between">
        <p className="text-sm font-medium text-ink">{label}</p>
        <p className={cx("text-xs", picks.length === need ? "text-pass" : "text-muted")}>
          {picks.length} of {need} chosen · {total} in total
        </p>
      </div>
      {total === 0 ? (
        <p className="text-sm text-muted">None.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
            const on = picks.includes(n);
            return (
              <button
                key={n}
                type="button"
                onClick={() => onToggle(n)}
                aria-pressed={on}
                aria-label={`${label.slice(0, -1)} ${n}`}
                className={cx(
                  "h-11 min-w-11 rounded-xl border px-3 text-[15px] font-semibold transition-colors",
                  on ? "border-brand bg-brand text-white" : "border-line bg-canvas text-ink hover:border-ink/30",
                )}
              >
                {n}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ---------------- Step 2: property ---------------- */

function useAnswerHandlers(audit: Audit) {
  const { update } = useStore();
  return {
    onResult: (key: string, r: Result) => update((s) => setAnswer(s, audit.id, key, { result: r })),
    onPhoto: (key: string, id: string) => update((s) => setAnswer(s, audit.id, key, { photoId: id })),
  };
}

function PropertyStep({ audit, property, qs }: P) {
  const items = propertyItems(property, qs);
  const groups = useMemo(() => bySection(items), [items]);
  const h = useAnswerHandlers(audit);
  const firstOpen = groups.find((g) => g.items.some((i) => !isComplete(audit.answers[i.key])))?.section ?? groups[0]?.section;
  const [open, setOpen] = useState<string | undefined>(firstOpen);
  const done = items.filter((i) => isComplete(audit.answers[i.key])).length;

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="font-serif text-xl text-ink">Property questions</h2>
        <p className="text-sm text-muted">
          {done} of {items.length}
        </p>
      </div>
      <p className="-mt-1 text-sm text-muted">Answered once for the whole property, grouped as in the checklist.</p>
      {groups.map((g, gi) => {
        const d = g.items.filter((i) => isComplete(audit.answers[i.key])).length;
        const complete = d === g.items.length;
        const isOpen = open === g.section;
        return (
          <section key={g.section} className="rounded-2xl border border-line bg-white/60">
            <button
              type="button"
              onClick={() => setOpen(isOpen ? undefined : g.section)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
              aria-expanded={isOpen}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium text-ink">{g.section.replace(/^\d+\.\s*/, "")}</span>
                <span className={cx("text-xs", complete ? "text-pass" : "text-muted")}>{complete ? "Done" : `${d} of ${g.items.length}`}</span>
              </span>
              <Icon name="chevron-right" className={cx("h-5 w-5 shrink-0 text-muted transition-transform", isOpen && "rotate-90")} />
            </button>
            {isOpen && (
              <div className="space-y-3 px-2 pb-3 sm:px-3">
                {g.items.map((item, i) => (
                  <QuestionCard
                    key={item.key}
                    auditId={audit.id}
                    item={item}
                    index={i + 1}
                    answer={audit.answers[item.key]}
                    onResult={(r) => h.onResult(item.key, r)}
                    onPhoto={(id) => h.onPhoto(item.key, id)}
                  />
                ))}
                {groups[gi + 1] && (
                  <Button
                    variant="secondary"
                    className="w-full"
                    onClick={() => {
                      setOpen(groups[gi + 1].section);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    Next section: {groups[gi + 1].section.replace(/^\d+\.\s*/, "")}
                  </Button>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

/* ---------------- Step 3: room checks ---------------- */

function RoomChecksStep({ audit, property, qs, onNeedRooms }: P & { onNeedRooms: () => void }) {
  const rooms = roomsToCheck(audit, qs);
  const [roomId, setRoomId] = useState(rooms[0]?.id);
  const h = useAnswerHandlers(audit);
  const room = rooms.find((r) => r.id === roomId) ?? rooms[0];

  if (!audit.roomsConfirmedAt) {
    return (
      <Notice title="Confirm the sampled rooms first">
        <Button variant="secondary" size="sm" className="mt-2" onClick={onNeedRooms}>
          Go to rooms
        </Button>
      </Notice>
    );
  }
  if (!room) return <Notice title="No rooms sampled">No bedrooms or bathrooms were entered for this property.</Notice>;

  const items = itemsForRoom(property, qs, room, audit);
  const roomIdx = rooms.findIndex((r) => r.id === room.id);
  const next = rooms[roomIdx + 1];

  return (
    <div className="space-y-3">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {rooms.map((r) => {
          const ri = itemsForRoom(property, qs, r, audit);
          const d = ri.filter((i) => isComplete(audit.answers[i.key])).length;
          const complete = d === ri.length;
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => setRoomId(r.id)}
              className={cx("shrink-0 rounded-xl border px-3 py-2 text-left transition-colors", r.id === room.id ? "border-brand bg-white shadow-card" : "border-line bg-white/60")}
            >
              <span className="block text-[13px] font-semibold text-ink">{roomName(r)}</span>
              <span className={cx("block text-[11px]", complete ? "text-pass" : "text-muted")}>{complete ? "Done" : `${d}/${ri.length}`}</span>
            </button>
          );
        })}
      </div>

      <div className="pt-1">
        <h2 className="font-serif text-xl text-ink">{roomName(room)}</h2>
        <p className="text-sm text-muted">{room.note || "Answers for this room only."}</p>
      </div>
      {items.map((item, i) => (
        <QuestionCard
          key={item.key}
          auditId={audit.id}
          item={item}
          index={i + 1}
          answer={audit.answers[item.key]}
          onResult={(r) => h.onResult(item.key, r)}
          onPhoto={(id) => h.onPhoto(item.key, id)}
        />
      ))}
      {next && (
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => {
            setRoomId(next.id);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          Next room: {roomName(next)}
        </Button>
      )}
    </div>
  );
}

/* ---------------- Step 5: submit ---------------- */

function SubmitStep({ audit, property, qs, onJump }: P & { onJump: (s: Step) => void }) {
  const { update, me } = useStore();
  const router = useRouter();
  const blockers = submitBlockers(audit, property, qs);
  const t = tally(audit, allItems(audit, property, qs));
  const [sending, setSending] = useState(false);

  function submit() {
    if (!me) return;
    setSending(true);
    update((s) => submitAudit(s, audit.id, me.id));
    router.push("/auditor");
  }

  return (
    <Card className="p-5">
      <h2 className="font-serif text-xl text-ink">Review and submit</h2>
      <ResultGrid t={t} />

      {blockers.length > 0 ? (
        <div className="mt-5">
          <p className="text-sm font-medium text-ink">Still to do</p>
          <ul className="mt-2 space-y-1.5">
            {blockers.map((b) => (
              <li key={b} className="flex gap-2 text-sm text-ink/85">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-partial" />
                {b}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => onJump("rooms")}>
              Rooms
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onJump("property")}>
              Property
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onJump("roomqs")}>
              Room checks
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onJump("closing")}>
              Closing
            </Button>
          </div>
        </div>
      ) : (
        <Notice tone="success" className="mt-5" title="Everything is in.">
          After you submit, QC reviews the whole audit. You can’t edit it while QC has it.
        </Notice>
      )}

      <Button size="lg" className="mt-5 w-full" disabled={blockers.length > 0 || sending} onClick={submit}>
        Submit to QC
      </Button>
    </Card>
  );
}
