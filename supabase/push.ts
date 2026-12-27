// .INSIG Workforce: phone and computer notifications (Web Push). Deploy with "Verify JWT" turned OFF:
// signed-in actions check the user's token here, and "deliver" is called by a database trigger (see push.sql).
// The VAPID key pair is made by this function the first time it is needed and kept in public.push_keys.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': 'https://tomcoyle8.github.io',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const SUBJECT = 'https://tomcoyle8.github.io/insig-workforce/';
const TYPES = ['requests', 'shifts', 'callouts', 'orders', 'ops', 'chat'];
const KIND_TYPE: Record<string, string> = { request: 'requests', shift: 'shifts', staff: 'callouts', order: 'orders', ops: 'ops', training: 'requests', post: 'chat', kudos: 'chat', cert: 'requests' };
// only real push services, so this function can't be used to send requests anywhere else
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// ---------- Web Push: RFC 8291 (aes128gcm) and RFC 8292 (VAPID) ----------
const enc = new TextEncoder();
const b64u = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (s: string) => { const t = s.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(t + '='.repeat((4 - t.length % 4) % 4)), c => c.charCodeAt(0)); };
const cat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
export async function makeVapidKeys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  return { public_key: b64u(pub), private_jwk: await crypto.subtle.exportKey('jwk', kp.privateKey) };
}
export async function encryptPayload(p256dh: string, authSecret: string, payload: Uint8Array) {
  const uaPublic = unb64u(p256dh), auth = unb64u(authSecret);
  const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));
  const ikm = await hkdf(auth, ecdh, cat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(payload, new Uint8Array([2]))));
  const head = new Uint8Array(21); head.set(salt, 0); new DataView(head.buffer).setUint32(16, 4096); head[20] = asPublic.length;
  return cat(head, asPublic, sealed);
}
export async function vapidHeader(endpoint: string, keys: { public_key: string; private_jwk: JsonWebKey }) {
  const key = await crypto.subtle.importKey('jwk', keys.private_jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT })));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + claims)));
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${keys.public_key}`;
}
async function sendPush(sub: { endpoint: string; p256dh: string; auth: string }, data: unknown, keys: { public_key: string; private_jwk: JsonWebKey }) {
  const body = await encryptPayload(sub.p256dh, sub.auth, enc.encode(JSON.stringify(data)));
  const r = await fetch(sub.endpoint, { method: 'POST', body, headers: { Authorization: await vapidHeader(sub.endpoint, keys), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high' } });
  const text = r.ok ? '' : (await r.text().catch(() => '')).slice(0, 200);
  return { status: r.status, text };
}
// ---------- end Web Push ----------

const same = (a: string, b: string) => { let d = a.length ^ b.length; for (let i = 0; i < b.length; i++) d |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i); return d === 0; };
const pushHostOk = (endpoint: string) => { try { const u = new URL(endpoint); return u.protocol === 'https:' && PUSH_HOSTS.some(re => re.test(u.hostname)); } catch (_) { return false; } };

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

    const getKeys = async () => {
      const { data } = await admin.from('push_keys').select('public_key, private_jwk').eq('id', 1).maybeSingle();
      if (data) return data;
      await admin.from('push_keys').upsert({ id: 1, ...(await makeVapidKeys()) }, { onConflict: 'id', ignoreDuplicates: true });
      const { data: again, error } = await admin.from('push_keys').select('public_key, private_jwk').eq('id', 1).single();
      if (error) throw error;
      return again;
    };
    const deliverTo = async (subs: { endpoint: string; p256dh: string; auth: string }[], data: unknown) => {
      if (!subs.length) return [];
      const keys = await getKeys();
      return Promise.all(subs.map(async s => {
        const r = await sendPush(s, data, keys).catch(e => ({ status: 0, text: String(e?.message || e) }));
        if (r.status === 404 || r.status === 410) await admin.from('push_subs').delete().eq('endpoint', s.endpoint);
        else if (r.status >= 200 && r.status < 300) await admin.from('push_subs').update({ last_sent_at: new Date().toISOString(), fails: 0 }).eq('endpoint', s.endpoint);
        return { host: new URL(s.endpoint).hostname, ...r };
      }));
    };

    if (action === 'key') return json({ key: (await getKeys()).public_key });

    if (action === 'deliver') {
      // only the database trigger knows this secret (see security.sql)
      const { data: hook } = await admin.from('push_hook').select('secret').eq('id', 1).maybeSingle();
      if (!hook || !same(req.headers.get('x-insig-hook') || '', hook.secret)) return json({ error: 'Not allowed.' }, 403);
      const { biz, coll, id } = body;
      if (!['notifications', 'messages'].includes(coll) || !biz || !id) return json({ error: 'Nothing to send.' }, 400);
      const { data: doc } = await admin.from('docs').select('data, updated_at, updated_by').match({ biz_id: biz, coll, id }).maybeSingle();
      if (!doc || Date.now() - new Date(doc.updated_at).getTime() > 10 * 60e3) return json({ sent: 0 });
      // each record is sent once, however many times this is called
      const { error: dupe } = await admin.from('push_sent').insert({ biz_id: biz, coll, id });
      if (dupe) return json({ sent: 0, already: true });
      const d = doc.data || {};
      if (coll === 'messages' && (d.by === 'sys' || !d.text)) return json({ sent: 0 });
      const [{ data: bizRow }, { data: members }, { data: staffDocs }, { data: locDoc }] = await Promise.all([
        admin.from('businesses').select('meta').eq('id', biz).maybeSingle(),
        admin.from('members').select('user_id, staff_id, role').eq('biz_id', biz).eq('must_change', false),
        admin.from('docs').select('id, data').match({ biz_id: biz, coll: 'staff' }),
        d.loc ? admin.from('docs').select('data').match({ biz_id: biz, coll: 'locations', id: d.loc }).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      const staff = new Map((staffDocs || []).map(s => [s.id, s.data || {}]));
      const atLoc = (m: { staff_id: string; role: string }) => m.role !== 'employee' || !d.loc || !staff.get(m.staff_id)?.loc || staff.get(m.staff_id).loc === d.loc;
      let type: string, who: typeof members = [];
      if (coll === 'notifications') {
        type = KIND_TYPE[d.kind] || 'ops';
        const aud = d.aud || 'mgr';
        who = (members || []).filter(m => aud === 'mgr' ? m.role !== 'employee' : aud === 'all' ? atLoc(m) : m.staff_id === aud);
      } else {
        type = 'chat';
        who = (members || []).filter(m => atLoc(m) && m.staff_id !== d.by && (d.ch !== 'managers' || m.role !== 'employee'));
      }
      const users = [...new Set(who.filter(m => m.user_id !== doc.updated_by).map(m => m.user_id))];
      if (!users.length) return json({ sent: 0 });
      const { data: subs } = await admin.from('push_subs').select('endpoint, p256dh, auth, user_id').in('user_id', users).contains('types', [type]);
      const bizName = bizRow?.meta?.name || '.INSIG Workforce', locName = locDoc?.data?.name;
      const role = new Map(who.map(m => [m.user_id, m.role]));
      const text = String(d.text || '').slice(0, 240);
      const results = await Promise.all((subs || []).map(s => {
        // same screens the app opens when the alert is tapped in the bell menu
        const k = d.kind, emp = role.get(s.user_id) === 'employee';
        const view = coll === 'messages' || k === 'post' ? 'chat' : k === 'training' ? 'training' : k === 'kudos' ? (emp ? 'me' : 'team') : k === 'cert' ? (emp ? 'me' : 'reports') : k === 'order' ? 'orders' : emp ? 'schedule' : ['staff', 'request', 'shift'].includes(k) ? 'team' : ['stock', 'ops'].includes(k) ? 'ops' : 'command';
        const msg = coll === 'messages'
          ? { title: `${staff.get(d.by)?.name || 'Someone'} in #${d.ch || 'chat'}`, body: text, tag: `chat-${biz}-${d.ch}`, url: '#' + view }
          : { title: locName ? `${bizName} · ${locName}` : bizName, body: text, tag: id, url: '#' + view };
        return deliverTo([s], msg);
      }));
      // keep the record of sent items short
      if (Math.random() < 0.05) await admin.from('push_sent').delete().lt('at', new Date(Date.now() - 30 * 86400e3).toISOString());
      return json({ sent: results.flat().filter(r => r.status >= 200 && r.status < 300).length });
    }

    // everything below needs a signed-in user
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: who, error: whoErr } = await admin.auth.getUser(token);
    if (whoErr || !who.user) return json({ error: 'Sign in again.' }, 401);
    const me = who.user.id;

    if (action === 'subscribe') {
      const asCaller = createClient(url, req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '', { global: { headers: { Authorization: 'Bearer ' + token } }, auth: { persistSession: false, autoRefreshToken: false } });
      const { data: passed } = await asCaller.rpc('mfa_ok');
      if (!passed) return json({ error: 'Finish signing in first.' }, 403);
      const s = body.sub || {};
      if (!s.endpoint || !s.keys?.p256dh || !s.keys?.auth) return json({ error: 'This browser sent an incomplete subscription.' }, 400);
      if (!pushHostOk(s.endpoint)) return json({ error: 'This browser uses a push service the app does not support.' }, 400);
      const types = (Array.isArray(body.types) ? body.types : TYPES).filter((t: string) => TYPES.includes(t));
      const { error } = await admin.from('push_subs').upsert({ endpoint: s.endpoint, user_id: me, p256dh: s.keys.p256dh, auth: s.keys.auth, types, ua: String(req.headers.get('user-agent') || '').slice(0, 200), fails: 0 }, { onConflict: 'endpoint' });
      if (error) throw error;
      return json({ ok: true, types });
    }
    if (action === 'status') {
      const { data } = await admin.from('push_subs').select('types').eq('endpoint', String(body.endpoint || '')).eq('user_id', me).maybeSingle();
      return json({ on: !!data, types: data?.types || null });
    }
    if (action === 'prefs') {
      const types = (Array.isArray(body.types) ? body.types : []).filter((t: string) => TYPES.includes(t));
      const { error } = await admin.from('push_subs').update({ types }).eq('endpoint', String(body.endpoint || '')).eq('user_id', me);
      if (error) throw error;
      return json({ ok: true, types });
    }
    if (action === 'unsubscribe') {
      await admin.from('push_subs').delete().eq('endpoint', String(body.endpoint || '')).eq('user_id', me);
      return json({ ok: true });
    }
    if (action === 'test') {
      const { data: subs } = await admin.from('push_subs').select('endpoint, p256dh, auth').eq('endpoint', String(body.endpoint || '')).eq('user_id', me);
      if (!subs?.length) return json({ error: 'Notifications are not on for this device.' }, 404);
      const r = await deliverTo(subs, { title: 'Notifications are on', body: 'This is how alerts from .INSIG Workforce will look on this device.', tag: 'test', url: '#' });
      const ok = r.some(x => x.status >= 200 && x.status < 300);
      return ok ? json({ ok: true }) : json({ error: `The push service refused it (${r.map(x => x.status + ' ' + x.text).join('; ')}).` }, 502);
    }
    return json({ error: 'Unknown action.' }, 400);
  } catch (e) {
    console.error(e); return json({ error: 'Something went wrong. Try again.' }, 500);
  }
});
