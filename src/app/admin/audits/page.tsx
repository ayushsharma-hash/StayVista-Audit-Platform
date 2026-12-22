"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Shell } from "@/components/shell";
import { Button, Card, Field, PageHeader, ProgressBar, StatusBadge, formatDate, inputClass } from "@/components/ui";
import { progress } from "@/lib/audit";
import { addProperty, allocate, createAudit, unallocate } from "@/lib/actions";
import { activeChecklist, checklistFor, MODE_LABEL } from "@/lib/checklist";
import { useStore } from "@/lib/store";
import { AUDIT_STATUSES, STATUS_LABEL, type AuditStatus } from "@/lib/status";
import { propertyTypeLabel, type Audit, type AuditMode, type PropertyType } from "@/lib/types";

export default function AdminAuditsPage() {
  return (
    <Shell roles={["admin"]}>
      <Audits />
    </Shell>
  );
}

function Audits() {
  const { state, me, update } = useStore();
  const [filter, setFilter] = useState<AuditStatus | "all">("all");
  const [creating, setCreating] = useState(false);
  const [adding, setAdding] = useState(false);
  const [propertyId, setPropertyId] = useState(state.properties[0]?.id ?? "");
  const [cycle, setCycle] = useState("January 2027");
  const [mode, setMode] = useState<AuditMode>("live");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<PropertyType>("villa");
  const [city, setCity] = useState("Bangalore");
  const [locality, setLocality] = useState("");
  const [managerName, setManagerName] = useState("");
  const [propertyError, setPropertyError] = useState("");
  const [justAdded, setJustAdded] = useState("");
  const active = activeChecklist(state.checklists, mode);

  useEffect(() => {
    if (justAdded) {
      const match = state.properties.find((p) => p.code === justAdded);
      if (match) {
        setPropertyId(match.id);
        setJustAdded("");
        return;
      }
    }
    if (!state.properties.some((p) => p.id === propertyId)) setPropertyId(state.properties[0]?.id ?? "");
  }, [state.properties, propertyId, justAdded]);
  const list = state.audits.filter((a) => filter === "all" || a.status === filter);
  const propertyReady = Boolean(code.trim() && name.trim() && city.trim() && locality.trim() && managerName.trim());

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Audits"
        description="Add a property, create an audit, and allocate it. The auditor enters the bedroom and bathroom counts and answers the checklist."
        actions={
          <>
            <Button variant="secondary" onClick={() => setAdding((v) => !v)}>
              {adding ? "Close" : "Add property"}
            </Button>
            <Button onClick={() => setCreating((c) => !c)}>{creating ? "Close" : "New audit"}</Button>
          </>
        }
      />

      {adding && (
        <Card className="mb-6 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Property code" hint="Unique, for example BLR-V-0143">
              <input className={inputClass} value={code} onChange={(e) => setCode(e.target.value)} />
            </Field>
            <Field label="Name">
              <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Type">
              <select className={inputClass} value={type} onChange={(e) => setType(e.target.value as PropertyType)}>
                <option value="villa">Villa</option>
                <option value="residency">Residency</option>
                <option value="resort">Resort</option>
              </select>
            </Field>
            <Field label="City">
              <input className={inputClass} value={city} onChange={(e) => setCity(e.target.value)} />
            </Field>
            <Field label="Locality">
              <input className={inputClass} value={locality} onChange={(e) => setLocality(e.target.value)} />
            </Field>
            <Field label="Property manager">
              <input className={inputClass} value={managerName} onChange={(e) => setManagerName(e.target.value)} />
            </Field>
          </div>
          {propertyError && <p className="mt-3 text-sm text-fail">{propertyError}</p>}
          <div className="mt-4">
            <Button
              disabled={!propertyReady}
              onClick={() => {
                const nextCode = code.trim().toUpperCase();
                if (state.properties.some((p) => p.code.toUpperCase() === nextCode)) {
                  setPropertyError("That property code is already used.");
                  return;
                }
                update((s) => addProperty(s, { code, name, type, city, locality, managerName }));
                setCode("");
                setName("");
                setLocality("");
                setManagerName("");
                setPropertyError("");
                setJustAdded(nextCode);
                setAdding(false);
                setCreating(true);
              }}
            >
              Save property
            </Button>
          </div>
        </Card>
      )}

      <Card className="mb-6 divide-y divide-line">
        {state.properties.length === 0 && <p className="px-5 py-6 text-center text-sm text-muted">No properties yet. Add one before creating an audit.</p>}
        {state.properties.map((p) => (
          <div key={p.id} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-baseline sm:justify-between">
            <p className="font-medium text-ink">
              {p.name} <span className="font-normal text-muted">· {p.code}</span>
            </p>
            <p className="text-sm text-muted">
              {propertyTypeLabel(p.type)} · {p.locality}, {p.city} · {p.managerName}
            </p>
          </div>
        ))}
      </Card>

      {creating && (
        <Card className="mb-6 p-5">
          <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-end">
            <Field label="Property">
              <select className={inputClass} value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
                {state.properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Audit type" hint={active ? `Uses checklist v${active.version} (${active.questions.length} questions)` : "No checklist loaded for this type"}>
              <select className={inputClass} value={mode} onChange={(e) => setMode(e.target.value as AuditMode)}>
                <option value="live">Live</option>
                <option value="prelive">Pre-live</option>
              </select>
            </Field>
            <Field label="Cycle">
              <input className={inputClass} value={cycle} onChange={(e) => setCycle(e.target.value)} />
            </Field>
            <Button
              disabled={!active || !propertyId}
              onClick={() => {
                if (!me) return;
                update((s) => createAudit(s, { propertyId: propertyId || state.properties[0]?.id, mode, cycle: cycle.trim() || "Unscheduled" }, me.id));
                setCreating(false);
                setFilter("all");
              }}
            >
              Create
            </Button>
          </div>
        </Card>
      )}

      <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
        {(["all", ...AUDIT_STATUSES] as const).map((s) => {
          const n = s === "all" ? state.audits.length : state.audits.filter((a) => a.status === s).length;
          return (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${filter === s ? "bg-ink text-white" : "bg-white text-muted hover:text-ink"}`}
            >
              {s === "all" ? "All" : STATUS_LABEL[s]} <span className="opacity-70">{n}</span>
            </button>
          );
        })}
      </div>

      <Card className="divide-y divide-line">
        {list.length === 0 && <p className="px-5 py-8 text-center text-sm text-muted">No audits in this status.</p>}
        {list.map((a) => (
          <AuditLine key={a.id} audit={a} />
        ))}
      </Card>
    </>
  );
}

function AuditLine({ audit }: { audit: Audit }) {
  const { state, me, property, user, update, questionsFor } = useStore();
  const p = property(audit.propertyId);
  const auditors = state.users.filter((u) => u.role === "auditor");
  const [pick, setPick] = useState(audit.auditorId ?? auditors[0]?.id ?? "");
  if (!p) return null;
  const prog = progress(audit, p, questionsFor(audit));
  const canAllocate = auditors.some((u) => u.id === pick);

  return (
    <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-6 sm:px-5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium text-ink">{p.name}</p>
          <StatusBadge status={audit.status} />
        </div>
        <p className="mt-0.5 text-sm text-muted">
          {audit.code} · {propertyTypeLabel(p.type)} · {MODE_LABEL[audit.mode]} · {audit.cycle} · Checklist v{checklistFor(state, audit)?.version ?? "?"}
        </p>
      </div>

      <div className="w-full text-sm sm:w-44">
        {audit.status === "in_progress" ? (
          <>
            <p className="mb-1 text-xs text-muted">
              {prog.done}/{prog.total} done
            </p>
            <ProgressBar value={prog.done} total={prog.total} />
          </>
        ) : (
          <p className="text-xs text-muted">Updated {formatDate(audit.updatedAt)}</p>
        )}
      </div>

      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
        {audit.status === "created" || audit.status === "allocated" ? (
          <>
            {auditors.length === 0 ? (
              <p className="text-sm text-muted">
                Add an auditor on{" "}
                <Link href="/admin/users" className="font-medium text-brand">
                  Users
                </Link>{" "}
                before allocating.
              </p>
            ) : (
              <select aria-label="Auditor" value={pick} onChange={(e) => setPick(e.target.value)} className="h-10 rounded-xl border border-line bg-white px-3 text-sm text-ink">
                {auditors.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            )}
            <Button size="sm" className="h-10" disabled={!canAllocate || (audit.status === "allocated" && pick === audit.auditorId)} onClick={() => me && update((s) => allocate(s, audit.id, pick, me.id))}>
              {audit.status === "created" ? "Allocate" : "Reassign"}
            </Button>
            {audit.status === "allocated" && (
              <Button size="sm" variant="ghost" className="h-10" onClick={() => me && update((s) => unallocate(s, audit.id, me.id))}>
                Unassign
              </Button>
            )}
          </>
        ) : (
          <>
            <span className="text-sm text-muted">{user(audit.auditorId)?.name}</span>
            {audit.status === "completed" && (
              <Link href={`/admin/reports/${audit.id}`} className="inline-flex h-10 items-center rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink hover:border-ink/30">
                Report
              </Link>
            )}
            {(audit.status === "qc_pending" || audit.status === "rework") && (
              <Link href={`/qc/${audit.id}`} className="inline-flex h-10 items-center rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink hover:border-ink/30">
                QC
              </Link>
            )}
          </>
        )}
      </div>
    </div>
  );
}
