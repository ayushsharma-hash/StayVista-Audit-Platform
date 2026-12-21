"use client";

import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { RESULT_LABEL } from "@/lib/audit";
import { STATUS_LABEL, type AuditStatus } from "@/lib/status";
import type { Result } from "@/lib/types";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "ghost" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-brand text-white hover:bg-brand-dark disabled:bg-brand/40",
  secondary: "bg-white text-ink border border-line hover:border-ink/30 disabled:text-muted/60",
  ghost: "text-brand hover:bg-brand-soft disabled:text-muted/60",
  danger: "bg-fail text-white hover:bg-fail/90 disabled:bg-fail/40",
};

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg" }) {
  return (
    <button
      {...rest}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors disabled:cursor-not-allowed",
        size === "sm" && "h-9 px-3 text-sm",
        size === "md" && "h-11 px-4 text-[15px]",
        size === "lg" && "h-12 px-5 text-base",
        VARIANTS[variant],
        className,
      )}
    />
  );
}

export function ButtonLink({
  href,
  variant = "primary",
  className,
  children,
}: {
  href: string;
  variant?: Variant;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cx(
        "inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-medium transition-colors",
        VARIANTS[variant],
        className,
      )}
    >
      {children}
    </Link>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("rounded-2xl border border-line bg-white shadow-card", className)}>{children}</div>;
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">{eyebrow}</p>}
        <h1 className="mt-1 font-serif text-[28px] leading-tight text-ink sm:text-[32px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-[15px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

const STATUS_STYLE: Record<AuditStatus, string> = {
  created: "bg-na-soft text-na",
  allocated: "bg-sand text-ink",
  in_progress: "bg-brand-soft text-brand",
  qc_pending: "bg-partial-soft text-partial",
  rework: "bg-fail-soft text-fail",
  completed: "bg-pass-soft text-pass",
};

export function StatusBadge({ status, className }: { status: AuditStatus; className?: string }) {
  return (
    <span className={cx("inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", STATUS_STYLE[status], className)}>
      {STATUS_LABEL[status]}
    </span>
  );
}

const RESULT_STYLE: Record<Result, string> = {
  pass: "bg-pass-soft text-pass",
  partial: "bg-partial-soft text-partial",
  fail: "bg-fail-soft text-fail",
  na: "bg-na-soft text-na",
};

export function ResultPill({ result, className }: { result?: Result; className?: string }) {
  if (!result) return <span className={cx("inline-flex rounded-full bg-sand px-2.5 py-1 text-xs font-semibold text-muted", className)}>Not answered</span>;
  return (
    <span className={cx("inline-flex rounded-full px-2.5 py-1 text-xs font-semibold", RESULT_STYLE[result], className)}>
      {RESULT_LABEL[result]}
    </span>
  );
}

export const RESULT_BUTTON_ACTIVE: Record<Result, string> = {
  pass: "bg-pass text-white border-pass",
  partial: "bg-partial text-white border-partial",
  fail: "bg-fail text-white border-fail",
  na: "bg-na text-white border-na",
};

export function Assumption({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx("flex gap-2.5 rounded-xl border border-dashed border-partial/40 bg-partial-soft/50 px-3.5 py-2.5 text-[13px] leading-snug text-ink", className)}>
      <span className="mt-px h-fit shrink-0 self-start rounded bg-partial px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">Assumption</span>
      <span>{children}</span>
    </div>
  );
}

export function Notice({ tone = "info", title, children, className }: { tone?: "info" | "warn" | "danger" | "success"; title?: string; children?: ReactNode; className?: string }) {
  const tones = {
    info: "border-line bg-sand/60",
    warn: "border-partial/30 bg-partial-soft/70",
    danger: "border-fail/25 bg-fail-soft/70",
    success: "border-pass/25 bg-pass-soft/70",
  } as const;
  return (
    <div className={cx("rounded-xl border px-4 py-3 text-[14px] text-ink", tones[tone], className)}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={cx(title && "mt-0.5", "text-ink/85")}>{children}</div>}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-white/60 px-6 py-10 text-center">
      <p className="font-serif text-lg text-ink">{title}</p>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  );
}

export function ProgressBar({ value, total, className }: { value: number; total: number; className?: string }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <div className={cx("h-1.5 w-full overflow-hidden rounded-full bg-sand", className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "mt-1.5 block h-11 w-full rounded-xl border border-line bg-white px-3.5 text-[15px] text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15";

export function Icon({ name, className }: { name: "camera" | "check" | "chevron-right" | "chevron-left" | "pin" | "lock" | "flag" | "print" | "refresh" | "x"; className?: string }) {
  const paths: Record<string, ReactNode> = {
    camera: (
      <>
        <path d="M4 8h3l2-2.5h6L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
        <circle cx="12" cy="13" r="3.5" />
      </>
    ),
    check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
    "chevron-right": <path d="m9 6 6 6-6 6" />,
    "chevron-left": <path d="m15 6-6 6 6 6" />,
    pin: (
      <>
        <path d="M12 21s-6.5-5.8-6.5-11a6.5 6.5 0 0 1 13 0c0 5.2-6.5 11-6.5 11Z" />
        <circle cx="12" cy="10" r="2.3" />
      </>
    ),
    lock: (
      <>
        <rect x="5" y="10.5" width="14" height="10" rx="2" />
        <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
      </>
    ),
    flag: <path d="M5 21V4m0 0h11l-2 4 2 4H5" />,
    print: (
      <>
        <path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2" />
        <path d="M7 14h10v6H7z" />
      </>
    ),
    refresh: <path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" />,
    x: <path d="M6 6l12 12M18 6 6 18" />,
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={cx("h-5 w-5", className)} aria-hidden>
      {paths[name]}
    </svg>
  );
}

export function formatDate(iso?: string, withTime = false): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}
