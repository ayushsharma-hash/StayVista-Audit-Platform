"use client";

import { useState } from "react";
import { setClosing } from "@/lib/actions";
import { useStore } from "@/lib/store";
import type { Audit } from "@/lib/types";
import { Photo, PhotoSlot } from "./photo";
import { SignaturePad } from "./signature-pad";
import { Button, Card, inputClass } from "./ui";

export function ClosingFields({ audit, allowPhoto = true, allowSignature = true }: { audit: Audit; allowPhoto?: boolean; allowSignature?: boolean }) {
  const { update } = useStore();
  const [resign, setResign] = useState(false);
  return (
    <div className="space-y-4">
      {allowPhoto && (
        <Card className="p-5">
          <h3 className="font-medium text-ink">Closing property photo</h3>
          <p className="mt-0.5 text-sm text-muted">One wide photo of the property as you leave.</p>
          <div className="mt-3">
            <PhotoSlot auditId={audit.id} photoId={audit.closing.photoId} onChange={(id) => update((s) => setClosing(s, audit.id, { photoId: id }))} label="Take photo" required={!audit.closing.photoId} />
          </div>
        </Card>
      )}
      {allowSignature && (
        <Card className="p-5">
          <h3 className="font-medium text-ink">Property manager sign-off</h3>
          <label className="mt-3 block">
            <span className="text-sm text-muted">Manager’s name</span>
            <input
              className={inputClass}
              value={audit.closing.managerName}
              onChange={(e) => update((s) => setClosing(s, audit.id, { managerName: e.target.value }))}
              placeholder="Full name"
              autoComplete="name"
            />
          </label>
          <div className="mt-4">
            {audit.closing.signatureId && !resign ? (
              <div>
                <Photo id={audit.closing.signatureId} alt="Manager signature" className="h-36 w-full border border-line [&_img]:object-contain" />
                <Button variant="secondary" size="sm" className="mt-2" onClick={() => setResign(true)}>
                  Sign again
                </Button>
              </div>
            ) : (
              <SignaturePad
                auditId={audit.id}
                onSave={(id) => {
                  update((s) => setClosing(s, audit.id, { signatureId: id }));
                  setResign(false);
                }}
              />
            )}
          </div>
        </Card>
      )}
    </div>
  );
}

