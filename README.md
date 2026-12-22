# StayVista Audit Platform

Internal web app for StayVista property audits: an auditor completes the audit on site, QC accepts it or sends items back, and admin opens the property report once QC approves it. It works on a phone and on a desktop.

This is the version for the **Bangalore pilot**. It runs in one of two modes:

- **Demo mode**, when the Supabase values are empty. Sample data lives in your browser and sign-in is a role picker.
- **Supabase mode**, when both public Supabase values are set. Email and password sign-in, with data and photos stored in StayVista's own Supabase project.

## Run without Supabase (demo)

```bash
npm install
npm run dev
```

Open http://localhost:3000 and pick a person. Records are kept in localStorage and photos in IndexedDB. **Reset sample data** is on the sign-in page and at the bottom of the admin dashboard. Requires Node 18.18 or later.

## Run with Supabase

1. In your StayVista Supabase project, open the SQL editor. Run `supabase/migrations/20261221000000_stayvista_schema.sql`, then `supabase/seed.sql`. If the schema was already run before residencies were added, also run `supabase/migrations/20261222000000_residency_type.sql`.
   - The schema creates the tables, the row-level security rules, the status-flow trigger, the `qc_decide` function, and the private `stayvista-photos` storage bucket.
   - The seed adds the two Bangalore pilot properties.
2. Under **Authentication → Users → Add user**, create the first admin with an email and a password. Then give them the role in the SQL editor:
   ```sql
   update public.profiles set role = 'admin', name = 'Your Name' where email = 'you@example.com';
   ```
3. Copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   - Find both in the project's API settings.
   - `.env.local` is gitignored. Never commit it.
   - The app uses only these two public values and has no service-role key.
4. Start the app and sign in as the admin:
   ```bash
   npm run dev
   ```
5. **Checklist → Upload** the client workbook. It is validated, and then the Live and Pre-live questions are loaded.
6. Add auditors and QC reviewers the same way: create each user in the Supabase dashboard, then give them a role on **Users**.

## Golden path (demo mode)

1. **Anika Rao (Auditor)** → **Amber Grove Villa** → **Start audit**. Location and start time are recorded.
2. **Rooms:** type the bedroom and bathroom counts, for example 4 and 5. The app suggests every other room, and you can swap any. Confirm.
3. **Property:** answer the questions section by section.
   - Pass and N/A need no photo.
   - Fail and Partial need one.
4. **Room checks:** answer each sampled bedroom and bathroom separately.
5. **Closing:** take the property photo, check the manager's name, and draw the signature. **Submit to QC**. The audit is now locked for the auditor.
6. **Switch user → Sanjay Pillai (QC):** open the audit, **Mark** the items that need work, write a reason, and **Reject**.
7. **Anika:** Rework shows only the marked items. Re-select each answer; Fail and Partial need a new photo. **Resubmit to QC**.
8. **Sanjay:** the redone items are tagged *Reworked*. **Accept**.
9. **Meera Iyer (Admin):** the dashboard tiles add up to the total. Under **Reports**, open the report: the property result, each sampled room, and the sign-off.

## Rules in this version

- **Statuses** are defined in one file, `src/lib/status.ts`: `created → allocated → in_progress → qc_pending → completed`. A rejection moves the audit to `rework`, and resubmitting returns it to `qc_pending`. The same flow is enforced in the database.
- **In field** means allocated, in progress, or rework. The dashboard tiles always sum to the total.
- **Answers** are Pass, Partial, Fail or N/A. There is one photo slot per question; a photo is required only for Fail and Partial.
- **Property questions** are answered once. **Room questions** are answered separately for each sampled bedroom and bathroom. On a Pre-live audit, **PL-116** is answered in every bedroom.
- **Closing** is one property photo, the manager's name, and a signature drawn on screen.
- **QC** accepts or rejects the whole audit. A rejection needs a reason and at least one marked item. Rework shows only those items, and QC then reviews again. The auditor can't edit an audit while QC has it or after approval.
- **The report** opens only after approval.
- **Photos** are resized on the device before saving (long edge 1280 px, JPEG quality ~0.72), so uploads stay quick on site.

## Checklist

The bundled checklist is the client workbook *STAYVISTA - Client Checklist*. IDs, sections, text, applicability and criticality are copied as written; the data is in `src/lib/checklist-data.ts`.

| Sheet | Loaded | Notes |
| --- | --- | --- |
| Live | 94 property, 9 bedroom, 2 bathroom (105) | The 48 mystery-only rows are excluded. **MA-046** and **MA-133** are kept; their duplicates **MA-048** and **MA-135** are left out. Bedroom or bathroom comes from column I. |
| Pre-live | 212 property, 14 bedroom, 2 bathroom, 1 property + bedroom (229) | Every row follows its column H scope, except **PL-116**, which is answered in every bedroom. **PL-094** (Wi-Fi) is asked for the property and in each sampled bedroom. **PL-130** is asked per sampled bedroom. Counted this way, the sheet matches the PDF: 213 general and 16 room-related rows. |

- **Applicability** filters questions by property type. For example, Resort/Residency questions don't appear for a villa.
- **Upload (Admin → Checklist):** reads the .xlsx in the browser and checks every row before anything loads. It checks the headers, the ID format, duplicate IDs, applicability, criticality and scope, and lists each problem with its row number.
  - Live divider rows are skipped.
  - The Pre-live header fields under the questions (City, Type of audit, …) are kept as header fields, not questions.
  - A row that repeats an earlier question's text is left out, keeping the first ID.
- **Versions:** each upload adds a new version. New audits use the newest version; an audit keeps the version it was created with, so an upload never changes audits already in progress.

## Labelled assumptions

1. **Room sample:** the app suggests every other room (1, 3, 5 …), 50% of bedrooms and 50% of bathrooms, rounded up. The auditor can swap rooms and then confirms.
2. **Mixed Live rows:** MA-041, MA-044 and MA-056 are answered per sampled bedroom, although the sheet says they also cover common areas.
3. **QC assignment:** a submitted audit goes to the first QC reviewer. Admin can change the reviewer from the QC queue.
4. **Location:** it is recorded once, when the audit starts. If permission is denied, the audit continues and QC sees why.

## Decided

- **PL-116** is answered in every bedroom, because the question asks for every sellable room. Other room questions stay on the 50% sample.
- The auditor types the bedroom and bathroom counts after starting the audit.

## Parked (not decided)

- Who selects the sample: the app suggests rooms, and the auditor can swap them.
- Attached bathrooms, common bathrooms, or both.

## Not in this version

Cloudflare R2, offline sync, and mystery audits. An admin can add a property from **Audits → Add property**. The two Bangalore pilot properties are also in `supabase/seed.sql` and in the demo sample data.

## Project layout

```
src/lib/status.ts            statuses and allowed moves (single source)
src/lib/checklist-data.ts    bundled Live and Pre-live questions from the workbook
src/lib/checklist-import.ts  workbook validation; xlsx.ts reads the file
src/lib/audit.ts             sampling, items, photo rule, rework and tally rules
src/lib/actions.ts           every state change (allocate, submit, accept, reject …)
src/lib/store.tsx            demo store or Supabase, chosen by the env values
src/lib/remote.ts            Supabase load and save
supabase/                    schema, access rules, storage bucket, seed
src/app/                     screens: /admin, /auditor, /qc
```
