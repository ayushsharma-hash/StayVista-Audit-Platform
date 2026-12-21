"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useStore } from "@/lib/store";
import type { Role } from "@/lib/types";
import { cx } from "./ui";

const NAV: Record<Role, { href: string; label: string }[]> = {
  admin: [
    { href: "/admin", label: "Dashboard" },
    { href: "/admin/checklist", label: "Checklist" },
    { href: "/admin/audits", label: "Audits" },
    { href: "/admin/qc", label: "QC queue" },
    { href: "/admin/users", label: "Users" },
    { href: "/admin/reports", label: "Reports" },
  ],
  auditor: [{ href: "/auditor", label: "My audits" }],
  qc: [{ href: "/qc", label: "QC queue" }],
};

export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", auditor: "Auditor", qc: "QC reviewer" };
export const HOME: Record<Role, string> = { admin: "/admin", auditor: "/auditor", qc: "/qc" };

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-baseline gap-2", className)}>
      <span className="font-serif text-[19px] font-semibold tracking-tight text-brand">StayVista</span>
      <span className="text-[13px] font-medium text-muted">Audit</span>
    </span>
  );
}

/** Page frame with the role's navigation. Redirects anyone without the right role. */
export function Shell({ roles, children, wide = true }: { roles: Role[]; children: ReactNode; wide?: boolean }) {
  const { ready, me, signOut, backend, syncError, saving } = useStore();
  const router = useRouter();
  const pathname = usePathname();
  const allowed = Boolean(me && roles.includes(me.role));

  useEffect(() => {
    if (!ready) return;
    if (!me) router.replace("/");
    else if (!roles.includes(me.role)) router.replace(HOME[me.role]);
  }, [ready, me, roles, router]);

  if (!ready || !allowed || !me) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted">Loading…</div>;
  }

  const nav = NAV[me.role];
  const isActive = (href: string) => (href === HOME[me.role] ? pathname === href : pathname.startsWith(href));

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/95 backdrop-blur print:hidden">
        <div className={cx("mx-auto flex h-14 items-center justify-between gap-4 px-4 sm:px-6", wide ? "max-w-6xl" : "max-w-3xl")}>
          <Link href={HOME[me.role]} className="shrink-0">
            <Brand />
          </Link>
          {nav.length > 1 && (
            <nav className="hidden items-center gap-1 md:flex">
              {nav.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className={cx(
                    "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                    isActive(n.href) ? "bg-white text-brand shadow-card" : "text-muted hover:text-ink",
                  )}
                >
                  {n.label}
                </Link>
              ))}
            </nav>
          )}
          <div className="flex items-center gap-3">
            <div className="hidden text-right leading-tight sm:block">
              <p className="text-sm font-medium text-ink">{me.name}</p>
              <p className="text-xs text-muted">{ROLE_LABEL[me.role]}</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await signOut();
                router.push("/");
              }}
              className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium text-ink hover:border-ink/30"
            >
              {backend === "supabase" ? "Sign out" : "Switch user"}
            </button>
          </div>
        </div>
        {nav.length > 1 && (
          <nav className="flex gap-1 overflow-x-auto px-4 pb-2 md:hidden">
            {nav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={cx(
                  "shrink-0 rounded-full px-3 py-1.5 text-sm font-medium",
                  isActive(n.href) ? "bg-brand text-white" : "bg-white text-muted",
                )}
              >
                {n.label}
              </Link>
            ))}
          </nav>
        )}
      </header>
      {(syncError || saving) && (
        <div className={cx("print:hidden", syncError ? "bg-fail-soft" : "bg-sand")}>
          <p className={cx("mx-auto px-4 py-2 text-sm sm:px-6", wide ? "max-w-6xl" : "max-w-3xl", syncError ? "text-fail" : "text-muted")}>
            {syncError ?? "Saving…"}
          </p>
        </div>
      )}
      <main className={cx("mx-auto px-4 pb-28 pt-6 sm:px-6 sm:pt-8", wide ? "max-w-6xl" : "max-w-3xl")}>{children}</main>
    </div>
  );
}
