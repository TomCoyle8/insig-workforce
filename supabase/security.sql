-- .INSIG Workforce: security rules.
-- Run in the Supabase SQL editor after schema.sql, training.sql, extras.sql, push.sql and platform-admin.sql. Safe to run again.
-- Running one of those files again puts its older, looser rules back, so always finish with this one.
begin;

-- ---------- who is asking ----------
-- A role only counts once the person has replaced a temporary password and, if they turned on two-step login, passed it.
create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;
create or replace function public.my_role(p_biz text) returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.members m where m.biz_id = p_biz and m.user_id = auth.uid() and not m.must_change and public.mfa_ok()
$$;
create or replace function public.my_staff_id(p_biz text) returns text
language sql stable security definer set search_path = '' as $$
  select m.staff_id from public.members m where m.biz_id = p_biz and m.user_id = auth.uid() and not m.must_change and public.mfa_ok()
$$;
-- businesses the caller manages, looked up once per query
create or replace function public.my_managed() returns setof text
language sql stable security definer set search_path = '' as $$
  select m.biz_id from public.members m where m.user_id = auth.uid() and m.role in ('owner', 'manager') and not m.must_change and public.mfa_ok()
$$;

-- ---------- private staff details ----------
-- Pay rate, phone and login names live in their own record (coll 'staffpriv', same id as the person).
-- Managers see all of them, employees only their own.
create or replace function public.staff_private(d jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(d) e(k, v)
  where k in ('rate', 'phone', 'empCode', 'loginEmail') and v not in ('null'::jsonb, '""'::jsonb, '0'::jsonb)
$$;

-- ---------- what an employee may see ----------
create or replace function public.emp_can_read(p_biz text, p_coll text, p_id text, p_data jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_coll in ('locations', 'staff', 'shifts', 'tasks', 'orders', 'products', 'equipment', 'checklists', 'openShifts', 'courses', 'kudos', 'posts', 'acks') then true
    when p_coll = 'messages'      then coalesce(p_data->>'ch', '') <> 'managers'
    when p_coll = 'requests'      then p_data->>'kind' = 'swap' or p_data->>'staffId' = public.my_staff_id(p_biz)
    when p_coll = 'notifications' then p_data->>'aud' in ('all', public.my_staff_id(p_biz))
    when p_coll in ('staffpriv', 'avail') then p_id = public.my_staff_id(p_biz)
    when p_coll in ('certs', 'timesheets', 'progress') then p_data->>'staffId' = public.my_staff_id(p_biz)
    when p_coll in ('incidents', 'logs') then p_data->>'by' = public.my_staff_id(p_biz)
    else false   -- sales, activity and anything added later
  end
$$;
drop function if exists public.emp_can_read(text, text, jsonb);

create or replace function public.emp_owns_doc(p_biz text, p_coll text, p_id text, p_data jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(case p_coll
    when 'progress'   then p_data->>'staffId' = public.my_staff_id(p_biz)
    when 'timesheets' then p_data->>'staffId' = public.my_staff_id(p_biz)
    when 'acks'       then p_data->>'staffId' = public.my_staff_id(p_biz)
    when 'avail'      then p_data->>'staffId' = public.my_staff_id(p_biz) and p_id = public.my_staff_id(p_biz)
    when 'kudos'      then p_data->>'from' = public.my_staff_id(p_biz)
    when 'logs'       then p_data->>'by' = public.my_staff_id(p_biz)
    else false
  end, false)
$$;

drop policy if exists docs_read on public.docs;
create policy docs_read on public.docs for select to authenticated using (
  biz_id in (select public.my_managed())
  or (public.my_role(biz_id) = 'employee' and public.emp_can_read(biz_id, coll, id, data))
);
drop policy if exists docs_insert on public.docs;
create policy docs_insert on public.docs for insert to authenticated with check (
  public.my_role(biz_id) in ('owner', 'manager')
  or (public.my_role(biz_id) = 'employee'
      and (coll in ('tasks', 'orders', 'messages', 'requests', 'activity', 'notifications', 'incidents')
           or public.emp_owns_doc(biz_id, coll, id, data)))
);
drop policy if exists docs_update on public.docs;
create policy docs_update on public.docs for update to authenticated using (
  public.my_role(biz_id) in ('owner', 'manager')
  or (public.my_role(biz_id) = 'employee'
      and (coll in ('tasks', 'orders', 'requests', 'notifications', 'checklists', 'equipment')
           or (coll = 'staff' and id = public.my_staff_id(biz_id))
           or (coll in ('progress', 'avail') and public.emp_owns_doc(biz_id, coll, id, data))))
) with check (
  public.my_role(biz_id) in ('owner', 'manager')
  or (public.my_role(biz_id) = 'employee'
      and (coll in ('tasks', 'orders', 'requests', 'notifications', 'checklists', 'equipment', 'staff')
           or public.emp_owns_doc(biz_id, coll, id, data)))
);
drop policy if exists docs_delete on public.docs;
create policy docs_delete on public.docs for delete to authenticated using (
  public.my_role(biz_id) in ('owner', 'manager')
  or (public.my_role(biz_id) = 'employee' and coll = 'requests' and data->>'staffId' = public.my_staff_id(biz_id)
      and coalesce(data->>'status', '') in ('pending', 'open'))
);

-- ---------- time clock, kept by the server ----------
create or replace function public.biz_now(p_biz text) returns timestamp
language plpgsql stable security definer set search_path = '' as $$
declare z text;
begin
  select b.meta->>'tz' into z from public.businesses b where b.id = p_biz;
  begin return now() at time zone coalesce(nullif(z, ''), 'Europe/Dublin');
  exception when others then return now() at time zone 'Europe/Dublin'; end;
end $$;

-- the next state of someone's clock: the browser says what they pressed, the server says when
create or replace function public.next_clock(p_old jsonb, p_new jsonb, p_now timestamp) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  d text := to_char(p_now, 'YYYY-MM-DD'); t text := to_char(p_now, 'HH24:MI'); o jsonb; st text; want text := p_new->>'status'; brk int;
begin
  o := case when p_old->>'date' = d then p_old else null end; st := o->>'status';
  brk := coalesce(nullif(regexp_replace(coalesce(o->>'breakMin', ''), '[^0-9]', '', 'g'), '')::int, 0);
  if st = 'break' and o->>'breakAt' ~ '^\d\d:\d\d$' then brk := brk + greatest(0, (extract(epoch from (t::time - (o->>'breakAt')::time)) / 60)::int); end if;
  if want = 'in' and (st is null or st = 'out') then
    return jsonb_build_object('date', d, 'status', 'in', 'in', t, 'out', null, 'breakMin', 0, 'breakAt', null);
  elsif want = 'in' and st = 'break' then return o || jsonb_build_object('status', 'in', 'breakMin', brk, 'breakAt', null);
  elsif want = 'break' and st = 'in' then return o || jsonb_build_object('status', 'break', 'breakAt', t);
  elsif want = 'out' and st in ('in', 'break') then return o || jsonb_build_object('status', 'out', 'out', t, 'breakMin', brk, 'breakAt', null);
  end if;
  return p_old;   -- anything else leaves the clock as it was
end $$;

-- ---------- checks on every save ----------
create or replace function public.guard_doc_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me text; o jsonb; n jsonb; priv jsonb; r text; who text; c jsonb;
begin
  if tg_op = 'UPDATE' and (new.biz_id, new.coll, new.id) is distinct from (old.biz_id, old.coll, old.id) then
    raise exception 'A record cannot be moved';
  end if;

  -- private details never stay on the record the whole team can read, whoever saves it
  if new.coll = 'staff' then
    priv := public.staff_private(new.data);
    new.data := new.data - array['rate', 'phone', 'empCode', 'loginEmail'];
    if priv <> '{}'::jsonb and (auth.uid() is null or public.my_role(new.biz_id) in ('owner', 'manager')) then
      insert into public.docs as x (biz_id, coll, id, data, updated_by)
        values (new.biz_id, 'staffpriv', new.id, priv || jsonb_build_object('id', new.id), auth.uid())
        on conflict (biz_id, coll, id) do update set data = x.data || excluded.data where x.data || excluded.data is distinct from x.data;
    end if;
  end if;

  -- the SQL editor, the server functions, and rows other rules here write
  if auth.uid() is null or pg_trigger_depth() > 1 then new.updated_at := now(); return new; end if;

  new.updated_by := auth.uid(); new.updated_at := now();
  if jsonb_typeof(new.data) <> 'object' then raise exception 'That record is not valid'; end if;
  if length(new.data::text) > 400000 or length(new.id) > 120 then raise exception 'That is too big to save'; end if;
  if new.coll not in ('locations', 'staff', 'staffpriv', 'shifts', 'tasks', 'orders', 'products', 'equipment', 'checklists', 'incidents', 'openShifts', 'messages',
    'notifications', 'activity', 'sales', 'requests', 'courses', 'progress', 'logs', 'certs', 'timesheets', 'avail', 'kudos', 'posts', 'acks') then
    raise exception 'Unknown kind of record';
  end if;
  if new.coll = 'staffpriv' then new.data := public.staff_private(new.data) || jsonb_build_object('id', new.id); end if;

  r := public.my_role(new.biz_id); me := public.my_staff_id(new.biz_id); n := new.data;
  if tg_op = 'INSERT' then
    -- incident numbers come from the server, because staff can't see each other's reports
    if new.coll = 'incidents' then
      perform pg_advisory_xact_lock(hashtext('incidents:' || new.biz_id));
      new.data := n || jsonb_build_object('num', 'INC-' || lpad((select coalesce(max(nullif(left(regexp_replace(d.data->>'num', '\D', '', 'g'), 8), '')::int), 0) + 1
        from public.docs d where d.biz_id = new.biz_id and d.coll = 'incidents')::text, 4, '0'));
      n := new.data;
    end if;
    if r in ('owner', 'manager') then
      if new.coll = 'messages' and coalesce(n->>'by', '') not in (me, 'me', 'sys') then raise exception 'You can only post as yourself'; end if;   -- the app writes 'me' when an owner works in another location
      return new;
    end if;
    -- hours come from the time clock below; shout-out lines in chat are written by the server
    if new.coll = 'timesheets' then return null; end if;
    if new.coll = 'messages' and n->>'by' = 'sys' then return null; end if;
    if new.coll = 'messages' and (n->>'by' is distinct from me or n->>'ch' = 'managers') then raise exception 'You can only post as yourself'; end if;
    if new.coll in ('activity', 'incidents') and n->>'by' is distinct from me then raise exception 'You can only write as yourself'; end if;
    if new.coll = 'incidents' then new.data := n || '{"status": "Open"}'::jsonb; end if;
    if new.coll = 'requests' and (n->>'staffId' is distinct from me or coalesce(n->>'status', '') not in ('pending', 'open')
        or n ?| array['decidedBy', 'decidedAt', 'coverBy']) then raise exception 'You can only make your own requests'; end if;
    -- a swap has to be for your own shift; the times come from the rota
    if new.coll = 'requests' and n->>'kind' = 'swap' then
      select d.data into c from public.docs d where d.biz_id = new.biz_id and d.coll = 'shifts' and d.id = n->>'shiftId';
      if c is null or c->>'staffId' is distinct from me then return null; end if;
      new.data := n || jsonb_build_object('date', c->'date', 'start', c->'start', 'end', c->'end');
    end if;
    if new.coll = 'notifications' then
      select d.data->>'name' into who from public.docs d where d.biz_id = new.biz_id and d.coll = 'staff' and d.id = me;
      -- alerts to other people have to say who they are from
      if coalesce(n->>'aud', 'mgr') not in ('mgr', me) and (who is null or left(n->>'text', length(who) + 1) <> who || ' ') then raise exception 'Alerts have to start with your name'; end if;
      new.data := n || jsonb_build_object('from', me);
    end if;
    if new.coll = 'tasks' and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(n->'comments') = 'array' then n->'comments' else '[]'::jsonb end) a(i) where i->>'by' is distinct from me) then new.data := n || '{"comments": []}'::jsonb; end if;
    if new.coll = 'progress' and coalesce(n->'signoffs', '{}'::jsonb) <> '{}'::jsonb then raise exception 'Only a manager can sign off training'; end if;
    return new;
  end if;

  o := old.data;
  if r in ('owner', 'manager') then
    if new.coll = 'messages' and n is distinct from o then raise exception 'Messages cannot be edited'; end if;
    if new.coll = 'activity' then new.data := o; end if;
    if new.coll = 'incidents' then new.data := n || jsonb_build_object('num', o->'num', 'by', o->'by'); end if;
    return new;
  end if;
  if new.coll = 'staff' then
    if (n - 'clock') is distinct from (o - 'clock') then raise exception 'Employees can only change their own time clock'; end if;
    if n->'clock' is distinct from o->'clock' then
      c := public.next_clock(o->'clock', n->'clock', public.biz_now(new.biz_id));
      new.data := o || jsonb_build_object('clock', c);
      if c->>'status' = 'out' and o->'clock'->>'status' in ('in', 'break') then
        who := 'ts_' || replace(gen_random_uuid()::text, '-', '');
        insert into public.docs (biz_id, coll, id, data, updated_by) values (new.biz_id, 'timesheets', who,
          jsonb_build_object('id', who, 'loc', o->'loc', 'staffId', me, 'date', c->'date', 'in', c->'in', 'out', c->'out', 'breakMin', c->'breakMin', 'by', me), auth.uid());
      end if;
    end if;
  elsif new.coll = 'notifications' then
    if (n - 'read') is distinct from (o - 'read') then raise exception 'Alerts cannot be edited'; end if;
  elsif new.coll = 'tasks' then
    -- comments can be added in your own name, never changed or removed
    if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(o->'comments') = 'array' then o->'comments' else '[]'::jsonb end) a(i) where not coalesce(n->'comments', '[]'::jsonb) @> jsonb_build_array(i))
      or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(n->'comments') = 'array' then n->'comments' else '[]'::jsonb end) a(i)
        where not coalesce(o->'comments', '[]'::jsonb) @> jsonb_build_array(i) and i->>'by' is distinct from me) then new.data := n || jsonb_build_object('comments', coalesce(o->'comments', '[]'::jsonb)); end if;
  elsif new.coll = 'checklists' then
    if (n - 'items') is distinct from (o - 'items')
      or (select jsonb_agg(i->'t' order by k) from jsonb_array_elements(n->'items') with ordinality a(i, k)) is distinct from
         (select jsonb_agg(i->'t' order by k) from jsonb_array_elements(o->'items') with ordinality a(i, k)) then raise exception 'Only a manager can edit a checklist'; end if;
    -- a tick made now carries the name of the person who made it
    if exists (select 1 from jsonb_array_elements(n->'items') with ordinality a(i, k) join jsonb_array_elements(o->'items') with ordinality b(j, l) on k = l
        where i is distinct from j and coalesce(i->>'by', me) <> me) then raise exception 'You can only tick as yourself'; end if;
  elsif new.coll = 'equipment' then
    if (n - array['reading', 'status', 'last']) is distinct from (o - array['reading', 'status', 'last']) then raise exception 'Only a manager can edit equipment'; end if;
    if n->'last' is distinct from o->'last' and n->'last'->>'by' is distinct from me then raise exception 'You can only write as yourself'; end if;
  elsif new.coll = 'progress' then
    if coalesce(n->'signoffs', '{}'::jsonb) is distinct from coalesce(o->'signoffs', '{}'::jsonb) then raise exception 'Only a manager can sign off training'; end if;
  elsif new.coll = 'requests' and n is distinct from o then
    -- the one change staff make is offering to cover a colleague's open swap; anything else is left as it was
    if not (o->>'kind' = 'swap' and o->>'status' = 'open' and o->>'staffId' is distinct from me and n->>'status' = 'pending' and n->>'coverBy' = me
        and (n - array['status', 'coverBy']) = (o - array['status', 'coverBy'])) then new.data := o; end if;
  end if;
  return new;
end $$;
-- named to run before the older checks, which these replace
drop trigger if exists docs_guard_write on public.docs;
drop trigger if exists docs_guard on public.docs;
drop trigger if exists docs_guard_progress on public.docs;
create trigger docs_guard_write before insert or update on public.docs for each row execute function public.guard_doc_write();

-- nobody removes the owner, and only the owner removes a manager
create or replace function public.guard_doc_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 or old.coll <> 'staff' then return old; end if;
  select m.role into t from public.members m where m.biz_id = old.biz_id and m.staff_id = old.id;
  if t = 'owner' or (t = 'manager' and public.my_role(old.biz_id) <> 'owner') then return null; end if;
  return old;
end $$;
drop trigger if exists docs_guard_delete on public.docs;
create trigger docs_guard_delete before delete on public.docs for each row execute function public.guard_doc_delete();

-- ---------- after a save: shout-out lines, tidying up, and the change log ----------
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  biz_id text not null references public.businesses(id) on delete cascade,
  actor uuid,
  actor_staff text,
  action text not null,
  coll text not null,
  doc_id text not null,
  before jsonb,
  after jsonb
);
create index if not exists audit_log_biz on public.audit_log (biz_id, at desc);
alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated, service_role;
grant select on public.audit_log to authenticated, service_role;
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated using (public.my_role(biz_id) = 'owner');

create or replace function public.audit_add(p_biz text, p_action text, p_coll text, p_id text, p_before jsonb, p_after jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.businesses b where b.id = p_biz) then return; end if;   -- the whole business is being deleted
  insert into public.audit_log (biz_id, actor, actor_staff, action, coll, doc_id, before, after)
    values (p_biz, auth.uid(), (select m.staff_id from public.members m where m.biz_id = p_biz and m.user_id = auth.uid()), p_action, p_coll, p_id, p_before, p_after);
  if random() < 0.01 then delete from public.audit_log where at < now() - interval '24 months'; end if;
end $$;

create or replace function public.after_doc_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare b jsonb; a jsonb; row public.docs; k text; frm text; dest text; mid text;
begin
  if tg_op = 'DELETE' then row := old; else row := new; end if;
  if tg_op <> 'INSERT' then b := old.data; end if;
  if tg_op <> 'DELETE' then a := new.data; end if;

  if tg_op = 'DELETE' and row.coll = 'staff' then delete from public.docs d where d.biz_id = row.biz_id and d.coll in ('staffpriv', 'avail') and d.id = row.id; end if;

  if tg_op = 'INSERT' and row.coll = 'kudos' and auth.uid() is not null and public.my_role(row.biz_id) = 'employee' then
    select d.data->>'name' into frm from public.docs d where d.biz_id = row.biz_id and d.coll = 'staff' and d.id = a->>'from';
    select d.data->>'name' into dest from public.docs d where d.biz_id = row.biz_id and d.coll = 'staff' and d.id = a->>'to';
    if dest is not null then
      mid := 'm_' || replace(gen_random_uuid()::text, '-', '');
      insert into public.docs (biz_id, coll, id, data, updated_by) values (row.biz_id, 'messages', mid,
        jsonb_build_object('id', mid, 'loc', a->'loc', 'ch', 'floor', 'by', 'sys', 'ts', a->'ts', 'date', a->'date', 't', a->'t',
          'text', 'Shout-out for ' || dest || ' from ' || coalesce(split_part(frm, ' ', 1), 'a teammate') || ': ' || left(coalesce(a->>'text', ''), 200)), auth.uid());
    end if;
  end if;

  if row.coll in ('staff', 'staffpriv', 'timesheets', 'certs', 'incidents', 'requests', 'progress') then
    if row.coll = 'staff' then b := b - 'clock'; a := a - 'clock'; end if;
    if row.coll = 'requests' then b := b - 'note'; a := a - 'note'; end if;
    if row.coll = 'progress' then b := jsonb_build_object('staffId', b->'staffId', 'courseId', b->'courseId', 'signoffs', b->'signoffs'); a := jsonb_build_object('staffId', a->'staffId', 'courseId', a->'courseId', 'signoffs', a->'signoffs'); end if;
    if b is distinct from a and not (row.coll = 'progress' and tg_op = 'INSERT') then
      perform public.audit_add(row.biz_id, lower(tg_op), row.coll, row.id, case when tg_op = 'INSERT' then null else b end, case when tg_op = 'DELETE' then null else a end);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists docs_after_write on public.docs;
create trigger docs_after_write after insert or update or delete on public.docs for each row execute function public.after_doc_write();

create or replace function public.audit_members() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.members;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_op = 'UPDATE' and old.role = new.role and (old.must_change or not new.must_change) then return null; end if;
  perform public.audit_add(r.biz_id, lower(tg_op), 'login', r.staff_id,
    case when tg_op <> 'INSERT' then jsonb_build_object('role', old.role, 'tempPassword', old.must_change) end,
    case when tg_op <> 'DELETE' then jsonb_build_object('role', new.role, 'tempPassword', new.must_change) end);
  return null;
end $$;
drop trigger if exists members_audit on public.members;
create trigger members_audit after insert or update or delete on public.members for each row execute function public.audit_members();

-- ---------- businesses ----------
-- managers change settings, never who owns the business
revoke update on public.businesses from authenticated;
grant update (meta) on public.businesses to authenticated;
create or replace function public.guard_business() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and (jsonb_typeof(new.meta) <> 'object' or length(new.meta::text) > 100000) then raise exception 'That is too big to save'; end if;
  return new;
end $$;
drop trigger if exists businesses_guard on public.businesses;
create trigger businesses_guard before insert or update on public.businesses for each row execute function public.guard_business();

create or replace function public.create_business(p_id text, p_meta jsonb, p_staff_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not public.mfa_ok() or exists (select 1 from public.members m where m.user_id = auth.uid() and m.must_change) then raise exception 'Finish signing in first'; end if;
  if coalesce(length(p_id), 0) not between 3 and 80 or coalesce(length(p_staff_id), 0) not between 1 and 80 then raise exception 'That business is not valid'; end if;
  if (select count(*) from public.businesses b where b.owner_id = auth.uid()) >= 10 then raise exception 'You can have up to 10 businesses'; end if;
  insert into public.businesses (id, owner_id, meta) values (p_id, auth.uid(), p_meta);
  insert into public.members (biz_id, user_id, staff_id, role, email)
    values (p_id, auth.uid(), p_staff_id, 'owner', (select u.email from auth.users u where u.id = auth.uid()));
end $$;

-- ---------- temporary passwords ----------
-- remembers which password was temporary, so it can't be marked as replaced until it really is
create table if not exists public.temp_passwords (user_id uuid primary key references auth.users(id) on delete cascade, hash text);
alter table public.temp_passwords enable row level security;
revoke all on public.temp_passwords from anon, authenticated;
create or replace function public.note_temp_password() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.must_change then
    insert into public.temp_passwords (user_id, hash) select u.id, u.encrypted_password from auth.users u where u.id = new.user_id
      on conflict (user_id) do update set hash = excluded.hash;
  end if;
  return new;
end $$;
drop trigger if exists members_temp_password on public.members;
create trigger members_temp_password before insert or update of must_change on public.members for each row execute function public.note_temp_password();
insert into public.temp_passwords (user_id, hash)
  select distinct u.id, u.encrypted_password from public.members m join auth.users u on u.id = m.user_id where m.must_change on conflict do nothing;

create or replace function public.password_changed() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.temp_passwords t join auth.users u on u.id = t.user_id where t.user_id = auth.uid() and t.hash is not distinct from u.encrypted_password) then
    raise exception 'Choose a new password first';
  end if;
  update public.members set must_change = false where user_id = auth.uid() and must_change;
  delete from public.temp_passwords where user_id = auth.uid();
end $$;

-- checks the current password before the app changes it; five wrong tries, then a 15 minute wait
create table if not exists public.password_checks (user_id uuid not null references auth.users(id) on delete cascade, at timestamptz not null default now());
create index if not exists password_checks_user on public.password_checks (user_id, at);
alter table public.password_checks enable row level security;
revoke all on public.password_checks from anon, authenticated;
create or replace function public.check_password(p_password text) returns text
language plpgsql security definer set search_path = '' as $$
declare h text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  perform pg_advisory_xact_lock(hashtext('pw:' || auth.uid()::text));
  delete from public.password_checks where at < now() - interval '15 minutes';
  if (select count(*) from public.password_checks c where c.user_id = auth.uid()) >= 5 then return 'wait'; end if;
  select u.encrypted_password into h from auth.users u where u.id = auth.uid();
  if h is not null and h <> '' and extensions.crypt(left(p_password, 200), h) = h then
    delete from public.password_checks where user_id = auth.uid(); return 'ok';
  end if;
  insert into public.password_checks (user_id) values (auth.uid());
  return 'wrong';
end $$;

-- signs someone out everywhere; only the server functions can call it
create or replace function public.revoke_sessions(p_user uuid) returns void
language sql security definer set search_path = '' as $$ delete from auth.sessions where user_id = p_user $$;

-- ---------- notifications ----------
-- a shared secret, so only the database can ask the push function to send
create table if not exists public.push_hook (id int primary key default 1 check (id = 1), secret text not null);
alter table public.push_hook enable row level security;
revoke all on public.push_hook from anon, authenticated;
grant select on public.push_hook to service_role;
insert into public.push_hook (secret) values (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) on conflict do nothing;
create or replace function public.push_on_doc() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.coll in ('notifications', 'messages') then
    begin
      perform net.http_post(
        url := 'https://otddjsdplvposiqsbudh.supabase.co/functions/v1/push',
        body := jsonb_build_object('action', 'deliver', 'biz', new.biz_id, 'coll', new.coll, 'id', new.id),
        headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_c08oF2cAZAKpRJh_q7nkJg_kHxLWKNk', 'x-insig-hook', (select h.secret from public.push_hook h where h.id = 1))
      );
    exception when others then null;
    end;
  end if;
  return new;
end $$;

-- ---------- two-step login for the site admin ----------
alter table public.platform_admin add column if not exists totp_secret text;
alter table public.platform_admin add column if not exists totp_step bigint not null default 0;

-- ---------- move private details out of the staff records already saved ----------
update public.docs set data = data where coll = 'staff' and data ?| array['rate', 'phone', 'empCode', 'loginEmail'];

-- ---------- who may call what ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function public.mfa_ok(), public.my_role(text), public.my_staff_id(text), public.my_managed(), public.emp_can_read(text, text, text, jsonb),
  public.emp_owns_doc(text, text, text, jsonb), public.create_business(text, jsonb, text), public.password_changed(), public.check_password(text) to authenticated;
grant execute on function public.revoke_sessions(uuid), public.platform_admin_overview(), public.my_role(text) to service_role;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
commit;
