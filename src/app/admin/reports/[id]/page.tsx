"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Lightbox, Photo } from "@/components/photo";
import { Brand, Shell } from "@/components/shell";
import { Button, Card, Icon, Notice, ResultPill, cx, formatDate } from "@/components/ui";
import { RESULT_LABEL, RESULTS, allItems, itemsForRoom, propertyItems, roomName, roomsToCheck, tally, type Item, type Tally } from "@/lib/audit";
import { checklistFor, MODE_LABEL } from "@/lib/checklist";
import { useStore } from "@/lib/store";
import { isReportAvailable, STATUS_LABEL } from "@/lib/status";
import { propertyTypeLabel, type Audit, type Property } from "@/lib/types";

export default function ReportPage() {
  return (
    <Shell roles={["admin"]}>
      <Report />
    </Shell>
  );
}

function Report() {
  const { id } = useParams<{ id: string }>();
  const { audit: getAudit, property: getProperty } = useStore();
  const audit = getAudit(id);
  const property = audit ? getProperty(audit.propertyId) : undefined;
  if (!audit || !property) return <Notice title="Report not found" />;
  if (!isReportAvailable(audit.status)) {
    return (
      <Notice tone="warn" title="Report not available yet">
        This audit is <strong>{STATUS_LABEL[audit.status]}</strong>. The report opens only after QC approval.{" "}
        <Link href="/admin/reports" className="font-medium text-brand">
          Back to reports
        </Link>
      </Notice>
    );
  }
  return <ReportBody audit={audit} property={property} />;
}

function TallyRow({ t, className }: { t: Tally; className?: string }) {
  return (
    <div className={cx("flex flex-wrap gap-1.5", className)}>
      {RESULTS.map((r) => (
        <span key={r} className="inline-flex items-center gap-1 text-sm">
          <ResultPill result={r} /> <span className="tabular-nums text-ink">{t[r]}</span>
        </span>
      ))}
    </div>
  );
}

function ReportBody({ audit, property }: { audit: Audit; property: Property }) {
  const { user, state, questionsFor } = useStore();
  const qs = questionsFor(audit);
  const cl = checklistFor(state, audit);
  const [open, setOpen] = useState<{ id: string; caption: string } | null>(null);
  const all = allItems(audit, property, qs);
  const overall = tally(audit, all);
  const propItems = propertyItems(property, qs);
  const propTally = tally(audit, propItems);
  const findings = all.filter((i) => ["fail", "partial"].includes(audit.answers[i.key]?.result ?? ""));
  const accepted = audit.qcRounds[audit.qcRounds.length - 1];
  const rejections = audit.qcRounds.filter((r) => r.decision === "rejected").length;

  const where = (i: Item) => (i.room ? roomName(i.room) : "Property");

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/admin/reports" className="inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-ink">
          <Icon name="chevron-left" className="h-4 w-4" /> Reports
        </Link>
        <Button variant="secondary" onClick={() => window.print()}>
          <Icon name="print" className="h-4 w-4" /> Print or save PDF
        </Button>
      </div>

      <article className="space-y-6">
        <Card className="p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <Brand />
              <p className="mt-6 text-xs font-semibold uppercase tracking-[0.14em] text-brand">{MODE_LABEL[audit.mode]} property audit · {audit.cycle}</p>
              <h1 className="mt-1 font-serif text-[32px] leading-tight text-ink">{property.name}</h1>
              <p className="mt-1 text-muted">
                {property.code} · {propertyTypeLabel(property.type)} · {property.locality}, {property.city}
              </p>
            </div>
            <div className="rounded-xl bg-pass-soft px-4 py-3 text-sm text-pass">
              <p className="font-semibold">QC approved</p>
              <p>{formatDate(audit.completedAt, true)}</p>
            </div>
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-5 text-sm sm:grid-cols-4">
            <Info label="Audit" value={audit.code} />
            <Info label="Auditor" value={user(audit.auditorId)?.name ?? "—"} />
            <Info label="QC reviewer" value={user(accepted?.reviewerId)?.name ?? "—"} />
            <Info label="QC rounds" value={`${audit.qcRounds.length} (${rejections} sent back)`} />
            <Info label="Checklist" value={cl ? `${MODE_LABEL[cl.mode]} v${cl.version}` : "—"} />
            <Info label="On site" value={formatDate(audit.startedAt, true)} />
            <Info label="Submitted" value={formatDate(audit.submittedAt, true)} />
            <Info label="Location" value={audit.gps ? `${audit.gps.lat.toFixed(4)}, ${audit.gps.lng.toFixed(4)}` : "Not recorded"} />
            <Info label="Rooms sampled" value={`${audit.rooms.filter((r) => r.kind === "bedroom").length}/${audit.bedroomsTotal ?? 0} bed · ${audit.rooms.filter((r) => r.kind === "bathroom").length}/${audit.bathroomsTotal ?? 0} bath`} />
          </dl>
        </Card>

        <Card className="p-6 sm:p-8">
          <h2 className="font-serif text-2xl text-ink">Summary</h2>
          <p className="mt-1 text-sm text-muted">Compliance results across {all.length} checks. These are counts, not a score.</p>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {RESULTS.map((r) => (
              <div key={r} className="rounded-xl bg-canvas px-4 py-3">
                <p className="font-serif text-3xl text-ink">{overall[r]}</p>
                <p className="text-sm text-muted">{RESULT_LABEL[r]}</p>
              </div>
            ))}
          </div>
          {findings.length > 0 && (
            <>
              <h3 className="mt-6 font-medium text-ink">Fail and partial findings</h3>
              <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                {findings.map((i) => (
                  <li key={i.key} className="flex items-start gap-3 px-4 py-3 text-sm">
                    <ResultPill result={audit.answers[i.key]?.result} className="mt-0.5 shrink-0" />
                    <div>
                      <p className="text-ink">{i.question.text}</p>
                      <p className="text-xs text-muted">
                        {where(i)} · {i.question.id}
                        {i.question.criticality === "Critical" && <span className="font-semibold text-fail"> · Critical</span>}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>

        <Section title="Property result" sub="Answered once for the whole property" t={propTally}>
          <ItemList audit={audit} items={propItems} onOpen={(id, c) => setOpen({ id, caption: c })} />
        </Section>

        {roomsToCheck(audit, qs).map((room) => {
          const items = itemsForRoom(property, qs, room, audit);
          return (
            <Section
              key={room.id}
              title={roomName(room)}
              sub={room.note || (audit.rooms.some((r) => r.id === room.id) ? (room.kind === "bedroom" ? "Sampled bedroom" : "Sampled bathroom") : "PL-116 sign-off")}
              t={tally(audit, items)}
            >
              <ItemList audit={audit} items={items} onOpen={(id, c) => setOpen({ id, caption: c })} />
            </Section>
          );
        })}

        <Card className="print-break p-6 sm:p-8">
          <h2 className="font-serif text-xl text-ink">Closing sign-off</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <Photo id={audit.closing.photoId} alt="Closing property photo" className="h-48 w-full" onOpen={(id) => setOpen({ id, caption: "Closing property photo" })} />
              <p className="mt-2 text-sm text-muted">Closing property photo</p>
            </div>
            <div>
              <Photo id={audit.closing.signatureId} alt="Manager signature" className="h-48 w-full border border-line [&_img]:object-contain" />
              <p className="mt-2 text-sm text-muted">
                Signed by <span className="font-medium text-ink">{audit.closing.managerName}</span>, property manager
              </p>
            </div>
          </div>
        </Card>
      </article>

      <Lightbox id={open?.id ?? null} caption={open?.caption} onClose={() => setOpen(null)} />
    </>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-medium text-ink">{value}</dd>
    </div>
  );
}

function Section({ title, sub, t, children }: { title: string; sub: string; t: Tally; children: React.ReactNode }) {
  return (
    <Card className="print-break p-6 sm:p-8">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-serif text-xl text-ink">{title}</h2>
          <p className="text-sm text-muted">{sub}</p>
        </div>
        <TallyRow t={t} />
      </div>
      <div className="mt-4">{children}</div>
    </Card>
  );
}

function ItemList({ audit, items, onOpen }: { audit: Audit; items: Item[]; onOpen: (id: string, caption: string) => void }) {
  return (
    <ul className="divide-y divide-line rounded-xl border border-line">
      {items.map((i) => {
        const a = audit.answers[i.key];
        return (
          <li key={i.key} className="flex items-center gap-3 px-3 py-2.5">
            <Photo id={a?.photoId} alt={`${i.question.id} photo`} className="h-12 w-16 shrink-0" onOpen={(id) => onOpen(id, `${i.question.id} · ${i.question.text}`)} />
            <div className="min-w-0 flex-1 text-sm">
              <p className="text-ink">{i.question.text}</p>
              <p className="text-xs text-muted">{i.question.id}</p>
            </div>
            <ResultPill result={a?.result} className="shrink-0" />
          </li>
        );
      })}
    </ul>
  );
}
