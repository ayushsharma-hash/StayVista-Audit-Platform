-- StayVista audit platform: schema, access rules and photo storage.
-- Run once in the Supabase SQL editor (or with `supabase db push`).
-- The app uses only the public anon key. Everything below is enforced with row-level security,
-- so what each signed-in person can read or change depends on their role.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- People and roles
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  email text not null default '',
  role text check (role in ('admin', 'auditor', 'qc')),  -- null until an admin assigns one
  city text not null default 'Bangalore',
  created_at timestamptz not null default now()
);

-- Every new auth user gets a profile with no role.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data ->> 'name', split_part(coalesce(new.email, ''), '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.app_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

-- ---------------------------------------------------------------------------
-- Properties and checklists
-- ---------------------------------------------------------------------------

create table public.properties (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  type text not null check (type in ('villa', 'resort', 'residency')),
  city text not null default 'Bangalore',
  locality text not null default '',
  manager_name text not null default '',
  created_at timestamptz not null default now()
);

-- A checklist version is immutable. Uploading the workbook again adds a new version;
-- audits keep the version they were created with.
create table public.checklist_versions (
  id text primary key,
  mode text not null check (mode in ('live', 'prelive')),
  version int not null check (version > 0),
  source text not null default '',
  header_fields jsonb not null default '[]',
  uploaded_by uuid references public.profiles (id) default auth.uid(),
  uploaded_at timestamptz not null default now(),
  unique (mode, version)
);

create table public.checklist_questions (
  version_id text not null references public.checklist_versions (id) on delete cascade,
  question_id text not null,
  position int not null,
  section text not null,
  text text not null,
  scope text not null check (scope in ('property', 'bedroom', 'bathroom', 'property_bedroom')),
  sheet_scope text not null default '',
  applicability text not null,
  criticality text not null check (criticality in ('Standard', 'Critical')),
  parked text,
  primary key (version_id, question_id)
);

-- ---------------------------------------------------------------------------
-- Audits
-- ---------------------------------------------------------------------------

create table public.audits (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  property_id uuid not null references public.properties (id),
  mode text not null check (mode in ('live', 'prelive')),
  checklist_version_id text not null references public.checklist_versions (id),
  cycle text not null default '',
  status text not null default 'created'
    check (status in ('created', 'allocated', 'in_progress', 'qc_pending', 'rework', 'completed')),
  auditor_id uuid references public.profiles (id),
  qc_id uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  submitted_at timestamptz,
  completed_at timestamptz,
  gps jsonb,
  gps_note text,
  bedrooms_total int check (bedrooms_total between 0 and 40),
  bathrooms_total int check (bathrooms_total between 0 and 40),
  rooms jsonb not null default '[]',
  rooms_confirmed_at timestamptz,
  closing jsonb not null default '{}',
  rework_items jsonb not null default '[]',
  rework_before jsonb not null default '{}'
);

create index audits_auditor_idx on public.audits (auditor_id);
create index audits_qc_idx on public.audits (qc_id);

create table public.audit_answers (
  audit_id uuid not null references public.audits (id) on delete cascade,
  item_key text not null,
  result text check (result in ('pass', 'partial', 'fail', 'na')),
  result_at timestamptz,
  photo_path text,
  photo_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (audit_id, item_key)
);

create table public.qc_rounds (
  audit_id uuid not null references public.audits (id) on delete cascade,
  round int not null,
  reviewer_id uuid not null references public.profiles (id),
  decision text not null check (decision in ('accepted', 'rejected')),
  reason text,
  flagged jsonb not null default '[]',
  at timestamptz not null default now(),
  primary key (audit_id, round),
  check (decision = 'accepted' or (length(trim(coalesce(reason, ''))) > 0 and jsonb_array_length(flagged) > 0))
);

create table public.audit_history (
  id bigserial primary key,
  audit_id uuid not null references public.audits (id) on delete cascade,
  status text not null,
  at timestamptz not null default now(),
  by uuid references public.profiles (id)
);

create or replace function public.can_see_audit(p_audit uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.audits a
    where a.id = p_audit
      and (public.app_role() = 'admin' or a.auditor_id = auth.uid() or a.qc_id = auth.uid())
  )
$$;

-- ---------------------------------------------------------------------------
-- Status flow, enforced in the database (mirrors src/lib/status.ts)
-- ---------------------------------------------------------------------------

create or replace function public.status_move_allowed(p_from text, p_to text)
returns boolean language sql immutable as $$
  select (p_from, p_to) in (
    ('created', 'allocated'), ('allocated', 'created'), ('allocated', 'in_progress'),
    ('in_progress', 'qc_pending'), ('qc_pending', 'rework'), ('qc_pending', 'completed'),
    ('rework', 'qc_pending')
  )
$$;

create or replace function public.audits_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r text := public.app_role();
  via_qc boolean := coalesce(current_setting('stayvista.qc_decide', true), '') = 'on';
begin
  -- Direct SQL from the dashboard (no signed-in user) is trusted.
  if auth.uid() is null then
    new.updated_at := now();
    return new;
  end if;

  if not via_qc then
    if r is null then
      raise exception 'Your account has no role yet';
    end if;

    if r <> 'admin' then
      if new.property_id <> old.property_id or new.mode <> old.mode or new.code <> old.code
         or new.checklist_version_id <> old.checklist_version_id or new.created_at <> old.created_at
         or new.auditor_id is distinct from old.auditor_id then
        raise exception 'Only an admin can change these audit details';
      end if;
      if new.qc_id is distinct from old.qc_id and not (old.qc_id is null and new.status = 'qc_pending') then
        raise exception 'Only an admin can change the QC reviewer';
      end if;
      if new.rework_items <> old.rework_items or new.rework_before <> old.rework_before or new.completed_at is distinct from old.completed_at then
        raise exception 'Only QC can change review fields';
      end if;
    end if;

    if r = 'auditor' then
      if old.auditor_id is distinct from auth.uid() then
        raise exception 'This audit is not assigned to you';
      end if;
      if old.status not in ('allocated', 'in_progress', 'rework') then
        raise exception 'This audit is locked while QC has it or after approval';
      end if;
    elsif r = 'qc' then
      raise exception 'QC decisions go through qc_decide()';
    end if;
  end if;

  if new.status <> old.status then
    if not public.status_move_allowed(old.status, new.status) then
      raise exception 'Status cannot move from % to %', old.status, new.status;
    end if;
    if old.status = 'qc_pending' and not via_qc then
      raise exception 'QC decisions go through qc_decide()';
    end if;
    if (old.status, new.status) in (('created', 'allocated'), ('allocated', 'created')) and r <> 'admin' then
      raise exception 'Only an admin can allocate audits';
    end if;
    if new.status = 'allocated' and new.auditor_id is null then
      raise exception 'Choose an auditor before allocating';
    end if;
    if (old.status, new.status) in (('allocated', 'in_progress'), ('in_progress', 'qc_pending'), ('rework', 'qc_pending'))
       and new.auditor_id is distinct from auth.uid() then
      raise exception 'Only the assigned auditor can do this';
    end if;
    if new.status = 'qc_pending' and new.qc_id is null then
      new.qc_id := (select id from public.profiles where role = 'qc' order by created_at limit 1);
    end if;
  end if;

  new.updated_at := now();
  return new;
end $$;

create trigger audits_guard before update on public.audits
  for each row execute function public.audits_guard();

create or replace function public.audits_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status <> old.status then
    insert into public.audit_history (audit_id, status, by) values (new.id, new.status, auth.uid());
  end if;
  return new;
end $$;

create trigger audits_history after insert or update on public.audits
  for each row execute function public.audits_history();

-- QC accepts or rejects the whole audit in one step.
-- A rejection needs a reason and at least one marked item.
create or replace function public.qc_decide(
  p_audit uuid, p_decision text, p_reason text, p_flagged text[], p_at timestamptz default now()
) returns void language plpgsql security definer set search_path = public as $$
declare
  a public.audits;
  r text := public.app_role();
  n int;
  before jsonb;
begin
  select * into a from public.audits where id = p_audit for update;
  if not found then raise exception 'Audit not found'; end if;
  if r is null or r not in ('qc', 'admin') then raise exception 'Only QC can review audits'; end if;
  if r = 'qc' and a.qc_id is distinct from auth.uid() then raise exception 'This audit is assigned to another reviewer'; end if;
  if a.status <> 'qc_pending' then raise exception 'This audit is not waiting for QC'; end if;
  if p_decision not in ('accepted', 'rejected') then raise exception 'Unknown decision'; end if;
  if p_decision = 'rejected' and (length(trim(coalesce(p_reason, ''))) = 0 or coalesce(array_length(p_flagged, 1), 0) = 0) then
    raise exception 'A rejection needs a reason and at least one marked item';
  end if;

  select coalesce(max(round), 0) + 1 into n from public.qc_rounds where audit_id = p_audit;
  insert into public.qc_rounds (audit_id, round, reviewer_id, decision, reason, flagged, at)
  values (p_audit, n, auth.uid(), p_decision, nullif(trim(coalesce(p_reason, '')), ''),
          to_jsonb(coalesce(p_flagged, '{}'::text[])), p_at);

  perform set_config('stayvista.qc_decide', 'on', true);
  if p_decision = 'accepted' then
    update public.audits
       set status = 'completed', completed_at = p_at, rework_items = '[]', rework_before = '{}'
     where id = p_audit;
  else
    select coalesce(jsonb_object_agg(x.item_key, jsonb_build_object(
             'result', x.result, 'resultAt', x.result_at,
             'photoId', case when x.photo_path is null then null else 'sb:' || x.photo_path end,
             'photoAt', x.photo_at, 'updatedAt', x.updated_at)), '{}')
      into before
      from public.audit_answers x
     where x.audit_id = p_audit and x.item_key = any (p_flagged);
    if 'c:photo' = any (p_flagged) then
      before := before || jsonb_build_object('c:photo', jsonb_build_object('photoId', a.closing ->> 'photoId', 'updatedAt', a.closing ->> 'updatedAt'));
    end if;
    if 'c:signature' = any (p_flagged) then
      before := before || jsonb_build_object('c:signature', jsonb_build_object('photoId', a.closing ->> 'signatureId', 'updatedAt', a.closing ->> 'updatedAt'));
    end if;
    update public.audits
       set status = 'rework', rework_items = to_jsonb(p_flagged), rework_before = before
     where id = p_audit;
  end if;
  perform set_config('stayvista.qc_decide', 'off', true);
end $$;

revoke all on function public.qc_decide(uuid, text, text, text[], timestamptz) from public, anon;
grant execute on function public.qc_decide(uuid, text, text, text[], timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.properties enable row level security;
alter table public.checklist_versions enable row level security;
alter table public.checklist_questions enable row level security;
alter table public.audits enable row level security;
alter table public.audit_answers enable row level security;
alter table public.qc_rounds enable row level security;
alter table public.audit_history enable row level security;

-- Profiles: everyone signed in can see names and roles; only an admin changes roles, never their own.
create policy profiles_read on public.profiles for select to authenticated using (true);
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.app_role() = 'admin' and id <> auth.uid())
  with check (public.app_role() = 'admin' and id <> auth.uid());

-- Properties and checklists: readable by every role; written by admins.
create policy properties_read on public.properties for select to authenticated using (public.app_role() is not null);
create policy properties_admin on public.properties for insert to authenticated with check (public.app_role() = 'admin');
create policy properties_admin_update on public.properties for update to authenticated using (public.app_role() = 'admin');

create policy checklist_versions_read on public.checklist_versions for select to authenticated using (public.app_role() is not null);
create policy checklist_versions_admin on public.checklist_versions for insert to authenticated with check (public.app_role() = 'admin');
create policy checklist_questions_read on public.checklist_questions for select to authenticated using (public.app_role() is not null);
create policy checklist_questions_admin on public.checklist_questions for insert to authenticated with check (public.app_role() = 'admin');

-- Audits: admin sees all; auditors see audits assigned to them; QC sees audits assigned to them.
create policy audits_read on public.audits for select to authenticated using (public.can_see_audit(id));
create policy audits_admin_insert on public.audits for insert to authenticated
  with check (public.app_role() = 'admin' and status = 'created');
create policy audits_update on public.audits for update to authenticated
  using (public.app_role() = 'admin' or auditor_id = auth.uid())
  with check (public.app_role() = 'admin' or auditor_id = auth.uid());

-- Answers: readable with the audit; written only by the assigned auditor while the audit is
-- in progress, or during rework for the items QC marked.
create policy answers_read on public.audit_answers for select to authenticated using (public.can_see_audit(audit_id));
create policy answers_write on public.audit_answers for insert to authenticated
  with check (exists (
    select 1 from public.audits a
    where a.id = audit_id and a.auditor_id = auth.uid()
      and (a.status = 'in_progress' or (a.status = 'rework' and a.rework_items ? item_key))
  ));
create policy answers_update on public.audit_answers for update to authenticated
  using (exists (
    select 1 from public.audits a
    where a.id = audit_id and a.auditor_id = auth.uid()
      and (a.status = 'in_progress' or (a.status = 'rework' and a.rework_items ? item_key))
  ));

-- QC rounds and history: read with the audit; written only by qc_decide() and triggers.
create policy qc_rounds_read on public.qc_rounds for select to authenticated using (public.can_see_audit(audit_id));
create policy history_read on public.audit_history for select to authenticated using (public.can_see_audit(audit_id));

-- ---------------------------------------------------------------------------
-- Photo storage: private bucket, one folder per audit
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('stayvista-photos', 'stayvista-photos', false)
on conflict (id) do nothing;

create or replace function public.try_uuid(p text)
returns uuid language plpgsql immutable as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

create policy photos_read on storage.objects for select to authenticated
  using (bucket_id = 'stayvista-photos' and public.can_see_audit(public.try_uuid((storage.foldername(name))[1])));

create policy photos_upload on storage.objects for insert to authenticated
  with check (
    bucket_id = 'stayvista-photos'
    and exists (
      select 1 from public.audits a
      where a.id = public.try_uuid((storage.foldername(name))[1])
        and a.auditor_id = auth.uid()
        and a.status in ('in_progress', 'rework')
    )
  );

-- New Supabase projects do not grant table access to signed-in users.
-- These grants let the app reach the tables; the policies above still decide who can see each row.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
