-- .INSIG Workforce: Training. Run once in the Supabase SQL editor, after schema.sql.
-- Programs are stored as docs with coll 'courses' (managers only).
-- Each person's progress is a doc with coll 'progress'; employees may save only their own.

drop policy if exists docs_insert on public.docs;
create policy docs_insert on public.docs for insert to authenticated with check (
  public.my_role(biz_id) in ('owner', 'manager')
  or (public.my_role(biz_id) = 'employee'
      and (coll in ('tasks', 'orders', 'messages', 'requests', 'activity', 'notifications', 'incidents')
           or (coll = 'progress' and data->>'staffId' = public.my_staff_id(biz_id))))
);

drop policy if exists docs_update on public.docs;
create policy docs_update on public.docs for update to authenticated using (
  public.my_role(biz_id) in ('owner', 'manager')
  or (public.my_role(biz_id) = 'employee'
      and (coll in ('tasks', 'orders', 'messages', 'requests', 'activity', 'notifications', 'incidents', 'checklists', 'equipment')
           or (coll = 'staff' and id = public.my_staff_id(biz_id))
           or (coll = 'progress' and data->>'staffId' = public.my_staff_id(biz_id))))
) with check (
  public.my_role(biz_id) in ('owner', 'manager')
  or (public.my_role(biz_id) = 'employee' and (coll <> 'progress' or data->>'staffId' = public.my_staff_id(biz_id)))
);

-- only managers can record a practical sign-off
create or replace function public.guard_progress_doc() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.coll = 'progress' and public.my_role(new.biz_id) = 'employee' then
    if tg_op = 'INSERT' and coalesce(new.data->'signoffs', '{}'::jsonb) <> '{}'::jsonb then
      raise exception 'Only a manager can sign off training';
    end if;
    if tg_op = 'UPDATE' and coalesce(new.data->'signoffs', '{}'::jsonb) is distinct from coalesce(old.data->'signoffs', '{}'::jsonb) then
      raise exception 'Only a manager can sign off training';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists docs_guard_progress on public.docs;
create trigger docs_guard_progress before insert or update on public.docs for each row execute function public.guard_progress_doc();

-- pictures in training pages: public to read (unguessable file names), only managers upload or delete
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('training', 'training', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists training_upload on storage.objects;
create policy training_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'training' and public.my_role((storage.foldername(name))[1]) in ('owner', 'manager'));
drop policy if exists training_remove on storage.objects;
create policy training_remove on storage.objects for delete to authenticated
  using (bucket_id = 'training' and public.my_role((storage.foldername(name))[1]) in ('owner', 'manager'));

select (select count(*) from storage.buckets where id = 'training') as bucket,
       (select count(*) from pg_policies where tablename = 'docs' and policyname in ('docs_insert', 'docs_update')) as doc_policies,
       (select count(*) from pg_trigger where tgname = 'docs_guard_progress') as guard;
