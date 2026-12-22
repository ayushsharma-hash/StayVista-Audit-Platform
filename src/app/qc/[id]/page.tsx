"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Lightbox, Photo } from "@/components/photo";
import { Shell } from "@/components/shell";
import { Button, Card, Icon, Notice, ResultPill, StatusBadge, cx, formatDate } from "@/components/ui";
import { CLOSING_PHOTO, CLOSING_SIGNATURE, bySection, itemsForRoom, propertyItems, roomName, roomsToCheck, tally, allItems, type Item } from "@/lib/audit";
import { qcAccept, qcReject } from "@/lib/actions";
import { useStore } from "@/lib/store";
import { propertyTypeLabel, type Audit, type Property } from "@/lib/types";

export default function QcReviewPage() {
  return (
    <Shell roles={["qc", "admin"]}>
      <Review />
    </Shell>
  );
}

function Review() {
  const { id } = useParams<{ id: string }>();
  const { audit: getAudit, property: getProperty, me } = useStore();
  const audit = getAudit(id);
  const property = audit ? getProperty(audit.propertyId) : undefined;
  if (!audit || !property || !me) return <Notice title="Audit not found" />;
  if (me.role === "qc" && audit.qcId !== me.id) return <Notice title="Not assigned to you">This audit is assigned to another QC reviewer.</Notice>;
  if (!["qc_pending", "rework", "completed"].includes(audit.status)) {
    return <Notice title="Not submitted yet">QC can review this audit after the auditor submits it.</Notice>;
  }
  return <ReviewBody audit={audit} property={property} />;
}

type Filter = "all" | "issues" | "reworked";

function ReviewBody({ audit, property }: { audit: Audit; property: Property }) {
  const { user, me, update, questionsFor } = useStore();
  const qs = questionsFor(audit);
  const router = useRouter();
  const canDecide = audit.status === "qc_pending";
  const [flagged, setFlagged] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<{ id: string; caption: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const prevRejection = [...audit.qcRounds].reverse().find((r) => r.decision === "rejected");
  const reworked = new Set(canDecide && prevRejection ? prevRejection.flagged : []);
  const items = useMemo(() => allItems(audit, property, qs), [audit, property, qs]);
  const t = tally(audit, items);
  const back = me?.role === "admin" ? "/admin/qc" : "/qc";

  function toggle(key: string) {
    if (!canDecide) return;
    setFlagged((f) => (f.includes(key) ? f.filter((k) => k !== key) : [...f, key]));
    setError(null);
  }

  function accept() {
    if (!me) return;
    if (flagged.length) {
      setError("You marked items as failed. Clear them to accept, or reject the audit.");
      return;
    }
    update((s) => qcAccept(s, audit.id, me.id));
    router.push(back);
  }

  function reject() {
    if (!me) return;
    if (!flagged.length) return setError("Mark at least one item that needs rework.");
    if (!reason.trim()) return setError("Write the rejection reason for the auditor.");
    update((s) => qcReject(s, audit.id, me.id, reason, flagged));
    router.push(back);
  }

  const show = (it: Item) => {
    if (filter === "issues") return ["fail", "partial"].includes(audit.answers[it.key]?.result ?? "");
    if (filter === "reworked") return reworked.has(it.key);
    return true;
  };

  const groups: { title: string; sub?: string; items: Item[] }[] = [
    ...bySection(propertyItems(property, qs)).map((g) => ({ title: g.section.replace(/^\d+\.\s*/, ""), sub: "Property", items: g.items })),
    ...roomsToCheck(audit, qs).map((r) => ({ title: roomName(r), sub: r.note || undefined, items: itemsForRoom(property, qs, r, audit) })),
  ];

  return (
    <>
      <Link href={back} className="inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-ink">
        <Icon name="chevron-left" className="h-4 w-4" /> Queue
      </Link>

      <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">QC review · Round {canDecide ? audit.qcRounds.length + 1 : audit.qcRounds.length}</p>
          <h1 className="mt-1 font-serif text-[28px] leading-tight text-ink">{property.name}</h1>
          <p className="mt-0.5 text-sm text-muted">
            {audit.code} · {propertyTypeLabel(property.type)} · {property.locality} · {audit.cycle}
          </p>
        </div>
        <StatusBadge status={audit.status} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <Card className="grid grid-cols-2 gap-x-4 gap-y-3 p-5 text-sm sm:grid-cols-4">
            <Meta label="Auditor" value={user(audit.auditorId)?.name ?? "—"} />
            <Meta label="Started" value={formatDate(audit.startedAt, true)} />
            <Meta label="Submitted" value={formatDate(audit.submittedAt, true)} />
            <Meta
              label="Location"
              value={audit.gps ? `${audit.gps.lat.toFixed(4)}, ${audit.gps.lng.toFixed(4)}` : audit.gpsNote ?? "Not recorded"}
              sub={audit.gps?.accuracy ? `± ${audit.gps.accuracy} m` : undefined}
            />
            <Meta
              label="Bedrooms"
              value={`${audit.rooms.filter((r) => r.kind === "bedroom").length} of ${audit.bedroomsTotal} sampled`}
              sub={qs.some((q) => q.id === "PL-116") ? "PL-116 answered in every bedroom" : undefined}
              subTone="muted"
            />
            <Meta
              label="Bathrooms"
              value={`${audit.rooms.filter((r) => r.kind === "bathroom").length} of ${audit.bathroomsTotal} sampled`}
            />
            <Meta label="Results" value={`${t.pass} pass · ${t.partial} partial`} sub={`${t.fail} fail · ${t.na} N/A`} subTone="muted" />
            <Meta label="Manager" value={audit.closing.managerName || "—"} />
          </Card>

          {prevRejection && canDecide && (
            <Notice tone="warn" title={`Resubmitted after rework (round ${prevRejection.round} rejected)`}>
              “{prevRejection.reason}” {reworked.size} item{reworked.size === 1 ? " was" : "s were"} redone. They’re marked “Reworked” below.
            </Notice>
          )}

          <div className="flex flex-wrap gap-2">
            {(
              [
                ["all", `All items (${items.length})`],
                ["issues", `Fail or partial (${t.fail + t.partial})`],
                ...(reworked.size ? [["reworked", `Reworked (${reworked.size})`]] : []),
              ] as [Filter, string][]
            ).map(([f, label]) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={cx("rounded-full px-3 py-1.5 text-sm font-medium", filter === f ? "bg-ink text-white" : "bg-white text-muted hover:text-ink")}
              >
                {label}
              </button>
            ))}
          </div>

          {groups.map((g) => {
            const visible = g.items.filter(show);
            if (!visible.length) return null;
            return (
              <section key={g.title}>
                <div className="mb-2 flex items-baseline gap-2">
                  <h2 className="font-serif text-lg text-ink">{g.title}</h2>
                  {g.sub && <span className="text-sm text-muted">{g.sub}</span>}
                </div>
                <Card className="divide-y divide-line">
                  {visible.map((it) => {
                    const a = audit.answers[it.key];
                    const isFlagged = flagged.includes(it.key);
                    return (
                      <div key={it.key} className={cx("flex gap-3 p-3.5 sm:p-4", isFlagged && "bg-fail-soft/50")}>
                        <Photo id={a?.photoId} alt={`${it.question.id} photo`} className="h-16 w-20 shrink-0 sm:h-20 sm:w-28" onOpen={(pid) => setOpen({ id: pid, caption: `${g.title} · ${it.question.id}` })} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md bg-sand px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">{it.question.id}</span>
                            <ResultPill result={a?.result} />
                            {it.question.criticality === "Critical" && <span className="text-xs font-semibold text-fail">Critical</span>}
                            {it.question.parked && <span className="rounded-full bg-partial-soft px-2 py-0.5 text-xs font-semibold text-partial">Parked</span>}
                            {reworked.has(it.key) && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand">Reworked</span>}
                          </div>
                          <p className="mt-1.5 text-[14px] leading-snug text-ink">{it.question.text}</p>
                        </div>
                        {canDecide && (
                          <FlagButton on={isFlagged} onClick={() => toggle(it.key)} />
                        )}
                      </div>
                    );
                  })}
                </Card>
              </section>
            );
          })}

          {filter === "all" && (
            <section>
              <h2 className="mb-2 font-serif text-lg text-ink">Closing</h2>
              <Card className="grid gap-4 p-4 sm:grid-cols-2">
                {[
                  { key: CLOSING_PHOTO, label: "Closing property photo", id: audit.closing.photoId, contain: false },
                  { key: CLOSING_SIGNATURE, label: `Signature · ${audit.closing.managerName}`, id: audit.closing.signatureId, contain: true },
                ].map((c) => (
                  <div key={c.key} className={cx("rounded-xl p-2", flagged.includes(c.key) && "bg-fail-soft/50")}>
                    <Photo id={c.id} alt={c.label} className={cx("h-36 w-full border border-line", c.contain && "[&_img]:object-contain")} onOpen={(pid) => setOpen({ id: pid, caption: c.label })} />
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <p className="text-sm text-ink">
                        {c.label}
                        {reworked.has(c.key) && <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand">Reworked</span>}
                      </p>
                      {canDecide && <FlagButton on={flagged.includes(c.key)} onClick={() => toggle(c.key)} />}
                    </div>
                  </div>
                ))}
              </Card>
            </section>
          )}

          {audit.qcRounds.length > 0 && (
            <section>
              <h2 className="mb-2 font-serif text-lg text-ink">QC history</h2>
              <Card className="divide-y divide-line">
                {audit.qcRounds.map((r) => (
                  <div key={r.round} className="p-4 text-sm">
                    <p className="font-medium text-ink">
                      Round {r.round}: {r.decision === "accepted" ? "Accepted" : `Rejected, ${r.flagged.length} item${r.flagged.length === 1 ? "" : "s"} sent back`}
                    </p>
                    <p className="text-xs text-muted">
                      {user(r.reviewerId)?.name} · {formatDate(r.at, true)}
                    </p>
                    {r.reason && <p className="mt-1.5 text-ink/85">{r.reason}</p>}
                  </div>
                ))}
              </Card>
            </section>
          )}
        </div>

        <aside className="lg:sticky lg:top-20 lg:self-start" id="decision">
          {canDecide ? (
            <Card className="p-5">
              <h2 className="font-serif text-lg text-ink">Decision</h2>
              <p className="mt-1 text-sm text-muted">Accept the whole audit, or reject it and send the marked items back.</p>
              <div className="mt-4 rounded-xl bg-canvas px-3 py-2.5 text-sm">
                <span className="font-semibold text-ink">{flagged.length}</span> <span className="text-muted">item{flagged.length === 1 ? "" : "s"} marked for rework</span>
              </div>
              <label className="mt-4 block">
                <span className="text-sm font-medium text-ink">Rejection reason</span>
                <textarea
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    setError(null);
                  }}
                  rows={4}
                  placeholder="What’s wrong and what the auditor should redo"
                  className="mt-1.5 block w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                />
              </label>
              {error && <p className="mt-2 text-sm text-fail">{error}</p>}
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button variant="danger" onClick={reject}>
                  Reject
                </Button>
                <Button onClick={accept} disabled={flagged.length > 0}>
                  Accept
                </Button>
              </div>
              <p className="mt-3 text-xs text-muted">A rejection needs a reason and at least one marked item. The auditor sees only those items.</p>
            </Card>
          ) : (
            <Card className="p-5">
              <h2 className="font-serif text-lg text-ink">{audit.status === "completed" ? "Accepted" : "Sent back to the auditor"}</h2>
              <p className="mt-1 text-sm text-muted">
                {audit.status === "completed"
                  ? `Accepted ${formatDate(audit.completedAt, true)}. The report is available to admin.`
                  : "QC reviews it again after the auditor resubmits."}
              </p>
            </Card>
          )}
        </aside>
      </div>

      {canDecide && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <p className="text-sm text-muted">
              <span className="font-semibold text-ink">{flagged.length}</span> marked
            </p>
            <Button onClick={() => document.getElementById("decision")?.scrollIntoView({ behavior: "smooth" })}>Go to decision</Button>
          </div>
        </div>
      )}

      <Lightbox id={open?.id ?? null} caption={open?.caption} onClose={() => setOpen(null)} />
    </>
  );
}

function Meta({ label, value, sub, subTone = "warn" }: { label: string; value: string; sub?: string; subTone?: "warn" | "muted" }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted">{label}</p>
      <p className="truncate font-medium text-ink">{value}</p>
      {sub && <p className={cx("text-xs", subTone === "warn" ? "text-partial" : "text-muted")}>{sub}</p>}
    </div>
  );
}

function FlagButton({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cx(
        "inline-flex h-9 shrink-0 items-center gap-1 self-start rounded-lg border px-2.5 text-xs font-semibold transition-colors",
        on ? "border-fail bg-fail text-white" : "border-line bg-white text-muted hover:border-fail/50 hover:text-fail",
      )}
    >
      <Icon name="flag" className="h-3.5 w-3.5" />
      {on ? "Marked" : "Mark"}
    </button>
  );
}
