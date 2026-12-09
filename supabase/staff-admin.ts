// .INSIG Workforce: create, reset and remove team logins. Only owners and managers can call it.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const STAFF_DOMAIN = 'staff.insig.example.com';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const rand = (n: number) => { const a = new Uint32Array(n); crypto.getRandomValues(a); return a; };
const tempPassword = () => { const w = 'abcdefghjkmnpqrstuvwxyz'; return Array.from(rand(6), x => w[x % w.length]).join('') + (10 + (rand(1)[0] % 90)); };
const newCode = () => String(10000000 + (rand(1)[0] % 90000000));

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    let key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    try { const ks = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'); key = ks.default || Object.values(ks)[0] as string || key; } catch (_) { /* keep legacy key */ }
    const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: who, error: whoErr } = await admin.auth.getUser(token);
    if (whoErr || !who.user) return json({ error: 'Sign in again.' }, 401);

    const body = await req.json();
    const { action, biz, staffId } = body;
    if (!biz || !staffId) return json({ error: 'Missing business or person.' }, 400);
    const { data: me, error: meErr } = await admin.from('members').select('role').eq('biz_id', biz).eq('user_id', who.user.id).maybeSingle();
    if (meErr) return json({ error: 'Server could not check your access: ' + meErr.message }, 500);
    if (!me || !['owner', 'manager'].includes(me.role)) return json({ error: 'Only owners and managers can manage logins.' }, 403);
    const { data: target } = await admin.from('members').select('*').eq('biz_id', biz).eq('staff_id', staffId).maybeSingle();
    if (target && target.role === 'owner' && action !== 'reset') return json({ error: 'The owner login cannot be changed here.' }, 403);
    if (target && target.role === 'manager' && me.role !== 'owner') return json({ error: 'Only the owner can change a manager login.' }, 403);

    if (action === 'create') {
      if (target) return json({ error: 'This person already has a login.' }, 409);
      const role = body.role === 'manager' ? 'manager' : 'employee';
      if (role === 'manager' && me.role !== 'owner') return json({ error: 'Only the owner can make manager logins.' }, 403);
      const pw = tempPassword();
      const email = typeof body.email === 'string' && body.email.trim() ? body.email.trim().toLowerCase() : null;
      let code: string | null = null;
      let userId: string | null = null;
      if (email) {
        const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true, user_metadata: { staff: true } });
        if (error) return json({ error: /registered|exists/i.test(error.message) ? 'That email already has an account.' : error.message }, 400);
        userId = data.user.id;
      } else {
        for (let i = 0; i < 8 && !userId; i++) {
          code = newCode();
          const { data: clash } = await admin.from('members').select('code').eq('code', code).maybeSingle();
          if (clash) continue;
          const { data, error } = await admin.auth.admin.createUser({ email: `${code}@${STAFF_DOMAIN}`, password: pw, email_confirm: true, user_metadata: { staff: true, code } });
          if (!error) userId = data.user.id;
        }
        if (!userId) return json({ error: 'Could not make a code. Try again.' }, 500);
      }
      const { error: insErr } = await admin.from('members').insert({ biz_id: biz, user_id: userId, staff_id: staffId, role, code, email, must_change: true });
      if (insErr) { await admin.auth.admin.deleteUser(userId); return json({ error: insErr.message }, 500); }
      return json({ code, email, pw, role });
    }

    if (!target) return json({ error: 'This person has no login.' }, 404);

    if (action === 'reset') {
      if (target.role === 'owner') return json({ error: 'The owner resets their own password.' }, 403);
      const pw = tempPassword();
      const { error } = await admin.auth.admin.updateUserById(target.user_id, { password: pw });
      if (error) return json({ error: error.message }, 500);
      await admin.from('members').update({ must_change: true }).eq('biz_id', biz).eq('user_id', target.user_id);
      return json({ code: target.code, email: target.email, pw });
    }

    if (action === 'role') {
      if (me.role !== 'owner') return json({ error: 'Only the owner can change roles.' }, 403);
      const role = body.role === 'manager' ? 'manager' : 'employee';
      await admin.from('members').update({ role }).eq('biz_id', biz).eq('user_id', target.user_id);
      return json({ ok: true, role });
    }

    if (action === 'remove') {
      await admin.from('members').delete().eq('biz_id', biz).eq('user_id', target.user_id);
      const { count } = await admin.from('members').select('biz_id', { count: 'exact', head: true }).eq('user_id', target.user_id);
      if (!count) await admin.auth.admin.deleteUser(target.user_id);
      return json({ ok: true });
    }

    return json({ error: 'Unknown action.' }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
