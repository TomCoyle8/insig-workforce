// .INSIG Workforce: create, reset and remove team logins. Only owners and managers can call it.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': 'https://tomcoyle8.github.io',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const STAFF_DOMAIN = 'staff.insig.example.com';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const rand = (n: number) => { const a = new Uint32Array(n); crypto.getRandomValues(a); return a; };
const tempPassword = () => { const w = 'abcdefghjkmnpqrstuvwxyz'; return Array.from(rand(8), x => w[x % w.length]).join('') + (10 + (rand(1)[0] % 90)); };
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
    if (typeof biz !== 'string' || typeof staffId !== 'string' || staffId.length > 80) return json({ error: 'Missing business or person.' }, 400);
    // ask the database as the caller, so temporary passwords and two-step login count here too
    const asCaller = createClient(url, req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '', { global: { headers: { Authorization: 'Bearer ' + token } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: role0, error: meErr } = await asCaller.rpc('my_role', { p_biz: biz });
    if (meErr) { console.error(meErr); return json({ error: 'The server could not check your access. Try again.' }, 500); }
    const me = { role: role0 as string | null };
    if (!me.role || !['owner', 'manager'].includes(me.role)) return json({ error: 'Only owners and managers can manage logins.' }, 403);
    const { data: target } = await admin.from('members').select('*').eq('biz_id', biz).eq('staff_id', staffId).maybeSingle();
    if (target && target.role === 'owner' && action !== 'reset') return json({ error: 'The owner login cannot be changed here.' }, 403);
    if (target && target.role === 'manager' && me.role !== 'owner') return json({ error: 'Only the owner can change a manager login.' }, 403);

    if (action === 'create') {
      const { data: person } = await admin.from('docs').select('id').match({ biz_id: biz, coll: 'staff', id: staffId }).maybeSingle();
      if (!person) return json({ error: 'Save this person to the team first, then create their login.' }, 409);
      if (target) return json({ error: 'This person already has a login.' }, 409);
      const role = body.role === 'manager' ? 'manager' : 'employee';
      if (role === 'manager' && me.role !== 'owner') return json({ error: 'Only the owner can make manager logins.' }, 403);
      const pw = tempPassword();
      const email = typeof body.email === 'string' && body.email.trim() ? body.email.trim().toLowerCase() : null;
      let code: string | null = null;
      let userId: string | null = null;
      if (email) {
        const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true, user_metadata: { staff: true } });
        if (error) return json({ error: /registered|exists/i.test(error.message) ? 'That email already has an account.' : 'That email could not be used.' }, 400);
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
      if (insErr) { console.error(insErr); await admin.auth.admin.deleteUser(userId); return json({ error: 'The login could not be saved. Try again.' }, 500); }
      return json({ code, email, pw, role });
    }

    if (!target) return json({ error: 'This person has no login.' }, 404);

    if (action === 'reset') {
      if (target.role === 'owner') return json({ error: 'The owner resets their own password.' }, 403);
      if (target.user_id === who.user.id) return json({ error: 'Use Change password for your own login.' }, 400);
      // the same login may open another business, which this manager has no right to
      const { count: other, error: otherErr } = await admin.from('members').select('biz_id', { count: 'exact', head: true }).eq('user_id', target.user_id).neq('biz_id', biz);
      if (otherErr) throw otherErr;
      if (other) return json({ error: 'This person also uses this login for another business, so it can’t be reset here. Remove their login and create a new one with a code.' }, 409);
      const pw = tempPassword();
      const { error } = await admin.auth.admin.updateUserById(target.user_id, { password: pw });
      if (error) throw error;
      await admin.from('members').update({ must_change: true }).eq('biz_id', biz).eq('user_id', target.user_id);
      // sign them out everywhere, and stop alerts to devices that used the old password
      await admin.rpc('revoke_sessions', { p_user: target.user_id });
      await admin.from('push_subs').delete().eq('user_id', target.user_id);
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
    console.error(e); return json({ error: 'Something went wrong. Try again.' }, 500);
  }
});
