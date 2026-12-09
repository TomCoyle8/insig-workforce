// .INSIG Workforce: the site owner's admin. Deploy with "Verify JWT" turned OFF: this function checks its own login.
// The admin username and password hash live in public.platform_admin (see platform-admin.sql), never in the site's code.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const STAFF_DOMAIN = 'staff.insig.example.com';
const SESSION_HOURS = 8;
const MAX_FAILS_PER_IP = 5;      // in 15 minutes
const MAX_FAILS_TOTAL = 30;      // in 1 hour, from anywhere
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const enc = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64url = (u: Uint8Array) => b64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sameBytes = (a: Uint8Array, b: Uint8Array) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };
const rand = (n: number) => { const a = new Uint32Array(n); crypto.getRandomValues(a); return a; };
const tempPassword = () => { const w = 'abcdefghjkmnpqrstuvwxyz'; return Array.from(rand(6), x => w[x % w.length]).join('') + (10 + (rand(1)[0] % 90)); };

async function checkPassword(pw: string, stored: string) {
  const [kind, iter, salt, hash] = stored.split('$');
  if (kind !== 'pbkdf2_sha256') return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: Number(iter) }, key, 256);
  return sameBytes(new Uint8Array(bits), unb64(hash));
}
async function hmac(secret: string, text: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret + ':platform-admin'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text))));
}
async function makeSession(secret: string, username: string) {
  const body = b64url(enc.encode(JSON.stringify({ u: username, exp: Date.now() + SESSION_HOURS * 3600e3 })));
  return body + '.' + await hmac(secret, body);
}
async function readSession(secret: string, token: string) {
  const [body, sig] = (token || '').split('.');
  if (!body || !sig || !sameBytes(enc.encode(sig), enc.encode(await hmac(secret, body)))) return null;
  try { const p = JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/'))); return p.exp > Date.now() ? p : null; } catch (_) { return null; }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Not found.' }, 404);
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    let key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    try { const ks = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'); key = ks.default || Object.values(ks)[0] as string || key; } catch (_) { /* keep legacy key */ }
    const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const body = await req.json().catch(() => ({}));
    const { action } = body;

    if (action === 'login') {
      const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
      const since15 = new Date(Date.now() - 15 * 60e3).toISOString(), since60 = new Date(Date.now() - 60 * 60e3).toISOString();
      const { count: ipFails } = await admin.from('platform_admin_attempts').select('id', { count: 'exact', head: true }).eq('ip', ip).eq('ok', false).gte('at', since15);
      const { count: allFails } = await admin.from('platform_admin_attempts').select('id', { count: 'exact', head: true }).eq('ok', false).gte('at', since60);
      if ((ipFails || 0) >= MAX_FAILS_PER_IP || (allFails || 0) >= MAX_FAILS_TOTAL) return json({ error: 'Too many wrong tries. Wait 15 minutes and try again.' }, 429);
      const username = String(body.username || '').trim().toLowerCase();
      const { data: row } = await admin.from('platform_admin').select('username, pass_hash').eq('username', username).maybeSingle();
      const ok = !!row && await checkPassword(String(body.password || ''), row.pass_hash);
      await admin.from('platform_admin_attempts').insert({ ip, ok });
      await admin.from('platform_admin_attempts').delete().lt('at', new Date(Date.now() - 7 * 86400e3).toISOString());
      if (!ok) return json({ error: 'Wrong username or password.' }, 401);
      return json({ token: await makeSession(key, username), hours: SESSION_HOURS });
    }

    const session = await readSession(key, body.token);
    if (!session) return json({ error: 'Your admin session has ended. Log in again.' }, 401);

    if (action === 'overview') {
      const { data, error } = await admin.rpc('platform_admin_overview');
      if (error) return json({ error: error.message }, 500);
      return json(data);
    }

    if (action === 'business') {
      const { data, error } = await admin.from('docs').select('coll, id, data, updated_at').eq('biz_id', body.bizId).in('coll', ['locations', 'staff', 'activity']).order('updated_at', { ascending: false }).limit(400);
      if (error) return json({ error: error.message }, 500);
      const { data: members } = await admin.from('members').select('user_id, staff_id, role, code, email, must_change, created_at').eq('biz_id', body.bizId);
      return json({ docs: data, members });
    }

    if (action === 'ban') {
      const { error } = await admin.auth.admin.updateUserById(body.userId, { ban_duration: body.on ? '876000h' : 'none' });
      return error ? json({ error: error.message }, 400) : json({ ok: true });
    }

    if (action === 'resetPassword') {
      const pw = tempPassword();
      const { error } = await admin.auth.admin.updateUserById(body.userId, { password: pw });
      if (error) return json({ error: error.message }, 400);
      await admin.from('members').update({ must_change: true }).eq('user_id', body.userId);
      return json({ pw });
    }

    if (action === 'deleteUser') {
      const { count } = await admin.from('businesses').select('id', { count: 'exact', head: true }).eq('owner_id', body.userId);
      if (count) return json({ error: 'This person owns a business. Delete the business first.' }, 409);
      const { error } = await admin.auth.admin.deleteUser(body.userId);
      return error ? json({ error: error.message }, 400) : json({ ok: true });
    }

    if (action === 'deleteBusiness') {
      const { data: biz } = await admin.from('businesses').select('id').eq('id', body.bizId).maybeSingle();
      if (!biz) return json({ error: 'That business no longer exists.' }, 404);
      // code logins that only belong to this business go with it; owner and email accounts stay
      const { data: ms } = await admin.from('members').select('user_id, code').eq('biz_id', body.bizId);
      const { error } = await admin.from('businesses').delete().eq('id', body.bizId);
      if (error) return json({ error: error.message }, 500);
      let removed = 0;
      for (const m of ms || []) {
        if (!m.code) continue;
        const { count } = await admin.from('members').select('biz_id', { count: 'exact', head: true }).eq('user_id', m.user_id);
        if (count) continue;
        const { data: u } = await admin.auth.admin.getUserById(m.user_id);
        if (u?.user?.email?.endsWith('@' + STAFF_DOMAIN) && !(await admin.auth.admin.deleteUser(m.user_id)).error) removed++;
      }
      return json({ ok: true, removedLogins: removed });
    }

    return json({ error: 'Unknown action.' }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
