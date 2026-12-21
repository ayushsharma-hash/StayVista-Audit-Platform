"use client";

import { useRef, useState } from "react";
import { Shell } from "@/components/shell";
import { Button, Card, Notice, PageHeader, cx, formatDate } from "@/components/ui";
import { addChecklistVersions } from "@/lib/actions";
import { activeChecklist, MODE_LABEL, SHEET_SUMMARY } from "@/lib/checklist";
import { validateWorkbook, type ImportResult, type SheetResult } from "@/lib/checklist-import";
import { useStore } from "@/lib/store";
import type { AuditMode, ChecklistVersion, Question, QuestionScope } from "@/lib/types";
import { readXlsx } from "@/lib/xlsx";

const SCOPE_LABEL: Record<QuestionScope, string> = {
  property: "Property",
  bedroom: "Bedroom",
  bathroom: "Bathroom",
  property_bedroom: "Property + each bedroom",
};

export default function ChecklistPage() {
  return (
    <Shell roles={["admin"]}>
      <Checklist />
    </Shell>
  );
}

function Checklist() {
  const { state } = useStore();
  const modes: AuditMode[] = ["live", "prelive"];
  return (
    <>
      <PageHeader eyebrow="Admin" title="Checklist" description="Questions come from the client workbook. Each audit keeps the checklist version it was created with." />
      <Upload />
      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        {modes.map((m) => (
          <ModeCard key={m} mode={m} versions={state.checklists.filter((c) => c.mode === m)} />
        ))}
      </div>
      <LoadedQuestions />
    </>
  );
}

/* ---------------- Upload ---------------- */

function Upload() {
  const { update, me, backend } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);

  async function validate(f: File) {
    setFile(f);
    setResult(null);
    setReadError(null);
    setLoaded(null);
    setBusy(true);
    try {
      setResult(validateWorkbook(await readXlsx(f)));
    } catch (e) {
      setReadError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const errorCount = result ? result.fileErrors.length + result.sheets.reduce((n, s) => n + s.errors.length, 0) : 0;
  const canLoad = result && errorCount === 0 && result.sheets.length > 0;

  function load() {
    if (!result || !file || !me || !canLoad) return;
    const at = new Date().toISOString();
    update((s) =>
      addChecklistVersions(
        s,
        result.sheets.map((sh) => ({ mode: sh.mode, source: file.name, uploadedAt: at, uploadedBy: me.id, questions: sh.questions, headerFields: sh.headerFields })),
      ),
    );
    setLoaded(result.sheets.map((s) => `${MODE_LABEL[s.mode]} (${s.questions.length} questions)`).join(" and "));
    setResult(null);
    setFile(null);
  }

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-serif text-xl text-ink">Upload checklist workbook</h2>
          <p className="mt-1 max-w-xl text-sm text-muted">
            The client’s .xlsx with the Live and Pre-live sheets. It’s checked first; nothing loads until every row is valid. Audits already created keep their current version.
          </p>
        </div>
        <div className="shrink-0">
          <input
            ref={input}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) validate(f);
              e.target.value = "";
            }}
          />
          <Button variant="secondary" onClick={() => input.current?.click()} disabled={busy}>
            {busy ? "Checking…" : file ? "Choose another file" : "Choose .xlsx file"}
          </Button>
        </div>
      </div>

      {loaded && (
        <Notice tone="success" className="mt-4" title="Loaded">
          {loaded} added as new versions. New audits use them from now on{backend === "supabase" ? " and they are saved to Supabase" : ""}.
        </Notice>
      )}
      {readError && (
        <Notice tone="danger" className="mt-4" title="The file couldn’t be read">
          {readError}
        </Notice>
      )}

      {result && file && (
        <div className="mt-5 space-y-4">
          <p className="text-sm text-ink">
            <span className="font-medium">{file.name}</span>{" "}
            <span className={cx("ml-1 rounded-full px-2 py-0.5 text-xs font-semibold", errorCount ? "bg-fail-soft text-fail" : "bg-pass-soft text-pass")}>
              {errorCount ? `${errorCount} problem${errorCount === 1 ? "" : "s"} to fix` : "Valid"}
            </span>
          </p>
          {result.fileErrors.map((e) => (
            <Notice key={e} tone="danger">
              {e}
            </Notice>
          ))}
          <div className="grid gap-4 lg:grid-cols-2">
            {result.sheets.map((s) => (
              <SheetPreview key={s.sheet} sheet={s} />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={load} disabled={!canLoad}>
              Load questions
            </Button>
            {!canLoad && <p className="text-sm text-muted">Fix the rows above in the workbook, then upload it again.</p>}
          </div>
        </div>
      )}
    </Card>
  );
}

function SheetPreview({ sheet }: { sheet: SheetResult }) {
  const [showAll, setShowAll] = useState(false);
  const errs = showAll ? sheet.errors : sheet.errors.slice(0, 8);
  return (
    <div className="rounded-xl border border-line p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-medium text-ink">{MODE_LABEL[sheet.mode]}</p>
        <p className="truncate text-xs text-muted">{sheet.sheet}</p>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {(Object.keys(sheet.counts) as QuestionScope[])
          .filter((k) => sheet.counts[k] > 0)
          .map((k) => (
            <div key={k} className="flex justify-between">
              <dt className="text-muted">{SCOPE_LABEL[k]}</dt>
              <dd className="tabular-nums text-ink">{sheet.counts[k]}</dd>
            </div>
          ))}
        <div className="flex justify-between font-medium">
          <dt className="text-ink">Questions to load</dt>
          <dd className="tabular-nums text-ink">{sheet.questions.length}</dd>
        </div>
      </dl>
      <ul className="mt-3 space-y-1 text-xs text-muted">
        {sheet.mysteryExcluded > 0 && <li>{sheet.mysteryExcluded} mystery-only rows excluded.</li>}
        {sheet.duplicatesSkipped.map((d) => (
          <li key={d.id}>
            {d.id} left out: same question as {d.keeps}.
          </li>
        ))}
        {sheet.dividers.length > 0 && <li>{sheet.dividers.length} divider row{sheet.dividers.length === 1 ? "" : "s"} skipped.</li>}
        {sheet.headerFields.length > 0 && <li>{sheet.headerFields.length} audit header fields found under the questions (kept, not questions).</li>}
      </ul>
      {sheet.errors.length > 0 && (
        <div className="mt-3 overflow-hidden rounded-lg border border-fail/25">
          <table className="w-full text-left text-xs">
            <thead className="bg-fail-soft/60 text-ink">
              <tr>
                <th className="px-2.5 py-1.5 font-semibold">Row</th>
                <th className="px-2.5 py-1.5 font-semibold">ID</th>
                <th className="px-2.5 py-1.5 font-semibold">Problem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {errs.map((e, i) => (
                <tr key={i}>
                  <td className="px-2.5 py-1.5 tabular-nums text-muted">{e.row || "—"}</td>
                  <td className="px-2.5 py-1.5 font-mono text-ink">{e.id ?? ""}</td>
                  <td className="px-2.5 py-1.5 text-ink">{e.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {sheet.errors.length > 8 && (
            <button type="button" className="w-full bg-white px-2.5 py-1.5 text-xs font-medium text-brand" onClick={() => setShowAll((v) => !v)}>
              {showAll ? "Show fewer" : `Show all ${sheet.errors.length}`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- Versions ---------------- */

function ModeCard({ mode, versions }: { mode: AuditMode; versions: ChecklistVersion[] }) {
  const { state, user } = useStore();
  const active = activeChecklist(versions, mode);
  const summary = SHEET_SUMMARY[mode];
  const sorted = [...versions].sort((a, b) => b.version - a.version);
  const count = (v: ChecklistVersion, scope: QuestionScope) => v.questions.filter((q) => q.scope === scope).length;

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-baseline justify-between">
        <h2 className="font-serif text-xl text-ink">{MODE_LABEL[mode]}</h2>
        <span className="text-xs text-muted">PDF: {summary.pdf}</span>
      </div>
      {active ? (
        <>
          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            <Stat label="Property" n={count(active, "property") + count(active, "property_bedroom")} />
            <Stat label="Bedroom" n={count(active, "bedroom") + count(active, "property_bedroom")} />
            <Stat label="Bathroom" n={count(active, "bathroom")} />
          </dl>
          <p className="mt-2 text-xs text-muted">
            Active: v{active.version} · {active.questions.length} questions · {active.source}
          </p>
        </>
      ) : (
        <Notice className="mt-4" title="No checklist loaded">
          Upload the client workbook above.
        </Notice>
      )}
      <ul className="mt-4 space-y-1.5 text-sm text-ink/85">
        {summary.notes.map((n) => (
          <li key={n} className="flex gap-2">
            <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-muted" />
            {n}
          </li>
        ))}
      </ul>
      {active && active.headerFields.length > 0 && (
        <div className="mt-4 rounded-xl bg-canvas px-3 py-2.5 text-xs text-muted">
          <p className="font-medium text-ink">Header fields under the questions in the sheet (not questions)</p>
          <p className="mt-1">{active.headerFields.join(" · ")}</p>
        </div>
      )}
      {sorted.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Versions</p>
          <ul className="mt-2 space-y-1.5 text-sm">
            {sorted.map((v) => {
              const used = state.audits.filter((a) => a.checklistVersionId === v.id).length;
              return (
                <li key={v.id} className="flex items-center justify-between gap-3">
                  <span className="text-ink">
                    v{v.version} {v.id === active?.id && <span className="ml-1 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand">Active</span>}
                  </span>
                  <span className="text-xs text-muted">
                    {formatDate(v.uploadedAt)} · {user(v.uploadedBy)?.name ?? "Bundled"} · {used} audit{used === 1 ? "" : "s"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Card>
  );
}

function Stat({ label, n }: { label: string; n: number }) {
  return (
    <div className="rounded-xl bg-canvas px-2 py-3">
      <dd className="font-serif text-2xl text-ink">{n}</dd>
      <dt className="text-xs text-muted">{label}</dt>
    </div>
  );
}

/* ---------------- Question list ---------------- */

function LoadedQuestions() {
  const { state } = useStore();
  const [mode, setMode] = useState<AuditMode>("live");
  const [scope, setScope] = useState<QuestionScope | "all">("all");
  const [query, setQuery] = useState("");
  const active = activeChecklist(state.checklists, mode);
  if (!active) return null;
  const q = query.trim().toLowerCase();
  const list = active.questions.filter(
    (x: Question) => (scope === "all" || x.scope === scope) && (!q || x.id.toLowerCase().includes(q) || x.text.toLowerCase().includes(q) || x.section.toLowerCase().includes(q)),
  );

  return (
    <section className="mt-10">
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h2 className="font-serif text-2xl text-ink">Active questions</h2>
        <div className="flex flex-wrap gap-2">
          <select value={mode} onChange={(e) => setMode(e.target.value as AuditMode)} className="h-10 rounded-xl border border-line bg-white px-3 text-sm" aria-label="Checklist">
            <option value="live">Live</option>
            <option value="prelive">Pre-live</option>
          </select>
          <select value={scope} onChange={(e) => setScope(e.target.value as QuestionScope | "all")} className="h-10 rounded-xl border border-line bg-white px-3 text-sm" aria-label="Scope">
            <option value="all">All scopes</option>
            {(Object.keys(SCOPE_LABEL) as QuestionScope[]).map((k) => (
              <option key={k} value={k}>
                {SCOPE_LABEL[k]}
              </option>
            ))}
          </select>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search ID or text" className="h-10 w-48 rounded-xl border border-line bg-white px-3 text-sm" />
        </div>
      </div>
      <p className="mb-2 text-sm text-muted">
        {list.length} of {active.questions.length} · {MODE_LABEL[mode]} v{active.version}
      </p>
      <Card className="divide-y divide-line">
        {list.map((x) => (
          <div key={x.id} className="flex gap-3 px-4 py-3 text-sm">
            <span className="h-fit shrink-0 rounded-md bg-sand px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">{x.id}</span>
            <div className="min-w-0 flex-1">
              <p className="text-ink">{x.text}</p>
              <p className="mt-0.5 text-xs text-muted">
                {x.section} · {SCOPE_LABEL[x.scope]} · Applies to {x.applicability}
                {x.criticality === "Critical" && <span className="font-semibold text-fail"> · Critical</span>}
              </p>
              {x.parked && <p className="mt-1 text-xs text-partial">{x.parked}</p>}
            </div>
          </div>
        ))}
        {list.length === 0 && <p className="px-4 py-6 text-center text-sm text-muted">No questions match.</p>}
      </Card>
    </section>
  );
}
