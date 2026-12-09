import sys, re, os
src, out = sys.argv[1], sys.argv[2]
s = open(src, encoding='utf-8').read()

def rep(a, b, cnt=1):
    global s
    n = s.count(a)
    assert n == cnt, (a[:90], n)
    s = s.replace(a, b)

def cut(start, end, new, include_end=False):
    """replace text from start marker up to (not incl.) end marker"""
    global s
    i = s.index(start); j = s.index(end, i)
    if include_end: j += len(end)
    s = s[:i] + new + s[j:]

# ---------- head ----------
rep('<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="theme-color" content="#2563EB">\n<link rel="manifest" href="manifest.webmanifest">\n<link rel="icon" href="icon.svg" type="image/svg+xml">')
rep('<script src="https://cdnjs.cloudflare.com/ajax/libs/babel-standalone/7.23.5/babel.min.js"></script>',
    '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.js"></script>\n'
    '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" async defer></script>\n'
    '<script src="https://cdnjs.cloudflare.com/ajax/libs/babel-standalone/7.23.5/babel.min.js"></script>')
s = re.sub(r'<meta name="claude:search"[^>]*>\n', '', s)

# ---------- collections ----------
rep(", 'requests', 'creds'];", ", 'requests'];")
rep(", creds: by('creds'),", ",")
rep("const Copy = ic('Copy'),", "const Mail = ic('Mail'), KeyRound = ic('KeyRound', 'Key'), Compass = ic('Compass'), Copy = ic('Copy'),")

# ---------- storage layer -> Supabase ----------
NEW_PERSIST = r"""/* ---------- server: Supabase accounts, data and live updates ---------- */
const SB_URL = 'https://otddjsdplvposiqsbudh.supabase.co';
const SB_KEY = 'sb_publishable_c08oF2cAZAKpRJh_q7nkJg_kHxLWKNk';
const TURNSTILE_SITEKEY = '0x4AAAAAAGoPcLx8VenxdF0a';
const STAFF_DOMAIN = 'staff.insig.example.com';
const lsGet = k => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const lsDel = k => { try { localStorage.removeItem(k); } catch (e) {} };
const plain = v => JSON.parse(JSON.stringify(v));
const sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'insig-auth' } });
const splitPath = p => { const a = p.split('/'); return { biz: a[1], coll: a[2], id: a[3] }; };
const sbErr = e => {
  const m = (e && (e.message || e.error_description || e.msg)) || '';
  if (/invalid login|invalid credentials|invalid grant/i.test(m)) return 'That login and password do not match.';
  if (/captcha/i.test(m)) return 'The security check did not pass. Try it again.';
  if (/already registered|already exists/i.test(m)) return 'That email already has an account. Sign in instead.';
  if (/rate limit|too many/i.test(m)) return 'Too many tries. Wait a few minutes and try again.';
  if (/different from the old/i.test(m)) return 'Pick a password you have not used here before.';
  if (/failed to fetch|network/i.test(m)) return 'Could not reach the server. Check your connection.';
  return m || 'Something went wrong. Try again.';
};
const Persist = {
  mode: 'cloud', chains: {}, uid: null, user: null, cache: {},
  async init() {
    try { const { data } = await sb.auth.getSession(); this.setUser(data.session ? data.session.user : null); } catch (e) { this.setUser(null); }
    return 'cloud';
  },
  setUser(u) { this.user = u || null; this.uid = u ? u.id : null; },
  queue(path, fn) { const next = (this.chains[path] || Promise.resolve()).catch(() => {}).then(fn); this.chains[path] = next; return next; },
  put(path, obj) {
    const p = splitPath(path);
    if (p.coll && this.cache[p.biz] && this.cache[p.biz][p.coll]) this.cache[p.biz][p.coll].set(p.id, obj);
    return this.queue(path, async () => {
      if (!p.coll) { const r = await sb.from('businesses').update({ meta: obj }).eq('id', p.biz); if (r.error) throw r.error; return; }
      const u = await sb.from('docs').update({ data: obj }).match({ biz_id: p.biz, coll: p.coll, id: p.id }).select('id');
      if (u.error) throw u.error;
      if (u.data && u.data.length) return;
      const r = await sb.from('docs').insert({ biz_id: p.biz, coll: p.coll, id: p.id, data: obj });
      if (r.error && r.error.code !== '23505') throw r.error;
    });
  },
  del(path) {
    const p = splitPath(path);
    if (p.coll && this.cache[p.biz] && this.cache[p.biz][p.coll]) this.cache[p.biz][p.coll].delete(p.id);
    return this.queue(path, async () => {
      const r = p.coll ? await sb.from('docs').delete().match({ biz_id: p.biz, coll: p.coll, id: p.id }) : await sb.from('businesses').delete().eq('id', p.biz);
      if (r.error) throw r.error;
    });
  },
  async memberships() {
    if (!this.uid) return [];
    const r = await sb.from('members').select('biz_id, staff_id, role, code, email, must_change').eq('user_id', this.uid);
    if (r.error) throw r.error; return r.data || [];
  },
  async listBiz() {
    const ms = await this.memberships(); if (!ms.length) return [];
    const r = await sb.from('businesses').select('id, meta').in('id', ms.map(m => m.biz_id));
    if (r.error) throw r.error;
    return ms.map(m => { const b = (r.data || []).find(x => x.id === m.biz_id); return b ? { ...b.meta, id: m.biz_id, member: m } : null; }).filter(Boolean);
  },
  async logins(bizId) {
    const r = await sb.from('members').select('staff_id, role, code, email, must_change').eq('biz_id', bizId);
    if (r.error) throw r.error; const m = {}; (r.data || []).forEach(x => { m[x.staff_id] = x; }); return m;
  },
  async loadBiz(id) {
    const b = await sb.from('businesses').select('meta').eq('id', id).maybeSingle();
    if (b.error) throw b.error; if (!b.data) return null;
    const B = { meta: { ...b.data.meta, id } }; COLLS.forEach(c => { B[c] = []; });
    for (let from = 0; ; from += 1000) {
      const r = await sb.from('docs').select('coll, id, data').eq('biz_id', id).order('coll').order('id').range(from, from + 999);
      if (r.error) throw r.error;
      (r.data || []).forEach(d => { if (B[d.coll]) B[d.coll].push(d.data); });
      if (!r.data || r.data.length < 1000) break;
    }
    this.cache[id] = {}; COLLS.forEach(c => { this.cache[id][c] = new Map(B[c].map(x => [x.id, x])); });
    return B;
  },
  subscribe(bizId, onColl, onMeta) {
    const cache = this.cache[bizId] || {}; COLLS.forEach(c => { cache[c] = cache[c] || new Map(); }); this.cache[bizId] = cache;
    const ch = sb.channel('biz-' + bizId + '-' + Math.random().toString(36).slice(2, 7))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'biz_id=eq.' + bizId }, p => {
        const row = p.eventType === 'DELETE' ? p.old : p.new; if (!row || !cache[row.coll]) return;
        if (p.eventType === 'DELETE') cache[row.coll].delete(row.id); else cache[row.coll].set(row.id, row.data);
        onColl(row.coll, [...cache[row.coll].values()]);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'businesses', filter: 'id=eq.' + bizId }, p => {
        if (p.eventType === 'DELETE') onMeta(null); else if (p.new && p.new.meta) onMeta({ ...p.new.meta, id: bizId });
      })
      .subscribe();
    return () => { try { sb.removeChannel(ch); } catch (e) {} };
  },
  async createBusiness(B, ownerStaffId) {
    const r = await sb.rpc('create_business', { p_id: B.meta.id, p_meta: B.meta, p_staff_id: ownerStaffId });
    if (r.error) throw r.error;
    const rows = []; COLLS.forEach(c => (B[c] || []).forEach(x => rows.push({ biz_id: B.meta.id, coll: c, id: x.id, data: x })));
    for (let i = 0; i < rows.length; i += 400) { const w = await sb.from('docs').insert(rows.slice(i, i + 400)); if (w.error) throw w.error; }
    this.cache[B.meta.id] = {}; COLLS.forEach(c => { this.cache[B.meta.id][c] = new Map((B[c] || []).map(x => [x.id, x])); });
  },
  async staffAdmin(body) {
    try {
      const { data, error } = await sb.functions.invoke('staff-admin', { body });
      if (error) { let msg = error.message; try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (e) {} return { error: msg }; }
      return data || {};
    } catch (e) { return { error: sbErr(e) }; }
  },
};
"""
cut('/* ---------- storage: account db when available, otherwise this browser ---------- */', 'function docMap(B) {', NEW_PERSIST)

# ---------- captcha + auth screens (replace Welcome) ----------
NEW_WELCOME = r"""function Captcha({ onToken, resetKey }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!TURNSTILE_SITEKEY) { onToken('none'); return; }
    let id = null, dead = false; onToken(null);
    const go = () => { if (dead || !ref.current) return; if (!window.turnstile) { setTimeout(go, 200); return; } id = window.turnstile.render(ref.current, { sitekey: TURNSTILE_SITEKEY, callback: t => onToken(t), 'expired-callback': () => onToken(null), 'error-callback': () => onToken(null) }); };
    go();
    return () => { dead = true; try { if (id != null) window.turnstile.remove(id); } catch (e) {} };
  }, [resetKey]);
  return TURNSTILE_SITEKEY ? <div ref={ref} className="mt-4 min-h-[66px]" /> : null;
}
const failKey = c => 'insig:fails:' + c;
function AuthScreen({ initial = 'signin', onAuthed }) {
  const [tab, setTabRaw] = useState(initial);
  const [f, setF] = useState({ email: '', pw: '', pw2: '', code: '' });
  const [show, setShow] = useState(false); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [token, setToken] = useState(null); const [rk, setRk] = useState(0); const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, []);
  const setTab = t => { setTabRaw(t); setErr(''); setF(x => ({ ...x, pw: '', pw2: '' })); setRk(k => k + 1); };
  const digits = f.code.replace(/\D/g, '').slice(0, 8);
  const lock = tab === 'staff' && digits.length === 8 && lsGet(failKey(digits));
  const lockedFor = lock && lock.until > Date.now() ? Math.ceil((lock.until - Date.now()) / 1000) : 0;
  const set = (k, v) => { setF(x => ({ ...x, [k]: v })); setErr(''); };
  const submit = async e => {
    e.preventDefault(); if (busy || lockedFor) return; setErr('');
    if (tab === 'staff' && digits.length !== 8) return setErr('Your employee code has 8 digits.');
    if (tab !== 'staff' && !/^\S+@\S+\.\S+$/.test(f.email.trim())) return setErr('Enter your email address.');
    if (!f.pw) return setErr('Enter your password.');
    if (tab === 'signup') { const p = pwProblem(f.pw); if (p) return setErr(p); if (f.pw !== f.pw2) return setErr("The two passwords don't match."); }
    if (TURNSTILE_SITEKEY && (!token || token === 'none')) return setErr('Finish the security check first.');
    setBusy(true);
    const email = tab === 'staff' ? `${digits}@${STAFF_DOMAIN}` : f.email.trim().toLowerCase();
    const options = TURNSTILE_SITEKEY ? { captchaToken: token } : undefined;
    let r;
    try { r = tab === 'signup' ? await sb.auth.signUp({ email, password: f.pw, options }) : await sb.auth.signInWithPassword({ email, password: f.pw, options }); }
    catch (x) { r = { error: x, data: {} }; }
    if (r.error || !r.data || !r.data.session) {
      setBusy(false); setRk(k => k + 1);
      if (tab === 'staff' && r.error && /invalid/i.test(r.error.message || '')) { const fl = lsGet(failKey(digits)) || { n: 0 }; const n = (fl.until && fl.until < Date.now() ? 0 : fl.n) + 1; lsSet(failKey(digits), n >= 5 ? { n: 0, until: Date.now() + 5 * 60000 } : { n, until: 0 }); }
      setErr(r.error ? (tab === 'staff' && /invalid/i.test(r.error.message || '') ? 'That code and password do not match.' : sbErr(r.error)) : 'Check your email to confirm your account, then sign in.');
      setF(x => ({ ...x, pw: '', pw2: '' })); return;
    }
    if (tab === 'staff') lsDel(failKey(digits));
    await onAuthed(r.data.session.user, tab === 'signup');
    setBusy(false);
  };
  const TABS = [['signin', 'Sign in'], ['signup', 'Create account'], ['staff', 'Employee login']];
  const pwField = (id, label, key, auto) => (
    <div><label className="lbl" htmlFor={id}>{label}</label>
      <div className="relative"><input id={id} type={show ? 'text' : 'password'} autoComplete={auto} className="inp pr-16" value={f[key]} onChange={e => set(key, e.target.value)} />
        {key === 'pw' && <button type="button" onClick={() => setShow(s => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 text-[12.5px] font-semibold text-brand px-2 h-7 rounded-md hover:bg-brand-soft">{show ? 'Hide' : 'Show'}</button>}</div>
    </div>
  );
  return (
    <div className="min-h-full grid place-items-center px-4 py-10 bg-canvas">
      <form onSubmit={submit} className="w-full max-w-[440px] card p-7 sm:p-8 pop-in" noValidate>
        <Logo big />
        <div className="mt-6 grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F2F4F7]" role="tablist" aria-label="How do you log in">
          {TABS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`h-9 rounded-lg text-[13px] font-semibold transition ${tab === id ? 'bg-white text-ink shadow-card' : 'text-muted hover:text-ink'}`}>{label}</button>)}
        </div>
        {tab === 'signin' && <><h1 className="text-[21px] font-bold tracking-tight text-ink mt-6">Sign in</h1><p className="text-[14px] text-muted mt-1">For owners and managers with an email login.</p></>}
        {tab === 'signup' && <><h1 className="text-[21px] font-bold tracking-tight text-ink mt-6">Create an owner account</h1><p className="text-[14px] text-muted mt-1">Then set up your business, add your team and hand out their logins.</p></>}
        {tab === 'staff' && <><h1 className="text-[21px] font-bold tracking-tight text-ink mt-6">Employee login</h1><p className="text-[14px] text-muted mt-1">Use the 8-digit code and password your manager gave you.</p></>}
        <div className="mt-5 space-y-4">
          {tab === 'staff'
            ? <div><label className="lbl" htmlFor="li-code">Employee code</label><input id="li-code" autoFocus inputMode="numeric" autoComplete="username" className="inp tnum text-[17px] tracking-[0.18em]" placeholder="0000 0000" value={fmtCode(digits)} onChange={e => set('code', e.target.value)} /></div>
            : <div><label className="lbl" htmlFor="li-email">Email</label><input id="li-email" type="email" autoFocus autoComplete="email" className="inp" placeholder="you@yourstore.ie" value={f.email} onChange={e => set('email', e.target.value)} /></div>}
          {pwField('li-pw', 'Password', 'pw', tab === 'signup' ? 'new-password' : 'current-password')}
          {tab === 'signup' && <>{f.pw && pwProblem(f.pw) && <p className="text-[12.5px] -mt-2 text-[#B54708]">{pwProblem(f.pw)}</p>}{!f.pw && <p className="text-[12.5px] -mt-2 text-muted">At least 8 characters, with letters and a number.</p>}{pwField('li-pw2', 'Type it again', 'pw2', 'new-password')}</>}
        </div>
        <Captcha key={tab} resetKey={rk + ':' + tab} onToken={setToken} />
        {(err || lockedFor > 0) && <p className="mt-3 text-[13.5px] text-[#B42318] flex items-start gap-2" role="alert"><Alert size={15} className="mt-0.5 shrink-0" />{lockedFor ? `Too many wrong tries. Try again in ${Math.floor(lockedFor / 60)}:${pad(lockedFor % 60)}.` : err}</p>}
        <button className="btn btn-primary w-full h-11 mt-5 text-[14.5px]" disabled={busy || lockedFor > 0}>{busy ? 'Checking…' : tab === 'signup' ? 'Create account' : 'Log in'}</button>
        <p className="text-[12.5px] text-muted mt-4">{tab === 'staff' ? 'Forgot your password? Ask a manager to reset it.' : tab === 'signin' ? 'Managers added by an owner get their email and a temporary password from the owner.' : 'Already have an account? Use Sign in.'}</p>
      </form>
    </div>
  );
}
function Welcome({ list, onOpen, onNew, onLogout, email }) {
  return (
    <div className="min-h-full grid place-items-center px-4 py-10 bg-canvas">
      <div className="w-full max-w-[520px] card p-8 pop-in">
        <Logo big />
        {list.length ? <>
          <h1 className="text-[22px] font-bold tracking-tight text-ink mt-6">Choose a business</h1>
          <ul className="mt-4 space-y-2">
            {list.map(b => <li key={b.id}><button onClick={() => onOpen(b.id)} className="w-full flex items-center gap-3 p-3 rounded-xl border border-line hover:border-[#D0D5DD] hover:bg-[#FCFCFD] text-left"><span className="w-10 h-10 rounded-xl bg-ink text-white grid place-items-center font-bold text-[13px]">{codeFrom(b.name)}</span><span className="flex-1"><span className="block text-[14.5px] font-semibold text-ink">{b.name}</span><span className="block text-[12.5px] text-muted">{ROLE_LABEL[b.member.role]} · {b.type}</span></span><ChevronRight size={18} className="text-faint" /></button></li>)}
          </ul>
          <button className="btn btn-ghost w-full mt-3" onClick={onNew}><Plus size={16} />Add a business</button>
        </> : <>
          <h1 className="text-[24px] font-bold tracking-tight text-ink mt-6" style={{ textWrap: 'balance' }}>Set up your business</h1>
          <p className="text-[14.5px] text-body mt-2 leading-relaxed">.INSIG Workforce ties your orders and floor tasks to who is actually clocked in, so you can see when the floor is overloaded and move work or call someone in.</p>
          <ul className="mt-5 space-y-2.5 text-[14px] text-body">
            {['Add your business, location and departments', 'Add your team and their pay rates', 'Create logins so your team can sign in'].map((t, i) => <li key={t} className="flex items-center gap-3"><span className="w-6 h-6 rounded-full bg-brand-soft text-brand grid place-items-center text-[12px] font-bold">{i + 1}</span>{t}</li>)}
          </ul>
          <button className="btn btn-primary w-full h-11 mt-6 text-[14.5px]" onClick={onNew}>Start setup<ArrowRight size={16} /></button>
        </>}
        <div className="flex items-center justify-between gap-3 mt-5 text-[12.5px] text-muted"><span className="flex items-center gap-1.5 min-w-0"><Cloud size={14} className="shrink-0" /><span className="truncate">Signed in as {email}</span></span><button className="font-semibold text-brand hover:underline shrink-0" onClick={onLogout}>Log out</button></div>
      </div>
    </div>
  );
}
"""
cut('function Welcome({ list, onOpen, onNew, onStaff, mode }) {', '/* ---------- top navigation ---------- */', NEW_WELCOME)

# ---------- remove old employee login screen (now part of AuthScreen) ----------
cut('const failKey = c => \'insig:fails:\' + c;\nfunction LoginScreen(', 'function PasswordModal({ forced, close }) {', '')

# ---------- password modal: Supabase changes the signed-in user's password ----------
rep("""        {!forced && <div><label className="lbl" htmlFor="pw-cur">Current password</label><input id="pw-cur" type="password" autoComplete="current-password" className="inp" value={f.cur} onChange={e => setF({ ...f, cur: e.target.value })} /></div>}\n""", "")
rep("disabled={busy || !f.a || !f.b || (!forced && !f.cur)}", "disabled={busy || !f.a || !f.b}")
rep("Replace the password your manager gave you before you start.`", "Replace the temporary password you were given before you start.`")

# ---------- credential slip: code or email ----------
rep("function CredentialSlip({ name, code, pw, onDone }) {", "function CredentialSlip({ name, code, email, pw, onDone }) {")
rep("const text = `${L.biz.name} – ${L.name}\\nEmployee login for ${name}\\nCode: ${fmtCode(code)}\\nTemporary password: ${pw}\\nYou'll choose your own password the first time you log in.`;",
    "const where = location.origin + location.pathname;\n  const text = `${L.biz.name} – ${L.name}\\n.INSIG Workforce login for ${name}\\n${code ? 'Use Employee login. Code: ' + fmtCode(code) : 'Use Sign in. Email: ' + email}\\nTemporary password: ${pw}\\nLog in at ${where}\\nYou'll choose your own password the first time you log in.`;")
rep("""        <div><dt className="text-[12px] text-muted">Employee code</dt><dd className="text-[20px] font-bold text-ink tnum tracking-[0.12em] select-all">{fmtCode(code)}</dd></div>""",
    """        {code ? <div><dt className="text-[12px] text-muted">Employee code</dt><dd className="text-[20px] font-bold text-ink tnum tracking-[0.12em] select-all">{fmtCode(code)}</dd></div>
          : <div className="min-w-0"><dt className="text-[12px] text-muted">Email (use Sign in)</dt><dd className="text-[15px] font-bold text-ink break-all select-all">{email}</dd></div>}""")

# ---------- access modal ----------
NEW_ACCESS = r"""function AccessModal({ close }) {
  const { L, actions, role, toast, logins } = useApp();
  const [slip, setSlip] = useState(null); const [busy, setBusy] = useState(null); const [mail, setMail] = useState({});
  const people = L.staff.slice().sort((a, b) => ['owner', 'manager', 'employee'].indexOf(accessOf(a)) - ['owner', 'manager', 'employee'].indexOf(accessOf(b)) || a.name.localeCompare(b.name));
  const canManage = s => role === 'owner' ? true : accessOf(s) === 'employee';
  const run = async (id, fn, name) => { setBusy(id); try { const r = await fn(); if (r && r.pw) setSlip({ id, name, code: r.code, email: r.email, pw: r.pw }); } catch (e) { toast('That did not save. Try again.', 'warn'); } setBusy(null); };
  return (
    <Modal width="sm:max-w-3xl" title="Team logins" sub={`${L.name} · codes and passwords for your team`} onClose={close} footer={<button className="btn btn-primary" onClick={close}>Done</button>}>
      <div className="rounded-xl bg-[#F9FAFB] border border-line p-3.5 text-[13px] text-body mb-4 leading-relaxed">
        Create a login and you get an 8-digit code and a temporary password to hand over. They use <b>Employee login</b>, then pick their own password. Managers can have an email login instead: type their email before you press Create login. Employees see their own shifts, tasks and orders, and can clock themselves in. Managers see everything except deleting the business.
      </div>
      {!people.length && <Empty icon={Users} title="No team members at this location" />}
      <ul className="divide-y divide-line border border-line rounded-xl">
        {people.map(s => { const lg = logins[s.id]; const acc = lg ? lg.role : accessOf(s); return (
          <li key={s.id} className="px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <Avatar s={s} size={34} />
              <div className="flex-1 min-w-[150px]"><div className="text-[14px] font-semibold text-ink">{s.name}</div><div className="text-[12.5px] text-muted">{s.role}</div></div>
              {acc === 'owner' ? <Pill tone="blue">Owner</Pill> :
                <select id={`acc-${s.id}`} aria-label={`Access for ${s.name}`} className="inp h-9 w-[130px] text-[13px]" disabled={role !== 'owner' || busy === s.id} value={acc} onChange={e => run(s.id, () => actions.setAccess(s.id, e.target.value))}><option value="employee">Employee</option><option value="manager">Manager</option></select>}
              <div className="w-[170px] text-[12.5px] min-w-0">{lg ? <><div className="font-bold text-ink tnum tracking-[0.04em] truncate">{lg.code ? fmtCode(lg.code) : lg.email}</div><div className={lg.must_change ? 'text-[#B54708]' : 'text-[#027A48]'}>{lg.role === 'owner' ? 'Signs in with email' : lg.must_change ? 'Not logged in yet' : 'Own password set'}</div></> : <span className="text-muted">No login</span>}</div>
              <div className="flex gap-1.5">
                {canManage(s) && acc !== 'owner' && (lg ? <>
                  <button className="btn btn-ghost btn-sm" disabled={busy === s.id} onClick={() => run(s.id, () => actions.resetPassword(s.id), s.name)}><RotateCcw size={14} />Reset password</button>
                  <ConfirmButton className="btn btn-ghost btn-sm" label="" confirmLabel="Turn off?" onConfirm={() => run(s.id, () => actions.removeLogin(s.id))} />
                </> : <button className="btn btn-primary btn-sm" disabled={busy === s.id} onClick={() => run(s.id, () => actions.createLogin(s.id, { email: acc === 'manager' ? (mail[s.id] || '').trim() : '' }), s.name)}><Plus size={14} />{busy === s.id ? 'Creating…' : 'Create login'}</button>)}
              </div>
            </div>
            {!lg && acc === 'manager' && role === 'owner' && <div className="mt-2.5 pl-[46px] flex items-center gap-2"><Mail size={14} className="text-faint" /><input id={`mail-${s.id}`} type="email" aria-label={`Email login for ${s.name} (optional)`} className="inp h-9 text-[13px] max-w-[300px]" placeholder="Email login (optional, else a code)" value={mail[s.id] || ''} onChange={e => setMail(m => ({ ...m, [s.id]: e.target.value }))} /></div>}
            {slip && slip.id === s.id && <CredentialSlip name={slip.name} code={slip.code} email={slip.email} pw={slip.pw} onDone={() => setSlip(null)} />}
          </li>
        ); })}
      </ul>
    </Modal>
  );
}
"""
cut('function AccessModal({ close }) {', 'function TimeOffModal({ close }) {', NEW_ACCESS)

# ---------- walkthrough ----------
TOUR = r"""const TOUR_MGR = [
  { view: 'command', title: 'Welcome to .INSIG Workforce', text: 'A quick look around the app. It takes about a minute, and you can skip it at any time.' },
  { view: 'command', title: 'Command Center', text: 'Floor Load compares open orders and tasks with who is clocked in. When it turns red, use Auto-Balance to move work, or call someone in.' },
  { view: 'orders', title: 'Orders & Fulfillment', text: 'Every order moves through New, Picking, Packing and Ready. Assign a picker, or let staff take orders themselves.' },
  { view: 'board', title: 'Floor Board', text: 'Tasks for the floor. Drag cards between columns. Work in Needs Sign-Off waits for a manager to check it.' },
  { view: 'team', title: 'Team & Shifts', text: 'Build the week, approve time off and shift pickups, and handle call-outs. Requests from your team land here.' },
  { view: 'ops', title: 'Store Inventory & Ops', text: 'Stock counts, equipment checks, opening and closing checklists, and the incident log.' },
  { view: 'chat', title: 'Team Chat', text: 'Channels for the whole store, plus shift handoffs so the next person knows what is open.' },
  { view: 'team', title: 'Give your team access', text: 'Press Employee logins on this page. Each person gets an 8-digit code and a temporary password, and picks their own password the first time.', cta: 'access' },
];
const TOUR_EMP = [
  { view: 'me', title: 'Welcome to .INSIG Workforce', text: 'A quick look around. It takes about a minute, and you can skip it at any time.' },
  { view: 'me', title: 'My Day', text: 'Clock in and out and take breaks here. Your tasks and orders are listed, and you can take open work with one tap.' },
  { view: 'schedule', title: 'My Schedule', text: 'Your week. Ask for time off or pick up an open shift. A manager approves it, and you get an alert.' },
  { view: 'board', title: 'Floor Board', text: 'Move your tasks along as you work. Finished work that needs checking goes to a manager to sign off.' },
  { view: 'orders', title: 'Orders', text: 'Pick, pack and hand off the orders you have taken.' },
  { view: 'chat', title: 'Team Chat', text: 'Talk to the team and read shift handoffs.' },
  { view: 'me', title: 'You are set', text: 'Start by clocking in on My Day. You can see this tour again from the menu under your picture.' },
];
function Tour({ steps, onDone }) {
  const { setView, setModal } = useApp(); const [i, setI] = useState(0); const s = steps[i]; const last = i === steps.length - 1;
  useEffect(() => { if (s.view) setView(s.view); }, [i]);
  useEffect(() => {
    const els = document.querySelectorAll(`[data-nav="${s.view}"]`); els.forEach(e => e.classList.add('tour-hl'));
    return () => els.forEach(e => e.classList.remove('tour-hl'));
  }, [i]);
  useEffect(() => { const h = e => { if (e.key === 'Escape') onDone(); if (e.key === 'ArrowRight' && !last) setI(x => x + 1); if (e.key === 'ArrowLeft' && i) setI(x => x - 1); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [i]);
  return (
    <div className="fixed z-[70] bottom-4 right-4 left-4 sm:left-auto sm:w-[380px] card shadow-lift p-5 pop-in" role="dialog" aria-label="Walkthrough" aria-live="polite">
      <div className="flex items-center gap-2 text-[12px] font-semibold text-brand"><Compass size={15} />Step {i + 1} of {steps.length}</div>
      <h2 className="text-[17px] font-bold text-ink mt-1.5">{s.title}</h2>
      <p className="text-[13.5px] text-body mt-1.5 leading-relaxed">{s.text}</p>
      <div className="flex gap-1.5 mt-4" aria-hidden="true">{steps.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? 'w-6 bg-brand' : 'w-1.5 bg-[#D0D5DD]'}`} />)}</div>
      <div className="flex items-center gap-2 mt-4">
        <button className="text-[13px] font-semibold text-muted hover:text-ink mr-auto" onClick={onDone}>{last ? 'Close' : 'Skip tour'}</button>
        {i > 0 && <button className="btn btn-ghost btn-sm" onClick={() => setI(i - 1)}>Back</button>}
        {!last && <button className="btn btn-primary btn-sm" onClick={() => setI(i + 1)}>Next<ArrowRight size={14} /></button>}
        {last && s.cta === 'access' && <button className="btn btn-primary btn-sm" onClick={() => { onDone(); setModal({ type: 'access' }); }}><Users size={14} />Employee logins</button>}
        {last && !s.cta && <button className="btn btn-primary btn-sm" onClick={onDone}>Finish</button>}
      </div>
    </div>
  );
}
"""
s = s.replace('/* ---------- app ---------- */\nfunction App() {', TOUR + '\n/* ---------- app ---------- */\nfunction App() {', 1)
assert 'function Tour(' in s
rep("<button onClick={() => setView(n.id)} aria-current={on ? 'page' : undefined} className={`relative px-2.5",
    "<button data-nav={n.id} onClick={() => setView(n.id)} aria-current={on ? 'page' : undefined} className={`relative px-2.5")
rep("{nav.map(n => <button key={n.id} onClick={() => setView(n.id)} className={`h-8 px-3",
    "{nav.map(n => <button key={n.id} data-nav={n.id} onClick={() => setView(n.id)} className={`h-8 px-3")
# highlight style
rep("</style>", "  .tour-hl { box-shadow: 0 0 0 2px #2563EB, 0 0 0 6px rgba(37,99,235,.18); border-radius: 8px; }\n</style>")

# ---------- top nav menu ----------
rep("{session && session.kind === 'staff' && <MenuItem icon={Settings} onClick={() => setModal({ type: 'password' })}>Change password</MenuItem>}",
    "<MenuItem icon={KeyRound} onClick={() => setModal({ type: 'password' })}>Change password</MenuItem>\n          <MenuItem icon={Compass} onClick={startTour}>Show the walkthrough</MenuItem>")
rep("<MenuItem icon={LogOut} onClick={actions.logout}>{session && session.kind === 'staff' ? 'Log out' : 'Switch user'}</MenuItem>",
    "<MenuItem icon={LogOut} onClick={actions.logout}>Log out</MenuItem>")
rep("const { view, setView, B, L, setLoc, setPalette, actions, setSideOpen, openItem, setModal, bizList, switchBiz, startNewBiz, unreadCount, nav, isMgr, role, session, notes } = useApp();",
    "const { view, setView, B, L, setLoc, setPalette, actions, setSideOpen, openItem, setModal, bizList, switchBiz, startNewBiz, unreadCount, nav, isMgr, role, session, notes, startTour } = useApp();")
rep("{role === 'owner' && session.kind === 'owner' && bizList.filter(", "{bizList.filter(")
rep("{role === 'owner' && session.kind === 'owner' && <MenuItem icon={Plus} onClick={startNewBiz}>Add a business</MenuItem>}",
    "{role === 'owner' && <MenuItem icon={Plus} onClick={startNewBiz}>Add a business</MenuItem>}")
rep("Employee logins</MenuItem>}", "Team logins</MenuItem>}")

# settings modal storage note
s = s.replace("saveState.mode === 'cloud' ? 'Saved to your Claude account. Anyone you share this page with can see this business.'", "saveState.mode === 'cloud' ? 'Saved on the .INSIG server. Only people with a login for this business can see it.'")

# ---------- App: sessions ----------
cut("  const enter = (data, sess, locId) => {", "  useEffect(() => { const t = setInterval(() => setClock(clockNow()), 20000); return () => clearInterval(t); }, []);", r"""  const [logins, setLogins] = useState({});
  const loginsRef = useRef(logins); loginsRef.current = logins;
  const [tour, setTour] = useState(false);
  const [authTab, setAuthTab] = useState('signin');
  const sessFrom = m => ({ kind: m.role === 'owner' ? 'owner' : 'staff', staffId: m.staff_id, role: m.role, mustChange: !!m.must_change, email: Persist.user && Persist.user.email });
  const enter = (data, sess) => {
    savedRef.current = { biz: data.meta.id, map: docMap(data) };
    COLLS.forEach(c => { data[c] = data[c] || []; });
    const staff = data.staff.find(x => x.id === sess.staffId);
    const lastLoc = (sess.role === 'employee' && staff && staff.loc) || lsGet('insig:lastLoc:' + data.meta.id);
    setB(data); setLocRaw(data.locations.some(l => l.id === lastLoc) ? lastLoc : (data.locations[0] && data.locations[0].id));
    setSession(sess); lsSet('insig:lastBiz', data.meta.id);
    const mgr = sess.role !== 'employee';
    setViewRaw(v => (mgr ? NAV : NAV_EMP).some(n => n.id === v) ? v : (mgr ? 'command' : 'me'));
    setModal(sess.mustChange ? { type: 'password', forced: true } : null);
    setPhase('app');
  };
  const openBiz = useCallback(async (id, listArg) => {
    setPhase('boot');
    try {
      const list = listArg || await Persist.listBiz(); setBizList(list);
      const b = list.find(x => x.id === id);
      if (!b) { toast('You do not have access to that business', 'warn'); setPhase('welcome'); return; }
      const data = await Persist.loadBiz(id);
      if (!data) { toast('That business could not be found', 'warn'); setPhase('welcome'); return; }
      enter(data, sessFrom(b.member));
    } catch (e) { setBootErr('Could not load the business. Check your connection and reload the page.'); setPhase('error'); }
  }, [toast]);
  const afterAuth = useCallback(async (user, isNew) => {
    Persist.setUser(user);
    try {
      const list = await Persist.listBiz(); setBizList(list);
      if (!list.length) { setPhase(isNew ? 'setup' : 'welcome'); return; }
      const last = lsGet('insig:lastBiz');
      const pick = list.find(b => b.id === last) || (list.length === 1 ? list[0] : null);
      if (pick) await openBiz(pick.id, list); else setPhase('welcome');
    } catch (e) { setBootErr('Could not reach the server. Check your connection and reload the page.'); setPhase('error'); }
  }, [openBiz]);

  useEffect(() => {
    (async () => {
      const m = await Persist.init(); setMode(m); setSaveState({ mode: 'cloud', status: 'saved' });
      if (!Persist.user) { setPhase('auth'); return; }
      await afterAuth(Persist.user, false);
    })();
    const { data } = sb.auth.onAuthStateChange((ev, sess) => {
      if (ev === 'SIGNED_OUT') { Persist.setUser(null); savedRef.current = null; setSession(null); setB(null); setLocRaw(null); setModal(null); setDrawer(null); setTour(false); setPhase('auth'); }
      else if (sess && sess.user) Persist.setUser(sess.user);
    });
    return () => { try { data.subscription.unsubscribe(); } catch (e) {} };
  }, []);

""")

# saveNow: always server
rep("""      if (Persist.mode === 'local') {
        const ok = lsSet('insig:biz:' + B.meta.id, B);
        const list = (lsGet('insig:bizlist') || []).filter(b => b.id !== B.meta.id).concat([B.meta]); lsSet('insig:bizlist', list);
        setSaveState({ mode: 'local', status: ok ? 'saved' : 'error' }); return;
      }
""", "")

cut("  const createBiz = newB => {", "  /* live updates from other devices (account storage only) */", r"""  const creatingRef = useRef(false);
  const createBiz = async newB => {
    if (creatingRef.current) return; creatingRef.current = true;
    COLLS.forEach(c => { newB[c] = newB[c] || []; });
    const owner = newB.staff.find(x => x.owner);
    newB.meta.ownerUid = Persist.uid;
    toast('Creating your business…');
    try { await Persist.createBusiness(newB, owner ? owner.id : 'me'); }
    catch (e) { creatingRef.current = false; toast(sbErr(e), 'warn'); return; }
    creatingRef.current = false;
    const list = await Persist.listBiz().catch(() => []); setBizList(list);
    const b = list.find(x => x.id === newB.meta.id);
    enter(newB, b ? sessFrom(b.member) : { kind: 'owner', staffId: owner ? owner.id : 'me', role: 'owner', mustChange: false });
    setViewRaw('command');
    toast(`${newB.meta.name} is set up. Create logins for your team in Team & Shifts.`);
  };
  const logout = useCallback(async () => {
    await saveNow(BRef.current);
    setSession(null); setB(null); setLocRaw(null); setModal(null); setDrawer(null); setPalette(false); setTour(false);
    setFilters({ dept: null, priority: null, staff: null }); savedRef.current = null;
    try { await sb.auth.signOut(); } catch (e) {}
    Persist.setUser(null); setPhase('auth');
  }, []);
  const refreshLogins = useCallback(async () => { const id = BRef.current && BRef.current.meta.id; if (!id) return; try { setLogins(await Persist.logins(id)); } catch (e) {} }, []);

""")

rep("    if (!B || Persist.mode !== 'cloud') return;\n    const bizId = B.meta.id;", "    if (!B) return;\n    const bizId = B.meta.id;")
rep("      if (!meta) { toast('This business was deleted', 'warn'); logout(); return; }", "      if (!meta) { toast('This business was deleted', 'warn'); logout(); return; }")

cut("  /* staff logins end if a manager resets the password, turns the login off or removes the person */", "  useEffect(() => {\n    if (!session || session.kind !== 'staff') return;\n    let last", r"""  /* a person removed from the team is signed out */
  useEffect(() => {
    if (!B || !session || session.kind !== 'staff') return;
    if (!B.staff.some(x => x.id === session.staffId)) { toast('You were removed from this team.', 'warn'); logout(); }
  }, [B, session]);
""")
rep("  useEffect(() => {\n    if (!session || session.kind !== 'staff') return;\n    let last", "  useEffect(() => {\n    if (!session || session.role !== 'employee') return;\n    let last")

rep("  const role = !session ? 'employee' : session.kind === 'owner' ? 'owner' : accessOf(B && B.staff.find(x => x.id === session.staffId));",
    "  const role = !session ? 'employee' : session.role || 'employee';")
rep("  const rawActor = session ? (session.kind === 'staff' ? session.staffId : ((B && B.staff.find(x => x.owner)) || {}).id || 'me') : 'me';",
    "  const rawActor = session ? (session.staffId && B && B.staff.some(x => x.id === session.staffId) ? session.staffId : ((B && B.staff.find(x => x.owner)) || {}).id || 'me') : 'me';")

# logins + tour effects (after isMgr refs)
rep("  const LRef = useRef(L); LRef.current = L;\n",
    """  const LRef = useRef(L); LRef.current = L;
  useEffect(() => { if (B && isMgr) refreshLogins(); else setLogins({}); }, [B && B.meta.id, isMgr]);
  const tourKey = () => 'insig:tour:' + (Persist.uid || '');
  useEffect(() => {
    if (phase !== 'app' || !session || session.mustChange || !L) return;
    const seen = lsGet(tourKey()) || (Persist.user && Persist.user.user_metadata && Persist.user.user_metadata.tour_done);
    if (!seen) setTour(true);
  }, [phase, session && session.mustChange, !!L]);
  const endTour = () => { setTour(false); lsSet(tourKey(), true); sb.auth.updateUser({ data: { tour_done: true } }).catch(() => {}); };
  const startTour = () => { setModal(null); setDrawer(null); setTour(true); };
""")

# ---------- actions ----------
cut("    async createLogin(sid) {", "    requestTimeOff(f) {", r"""    async createLogin(sid, opt = {}) {
      const st = BRef.current.staff.find(x => x.id === sid);
      const r = await Persist.staffAdmin({ action: 'create', biz: BRef.current.meta.id, staffId: sid, role: accessOf(st) === 'manager' ? 'manager' : 'employee', email: opt.email || null });
      if (r.error) { toast(r.error, 'warn'); return null; }
      update(c => { const x = c.staff.find(y => y.id === sid); if (r.code) x.empCode = r.code; else delete x.empCode; if (r.email) x.loginEmail = r.email; act(c, `Login created for ${x.name}`); });
      refreshLogins(); return r;
    },
    async resetPassword(sid) {
      const st = BRef.current.staff.find(x => x.id === sid);
      const r = await Persist.staffAdmin({ action: 'reset', biz: BRef.current.meta.id, staffId: sid });
      if (r.error) { toast(r.error, 'warn'); return null; }
      update(c => act(c, `Password reset for ${st.name}`)); refreshLogins(); return r;
    },
    async removeLogin(sid) {
      const st = BRef.current.staff.find(x => x.id === sid);
      const r = await Persist.staffAdmin({ action: 'remove', biz: BRef.current.meta.id, staffId: sid });
      if (r.error) { toast(r.error, 'warn'); return null; }
      update(c => { const x = c.staff.find(y => y.id === sid); delete x.empCode; delete x.loginEmail; act(c, `Login turned off for ${x.name}`); });
      refreshLogins(); toast(`${st.name} can no longer log in`); return null;
    },
    async setAccess(sid, access) {
      if (loginsRef.current[sid]) { const r = await Persist.staffAdmin({ action: 'role', biz: BRef.current.meta.id, staffId: sid, role: access }); if (r.error) { toast(r.error, 'warn'); return null; } }
      update(c => { const st = c.staff.find(x => x.id === sid); st.access = access; act(c, `${st.name} is now ${access === 'manager' ? 'a manager' : 'an employee'}`); });
      refreshLogins(); return null;
    },
    async changeOwnPassword(cur, next) {
      const { error } = await sb.auth.updateUser({ password: next });
      if (error) return { error: sbErr(error) };
      await sb.rpc('password_changed');
      setSession(s => s ? { ...s, mustChange: false } : s);
      toast('Password saved'); return { ok: true };
    },
""")

rep("removePerson(id) { const n = nm(id); const code = (BRef.current.staff.find(s => s.id === id) || {}).empCode; if (code) Persist.delLogin(code); update(c => { c.staff = c.staff.filter(s => s.id !== id); c.creds = c.creds.filter(x => x.id !== id);",
    "removePerson(id) { const n = nm(id); if (loginsRef.current[id]) Persist.staffAdmin({ action: 'remove', biz: BRef.current.meta.id, staffId: id }).then(refreshLogins); update(c => { c.staff = c.staff.filter(s => s.id !== id);")

cut("    async deleteBusiness() {", "  }), [update, toast, loc, B && B.meta.id, logout]);", r"""    async deleteBusiness() {
      const cur = BRef.current; const lg = loginsRef.current;
      await Promise.allSettled(Object.values(lg).filter(x => x.role !== 'owner').map(x => Persist.staffAdmin({ action: 'remove', biz: cur.meta.id, staffId: x.staff_id })));
      savedRef.current = null;
      try { await Persist.del('biz/' + cur.meta.id); } catch (e) { toast(sbErr(e), 'warn'); return; }
      lsDel('insig:lastBiz');
      setBizList(l => l.filter(b => b.id !== cur.meta.id)); setB(null); setLocRaw(null); setDrawer(null); setModal(null); setSession(null); setPhase('welcome');
      toast(`${cur.meta.name} deleted`);
    },
""")
rep("  }), [update, toast, loc, B && B.meta.id, logout]);", "  }), [update, toast, loc, B && B.meta.id, logout, refreshLogins]);")

rep("  const switchBiz = id => { setDrawer(null); setModal(null); openBiz(id); };",
    "  const switchBiz = async id => { setDrawer(null); setModal(null); await saveNow(BRef.current); openBiz(id); };")

# ---------- render ----------
rep("""  if (phase === 'boot') return <div className="boot">{Persist.mode === 'cloud' ? 'Loading your business…' : 'Connecting to your saved data…'}</div>;""",
    """  if (phase === 'boot') return <div className="boot">Loading…</div>;""")
rep("""  if (phase === 'setup') return <><Setup onCreate={createBiz} onCancel={() => setPhase(B ? 'app' : 'welcome')} canCancel={!!B || bizList.length > 0} /><Toasts items={toasts} dismiss={id => setToasts(t => t.filter(x => x.id !== id))} /></>;
  if (phase === 'login') return <><LoginScreen onLogin={staffLogin} onBack={() => setPhase('welcome')} canBack /><Toasts items={toasts} dismiss={id => setToasts(t => t.filter(x => x.id !== id))} /></>;
  if (phase === 'welcome' || !L || !session) return <><Welcome list={bizList} onOpen={openBiz} onNew={() => setPhase('setup')} onStaff={() => setPhase('login')} mode={mode} /><Toasts items={toasts} dismiss={id => setToasts(t => t.filter(x => x.id !== id))} /></>;""",
    """  const T = <Toasts items={toasts} dismiss={id => setToasts(t => t.filter(x => x.id !== id))} />;
  if (phase === 'auth' || !Persist.user) return <><AuthScreen initial={authTab} onAuthed={afterAuth} />{T}</>;
  if (phase === 'setup') return <><Setup onCreate={createBiz} onCancel={() => setPhase(B && session ? 'app' : 'welcome')} canCancel /> {T}</>;
  if (phase === 'welcome' || !L || !session) return <><Welcome list={bizList} onOpen={id => openBiz(id)} onNew={() => setPhase('setup')} onLogout={logout} email={Persist.user.email} />{T}</>;""")
rep("lastRead, markRead, unreadCount, nav, isMgr, role, actor, session, notes };",
    "lastRead, markRead, unreadCount, nav, isMgr, role, actor, session, notes, logins, refreshLogins, startTour };")
rep("""        {palette && <Palette close={() => setPalette(false)} />}""",
    """        {palette && <Palette close={() => setPalette(false)} />}
        {tour && !modal && <Tour steps={isMgr ? TOUR_MGR : TOUR_EMP} onDone={endTour} />}""")

# leftovers check
for bad in ['Persist.getLogin', 'Persist.putLogin', 'Persist.delLogin', 'hashPw(', '.creds', 'staffLogin', 'resumeStaff', 'LoginScreen', 'window.claude']:
    if bad in s:
        idx = [m.start() for m in re.finditer(re.escape(bad), s)]
        print('LEFTOVER', bad, [s.count('\n', 0, i) + 1 for i in idx])

os.makedirs(os.path.dirname(out), exist_ok=True)
open(out, 'w', encoding='utf-8').write(s)
print('ok', len(s))
