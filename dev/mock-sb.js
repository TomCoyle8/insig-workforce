/* Local test stand-in for supabase-js: keeps everything in localStorage. Test builds only. */
(function () {
  const KEY = 'insig-mock-db';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } };
  let db = load() || { users: [], session: null, businesses: [], members: [], docs: [] };
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const listeners = [];
  const emit = (ev) => { const s = db.session; listeners.forEach(cb => { try { cb(ev, s); } catch (e) {} }); };
  const pubUser = u => u ? { id: u.id, email: u.email, user_metadata: u.meta || {} } : null;
  const sess = u => ({ user: pubUser(u), access_token: 'mock' });
  const me = () => db.session && db.users.find(u => u.id === db.session.user.id);

  function Q(table) { this.t = table; this.op = 'select'; this.f = []; this.one = null; this.wantRows = false; }
  Q.prototype.select = function () { if (this.op === 'select') this.op = 'select'; else this.wantRows = true; return this; };
  Q.prototype.update = function (v) { this.op = 'update'; this.v = v; return this; };
  Q.prototype.insert = function (v) { this.op = 'insert'; this.v = Array.isArray(v) ? v : [v]; return this; };
  Q.prototype.delete = function () { this.op = 'delete'; return this; };
  Q.prototype.eq = function (k, v) { this.f.push(r => r[k] === v); return this; };
  Q.prototype.in = function (k, a) { this.f.push(r => a.includes(r[k])); return this; };
  Q.prototype.match = function (o) { Object.keys(o).forEach(k => this.eq(k, o[k])); return this; };
  Q.prototype.order = function () { return this; };
  Q.prototype.range = function (a, b) { this.rg = [a, b]; return this; };
  Q.prototype.maybeSingle = function () { this.one = 'maybe'; return this; };
  Q.prototype.single = function () { this.one = 'single'; return this; };
  Q.prototype.run = function () {
    const rows = db[this.t]; const hit = r => this.f.every(fn => fn(r));
    let data = null;
    if (this.op === 'select') { data = rows.filter(hit); if (this.rg) data = data.slice(this.rg[0], this.rg[1] + 1); data = JSON.parse(JSON.stringify(data)); }
    if (this.op === 'update') { data = []; rows.forEach(r => { if (hit(r)) { Object.assign(r, JSON.parse(JSON.stringify(this.v))); data.push(r); } }); save(); }
    if (this.op === 'insert') {
      for (const v of this.v) {
        if (this.t === 'docs' && rows.some(r => r.biz_id === v.biz_id && r.coll === v.coll && r.id === v.id)) return { data: null, error: { code: '23505', message: 'duplicate' } };
        rows.push(JSON.parse(JSON.stringify(v)));
      }
      save(); data = this.v;
    }
    if (this.op === 'delete') { data = rows.filter(hit); db[this.t] = rows.filter(r => !hit(r)); if (this.t === 'businesses') { const ids = data.map(b => b.id); db.members = db.members.filter(m => !ids.includes(m.biz_id)); db.docs = db.docs.filter(d => !ids.includes(d.biz_id)); } save(); }
    if (this.one) { if (!data || !data.length) return this.one === 'single' ? { data: null, error: { message: 'no rows' } } : { data: null, error: null }; data = data[0]; }
    return { data, error: null };
  };
  Q.prototype.then = function (ok, bad) { return new Promise(r => setTimeout(r, 30)).then(() => this.run()).then(ok, bad); };

  const STAFF = '@staff.insig.example.com';
  const fns = {
    // stand-in for the push function: remembers which endpoints are "on" and logs every call
    push(b) {
      (window.__pushCalls = window.__pushCalls || []).push(b);
      db.push = db.push || {};
      if (b.action === 'key') return { key: 'BOr8yZ0sH0d7mKk5p0b2Wm0x9U5v8D0bH9ZQ3o3Qn6m8yXkq6c8m7xWZ0Jw2s1D7x2nW9g5k8q1b4m6c2v0z3y8' };
      if (b.action === 'subscribe') { db.push[b.sub.endpoint] = b.types; save(); return { ok: true, types: b.types }; }
      if (b.action === 'status') return { on: !!db.push[b.endpoint], types: db.push[b.endpoint] || null };
      if (b.action === 'prefs') { db.push[b.endpoint] = b.types; save(); return { ok: true }; }
      if (b.action === 'unsubscribe') { delete db.push[b.endpoint]; save(); return { ok: true }; }
      if (b.action === 'test') return db.push[b.endpoint] ? { ok: true } : { error: 'Notifications are not on for this device.' };
      return { error: 'Unknown action.' };
    },
    'staff-admin'(b) {
      const m = db.members.find(x => x.user_id === db.session.user.id && x.biz_id === b.biz);
      if (!m || m.role === 'employee') return { error: 'Only owners and managers can manage logins.' };
      const pw = Math.random().toString(36).slice(2, 8) + Math.floor(10 + Math.random() * 89);
      if (b.action === 'create') {
        const code = String(10000000 + Math.floor(Math.random() * 90000000));
        const email = (b.email || code + STAFF).toLowerCase();
        const u = { id: uid(), email, pw, meta: {} }; db.users.push(u);
        db.members.push({ biz_id: b.biz, user_id: u.id, staff_id: b.staffId, role: b.role || 'employee', code: b.email ? null : code, email: b.email || null, must_change: true });
        save(); return { code: b.email ? null : code, email: b.email || null, pw, role: b.role || 'employee' };
      }
      const t = db.members.find(x => x.biz_id === b.biz && x.staff_id === b.staffId);
      if (!t) return { ok: true };
      if (b.action === 'reset') { db.users.find(u => u.id === t.user_id).pw = pw; t.must_change = true; save(); return { pw, code: t.code, email: t.email }; }
      if (b.action === 'role') { t.role = b.role; save(); return { ok: true }; }
      if (b.action === 'remove') { db.members = db.members.filter(x => x !== t); save(); return { ok: true }; }
      return { error: 'Unknown action' };
    },
  };

  const client = {
    // stand-in for Supabase Storage: keeps uploads as data URLs in memory
    storage: { from: bucket => ({
      async upload(path, blob) { window.__uploads = window.__uploads || {}; const url = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); }); window.__uploads[bucket + '/' + path] = url; return { data: { path }, error: null }; },
      getPublicUrl(path) { return { data: { publicUrl: (window.__uploads || {})[bucket + '/' + path] || '' } }; },
    }) },
    auth: {
      async getSession() { return { data: { session: db.session } }; },
      onAuthStateChange(cb) { listeners.push(cb); return { data: { subscription: { unsubscribe() { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); } } } }; },
      async signUp({ email, password }) {
        if (db.users.some(u => u.email === email.toLowerCase())) return { data: {}, error: { message: 'User already registered' } };
        const u = { id: uid(), email: email.toLowerCase(), pw: password, meta: {} }; db.users.push(u); db.session = sess(u); save(); setTimeout(() => emit('SIGNED_IN'));
        return { data: { user: pubUser(u), session: db.session }, error: null };
      },
      async signInWithPassword({ email, password }) {
        const u = db.users.find(x => x.email === email.toLowerCase() && x.pw === password);
        if (!u) return { data: {}, error: { message: 'Invalid login credentials' } };
        db.session = sess(u); save(); setTimeout(() => emit('SIGNED_IN'));
        return { data: { user: pubUser(u), session: db.session }, error: null };
      },
      async signOut() { db.session = null; save(); setTimeout(() => emit('SIGNED_OUT')); return { error: null }; },
      async updateUser(p) { const u = me(); if (!u) return { error: { message: 'Not signed in' } }; if (p.password) u.pw = p.password; if (p.data) u.meta = { ...u.meta, ...p.data }; db.session = sess(u); save(); return { data: { user: pubUser(u) }, error: null }; },
      async getUser() { return { data: { user: pubUser(me()) } }; },
    },
    from(t) { return new Q(t); },
    async rpc(name, a) {
      const u = me();
      if (name === 'create_business') { db.businesses.push({ id: a.p_id, owner_id: u.id, meta: a.p_meta }); db.members.push({ biz_id: a.p_id, user_id: u.id, staff_id: a.p_staff_id, role: 'owner', code: null, email: u.email, must_change: false }); save(); return { data: null, error: null }; }
      if (name === 'password_changed') { db.members.forEach(m => { if (m.user_id === u.id) m.must_change = false; }); save(); return { data: null, error: null }; }
      return { data: null, error: { message: 'unknown rpc' } };
    },
    functions: { async invoke(name, { body }) { const r = fns[name](body); return r.error ? { data: null, error: { message: r.error, context: { json: async () => r } } } : { data: r, error: null }; } },
    channel() { const c = { on() { return c; }, subscribe() { return c; } }; return c; },
    removeChannel() {},
  };
  window.supabase = { createClient: () => client };
  window.__mockDB = () => db;
})();
