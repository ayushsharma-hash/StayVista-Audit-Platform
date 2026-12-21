"use client";

import Link from "next/link";
import { Shell } from "@/components/shell";
import { Card, Icon, PageHeader, StatusBadge, cx, formatDate } from "@/components/ui";
import { reworkRemaining } from "@/lib/audit";
import { useStore } from "@/lib/store";
import { AUDIT_STATUSES, STATUS_HINT, STATUS_LABEL, bucketFor } from "@/lib/status";

export default function AdminDashboardPage() {
  return (
    <Shell roles={["admin"]}>
      <Dashboard />
    </Shell>
  );
}

function Dashboard() {
  const { state, property, user, reset, backend } = useStore();
  const audits = state.audits;
  const total = audits.length;
  const buckets = { not_allocated: 0, in_field: 0, qc_pending: 0, completed: 0 };
  for (const a of audits) buckets[bucketFor(a.status)] += 1;
  const byStatus = Object.fromEntries(AUDIT_STATUSES.map((s) => [s, audits.filter((a) => a.status === s).length])) as Record<(typeof AUDIT_STATUSES)[number], number>;

  const tiles = [
    { label: "Not allocated", value: buckets.not_allocated, hint: "Created" },
    { label: "In field", value: buckets.in_field, hint: "Allocated, in progress or rework" },
    { label: "QC pending", value: buckets.qc_pending, hint: "Waiting for review" },
    { label: "Completed", value: buckets.completed, hint: "QC approved" },
  ];

  const attention = audits.filter((a) => a.status === "qc_pending" || a.status === "rework");
  const recent = audits
    .flatMap((a) => a.history.map((h) => ({ ...h, audit: a })))
    .sort((x, y) => y.at.localeCompare(x.at))
    .slice(0, 6);

  return (
    <>
      <PageHeader eyebrow="Bangalore pilot" title="Dashboard" description="Where every audit stands today." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="col-span-2 flex flex-col justify-between rounded-2xl bg-brand p-5 text-white shadow-card lg:col-span-1">
          <p className="text-sm text-white/80">Total audits</p>
          <p className="mt-2 font-serif text-[40px] leading-none">{total}</p>
          <p className="mt-2 text-xs text-white/70">Sum of the four tiles</p>
        </div>
        {tiles.map((t) => (
          <Card key={t.label} className="p-5">
            <p className="text-sm text-muted">{t.label}</p>
            <p className="mt-2 font-serif text-[36px] leading-none text-ink">{t.value}</p>
            <p className="mt-2 text-xs text-muted">{t.hint}</p>
          </Card>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted">
        {total} total = {buckets.not_allocated} not allocated + {buckets.in_field} in field + {buckets.qc_pending} QC pending + {buckets.completed} completed
      </p>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card className="p-5 sm:p-6">
          <h2 className="font-serif text-xl text-ink">Audit status</h2>
          <p className="mt-0.5 text-sm text-muted">Each audit is counted once, in its current status.</p>
          <ul className="mt-5 space-y-4">
            {AUDIT_STATUSES.map((s) => {
              const n = byStatus[s];
              const pct = total ? Math.round((n / total) * 100) : 0;
              return (
                <li key={s}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium text-ink">
                      {STATUS_LABEL[s]} <span className="font-normal text-muted">· {STATUS_HINT[s]}</span>
                    </span>
                    <span className="tabular-nums text-ink">
                      {n} <span className="text-muted">({pct}%)</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-sand">
                    <div className={cx("h-full rounded-full", s === "rework" ? "bg-fail/70" : s === "completed" ? "bg-pass" : "bg-brand/70")} style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        <div className="space-y-6">
          <Card className="p-5 sm:p-6">
            <h2 className="font-serif text-xl text-ink">Needs attention</h2>
            {attention.length === 0 ? (
              <p className="mt-2 text-sm text-muted">Nothing waiting.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {attention.map((a) => (
                  <li key={a.id}>
                    <Link href={a.status === "qc_pending" ? `/qc/${a.id}` : "/admin/qc"} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">{property(a.propertyId)?.name}</p>
                        <p className="text-xs text-muted">
                          {a.code} ·{" "}
                          {a.status === "qc_pending"
                            ? `with ${user(a.qcId)?.name ?? "QC"}`
                            : `${reworkRemaining(a)} item(s) with ${user(a.auditorId)?.name ?? "auditor"}`}
                        </p>
                      </div>
                      <StatusBadge status={a.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="font-serif text-xl text-ink">Recent activity</h2>
            <ul className="mt-3 space-y-3">
              {recent.map((h, i) => (
                <li key={i} className="flex gap-3 text-sm">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand/60" />
                  <div>
                    <p className="text-ink">
                      {property(h.audit.propertyId)?.name} → <span className="font-medium">{STATUS_LABEL[h.status]}</span>
                    </p>
                    <p className="text-xs text-muted">
                      {user(h.by)?.name ?? "—"} · {formatDate(h.at, true)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      {backend === "demo" && <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-xs text-muted">
        <span>Pilot data is stored in this browser only.</span>
        <button type="button" onClick={() => reset()} className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
          <Icon name="refresh" className="h-3.5 w-3.5" /> Reset sample data
        </button>
      </div>}
    </>
  );
}
