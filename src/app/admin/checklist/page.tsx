"use client";

import { Shell } from "@/components/shell";
import { Button, Card, Notice, PageHeader } from "@/components/ui";
import { LIVE_QUESTIONS, SHEET_SUMMARY } from "@/lib/checklist";
import type { QuestionScope } from "@/lib/types";

const SCOPES: { id: QuestionScope; label: string; note: string }[] = [
  { id: "property", label: "Property questions", note: "Answered once per property" },
  { id: "bedroom", label: "Bedroom questions", note: "Repeated for each sampled bedroom" },
  { id: "bathroom", label: "Bathroom questions", note: "Repeated for each sampled bathroom" },
];

export default function ChecklistPage() {
  const live = SHEET_SUMMARY.live;
  const pre = SHEET_SUMMARY.prelive;
  return (
    <Shell roles={["admin"]}>
      <PageHeader
        eyebrow="Admin"
        title="Checklist"
        description="What the client workbook contains, and which questions this pilot has loaded."
        actions={
          <Button variant="secondary" disabled title="CSV import comes in the next step">
            Upload CSV (next step)
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="font-serif text-xl text-ink">Live</h2>
            <span className="text-xs text-muted">{live.sheet}</span>
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
            <Count label="General" sheet={live.sheetGeneral} pdf={live.pdfGeneral} />
            <Count label="Room" sheet={live.sheetRoom} pdf={live.pdfRoom} />
            <div className="rounded-xl bg-canvas px-2 py-3">
              <dd className="font-serif text-2xl text-ink">{live.mysteryExcluded}</dd>
              <dt className="text-xs text-muted">Mystery, excluded</dt>
            </div>
          </dl>
          <ul className="mt-4 space-y-1.5 text-sm text-ink/85">
            {live.notes.map((n) => (
              <li key={n} className="flex gap-2">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-muted" />
                {n}
              </li>
            ))}
          </ul>
          <p className="mt-4 rounded-xl bg-brand-soft px-3 py-2 text-sm text-brand">
            Loaded in this pilot: {LIVE_QUESTIONS.filter((q) => q.scope === "property").length} property,{" "}
            {LIVE_QUESTIONS.filter((q) => q.scope === "bedroom").length} bedroom and {LIVE_QUESTIONS.filter((q) => q.scope === "bathroom").length} bathroom questions.
          </p>
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="font-serif text-xl text-ink">Pre-live</h2>
            <span className="text-xs text-muted">{pre.sheet}</span>
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
            <Count label="General" sheet={pre.sheetGeneral} pdf={pre.pdfGeneral} />
            <Count label="Room" sheet={pre.sheetRoom} pdf={pre.pdfRoom} />
            <div className="rounded-xl bg-canvas px-2 py-3">
              <dd className="font-serif text-2xl text-ink">{pre.mixedRows}</dd>
              <dt className="text-xs text-muted">Partly room</dt>
            </div>
          </dl>
          <ul className="mt-4 space-y-1.5 text-sm text-ink/85">
            {pre.notes.map((n) => (
              <li key={n} className="flex gap-2">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-muted" />
                {n}
              </li>
            ))}
          </ul>
          <p className="mt-4 rounded-xl bg-sand px-3 py-2 text-sm text-muted">Not loaded in this pilot. Pre-live audits can’t be created yet.</p>
        </Card>
      </div>

      <h2 className="mb-3 mt-10 font-serif text-2xl text-ink">Loaded Live questions</h2>
      <div className="space-y-6">
        {SCOPES.map((s) => {
          const qs = LIVE_QUESTIONS.filter((q) => q.scope === s.id);
          return (
            <section key={s.id}>
              <div className="mb-2 flex items-baseline gap-2">
                <h3 className="font-medium text-ink">{s.label}</h3>
                <span className="text-sm text-muted">
                  {qs.length} · {s.note}
                </span>
              </div>
              <Card className="divide-y divide-line">
                {qs.map((q) => (
                  <div key={q.id} className="flex gap-3 px-4 py-3 text-sm">
                    <span className="h-fit shrink-0 rounded-md bg-sand px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">{q.id}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-ink">{q.text}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {q.section} · Applies to {q.applicability}
                        {q.criticality === "Critical" && <span className="font-semibold text-fail"> · Critical</span>}
                      </p>
                    </div>
                  </div>
                ))}
              </Card>
            </section>
          );
        })}
      </div>
      <Notice className="mt-6" title="Answer options">
        Pass, Partial, Fail or N/A for every question, as in both sheets. One photo per question.
      </Notice>
    </Shell>
  );
}

function Count({ label, sheet, pdf }: { label: string; sheet: number; pdf: number }) {
  const differs = sheet !== pdf;
  return (
    <div className="rounded-xl bg-canvas px-2 py-3">
      <dd className="font-serif text-2xl text-ink">{sheet}</dd>
      <dt className="text-xs text-muted">{label} in sheet</dt>
      <p className={differs ? "mt-1 text-[11px] font-semibold text-partial" : "mt-1 text-[11px] text-muted"}>PDF: {pdf}</p>
    </div>
  );
}
