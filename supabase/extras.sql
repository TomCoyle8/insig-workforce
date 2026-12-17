-- .INSIG Workforce: reports, payroll, compliance, swaps, availability, shout-outs, announcements.
-- Run once in the Supabase SQL editor, after schema.sql and training.sql. Safe to run again.
--
-- New kinds of document (coll) that employees may write, and only their own:
--   progress   training progress            data.staffId is them
--   timesheets clock-ins written at clock-out data.staffId is them
--   acks       "I've read this" receipts     data.staffId is them
--   avail      their weekly availability     data.staffId and the id are them
--   kudos      shout-outs they give          data.from is them
--   logs       equipment readings and ticks  data.by is them
-- Certificates (certs) and announcements (posts) are written by owners and managers only.

create or replace function public.emp_owns_doc(p_biz text, p_coll text, p_id text, p_data jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select case p_coll
    when 'progress'   then p_data->>'staffId' = public.my_staff_id(p_biz)
    when 'timesheets' then p_data->>'staffId' = public.my_staff_id(p_biz)
    when 'acks'       then p_data->>'staffId' = public.my_staff_id(p_biz)
    when 'avail'      then p_data->>'staffId' = public.my_staff_id(p_biz) and p_id = public.my_staff_id(p_biz)
    when 'kudos'      then p_data->>'from' = public.my_staff_id(p_biz)
    when 'logs'       then p_data->>'by' = public.my_staff_id(p_biz)
    else false
  end
$$;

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
      and (coll in ('tasks', 'orders', 'messages', 'requests', 'activity', 'notifications', 'incidents', 'checklists', 'equipment')
           or (coll = 'staff' and id = public.my_staff_id(biz_id))
           or public.emp_owns_doc(biz_id, coll, id, data)))
) with check (
  public.my_role(biz_id) in ('owner', 'manager')
  or (public.my_role(biz_id) = 'employee'
      and (coll not in ('progress', 'timesheets', 'acks', 'avail', 'kudos', 'logs')
           or public.emp_owns_doc(biz_id, coll, id, data)))
);

select (select count(*) from pg_policies where tablename = 'docs' and policyname in ('docs_insert', 'docs_update')) as doc_policies,
       (select count(*) from pg_proc where proname = 'emp_owns_doc') as helper;
