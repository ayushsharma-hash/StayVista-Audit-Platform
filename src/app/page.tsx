"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Brand, HOME, ROLE_LABEL } from "@/components/shell";
import { Card, cx } from "@/components/ui";
import { signIn } from "@/lib/actions";
import { useStore } from "@/lib/store";
import type { Role } from "@/lib/types";

const ROLE_COPY: Record<Role, string> = {
  admin: "Checklists, audit status, QC overview and approved reports.",
  auditor: "Assigned audits, the on-site flow and rework.",
  qc: "Review submitted audits. Accept, or send items back.",
};

export default function SignInPage() {
  const { state, ready, me, update, reset } = useStore();
  const router = useRouter();

  useEffect(() => {
    if (ready && me) router.replace(HOME[me.role]);
  }, [ready, me, router]);

  const roles: Role[] = ["auditor", "qc", "admin"];

  return (
    <div className="min-h-screen">
      <div className="mx-auto flex max-w-xl flex-col px-5 py-10 sm:py-16">
        <Brand />
        <h1 className="mt-8 font-serif text-[34px] leading-tight text-ink">Property audits, done once and done right.</h1>
        <p className="mt-3 text-[15px] text-muted">
          Bangalore pilot. Choose who you are signing in as. Each role sees only its own screens.
        </p>

        <div className="mt-8 space-y-6">
          {roles.map((role) => (
            <section key={role}>
              <div className="mb-2 flex items-baseline justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-brand">{ROLE_LABEL[role]}</h2>
                <p className="hidden text-xs text-muted sm:block">{ROLE_COPY[role]}</p>
              </div>
              <div className="grid gap-2">
                {state.users
                  .filter((u) => u.role === role)
                  .map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      disabled={!ready}
                      onClick={() => {
                        update((s) => signIn(s, u.id));
                        router.push(HOME[u.role]);
                      }}
                      className="text-left"
                    >
                      <Card className={cx("flex items-center justify-between px-4 py-3.5 transition hover:border-brand/40")}>
                        <div className="flex items-center gap-3">
                          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-soft font-serif text-base text-brand">
                            {u.name
                              .split(" ")
                              .map((p) => p[0])
                              .join("")}
                          </span>
                          <div>
                            <p className="font-medium text-ink">{u.name}</p>
                            <p className="text-sm text-muted">{u.email}</p>
                          </div>
                        </div>
                        <span className="text-sm font-medium text-brand">Sign in →</span>
                      </Card>
                    </button>
                  ))}
              </div>
            </section>
          ))}
        </div>

        <div className="mt-10 rounded-xl border border-line bg-white/70 px-4 py-3 text-[13px] text-muted">
          Pilot mode: there are no passwords yet, and all data stays in this browser. Supabase sign-in replaces this screen
          when the StayVista project is connected.{" "}
          <button type="button" onClick={() => reset()} className="font-medium text-brand underline-offset-2 hover:underline">
            Reset sample data
          </button>
        </div>
      </div>
    </div>
  );
}
