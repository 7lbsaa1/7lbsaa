-- 7lbsaa hub — contact messages (Supabase)
-- An anonymous visitor may only INSERT a message. They cannot read, update or
-- delete anything, and the anon key cannot see another visitor's message.
-- The owner signs in to repcntact.html and reads through row level security.

create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public;
do $$ begin
  execute 'revoke all on schema private from anon, authenticated';
exception when undefined_object then null; end $$;

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null,
  subject text not null default '',
  message text not null,
  status text not null default 'new',
  created_at timestamptz not null default now(),
  constraint cm_name_chk check (char_length(full_name) between 2 and 80),
  constraint cm_email_chk check (char_length(email) <= 160 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[a-z]{2,}$'),
  constraint cm_subject_chk check (char_length(subject) <= 120),
  constraint cm_message_chk check (char_length(message) between 5 and 2000),
  constraint cm_status_chk check (status in ('new', 'read', 'archived'))
);

create index if not exists cm_created_idx on public.contact_messages (created_at desc);

-- Fields the dashboard owns: a browser cannot set the status or backdate a row.
create or replace function private.cm_before_insert() returns trigger
language plpgsql
as $$
begin
  new.full_name := btrim(new.full_name);
  new.email := lower(btrim(new.email));
  new.subject := coalesce(btrim(new.subject), '');
  new.message := btrim(new.message);
  new.status := 'new';
  new.created_at := now();
  return new;
end $$;

drop trigger if exists cm_before_insert on public.contact_messages;
create trigger cm_before_insert before insert on public.contact_messages
  for each row execute function private.cm_before_insert();

-- Row level security -------------------------------------------------------
alter table public.contact_messages enable row level security;
revoke all on table public.contact_messages from anon;
revoke all on table public.contact_messages from authenticated;
grant insert on table public.contact_messages to anon;
grant select, update, delete on table public.contact_messages to authenticated;
grant select, insert, update, delete on table public.contact_messages to service_role;

drop policy if exists cm_anon_insert on public.contact_messages;
create policy cm_anon_insert on public.contact_messages
  for insert to anon with check (true);

drop policy if exists cm_admin_select on public.contact_messages;
create policy cm_admin_select on public.contact_messages
  for select to authenticated
  using ((auth.jwt() ->> 'email') = '3moryashraf90@gmail.com');

drop policy if exists cm_admin_update on public.contact_messages;
create policy cm_admin_update on public.contact_messages
  for update to authenticated
  using ((auth.jwt() ->> 'email') = '3moryashraf90@gmail.com')
  with check ((auth.jwt() ->> 'email') = '3moryashraf90@gmail.com');

drop policy if exists cm_admin_delete on public.contact_messages;
create policy cm_admin_delete on public.contact_messages
  for delete to authenticated
  using ((auth.jwt() ->> 'email') = '3moryashraf90@gmail.com');

-- Keep-alive ping, so the free project does not pause from inactivity.
create or replace function public.ping() returns timestamptz
language sql stable as $$ select now(); $$;
revoke all on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
