"use client";

import { QcQueue } from "@/components/qc-queue";
import { Shell } from "@/components/shell";
import { PageHeader } from "@/components/ui";

export default function QcQueuePage() {
  return (
    <Shell roles={["qc"]}>
      <PageHeader eyebrow="QC" title="Review queue" description="Audits assigned to you. Accept the whole audit, or send specific items back with a reason." />
      <QcQueue />
    </Shell>
  );
}
