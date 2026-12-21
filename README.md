# StayVista Audit Platform

Internal web app for StayVista property audits: an auditor completes the audit on site, QC accepts it or sends items back, and admin opens the property report once QC approves it. It works on a phone and on a desktop.

This is the first version for the **Bangalore pilot**. It runs entirely on local sample data, so no keys or accounts are needed.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000. Requires Node 18.18 or later.

Data is kept in your browser: records in localStorage and photos in IndexedDB. To start over, use **Reset sample data** on the sign-in page or at the bottom of the admin dashboard.

Other scripts: `npm run build`, `npm start`, `npm run typecheck`.

## Golden path

Best on a phone, or a desktop browser at phone width.

1. **Sign in as Anika Rao (Auditor).** My audits shows a rework item and a new audit.
2. Open **Amber Grove Villa → Start audit**. Location and start time are recorded.
3. **Rooms.** Totals are prefilled (4 bedrooms, 5 bathrooms). The app suggests 2 bedrooms and 3 bathrooms, and you can swap any of them. Confirm.
4. **Property.** Answer a question with Pass / Partial / Fail / N/A and take its photo.
5. **Submit.** To skip answering all 30 items, use the *Fill remaining* pilot shortcut. Then **Submit to QC**. The audit is now locked for the auditor.
6. **Switch user → Sanjay Pillai (QC).** Open the audit, **Mark** one or more items, write a reason, and **Reject**.
7. **Switch user → Anika.** The audit is in Rework and shows only the marked items. Re-select the answer, retake the photo, then **Resubmit to QC**.
8. **Switch user → Sanjay.** The items you redid are tagged *Reworked*. **Accept**.
9. **Switch user → Meera Iyer (Admin).** The dashboard counts add up to the total. Under **Reports**, open the Amber Grove report: the property result, each sampled room, and the sign-off.

You can also open Riverbend Resort's rework (Anika), the audit waiting in QC (Sanjay), and the approved November report (Meera).

## What's in this version

| Role | Screens |
| --- | --- |
| Admin | Dashboard, Checklist, Audits (create, allocate, reassign), QC queue (change reviewer), Users, Reports |
| Auditor | My audits, the audit flow (rooms → property → room checks → closing → submit), Rework |
| QC | Queue (waiting, sent back, accepted), Review |

- **Statuses** are defined in one file, `src/lib/status.ts`: `created → allocated → in_progress → qc_pending → completed`. A rejection moves the audit to `rework`, and resubmitting returns it to `qc_pending`.
- **In field** means allocated, in progress, or rework. The dashboard tiles (not allocated, in field, QC pending, completed) always sum to the total.
- **Answers** are Pass, Partial, Fail or N/A, with one photo slot per question.
- **Property questions** are answered once. **Room questions** are answered separately for each sampled bedroom and bathroom.
- **Closing** is one property photo, the manager's name, and a signature drawn on screen.
- **QC** accepts or rejects the whole audit. A rejection needs a reason and at least one marked item. Rework shows only the marked items, and QC then reviews the audit again. The auditor can't edit an audit while QC has it or after it is approved.
- **The report** opens only after approval.
- **Photos** are resized on the device before saving (long edge 1280 px, JPEG quality ~0.72), so each one is small and saves quickly.

## Checklist content

The pilot loads a subset of the client's **Live** sheet. IDs and text are copied from it: 8 property questions (MA-011, 049, 051, 057, 063, 114, 122, 129), 8 bedroom questions (MA-041, 042, 044, 047, 055, 056, 112, 113) and 2 bathroom questions (MA-039, 040). The list is in `src/lib/checklist.ts`.

- Mystery-only questions are left out.
- **MA-046 / MA-048** and **MA-133 / MA-135** are duplicate rows in the sheet. All four are left out until the client says which ID to keep.
- Pre-live questions are not loaded. The Checklist page shows the sheet counts against the PDF counts, including the Pre-live 212/17 vs 213/16 difference.
- There is no CSV importer yet. The upload button is disabled.

## Assumptions (labelled in the app)

1. **Sampled rooms.** The app suggests every other room (1, 3, 5 …), 50% of bedrooms and 50% of bathrooms, rounded up. The auditor can swap rooms and then confirms them. The PDF does not say how rooms are chosen.
2. **Room totals.** The auditor enters the totals, prefilled from the property record and editable. If they differ from the record, QC sees both numbers.
3. **Photos.** Each answer needs its photo, except N/A. The sheets don't mark photos as required.
4. **Mixed rows.** MA-041, MA-044 and MA-056 are answered per sampled bedroom. The sheet says they also cover common areas.
5. **Rework.** QC rejection clears the marked items, so the auditor must re-select the answer *and* retake the photo. The closing photo and signature can also be marked.
6. **QC assignment.** A submitted audit goes to the first QC reviewer. Admin can change the reviewer from the QC queue.
7. **Location.** It is recorded once, when the audit starts. If permission is denied, the audit continues and QC sees "Location permission denied".

## Not in this version

- Supabase is not wired in. Sign-in is a role picker; there are no passwords, and data stays in the browser. `.env.example` lists the two public keys the Supabase step will use. Put real values only in `.env.local`, which is gitignored. No service-role key is used.
- Cloudflare R2, the CSV importer, Pre-live questions, offline sync and the mystery audit are not included.

## Project layout

```
src/lib/status.ts      statuses and allowed moves (single source)
src/lib/checklist.ts   loaded questions and sheet-vs-PDF counts
src/lib/audit.ts       sampling, items, completion, rework and tally rules
src/lib/actions.ts     every state change (allocate, submit, accept, reject …)
src/lib/seed.ts        Bangalore pilot sample data
src/lib/store.tsx      local store (localStorage); photos.ts handles IndexedDB and compression
src/app/               screens: /admin, /auditor, /qc
```
