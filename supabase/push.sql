-- .INSIG Workforce: phone and computer notifications.
-- Run once in the Supabase SQL editor, after schema.sql. Then deploy supabase/push.ts as the "push" Edge Function with Verify JWT off.
-- Only the push function (service role) can read these tables.

create extension if not exists pg_net;

-- one row per device that turned notifications on
create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  types text[] not null default array['requests', 'shifts', 'callouts', 'orders', 'ops'],
  ua text,
  created_at timestamptz not null default now(),
  last_sent_at timestamptz,
  fails int not null default 0
);
create index if not exists push_subs_user on public.push_subs (user_id);

-- the key pair push services use to check notifications really come from this app (made by the function)
create table if not exists public.push_keys (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_jwk jsonb not null,
  created_at timestamptz not null default now()
);

-- alerts and messages already sent, so each goes out once
create table if not exists public.push_sent (
  biz_id text not null,
  coll text not null,
  id text not null,
  at timestamptz not null default now(),
  primary key (biz_id, coll, id)
);

alter table public.push_subs enable row level security;
alter table public.push_keys enable row level security;
alter table public.push_sent enable row level security;
revoke all on public.push_subs, public.push_keys, public.push_sent from anon, authenticated;
grant all on public.push_subs, public.push_keys, public.push_sent to service_role;

-- when an alert or chat message is saved, ask the push function to send it.
-- Errors are swallowed so saving in the app never fails because of notifications.
create or replace function public.push_on_doc() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.coll in ('notifications', 'messages') then
    begin
      perform net.http_post(
        url := 'https://otddjsdplvposiqsbudh.supabase.co/functions/v1/push',
        body := jsonb_build_object('action', 'deliver', 'biz', new.biz_id, 'coll', new.coll, 'id', new.id),
        headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_c08oF2cAZAKpRJh_q7nkJg_kHxLWKNk')
      );
    exception when others then null;
    end;
  end if;
  return new;
end $$;
drop trigger if exists docs_push on public.docs;
create trigger docs_push after insert on public.docs for each row execute function public.push_on_doc();
