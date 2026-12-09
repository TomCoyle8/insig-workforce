-- .INSIG Workforce: tables, access rules and helper functions.
-- Run once in the Supabase SQL editor.

create table if not exists public.businesses (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  biz_id text not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  staff_id text not null,
  role text not null check (role in ('owner', 'manager', 'employee')),
  code text unique,
  email text,
  must_change boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (biz_id, user_id),
  unique (biz_id, staff_id)
);

create table if not exists public.docs (
  biz_id text not null references public.businesses(id) on delete cascade,
  coll text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  primary key (biz_id, coll, id)
);

alter table public.businesses enable row level security;
alter table public.members enable row level security;
alter table public.docs enable row level security;

-- role of the signed-in user in a business, or null
create or replace function public.my_role(p_biz text) returns text
language sql stable security definer set search_path = public as $$
  select role from public.members where biz_id = p_biz and user_id = auth.uid()
$$;
create or replace function public.my_staff_id(p_biz text) returns text
language sql stable security definer set search_path = public as $$
  select staff_id from public.members where biz_id = p_biz and user_id = auth.uid()
$$;

-- businesses
drop policy if exists biz_read on public.businesses;
create policy biz_read on public.businesses for select to authenticated using (public.my_role(id) is not null);
drop policy if exists biz_update on public.businesses;
create policy biz_update on public.businesses for update to authenticated
  using (public.my_role(id) in ('owner', 'manager')) with check (public.my_role(id) in ('owner', 'manager'));
drop policy if exists biz_delete on public.businesses;
create policy biz_delete on public.businesses for delete to authenticated using (public.my_role(id) = 'owner');

-- members: everyone in a business sees who has a login; changes go through the staff-admin function
drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated
  using (user_id = auth.uid() or public.my_role(biz_id) in ('owner', 'manager'));

-- docs
drop policy if exists docs_read on public.docs;
create policy docs_read on public.docs for select to authenticated using (public.my_role(biz_id) is not null);

drop policy if exists docs_insert on public.docs;
create policy docs_insert on public.docs for insert to authenticated with check (
  public.my_role(biz_id) in ('owner', 'manager')
  or (public.my_role(biz_id) = 'employee'
      and coll in ('tasks', 'orders', 'messages', 'requests', 'activity', 'notifications', 'incidents'))
);

drop policy if exists docs_update on public.docs;
create policy docs_update on public.docs for update to authenticated using (
  public.my_role(biz_id) in ('owner', 'manager')
  or (public.my_role(biz_id) = 'employee'
      and (coll in ('tasks', 'orders', 'messages', 'requests', 'activity', 'notifications', 'incidents', 'checklists', 'equipment')
           or (coll = 'staff' and id = public.my_staff_id(biz_id))))
) with check (public.my_role(biz_id) is not null);

drop policy if exists docs_delete on public.docs;
create policy docs_delete on public.docs for delete to authenticated using (
  public.my_role(biz_id) in ('owner', 'manager')
  or (public.my_role(biz_id) = 'employee'
      and (coll in ('messages', 'activity', 'notifications')
           or (coll = 'requests' and data->>'staffId' = public.my_staff_id(biz_id))))
);

-- employees may only change their own time clock on their staff record
create or replace function public.guard_staff_doc() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.coll = 'staff' and public.my_role(new.biz_id) = 'employee' then
    if (new.data - 'clock') is distinct from (old.data - 'clock') then
      raise exception 'Employees can only change their own time clock';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists docs_guard on public.docs;
create trigger docs_guard before update on public.docs for each row execute function public.guard_staff_doc();

-- create a business and make the caller its owner
create or replace function public.create_business(p_id text, p_meta jsonb, p_staff_id text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into public.businesses (id, owner_id, meta) values (p_id, auth.uid(), p_meta);
  insert into public.members (biz_id, user_id, staff_id, role, email)
    values (p_id, auth.uid(), p_staff_id, 'owner', (select email from auth.users where id = auth.uid()));
end $$;

-- the signed-in user has chosen their own password
create or replace function public.password_changed() returns void
language sql security definer set search_path = public as $$
  update public.members set must_change = false where user_id = auth.uid()
$$;

grant execute on function public.create_business(text, jsonb, text) to authenticated;
grant execute on function public.password_changed() to authenticated;
grant select, insert, update, delete on public.docs to authenticated;
grant select, update, delete on public.businesses to authenticated;
grant select on public.members to authenticated;

-- live updates
alter table public.docs replica identity full;
alter table public.businesses replica identity full;
do $$ begin
  begin alter publication supabase_realtime add table public.docs; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.businesses; exception when duplicate_object then null; end;
end $$;
