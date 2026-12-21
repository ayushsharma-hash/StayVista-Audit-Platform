"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { QuestionCard } from "@/components/question-card";
import { Shell } from "@/components/shell";
import { ClosingFields } from "@/components/closing-fields";
import { Assumption, Button, Card, Icon, Notice, ProgressBar, ResultPill, StatusBadge, cx, formatDate, inputClass } from "@/components/ui";
import {
  allItems,
  closingComplete,
  defaultPicks,
  isComplete,
  itemsForRoom,
  progress,
  propertyItems,
  roomName,
  sampleSize,
  submitBlockers,
  tally,
} from "@/lib/audit";
import { confirmRooms, pilotFill, reopenRooms, setAnswer, setRoomPicks, setRoomTotals, startAudit, submitAudit } from "@/lib/actions";
import { useStore } from "@/lib/store";
import type { Audit, GpsFix, Property, Result } from "@/lib/types";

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
  const { audit: getAudit, property: getProperty, me } = useStore();
  const router = useRouter();
  const audit = getAudit(id);
  const property = audit ? getProperty(audit.propertyId) : undefined;

  useEffect(() => {
    if (audit?.status === "rework") router.replace(`/auditor/audits/${audit.id}/rework`);
  }, [audit?.status, audit?.id, router]);

  if (!audit || !property || audit.auditorId !== me?.id) {
    return <Notice title="Audit not found">This audit isn’t assigned to you. <Link className="font-medium text-brand" href="/auditor">Back to my audits</Link></Notice>;
  }

  if (audit.status === "allocated") return <StartScreen audit={audit} property={property} />;
  if (audit.status === "qc_pending" || audit.status === "completed") return <LockedScreen audit={audit} property={property} />;
  if (audit.status !== "in_progress") return null;
  return <InProgress audit={audit} property={property} />;
}

/* ------------------------------------------------------------------ */

function AuditHeader({ audit, property }: { audit: Audit; property: Property }) {
  return (
    <div className="mb-5">
      <Link href="/auditor" className="inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-ink">
        <Icon name="chevron-left" className="h-4 w-4" /> My audits
      </Link>
      <div className="mt-2 flex items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-[26px] leading-tight text-ink">{property.name}</h1>
          <p className="mt-0.5 text-sm text-muted">
            {property.code} · {property.locality} · Live audit · {audit.cycle}
          </p>
        </div>
        <StatusBadge status={audit.status} className="mt-1" />
      </div>
    </div>
  );
}

function StartScreen({ audit, property }: { audit: Audit; property: Property }) {
  const { update, me } = useStore();
  const [locating, setLocating] = useState(false);
  const items = propertyItems(audit, property).length;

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
            <dd className="font-medium text-ink">{property.type === "villa" ? "Villa" : "Resort"}</dd>
          </div>
          <div>
            <dt className="text-muted">Property manager</dt>
            <dd className="font-medium text-ink">{property.managerName}</dd>
          </div>
          <div>
            <dt className="text-muted">Bedrooms on record</dt>
            <dd className="font-medium text-ink">{property.bedrooms}</dd>
          </div>
          <div>
            <dt className="text-muted">Bathrooms on record</dt>
            <dd className="font-medium text-ink">{property.bathrooms}</dd>
          </div>
        </dl>
        <ol className="mt-5 space-y-2 border-t border-line pt-4 text-[14px] text-ink">
          <li>1. Confirm room counts and the sampled rooms.</li>
          <li>2. Answer {items} property questions, each with a photo.</li>
          <li>3. Check each sampled bedroom and bathroom.</li>
          <li>4. Closing photo and the manager’s signature, then submit.</li>
        </ol>
        <p className="mt-4 flex items-center gap-1.5 text-xs text-muted">
          <Icon name="pin" className="h-4 w-4" /> Your location and the start time are recorded when you start.
        </p>
        <Button size="lg" className="mt-5 w-full" onClick={begin} disabled={locating}>
          {locating ? "Getting location…" : "Start audit"}
        </Button>
      </Card>
    </>
  );
}

function LockedScreen({ audit, property }: { audit: Audit; property: Property }) {
  const items = allItems(audit, property);
  const t = tally(audit, items);
  return (
    <>
      <AuditHeader audit={audit} property={property} />
      <Card className="p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-soft text-brand">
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
        <div className="mt-5 grid grid-cols-4 gap-2 text-center">
          {(["pass", "partial", "fail", "na"] as Result[]).map((r) => (
            <div key={r} className="rounded-xl bg-canvas px-2 py-3">
              <p className="font-serif text-2xl text-ink">{t[r]}</p>
              <ResultPill result={r} className="mt-1" />
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

/* ------------------------------------------------------------------ */

function InProgress({ audit, property }: { audit: Audit; property: Property }) {
  const [step, setStep] = useState<Step>(audit.roomsConfirmedAt ? "property" : "rooms");
  const prog = progress(audit, property);
  const idx = STEPS.findIndex((s) => s.id === step);

  const stepDone: Record<Step, boolean> = {
    rooms: Boolean(audit.roomsConfirmedAt),
    property: propertyItems(audit, property).every((i) => isComplete(audit.answers[i.key])),
    roomqs: Boolean(audit.roomsConfirmedAt) && audit.rooms.every((r) => itemsForRoom(audit, property, r).every((i) => isComplete(audit.answers[i.key]))),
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

      {step === "rooms" && <RoomsStep audit={audit} property={property} onDone={() => go("property")} />}
      {step === "property" && <PropertyStep audit={audit} property={property} />}
      {step === "roomqs" && <RoomChecksStep audit={audit} property={property} onNeedRooms={() => go("rooms")} />}
      {step === "closing" && <ClosingStep audit={audit} />}
      {step === "submit" && <SubmitStep audit={audit} property={property} onJump={go} />}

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

function Stepper({ label, value, onChange, disabled }: { label: string; value: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <div>
      <p className="text-sm font-medium text-ink">{label}</p>
      <div className="mt-1.5 flex items-center gap-2">
        <button type="button" disabled={disabled || value <= 0} onClick={() => onChange(value - 1)} className="h-11 w-11 rounded-xl border border-line bg-white text-xl text-ink disabled:opacity-40" aria-label={`Fewer ${label}`}>
          −
        </button>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={40}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value || 0))}
          className="h-11 w-16 rounded-xl border border-line bg-white text-center text-lg font-semibold text-ink outline-none focus:border-brand"
          aria-label={label}
        />
        <button type="button" disabled={disabled || value >= 40} onClick={() => onChange(value + 1)} className="h-11 w-11 rounded-xl border border-line bg-white text-xl text-ink disabled:opacity-40" aria-label={`More ${label}`}>
          +
        </button>
      </div>
    </div>
  );
}

function RoomsStep({ audit, property, onDone }: { audit: Audit; property: Property; onDone: () => void }) {
  const { update } = useStore();
  const confirmed = Boolean(audit.roomsConfirmedAt);
  const bedPicks = audit.rooms.filter((r) => r.kind === "bedroom").map((r) => r.number);
  const bathPicks = audit.rooms.filter((r) => r.kind === "bathroom").map((r) => r.number);
  const notes = Object.fromEntries(audit.rooms.map((r) => [r.id, r.note]));
  const bedNeed = sampleSize(audit.bedroomsTotal);
  const bathNeed = sampleSize(audit.bathroomsTotal);
  const ready = bedPicks.length === bedNeed && bathPicks.length === bathNeed;
  const hasRoomAnswers = Object.keys(audit.answers).some((k) => k.startsWith("r:"));

  function toggle(kind: "bedroom" | "bathroom", n: number) {
    const cur = kind === "bedroom" ? bedPicks : bathPicks;
    const need = kind === "bedroom" ? bedNeed : bathNeed;
    let next = cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n];
    if (next.length > need) next = next.slice(1); // swap: drop the oldest pick
    update((s) =>
      setRoomPicks(s, audit.id, kind === "bedroom" ? next : bedPicks, kind === "bathroom" ? next : bathPicks, notes),
    );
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
          {bedPicks.length} of {audit.bedroomsTotal} bedrooms and {bathPicks.length} of {audit.bathroomsTotal} bathrooms. Confirmed {formatDate(audit.roomsConfirmedAt, true)}.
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
        <h2 className="font-serif text-xl text-ink">How many rooms does the property have?</h2>
        <p className="mt-1 text-sm text-muted">Prefilled from the property record. Change it if the count on site is different.</p>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <Stepper label="Bedrooms" value={audit.bedroomsTotal} onChange={(n) => update((s) => setRoomTotals(s, audit.id, n, audit.bathroomsTotal))} />
          <Stepper label="Bathrooms" value={audit.bathroomsTotal} onChange={(n) => update((s) => setRoomTotals(s, audit.id, audit.bedroomsTotal, n))} />
        </div>
        {(audit.bedroomsTotal !== property.bedrooms || audit.bathroomsTotal !== property.bathrooms) && (
          <p className="mt-3 text-xs text-partial">
            Different from the record ({property.bedrooms} bedrooms, {property.bathrooms} bathrooms). QC will see both.
          </p>
        )}
        <Assumption className="mt-4">The auditor enters the totals, prefilled from the property record and editable.</Assumption>
      </Card>

      <Card className="p-5">
        <h2 className="font-serif text-xl text-ink">Rooms to check</h2>
        <p className="mt-1 text-sm text-muted">
          Half of the bedrooms and half of the bathrooms, rounded up. Tap a room to swap it in.
        </p>
        <RoomPicker label="Bedrooms" total={audit.bedroomsTotal} picks={bedPicks} need={bedNeed} onToggle={(n) => toggle("bedroom", n)} />
        <RoomPicker label="Bathrooms" total={audit.bathroomsTotal} picks={bathPicks} need={bathNeed} onToggle={(n) => toggle("bathroom", n)} />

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
          The app suggests every other room (1, 3, 5 …) so the sample is spread out. The auditor can swap rooms, then confirms. The PDF does not say how rooms are chosen.
        </Assumption>

        <Button size="lg" className="mt-5 w-full" disabled={!ready} onClick={() => { update((s) => confirmRooms(s, audit.id)); onDone(); }}>
          Confirm {bedPicks.length + bathPicks.length} rooms
        </Button>
        {!ready && <p className="mt-2 text-center text-xs text-muted">Pick {bedNeed} bedroom{bedNeed === 1 ? "" : "s"} and {bathNeed} bathroom{bathNeed === 1 ? "" : "s"}.</p>}
        {ready && (bedPicks.join() !== defaultPicks(audit.bedroomsTotal).join() || bathPicks.join() !== defaultPicks(audit.bathroomsTotal).join()) && (
          <p className="mt-2 text-center text-xs text-muted">You changed the suggested rooms. That’s fine.</p>
        )}
      </Card>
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

function PropertyStep({ audit, property }: { audit: Audit; property: Property }) {
  const items = propertyItems(audit, property);
  const h = useAnswerHandlers(audit);
  const done = items.filter((i) => isComplete(audit.answers[i.key])).length;
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="font-serif text-xl text-ink">Property questions</h2>
        <p className="text-sm text-muted">
          {done} of {items.length}
        </p>
      </div>
      <p className="-mt-1 text-sm text-muted">Answered once for the whole property.</p>
      {items.map((item, i) => (
        <QuestionCard key={item.key} item={item} index={i + 1} answer={audit.answers[item.key]} onResult={(r) => h.onResult(item.key, r)} onPhoto={(id) => h.onPhoto(item.key, id)} />
      ))}
    </div>
  );
}

/* ---------------- Step 3: room checks ---------------- */

function RoomChecksStep({ audit, property, onNeedRooms }: { audit: Audit; property: Property; onNeedRooms: () => void }) {
  const [roomId, setRoomId] = useState(audit.rooms[0]?.id);
  const h = useAnswerHandlers(audit);
  const room = audit.rooms.find((r) => r.id === roomId) ?? audit.rooms[0];

  if (!audit.roomsConfirmedAt) {
    return (
      <Notice title="Confirm the sampled rooms first">
        <Button variant="secondary" size="sm" className="mt-2" onClick={onNeedRooms}>
          Go to rooms
        </Button>
      </Notice>
    );
  }
  if (!room) return <Notice title="No rooms sampled">This property has no bedrooms or bathrooms recorded.</Notice>;

  const items = itemsForRoom(audit, property, room);
  const roomIdx = audit.rooms.findIndex((r) => r.id === room.id);
  const next = audit.rooms[roomIdx + 1];

  return (
    <div className="space-y-3">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {audit.rooms.map((r) => {
          const ri = itemsForRoom(audit, property, r);
          const d = ri.filter((i) => isComplete(audit.answers[i.key])).length;
          const complete = d === ri.length;
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => setRoomId(r.id)}
              className={cx(
                "shrink-0 rounded-xl border px-3 py-2 text-left transition-colors",
                r.id === room.id ? "border-brand bg-white shadow-card" : "border-line bg-white/60",
              )}
            >
              <span className="block text-[13px] font-semibold text-ink">{roomName(r)}</span>
              <span className={cx("block text-[11px]", complete ? "text-pass" : "text-muted")}>{complete ? "Done" : `${d}/${ri.length}`}</span>
            </button>
          );
        })}
      </div>

      <div className="pt-1">
        <h2 className="font-serif text-xl text-ink">{roomName(room)}</h2>
        {room.note && <p className="text-sm text-muted">{room.note}</p>}
      </div>
      {items.map((item, i) => (
        <QuestionCard key={item.key} item={item} index={i + 1} answer={audit.answers[item.key]} onResult={(r) => h.onResult(item.key, r)} onPhoto={(id) => h.onPhoto(item.key, id)} />
      ))}
      {next && (
        <Button variant="secondary" className="w-full" onClick={() => { setRoomId(next.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
          Next room: {roomName(next)}
        </Button>
      )}
    </div>
  );
}

/* ---------------- Step 4: closing ---------------- */

function ClosingStep({ audit }: { audit: Audit }) {
  return (
    <div className="space-y-3">
      <h2 className="font-serif text-xl text-ink">Closing</h2>
      <p className="-mt-1 text-sm text-muted">Last step before you submit.</p>
      <ClosingFields audit={audit} />
    </div>
  );
}

/* ---------------- Step 5: submit ---------------- */

function SubmitStep({ audit, property, onJump }: { audit: Audit; property: Property; onJump: (s: Step) => void }) {
  const { update, me } = useStore();
  const router = useRouter();
  const blockers = submitBlockers(audit, property);
  const items = useMemo(() => allItems(audit, property), [audit, property]);
  const t = tally(audit, items);
  const [sending, setSending] = useState(false);

  function submit() {
    if (!me) return;
    setSending(true);
    update((s) => submitAudit(s, audit.id, me.id));
    router.push("/auditor");
  }

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <h2 className="font-serif text-xl text-ink">Review and submit</h2>
        <div className="mt-4 grid grid-cols-4 gap-2 text-center">
          {(["pass", "partial", "fail", "na"] as Result[]).map((r) => (
            <div key={r} className="rounded-xl bg-canvas px-2 py-3">
              <p className="font-serif text-2xl text-ink">{t[r]}</p>
              <ResultPill result={r} className="mt-1" />
            </div>
          ))}
        </div>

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
              <Button variant="secondary" size="sm" onClick={() => onJump("property")}>Property</Button>
              <Button variant="secondary" size="sm" onClick={() => onJump("roomqs")}>Room checks</Button>
              <Button variant="secondary" size="sm" onClick={() => onJump("closing")}>Closing</Button>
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

      {blockers.length > 0 && audit.roomsConfirmedAt && (
        <div className="rounded-xl border border-dashed border-line px-4 py-3 text-[13px] text-muted">
          <span className="font-semibold text-ink">Pilot shortcut for reviewers.</span> Fills every unanswered item with Pass and a sample photo, and adds a sample
          closing photo and signature. Not part of the real flow.{" "}
          <button type="button" className="font-medium text-brand underline-offset-2 hover:underline" onClick={() => update((s) => pilotFill(s, audit.id, items.map((i) => i.key)))}>
            Fill remaining
          </button>
        </div>
      )}
    </div>
  );
}
