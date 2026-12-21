"use client";

import { QcQueue } from "@/components/qc-queue";
import { Shell } from "@/components/shell";
import { PageHeader } from "@/components/ui";

export default function AdminQcPage() {
  return (
    <Shell roles={["admin"]}>
      <PageHeader eyebrow="Admin" title="QC queue" description="Every audit with QC, sent back, or accepted. Change the reviewer while an audit waits for review." />
      <QcQueue adminView />
    </Shell>
  );
}
