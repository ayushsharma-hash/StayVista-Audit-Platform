"use client";

import { useState } from "react";

import { photoRequired, RESULT_LABEL, RESULTS, type Item } from "@/lib/audit";
import type { Answer, Result } from "@/lib/types";
import { PhotoSlot } from "./photo";
import { cx, Icon, RESULT_BUTTON_ACTIVE } from "./ui";

export function QuestionCard({
  auditId,
  item,
  answer,
  onResult,
  onPhoto,
  disabled,
  index,
  highlight,
}: {
  auditId: string;
  item: Item;
  answer?: Answer;
  onResult: (r: Result) => void;
  onPhoto: (id: string) => void;
  disabled?: boolean;
  index?: number;
  highlight?: boolean;
}) {
  const q = item.question;
  const result = answer?.result;
  const required = photoRequired(result);
  const needsPhoto = required && !answer?.photoId;
  const done = Boolean(result && (!required || answer?.photoId));

  return (
    <article
      className={cx(
        "rounded-2xl border bg-white p-4 shadow-card transition-colors sm:p-5",
        highlight ? "border-fail/40" : done ? "border-pass/25" : "border-line",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {index !== undefined && <span className="font-semibold text-muted">{index}.</span>}
          <span className="rounded-md bg-sand px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">{q.id}</span>
          {q.criticality === "Critical" && <span className="rounded-md bg-fail-soft px-1.5 py-0.5 font-semibold text-fail">Critical</span>}
          <span className="text-muted">{q.section.replace(/^\d+\.\s*/, "")}</span>
        </div>
        {done && (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-pass text-white" aria-label="Done">
            <Icon name="check" className="h-3.5 w-3.5" />
          </span>
        )}
      </div>

      <p className="mt-2 text-[16px] leading-snug text-ink">{q.text}</p>
      {q.parked && <p className="mt-2 rounded-lg bg-partial-soft/60 px-2.5 py-1.5 text-xs text-ink/80">{q.parked}</p>}

      <div className="mt-4 grid grid-cols-4 gap-2" role="radiogroup" aria-label={`Answer for ${q.id}`}>
        {RESULTS.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={result === r}
            disabled={disabled}
            onClick={() => onResult(r)}
            className={cx(
              "h-11 rounded-xl border text-[14px] font-semibold disabled:opacity-60",
              result === r ? RESULT_BUTTON_ACTIVE[r] : "border-line bg-canvas text-ink hover:border-ink/30",
            )}
          >
            {RESULT_LABEL[r]}
          </button>
        ))}
      </div>

      {(required || answer?.photoId) ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <PhotoSlot auditId={auditId} photoId={answer?.photoId} onChange={onPhoto} disabled={disabled} required={needsPhoto} compact />
          <p className={cx("text-xs", needsPhoto ? "font-medium text-brand" : "text-muted")}>
            {needsPhoto ? "Photo required for Fail and Partial" : required ? "Photo added" : "Photo optional"}
          </p>
        </div>
      ) : (
        result && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-xs text-muted">No photo needed for {RESULT_LABEL[result]}.</p>
            {!disabled && <OptionalPhoto auditId={auditId} onPhoto={onPhoto} />}
          </div>
        )
      )}
    </article>
  );
}

function OptionalPhoto({ auditId, onPhoto }: { auditId: string; onPhoto: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs font-medium text-brand hover:underline">
        Add a photo anyway
      </button>
    );
  return <PhotoSlot auditId={auditId} onChange={onPhoto} label="Add photo" compact />;
}
