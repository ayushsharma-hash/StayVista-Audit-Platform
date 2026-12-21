"use client";

import Link from "next/link";
import { Shell } from "@/components/shell";
import { Card, EmptyState, Icon, PageHeader, formatDate } from "@/components/ui";
import { allItems, tally } from "@/lib/audit";
import { useStore } from "@/lib/store";

export default function ReportsPage() {
  const { state, property, user, questionsFor } = useStore();
  const approved = state.audits.filter((a) => a.status === "completed").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const waiting = state.audits.filter((a) => a.status !== "completed").length;

  return (
    <Shell roles={["admin"]}>
      <PageHeader eyebrow="Admin" title="Reports" description="A property report opens only after QC approves the audit." />
      {approved.length === 0 ? (
        <EmptyState title="No approved audits yet" />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {approved.map((a) => {
            const p = property(a.propertyId);
            if (!p) return null;
            const t = tally(a, allItems(a, p, questionsFor(a)));
            return (
              <Link key={a.id} href={`/admin/reports/${a.id}`}>
                <Card className="p-5 transition hover:border-brand/40">
                  <p className="font-serif text-lg text-ink">{p.name}</p>
                  <p className="text-sm text-muted">
                    {a.code} · Live · {a.cycle}
                  </p>
                  <p className="mt-3 text-sm text-ink">
                    {t.pass} pass · {t.partial} partial · {t.fail} fail · {t.na} N/A
                  </p>
                  <div className="mt-3 flex items-center justify-between text-xs text-muted">
                    <span>
                      Approved {formatDate(a.completedAt)} by {user(a.qcRounds[a.qcRounds.length - 1]?.reviewerId)?.name}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-brand">
                      Open report <Icon name="chevron-right" className="h-4 w-4" />
                    </span>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
      <p className="mt-6 text-sm text-muted">
        {waiting} other audit{waiting === 1 ? " is" : "s are"} not approved yet, so {waiting === 1 ? "it has" : "they have"} no report.
      </p>
    </Shell>
  );
}
