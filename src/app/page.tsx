"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Brand, HOME, ROLE_LABEL } from "@/components/shell";
import { Button, Card, Field, Notice, inputClass } from "@/components/ui";
import { signIn } from "@/lib/actions";
import { useStore } from "@/lib/store";
import type { Role } from "@/lib/types";

const ROLE_COPY: Record<Role, string> = {
  admin: "Checklists, audit status, QC overview and approved reports.",
  auditor: "Assigned audits, the on-site flow and rework.",
  qc: "Review submitted audits. Accept, or send items back.",
};

export default function SignInPage() {
  const { ready, me, backend } = useStore();
  const router = useRouter();

  useEffect(() => {
    if (ready && me) router.replace(HOME[me.role]);
  }, [ready, me, router]);

  return (
    <div className="min-h-screen">
      <div className="mx-auto flex max-w-xl flex-col px-5 py-10 sm:py-16">
        <Brand />
        <h1 className="mt-8 font-serif text-[34px] leading-tight text-ink">Property audits, done once and done right.</h1>
        {backend === "supabase" ? <EmailSignIn /> : <RolePicker />}
      </div>
    </div>
  );
}

function EmailSignIn() {
  const { signInEmail, ready, state, syncError } = useStore();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signedInWithoutRole = ready && state.currentUserId && !state.users.some((u) => u.id === state.currentUserId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signInEmail(email.trim(), password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="mt-3 text-[15px] text-muted">Sign in with your StayVista work email.</p>
      <Card className="mt-8 p-5 sm:p-6">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email">
            <input className={inputClass} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <Field label="Password">
            <input className={inputClass} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          {(error || syncError) && <p className="text-sm text-fail">{error ?? syncError}</p>}
          <Button type="submit" size="lg" className="w-full" disabled={busy || !ready}>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      </Card>
      {signedInWithoutRole && (
        <Notice tone="warn" className="mt-4" title="Your account has no role yet">
          Ask an admin to give you the Admin, Auditor or QC role, then sign in again.
        </Notice>
      )}
      <p className="mt-6 text-[13px] text-muted">Accounts are created by an admin. There is no public sign-up.</p>
    </>
  );
}

function RolePicker() {
  const { state, ready, update, reset } = useStore();
  const router = useRouter();
  const roles: Role[] = ["auditor", "qc", "admin"];
  return (
    <>
      <p className="mt-3 text-[15px] text-muted">Bangalore pilot. Choose who you are signing in as. Each role sees only its own screens.</p>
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
                    <Card className="flex items-center justify-between px-4 py-3.5 transition hover:border-brand/40">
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
        Demo mode: Supabase isn’t configured, so there are no passwords and all data stays in this browser. Add the two public Supabase values to
        .env.local to switch to email and password sign-in.{" "}
        <button type="button" onClick={() => reset()} className="font-medium text-brand underline-offset-2 hover:underline">
          Reset sample data
        </button>
      </div>
    </>
  );
}
