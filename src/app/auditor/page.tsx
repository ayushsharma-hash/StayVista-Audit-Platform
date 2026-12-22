"use client";

import Link from "next/link";
import { Shell } from "@/components/shell";
import { Card, EmptyState, Icon, PageHeader, ProgressBar, StatusBadge, formatDate } from "@/components/ui";
import { lastRejection, progress, reworkRemaining } from "@/lib/audit";
import { useStore } from "@/lib/store";
import { MODE_LABEL } from "@/lib/checklist";
import { propertyTypeLabel, type Audit } from "@/lib/types";

const ORDER: Record<string, number> = { rework: 0, in_progress: 1, allocated: 2, qc_pending: 3, completed: 4, created: 5 };

export default function MyAuditsPage() {
  return (
    <Shell roles={["auditor"]} wide={false}>
      <MyAudits />
    </Shell>
  );
}

function MyAudits() {
  const { state, me } = useStore();
  const mine = state.audits.filter((a) => a.auditorId === me?.id).sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const active = mine.filter((a) => ["allocated", "in_progress", "rework"].includes(a.status));
  const closed = mine.filter((a) => !["allocated", "in_progress", "rework"].includes(a.status));

  return (
    <>
      <PageHeader eyebrow={`Good to see you, ${me?.name.split(" ")[0]}`} title="My audits" description="Rework first, then audits in progress, then new ones." />
      {active.length === 0 ? (
        <EmptyState title="Nothing to do right now">New audits appear here when an admin assigns them to you.</EmptyState>
      ) : (
        <div className="space-y-3">
          {active.map((a) => (
            <AuditRow key={a.id} audit={a} />
          ))}
        </div>
      )}
      {closed.length > 0 && (
        <>
          <h2 className="mb-3 mt-10 text-sm font-semibold uppercase tracking-[0.12em] text-muted">With QC or approved</h2>
          <div className="space-y-3">
            {closed.map((a) => (
              <AuditRow key={a.id} audit={a} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

function AuditRow({ audit }: { audit: Audit }) {
  const { property, questionsFor } = useStore();
  const p = property(audit.propertyId);
  if (!p) return null;
  const prog = progress(audit, p, questionsFor(audit));
  const locked = audit.status === "qc_pending" || audit.status === "completed";
  const href = audit.status === "rework" ? `/auditor/audits/${audit.id}/rework` : `/auditor/audits/${audit.id}`;
  const remaining = reworkRemaining(audit);
  const rejection = lastRejection(audit);

  const cta =
    audit.status === "allocated" ? "Start audit" : audit.status === "in_progress" ? "Continue" : audit.status === "rework" ? `Fix ${remaining} item${remaining === 1 ? "" : "s"}` : "View";

  return (
    <Link href={href} className="block">
      <Card className="p-4 transition hover:border-brand/40 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-serif text-[19px] text-ink">{p.name}</p>
            <p className="mt-0.5 text-sm text-muted">
              {p.locality} · {propertyTypeLabel(p.type)} · {MODE_LABEL[audit.mode]} audit · {audit.cycle}
            </p>
          </div>
          <StatusBadge status={audit.status} />
        </div>

        {audit.status === "rework" && rejection && (
          <p className="mt-3 line-clamp-2 rounded-xl bg-fail-soft/60 px-3 py-2 text-[13px] text-ink">
            <span className="font-semibold text-fail">QC: </span>
            {rejection.reason}
          </p>
        )}

        {audit.status === "in_progress" && (
          <div className="mt-4">
            <div className="mb-1.5 flex justify-between text-xs text-muted">
              <span>
                {prog.done} of {prog.total} done
              </span>
              <span>{Math.round((prog.done / prog.total) * 100)}%</span>
            </div>
            <ProgressBar value={prog.done} total={prog.total} />
          </div>
        )}

        <div className="mt-4 flex items-center justify-between">
          <p className="text-xs text-muted">
            {audit.code}
            {audit.status === "completed" && ` · Approved ${formatDate(audit.completedAt)}`}
            {audit.status === "qc_pending" && ` · Submitted ${formatDate(audit.submittedAt)}`}
          </p>
          <span className={locked ? "inline-flex items-center gap-1 text-sm text-muted" : "inline-flex items-center gap-1 text-sm font-semibold text-brand"}>
            {locked && <Icon name="lock" className="h-4 w-4" />}
            {cta}
            {!locked && <Icon name="chevron-right" className="h-4 w-4" />}
          </span>
        </div>
      </Card>
    </Link>
  );
}
