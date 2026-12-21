"use client";

import { useState } from "react";
import { ROLE_LABEL, Shell } from "@/components/shell";
import { Button, Card, Field, PageHeader, inputClass } from "@/components/ui";
import { addUser, assignPendingRole, setUserRole } from "@/lib/actions";
import { useStore } from "@/lib/store";
import type { Role } from "@/lib/types";

const ROLES: Role[] = ["admin", "auditor", "qc"];

export default function UsersPage() {
  return (
    <Shell roles={["admin"]}>
      <PageHeader eyebrow="Admin" title="Users" description="Three roles: Admin, Auditor and QC reviewer." />
      <Users />
    </Shell>
  );
}

function Users() {
  const { state, update, backend, me } = useStore();
  const pending = state.pendingUsers ?? [];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        {backend === "supabase" && pending.length > 0 && (
          <section>
            <h2 className="mb-2 font-medium text-ink">
              Waiting for a role <span className="text-sm font-normal text-muted">· {pending.length}</span>
            </h2>
            <Card className="divide-y divide-line">
              {pending.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <p className="font-medium text-ink">{p.name}</p>
                    <p className="text-sm text-muted">{p.email}</p>
                  </div>
                  <select
                    aria-label={`Role for ${p.name}`}
                    defaultValue=""
                    onChange={(e) => e.target.value && update((s) => assignPendingRole(s, p.id, e.target.value as Role))}
                    className="h-10 rounded-xl border border-line bg-white px-3 text-sm"
                  >
                    <option value="" disabled>
                      Give a role…
                    </option>
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABEL[r]}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </Card>
          </section>
        )}

        {ROLES.map((r) => {
          const users = state.users.filter((u) => u.role === r);
          return (
            <section key={r}>
              <h2 className="mb-2 font-medium text-ink">
                {ROLE_LABEL[r]} <span className="text-sm font-normal text-muted">· {users.length}</span>
              </h2>
              <Card className="divide-y divide-line">
                {users.length === 0 && <p className="px-4 py-3 text-sm text-muted">No one yet.</p>}
                {users.map((u) => {
                  const assigned = state.audits.filter((a) => (r === "auditor" ? a.auditorId === u.id : r === "qc" ? a.qcId === u.id : false)).length;
                  return (
                    <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-soft font-serif text-sm text-brand">
                          {u.name
                            .split(" ")
                            .map((p) => p[0])
                            .join("")
                            .slice(0, 2)}
                        </span>
                        <div>
                          <p className="font-medium text-ink">{u.name}</p>
                          <p className="text-sm text-muted">
                            {u.email}
                            {r !== "admin" && ` · ${assigned} audit${assigned === 1 ? "" : "s"}`}
                          </p>
                        </div>
                      </div>
                      {backend === "supabase" && u.id !== me?.id && (
                        <select
                          aria-label={`Role for ${u.name}`}
                          value={u.role}
                          onChange={(e) => update((s) => setUserRole(s, u.id, e.target.value as Role))}
                          className="h-9 rounded-xl border border-line bg-white px-2.5 text-sm"
                        >
                          {ROLES.map((x) => (
                            <option key={x} value={x}>
                              {ROLE_LABEL[x]}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  );
                })}
              </Card>
            </section>
          );
        })}
      </div>

      {backend === "supabase" ? <AddUserSupabase /> : <AddUserDemo />}
    </div>
  );
}

function AddUserSupabase() {
  return (
    <Card className="h-fit p-5 text-sm text-ink/85">
      <h2 className="font-serif text-lg text-ink">Add a user</h2>
      <ol className="mt-3 list-decimal space-y-2 pl-4">
        <li>In the Supabase dashboard, open Authentication → Users → Add user, and create the person with their email and a password.</li>
        <li>They appear here under “Waiting for a role”.</li>
        <li>Give them Admin, Auditor or QC. They can then sign in.</li>
      </ol>
      <p className="mt-3 text-xs text-muted">Creating accounts from inside the app would need a service-role key, which this app does not use.</p>
    </Card>
  );
}

function AddUserDemo() {
  const { update } = useStore();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("auditor");
  const valid = name.trim().length > 1 && /.+@.+\..+/.test(email);
  return (
    <Card className="h-fit p-5">
      <h2 className="font-serif text-lg text-ink">Add a user</h2>
      <div className="mt-4 space-y-4">
        <Field label="Full name">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Work email">
          <input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Role">
          <select className={inputClass} value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </Field>
        <Button
          className="w-full"
          disabled={!valid}
          onClick={() => {
            update((s) => addUser(s, { name, email, role }));
            setName("");
            setEmail("");
          }}
        >
          Add user
        </Button>
        <p className="text-xs text-muted">Demo mode: users are added in this browser only.</p>
      </div>
    </Card>
  );
}
