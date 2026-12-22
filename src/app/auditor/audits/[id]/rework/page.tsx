"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ClosingFields } from "@/components/closing-fields";
import { Lightbox, Photo } from "@/components/photo";
import { QuestionCard } from "@/components/question-card";
import { Shell } from "@/components/shell";
import { Button, Icon, Notice, ProgressBar, ResultPill, StatusBadge, formatDate } from "@/components/ui";
import { CLOSING_PHOTO, CLOSING_SIGNATURE, isReworkFixed, lastRejection, photoRequired, propertyItems, reworkView, roomItems, type Item } from "@/lib/audit";
import { setAnswer, submitAudit } from "@/lib/actions";
import { MODE_LABEL } from "@/lib/checklist";
import { useStore } from "@/lib/store";

export default function ReworkPage() {
  return (
    <Shell roles={["auditor"]} wide={false}>
      <Rework />
    </Shell>
  );
}

function Rework() {
  const { id } = useParams<{ id: string }>();
  const { audit: getAudit, property: getProperty, user, me, update, questionsFor } = useStore();
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const audit = getAudit(id);
  const property = audit ? getProperty(audit.propertyId) : undefined;

  useEffect(() => {
    // Only bounce back to the main flow if the audit is still being worked; after a resubmit we go to My audits.
    if (audit && (audit.status === "allocated" || audit.status === "in_progress") && audit.auditorId === me?.id) router.replace(`/auditor/audits/${audit.id}`);
  }, [audit, me?.id, router]);

  if (!audit || !property || audit.auditorId !== me?.id) {
    return <Notice title="Audit not found">This audit isn’t assigned to you.</Notice>;
  }
  if (audit.status !== "rework") {
    return (
      <Notice title="No rework open">
        This audit has nothing to fix right now.{" "}
        <Link href="/auditor" className="font-medium text-brand">
          Back to my audits
        </Link>
      </Notice>
    );
  }

  const rejection = lastRejection(audit);
  const qs = questionsFor(audit);
  const all: Item[] = [...propertyItems(property, qs), ...roomItems(audit, property, qs)];
  const flaggedItems = all.filter((i) => audit.reworkItems.includes(i.key));
  const closingPhoto = audit.reworkItems.includes(CLOSING_PHOTO);
  const closingSig = audit.reworkItems.includes(CLOSING_SIGNATURE);
  const fixed = audit.reworkItems.filter((k) => isReworkFixed(audit, k)).length;
  const total = audit.reworkItems.length;

  function resubmit() {
    if (!me || !audit) return;
    update((s) => submitAudit(s, audit.id, me.id));
    router.push("/auditor");
  }

  return (
    <>
      <Link href="/auditor" className="inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-ink">
        <Icon name="chevron-left" className="h-4 w-4" /> My audits
      </Link>
      <div className="mt-2 flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-fail">Rework</p>
          <h1 className="mt-1 font-serif text-[26px] leading-tight text-ink">{property.name}</h1>
          <p className="mt-0.5 text-sm text-muted">
            {audit.code} · {MODE_LABEL[audit.mode]} audit · {audit.cycle}
          </p>
        </div>
        <StatusBadge status={audit.status} className="mt-1" />
      </div>

      {rejection && (
        <div className="mt-5 rounded-2xl border border-fail/30 bg-white p-5 shadow-card">
          <p className="text-sm font-semibold text-fail">
            Sent back by {user(rejection.reviewerId)?.name ?? "QC"} · {formatDate(rejection.at, true)}
          </p>
          <p className="mt-2 text-[15px] leading-relaxed text-ink">{rejection.reason}</p>
          <p className="mt-3 text-sm text-muted">
            Only the {total} item{total === 1 ? "" : "s"} below need{total === 1 ? "s" : ""} work. Check each again and re-select the answer. Fail and Partial need a new photo. Everything else stays as you submitted it.
          </p>
        </div>
      )}

      <div className="sticky top-14 z-20 -mx-4 my-5 border-b border-line bg-canvas/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
        <div className="mb-2 flex justify-between text-xs text-muted">
          <span>
            {fixed} of {total} fixed
          </span>
          <span>Round {(rejection?.round ?? 0) + 1} goes to QC next</span>
        </div>
        <ProgressBar value={fixed} total={total} />
      </div>

      <div className="space-y-5">
        {flaggedItems.map((item) => {
          const before = audit.reworkBefore[item.key];
          const done = isReworkFixed(audit, item.key);
          return (
            <section key={item.key}>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold text-ink">{item.room ? `${item.room.kind === "bedroom" ? "Bedroom" : "Bathroom"} ${item.room.number}` : "Property"}</p>
                {done ? <span className="text-xs font-semibold text-pass">Fixed</span> : <span className="text-xs font-semibold text-fail">Re-select the answer</span>}
              </div>
              {before && (
                <div className="mb-2 flex items-center gap-3 rounded-xl bg-white/70 px-3 py-2">
                  {before.photoId ? (
                    <Photo id={before.photoId} alt="Photo QC rejected" className="h-12 w-16 shrink-0 opacity-80" onOpen={setOpen} />
                  ) : (
                    <span className="flex h-12 w-16 shrink-0 items-center justify-center rounded-xl bg-sand text-[10px] text-muted">{photoRequired(before.result) ? "No photo" : "No photo needed"}</span>
                  )}
                  <div className="text-xs text-muted">
                    <p className="font-medium text-ink">What QC saw</p>
                    <p className="mt-0.5">
                      Answer <ResultPill result={before.result} className="ml-1 !py-0.5" />
                    </p>
                  </div>
                </div>
              )}
              <QuestionCard
                auditId={audit.id}
                item={item}
                answer={reworkView(audit, item.key)}
                highlight={!done}
                onResult={(r) => update((s) => setAnswer(s, audit.id, item.key, { result: r }))}
                onPhoto={(pid) => update((s) => setAnswer(s, audit.id, item.key, { photoId: pid }))}
              />
            </section>
          );
        })}

        {(closingPhoto || closingSig) && (
          <section>
            <p className="mb-2 text-sm font-semibold text-ink">Closing</p>
            <ClosingFields audit={audit} allowPhoto={closingPhoto} allowSignature={closingSig} />
          </section>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto max-w-3xl">
          <Button size="lg" className="w-full" disabled={fixed < total} onClick={resubmit}>
            {fixed < total ? `Fix ${total - fixed} more to resubmit` : "Resubmit to QC"}
          </Button>
        </div>
      </div>

      <Lightbox id={open} onClose={() => setOpen(null)} caption="Photo QC rejected" />
    </>
  );
}
