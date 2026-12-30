-- Schools: organizations, classes, roles, shared plans, consent, and an audit log.
--
-- Run after 0003. The app does not use these tables yet, so running this
-- changes nothing for students. Idempotent: safe to run more than once.
-- What each role can see is described in docs/SCHOOLS.md and tested in
-- supabase/tests/.
--
-- Principles
--   * A student's project, chat, and quizzes stay private. Teachers see only a
--     copy of the plan that the student chose to hand in.
--   * Every row that belongs to a class carries its organization, and foreign
--     keys (not just policies) stop rows from crossing organizations.
--   * Schools, invitations, and verified agreements are created by the server
--     (service role) only. A checkbox can never mark a school as verified.

do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'projects' and column_name = 'name') then
    raise exception 'Run 0003_reconcile_live_schema.sql before this file.';
  end if;
end $$;

-- 1. A project's rows must belong to the project's owner ----------------------
-- Policies check user_id, but not that project_id is that same user's project.
do $$
declare child text;
begin
  if not exists (select 1 from pg_constraint where conname = 'projects_id_user_id_key') then
    alter table public.projects add constraint projects_id_user_id_key unique (id, user_id);
  end if;
  foreach child in array array['papers','decisions','messages','summaries','proposed_patches','orient_checks'] loop
    if not exists (select 1 from pg_constraint where conname = child || '_owner_fkey') then
      -- NOT VALID: enforced for new rows; older rows are not re-checked.
      execute format(
        'alter table public.%I add constraint %I foreign key (project_id, user_id)
           references public.projects (id, user_id) on delete cascade not valid',
        child, child || '_owner_fkey');
    end if;
  end loop;
end $$;

-- 2. Tables -------------------------------------------------------------------
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 200),
  kind text not null default 'school' check (kind in ('school', 'district', 'program')),
  -- Set by the server after someone has checked the signed agreement.
  agreement_status text not null default 'none'
    check (agreement_status in ('none', 'pending', 'verified')),
  agreement_verified_at timestamptz,
  -- Handed-in plans older than this are deleted; null keeps them.
  retention_days int check (retention_days between 30 and 3650),
  created_at timestamptz not null default now(),
  check ((agreement_status = 'verified') = (agreement_verified_at is not null))
);

create table if not exists public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('student', 'teacher', 'admin')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 200),
  created_by uuid references auth.users (id) on delete set null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, organization_id)
);

create table if not exists public.class_members (
  class_id uuid not null,
  organization_id uuid not null,
  user_id uuid not null,
  role text not null check (role in ('student', 'teacher')),
  created_at timestamptz not null default now(),
  primary key (class_id, user_id),
  -- The class and the person must be in the same organization.
  foreign key (class_id, organization_id)
    references public.classes (id, organization_id) on delete cascade,
  foreign key (organization_id, user_id)
    references public.organization_members (organization_id, user_id) on delete cascade
);

-- A copy of the finished plan that a student handed in to one class. A copy,
-- because projects.state also holds chat and quizzes, which stay private.
create table if not exists public.class_submissions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null,
  organization_id uuid not null,
  project_id uuid not null,
  student_id uuid not null,
  title text not null check (length(title) between 1 and 200),
  plan text not null check (length(plan) <= 100000),
  -- The student's own comparison of their papers, and the papers they cite.
  synthesis jsonb not null default '{}'::jsonb check (jsonb_typeof(synthesis) = 'object'),
  citations jsonb not null default '[]'::jsonb check (jsonb_typeof(citations) = 'array'),
  submitted_at timestamptz not null default now(),
  unique (class_id, project_id),
  foreign key (class_id, organization_id)
    references public.classes (id, organization_id) on delete cascade,
  foreign key (class_id, student_id)
    references public.class_members (class_id, user_id) on delete cascade,
  foreign key (project_id, student_id)
    references public.projects (id, user_id) on delete cascade
);

-- What someone said (self_attested) is never mixed up with what a school's
-- signed agreement covers (school_verified, written by the server only).
create table if not exists public.consent_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  organization_id uuid references public.organizations (id) on delete cascade,
  kind text not null check (kind in ('age_13_plus', 'guardian_permission', 'school_agreement')),
  method text not null check (method in ('self_attested', 'school_verified')),
  recorded_at timestamptz not null default now(),
  check (method = 'self_attested' or organization_id is not null),
  check (kind <> 'school_agreement' or method = 'school_verified')
);

-- Who changed access to what. Ids only: no names, emails, or student writing.
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  -- No foreign keys: the record outlives what it describes.
  organization_id uuid not null,
  actor_id uuid,
  action text not null check (action in ('insert', 'update', 'delete', 'view')),
  target_table text not null,
  target_id uuid,
  subject_id uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists organization_members_user_idx on public.organization_members (user_id);
create index if not exists classes_organization_idx on public.classes (organization_id);
create index if not exists class_members_user_idx on public.class_members (user_id);
create index if not exists class_submissions_student_idx on public.class_submissions (student_id);
create index if not exists class_submissions_org_date_idx
  on public.class_submissions (organization_id, submitted_at);
create index if not exists consent_records_user_idx on public.consent_records (user_id);
create index if not exists audit_log_org_date_idx on public.audit_log (organization_id, created_at desc);

-- 3. Role checks ----------------------------------------------------------------
-- In their own schema, which the Supabase API does not expose. Security definer,
-- so a policy can look up roles without triggering the policies again.
create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;

create or replace function app.org_role(org uuid)
returns text language sql stable security definer set search_path = '' as $$
  select role from public.organization_members
  where organization_id = org and user_id = auth.uid()
$$;

create or replace function app.in_class(class uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_members
                 where class_id = class and user_id = auth.uid())
$$;

-- Needs both: a teacher in the class, and still staff in the organization.
create or replace function app.teaches(class uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.class_members c
    join public.organization_members o using (organization_id, user_id)
    where c.class_id = class and c.user_id = auth.uid()
      and c.role = 'teacher' and o.role in ('teacher', 'admin'))
$$;

create or replace function app.is_staff(org uuid, person uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organization_members
                 where organization_id = org and user_id = person and role in ('teacher', 'admin'))
$$;

-- Student work moves only under a checked agreement, into a class still running.
create or replace function app.accepts_work(class uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.classes c
    join public.organizations o on o.id = c.organization_id
    where c.id = class and c.archived_at is null and o.agreement_status = 'verified')
$$;

-- Teachers can read student work only while the school's agreement stands.
create or replace function app.reads_work(class uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.teaches(class) and exists (
    select 1 from public.classes c
    join public.organizations o on o.id = c.organization_id
    where c.id = class and o.agreement_status = 'verified')
$$;

revoke all on all functions in schema app from public;
grant execute on function app.org_role(uuid), app.in_class(uuid), app.teaches(uuid), app.is_staff(uuid, uuid),
  app.accepts_work(uuid), app.reads_work(uuid)
  to authenticated, service_role;

-- 4. Triggers -------------------------------------------------------------------
create or replace function app.write_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  was jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  now_is jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(now_is, was);
  change jsonb := '{}'::jsonb;
  field text;
begin
  -- Only fields about access, never what a student wrote.
  foreach field in array array['role', 'agreement_status', 'retention_days', 'archived_at'] loop
    if (was -> field) is distinct from (now_is -> field) then
      change := change || jsonb_build_object(
        field, jsonb_build_object('from', was -> field, 'to', now_is -> field));
    end if;
  end loop;
  insert into public.audit_log
    (organization_id, actor_id, action, target_table, target_id, subject_id, detail)
  values (
    coalesce(r ->> 'organization_id', r ->> 'id')::uuid,
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    coalesce(r ->> 'id', r ->> 'class_id', r ->> 'organization_id')::uuid,
    coalesce(r ->> 'student_id', r ->> 'user_id')::uuid,
    change);
  return null;
end $$;

do $$
declare watched text;
begin
  foreach watched in array
    array['organizations','organization_members','classes','class_members','class_submissions'] loop
    execute format('drop trigger if exists audit on public.%I', watched);
    execute format('create trigger audit after insert or update or delete on public.%I
                    for each row execute function app.write_audit()', watched);
  end loop;
end $$;

-- The clock is the server's: a student can't backdate a late plan, or postdate
-- one to outlast the school's deletion limit.
create or replace function app.stamp_submission()
returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.submitted_at := now();
  end if;
  return new;
end $$;

drop trigger if exists stamp on public.class_submissions;
create trigger stamp before insert or update on public.class_submissions
  for each row execute function app.stamp_submission();

-- Whoever creates a class teaches it.
create or replace function app.add_class_creator()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is not null and app.is_staff(new.organization_id, new.created_by) then
    insert into public.class_members (class_id, organization_id, user_id, role)
    values (new.id, new.organization_id, new.created_by, 'teacher')
    on conflict do nothing;
  end if;
  return null;
end $$;

drop trigger if exists add_creator on public.classes;
create trigger add_creator after insert on public.classes
  for each row execute function app.add_class_creator();

-- 5. Grants ---------------------------------------------------------------------
-- Supabase grants everything on new tables by default; start from nothing.
revoke all on public.organizations, public.organization_members, public.classes,
  public.class_members, public.class_submissions, public.consent_records, public.audit_log
  from anon, authenticated;

grant select, update (name, retention_days) on public.organizations to authenticated;
grant select, delete, update (role) on public.organization_members to authenticated;
grant select, insert (organization_id, name, created_by), update (name, archived_at), delete
  on public.classes to authenticated;
grant select, insert (class_id, organization_id, user_id, role), delete
  on public.class_members to authenticated;
grant select, insert (class_id, organization_id, project_id, student_id, title, plan, synthesis, citations),
  update (title, plan, synthesis, citations), delete
  on public.class_submissions to authenticated;
grant select, insert (user_id, kind, method) on public.consent_records to authenticated;
grant select on public.audit_log to authenticated;

-- 6. Policies -------------------------------------------------------------------
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.classes enable row level security;
alter table public.class_members enable row level security;
alter table public.class_submissions enable row level security;
alter table public.consent_records enable row level security;
alter table public.audit_log enable row level security;

drop policy if exists "members see their organization" on public.organizations;
create policy "members see their organization" on public.organizations
  for select to authenticated using (app.org_role(id) is not null);
drop policy if exists "admins edit their organization" on public.organizations;
create policy "admins edit their organization" on public.organizations
  for update to authenticated
  using (app.org_role(id) = 'admin') with check (app.org_role(id) = 'admin');

drop policy if exists "people see themselves and admins see everyone" on public.organization_members;
create policy "people see themselves and admins see everyone" on public.organization_members
  for select to authenticated
  using (user_id = (select auth.uid()) or app.org_role(organization_id) = 'admin');
-- Admins can't change or remove themselves, so a school always keeps one.
drop policy if exists "admins change other people's roles" on public.organization_members;
create policy "admins change other people's roles" on public.organization_members
  for update to authenticated
  using (app.org_role(organization_id) = 'admin' and user_id <> (select auth.uid()))
  with check (app.org_role(organization_id) = 'admin' and user_id <> (select auth.uid()));
drop policy if exists "admins remove others and people can leave" on public.organization_members;
create policy "admins remove others and people can leave" on public.organization_members
  for delete to authenticated
  using (case when user_id = (select auth.uid())
              then role <> 'admin'
              else app.org_role(organization_id) = 'admin' end);

drop policy if exists "class members and admins see a class" on public.classes;
create policy "class members and admins see a class" on public.classes
  for select to authenticated
  using (app.in_class(id) or app.org_role(organization_id) = 'admin'
         or (created_by = (select auth.uid()) and app.org_role(organization_id) = 'teacher'));
drop policy if exists "staff create classes" on public.classes;
create policy "staff create classes" on public.classes
  for insert to authenticated
  with check (created_by = (select auth.uid())
              and app.org_role(organization_id) in ('teacher', 'admin'));
drop policy if exists "teachers and admins edit a class" on public.classes;
create policy "teachers and admins edit a class" on public.classes
  for update to authenticated
  using (app.teaches(id) or app.org_role(organization_id) = 'admin')
  with check (app.teaches(id) or app.org_role(organization_id) = 'admin');
drop policy if exists "admins delete classes" on public.classes;
create policy "admins delete classes" on public.classes
  for delete to authenticated using (app.org_role(organization_id) = 'admin');

-- Students see only themselves, not their classmates.
drop policy if exists "people see themselves and staff see the class" on public.class_members;
create policy "people see themselves and staff see the class" on public.class_members
  for select to authenticated
  using (user_id = (select auth.uid()) or app.teaches(class_id)
         or app.org_role(organization_id) = 'admin');
drop policy if exists "staff add people to a class" on public.class_members;
create policy "staff add people to a class" on public.class_members
  for insert to authenticated
  with check (case role
    when 'student' then app.teaches(class_id) or app.org_role(organization_id) = 'admin'
    else app.org_role(organization_id) = 'admin' and app.is_staff(organization_id, user_id) end);
drop policy if exists "staff remove students and people can leave" on public.class_members;
create policy "staff remove students and people can leave" on public.class_members
  for delete to authenticated
  using (user_id = (select auth.uid()) or app.org_role(organization_id) = 'admin'
         or (role = 'student' and app.teaches(class_id)));

-- Teachers read plans through the functions in section 7, which log each view.
-- Admins manage people, not student work, so they have no way in at all.
drop policy if exists "students see their own handed-in plans" on public.class_submissions;
create policy "students see their own handed-in plans" on public.class_submissions
  for select to authenticated using (student_id = (select auth.uid()));
drop policy if exists "students hand in their own plan" on public.class_submissions;
create policy "students hand in their own plan" on public.class_submissions
  for insert to authenticated
  with check (student_id = (select auth.uid()) and app.in_class(class_id) and app.accepts_work(class_id));
drop policy if exists "students update their own plan" on public.class_submissions;
create policy "students update their own plan" on public.class_submissions
  for update to authenticated
  using (student_id = (select auth.uid()))
  with check (student_id = (select auth.uid()) and app.in_class(class_id) and app.accepts_work(class_id));
drop policy if exists "students take back their own plan" on public.class_submissions;
create policy "students take back their own plan" on public.class_submissions
  for delete to authenticated using (student_id = (select auth.uid()));

drop policy if exists "people see their own consent" on public.consent_records;
create policy "people see their own consent" on public.consent_records
  for select to authenticated
  using (user_id = (select auth.uid()) or app.org_role(organization_id) = 'admin');
drop policy if exists "people record only what they say themselves" on public.consent_records;
create policy "people record only what they say themselves" on public.consent_records
  for insert to authenticated
  with check (user_id = (select auth.uid()) and method = 'self_attested');

drop policy if exists "admins read the audit log" on public.audit_log;
create policy "admins read the audit log" on public.audit_log
  for select to authenticated using (app.org_role(organization_id) = 'admin');

-- 7. How teachers read handed-in plans ------------------------------------------
-- Who handed in what, without the writing itself.
create or replace function public.class_plans(class uuid)
returns table (id uuid, student_id uuid, title text, submitted_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.student_id, s.title, s.submitted_at
  from public.class_submissions s
  where s.class_id = class and app.reads_work(class)
  order by s.submitted_at desc
$$;

-- Opens one plan and writes down who opened it. No plan without the log line.
create or replace function public.open_plan(submission uuid)
returns table (id uuid, student_id uuid, title text, plan text, synthesis jsonb,
               citations jsonb, submitted_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare found_row public.class_submissions;
begin
  select * into found_row from public.class_submissions s where s.id = submission;
  -- The same answer for "not yours" and "doesn't exist", so ids can't be probed.
  if found_row.id is null or not app.reads_work(found_row.class_id) then
    raise exception 'Plan not found.';
  end if;
  insert into public.audit_log
    (organization_id, actor_id, action, target_table, target_id, subject_id)
  values (found_row.organization_id, auth.uid(), 'view', 'class_submissions',
          found_row.id, found_row.student_id);
  return query select found_row.id, found_row.student_id, found_row.title, found_row.plan,
    found_row.synthesis, found_row.citations, found_row.submitted_at;
end $$;
revoke all on function public.class_plans(uuid), public.open_plan(uuid) from public, anon;
grant execute on function public.class_plans(uuid), public.open_plan(uuid) to authenticated;

-- 8. Deleting data --------------------------------------------------------------
-- Deletes handed-in plans past each school's limit. Run it daily from the
-- server or Supabase Cron: select app.delete_expired_submissions();
create or replace function app.delete_expired_submissions()
returns int language sql security definer set search_path = '' as $$
  with gone as (
    delete from public.class_submissions s
    using public.organizations o
    where o.id = s.organization_id and o.retention_days is not null
      and s.submitted_at < now() - make_interval(days => o.retention_days)
    returning 1)
  select count(*)::int from gone
$$;
revoke all on function app.delete_expired_submissions() from public;
grant execute on function app.delete_expired_submissions() to service_role;

-- The log is kept long enough to answer a school's questions, not forever.
create or replace function app.delete_old_audit(keep_days int default 1095)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  -- A typo must not wipe the record of who opened what.
  if keep_days is null or keep_days < 365 then
    raise exception 'Keep the log for at least a year.';
  end if;
  delete from public.audit_log where created_at < now() - make_interval(days => keep_days);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function app.delete_old_audit(int) from public;
grant execute on function app.delete_old_audit(int) to service_role;

-- Lets a signed-in person delete their account and everything they own.
create or replace function public.delete_own_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.';
  end if;
  if exists (
    select 1 from public.organization_members me
    where me.user_id = auth.uid() and me.role = 'admin'
      and not exists (select 1 from public.organization_members other
                      where other.organization_id = me.organization_id
                        and other.role = 'admin' and other.user_id <> me.user_id)
  ) then
    raise exception 'Make someone else an admin of your school first.';
  end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;

notify pgrst, 'reload schema';
