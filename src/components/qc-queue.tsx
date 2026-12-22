"use client";

import Link from "next/link";
import { useState } from "react";
import { allItems, tally } from "@/lib/audit";
import { assignQc } from "@/lib/actions";
import { useStore } from "@/lib/store";
import { propertyTypeLabel, type Audit } from "@/lib/types";
import { Card, EmptyState, Icon, StatusBadge, cx, formatDate } from "./ui";

type Tab = "pending" | "rework" | "accepted";
const TABS: { id: Tab; label: string; status: Audit["status"] }[] = [
  { id: "pending", label: "Waiting for review", status: "qc_pending" },
  { id: "rework", label: "Sent back", status: "rework" },
  { id: "accepted", label: "Accepted", status: "completed" },
];

export function QcQueue({ adminView = false }: { adminView?: boolean }) {
  const { state, me, property, user, update, questionsFor } = useStore();
  const [tab, setTab] = useState<Tab>("pending");
  const qcUsers = state.users.filter((u) => u.role === "qc");
  const scoped = state.audits.filter((a) => adminView || a.qcId === me?.id);
  const current = TABS.find((t) => t.id === tab)!;
  const list = scoped.filter((a) => a.status === current.status).sort((a, b) => (b.submittedAt ?? "").localeCompare(a.submittedAt ?? ""));

  return (
    <>
      <div className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-sand/70 p-1">
        {TABS.map((t) => {
          const n = scoped.filter((a) => a.status === t.status).length;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cx(
                "flex-1 shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                tab === t.id ? "bg-white text-ink shadow-card" : "text-muted hover:text-ink",
              )}
            >
              {t.label} <span className="ml-1 text-muted">{n}</span>
            </button>
          );
        })}
      </div>

      {list.length === 0 ? (
        <EmptyState title={tab === "pending" ? "Nothing waiting for review" : "Nothing here yet"} />
      ) : (
        <div className="space-y-3">
          {list.map((a) => {
            const p = property(a.propertyId);
            if (!p) return null;
            const t = tally(a, allItems(a, p, questionsFor(a)));
            const lastRound = a.qcRounds[a.qcRounds.length - 1];
            return (
              <Card key={a.id} className="p-4 sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-serif text-lg text-ink">{p.name}</p>
                      <StatusBadge status={a.status} />
                    </div>
                    <p className="mt-0.5 text-sm text-muted">
                      {a.code} · {propertyTypeLabel(p.type)} · {a.cycle} · Auditor {user(a.auditorId)?.name ?? "—"}
                    </p>
                    <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                      <span>Submitted {formatDate(a.submittedAt, true)}</span>
                      <span>{a.rooms.length} sampled rooms</span>
                      <span>
                        <span className="font-semibold text-fail">{t.fail}</span> fail · <span className="font-semibold text-partial">{t.partial}</span> partial
                      </span>
                      {a.qcRounds.length > 0 && <span>{a.qcRounds.filter((r) => r.decision === "rejected").length} earlier rejection(s)</span>}
                      {tab === "rework" && lastRound && <span>{lastRound.flagged.length} item(s) sent back</span>}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {adminView && a.status === "qc_pending" && (
                      <select
                        aria-label="QC reviewer"
                        value={a.qcId ?? ""}
                        onChange={(e) => update((s) => assignQc(s, a.id, e.target.value))}
                        className="h-10 rounded-xl border border-line bg-white px-3 text-sm text-ink"
                      >
                        {qcUsers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <Link
                      href={`/qc/${a.id}`}
                      className={cx(
                        "inline-flex h-10 items-center gap-1 rounded-xl px-4 text-sm font-medium",
                        a.status === "qc_pending" && !adminView ? "bg-brand text-white hover:bg-brand-dark" : "border border-line bg-white text-ink hover:border-ink/30",
                      )}
                    >
                      {a.status === "qc_pending" && !adminView ? "Review" : "Open"} <Icon name="chevron-right" className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
