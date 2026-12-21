"use client";

import { useState } from "react";
import { ROLE_LABEL } from "@/components/shell";
import { Shell } from "@/components/shell";
import { Button, Card, Field, PageHeader, inputClass } from "@/components/ui";
import { addUser } from "@/lib/actions";
import { useStore } from "@/lib/store";
import type { Role } from "@/lib/types";

export default function UsersPage() {
  const { state, update } = useStore();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("auditor");
  const valid = name.trim().length > 1 && /.+@.+\..+/.test(email);
  const roles: Role[] = ["admin", "auditor", "qc"];

  return (
    <Shell roles={["admin"]}>
      <PageHeader eyebrow="Admin" title="Users" description="Three roles: Admin, Auditor and QC reviewer." />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          {roles.map((r) => {
            const users = state.users.filter((u) => u.role === r);
            return (
              <section key={r}>
                <h2 className="mb-2 font-medium text-ink">
                  {ROLE_LABEL[r]} <span className="text-sm font-normal text-muted">· {users.length}</span>
                </h2>
                <Card className="divide-y divide-line">
                  {users.map((u) => {
                    const assigned = state.audits.filter((a) => (r === "auditor" ? a.auditorId === u.id : r === "qc" ? a.qcId === u.id : false)).length;
                    return (
                      <div key={u.id} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-soft font-serif text-sm text-brand">
                            {u.name.split(" ").map((p) => p[0]).join("")}
                          </span>
                          <div>
                            <p className="font-medium text-ink">{u.name}</p>
                            <p className="text-sm text-muted">{u.email}</p>
                          </div>
                        </div>
                        <p className="text-right text-xs text-muted">
                          {u.city}
                          {r !== "admin" && (
                            <>
                              <br />
                              {assigned} audit{assigned === 1 ? "" : "s"}
                            </>
                          )}
                        </p>
                      </div>
                    );
                  })}
                </Card>
              </section>
            );
          })}
        </div>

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
                {roles.map((r) => (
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
            <p className="text-xs text-muted">In the pilot, users are added locally. Email invites arrive with Supabase sign-in.</p>
          </div>
        </Card>
      </div>
    </Shell>
  );
}
