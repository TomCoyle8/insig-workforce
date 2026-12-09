-- .INSIG Workforce: the site owner's admin login and the overview it reads.
-- Run once in the Supabase SQL editor, after schema.sql.
-- Nothing here is reachable with the public key: only the platform-admin Edge Function (service role) can use it.

-- the admin login. The password is stored only as a PBKDF2-SHA256 hash:
--   pbkdf2_sha256$<iterations>$<salt, base64>$<hash, base64>
create table if not exists public.platform_admin (
  username text primary key,
  pass_hash text not null,
  updated_at timestamptz not null default now()
);

-- login attempts, used to slow down password guessing
create table if not exists public.platform_admin_attempts (
  id bigserial primary key,
  ip text,
  ok boolean not null,
  at timestamptz not null default now()
);
create index if not exists platform_admin_attempts_at on public.platform_admin_attempts (at);

alter table public.platform_admin enable row level security;
alter table public.platform_admin_attempts enable row level security;
revoke all on public.platform_admin, public.platform_admin_attempts from anon, authenticated;
grant all on public.platform_admin, public.platform_admin_attempts to service_role;
grant usage, select on sequence public.platform_admin_attempts_id_seq to service_role;

-- everything the admin page shows, in one call
create or replace function public.platform_admin_overview() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'businesses', coalesce((
      select jsonb_agg(x order by (x->>'created_at') desc) from (
        select jsonb_build_object(
          'id', b.id,
          'name', b.meta->>'name',
          'created_at', b.created_at,
          'owner_id', b.owner_id,
          'owner_email', u.email,
          'roles', coalesce((select jsonb_object_agg(role, n) from (select role, count(*) n from members m where m.biz_id = b.id group by role) r), '{}'::jsonb),
          'colls', coalesce((select jsonb_object_agg(coll, n) from (select coll, count(*) n from docs d where d.biz_id = b.id group by coll) c), '{}'::jsonb),
          'locations', coalesce((select jsonb_agg(d.data->>'name') from docs d where d.biz_id = b.id and d.coll = 'locations'), '[]'::jsonb),
          'last_activity', (select max(updated_at) from docs d where d.biz_id = b.id)
        ) x
        from businesses b left join auth.users u on u.id = b.owner_id
      ) s), '[]'::jsonb),
    'users', coalesce((
      select jsonb_agg(x order by (x->>'created_at') desc) from (
        select jsonb_build_object(
          'id', u.id,
          'email', u.email,
          'created_at', u.created_at,
          'last_sign_in_at', u.last_sign_in_at,
          'banned_until', u.banned_until,
          'staff', coalesce((u.raw_user_meta_data->>'staff')::boolean, false),
          'memberships', coalesce((
            select jsonb_agg(jsonb_build_object(
              'biz_id', m.biz_id, 'biz', b.meta->>'name', 'role', m.role, 'code', m.code, 'must_change', m.must_change,
              'name', (select d.data->>'name' from docs d where d.biz_id = m.biz_id and d.coll = 'staff' and d.id = m.staff_id)))
            from members m join businesses b on b.id = m.biz_id where m.user_id = u.id), '[]'::jsonb)
        ) x
        from auth.users u
      ) s), '[]'::jsonb),
    'docs_total', (select count(*) from docs),
    'generated_at', now()
  )
$$;
revoke all on function public.platform_admin_overview() from public, anon, authenticated;
grant execute on function public.platform_admin_overview() to service_role;

-- Set or change the admin login (run separately; the hash comes from dev/make_admin_hash.py):
--   insert into public.platform_admin (username, pass_hash) values ('<username>', '<hash>')
--   on conflict (username) do update set pass_hash = excluded.pass_hash, updated_at = now();
