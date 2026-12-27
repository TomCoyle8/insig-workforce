"""Security changes: private staff details, server time clock, first password, two-step login, background bot check.
Run last, after unslop_patch.py. Needs supabase/security.sql and the matching edge functions."""
import sys, os, re
p = sys.argv[1]; here = os.path.dirname(os.path.abspath(__file__))
s = open(p, encoding='utf-8').read()

def rep(a, b):
    global s
    assert s.count(a) == 1, (s.count(a), a[:110])
    s = s.replace(a, b)

# ---- code hosted with the app, not on other sites (files in dev/vendor, copied by finalize.py)
for a, b in [('https://cdnjs.cloudflare.com/ajax/libs/react/18.3.1/umd/react.production.min.js', 'vendor/react.js'),
             ('https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.3.1/umd/react-dom.production.min.js', 'vendor/react-dom.js'),
             ('https://unpkg.com/lucide-react@0.460.0/dist/umd/lucide-react.min.js', 'vendor/lucide.js'),
             ('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.js', 'vendor/supabase.js')]:
    rep(a, b)

# ---- background bot check, gates, two-step login, change history
i = s.index('function Captcha({ onToken, resetKey }) {'); j = s.index("const failKey = c =>", i)
s = s[:i] + open(os.path.join(here, 'security.jsx'), encoding='utf-8').read() + s[j:]
rep("  const [token, setToken] = useState(null); const [rk, setRk] = useState(0);", "  const check = useRef({}); const [rk, setRk] = useState(0);")
rep("setF(x => ({ ...x, pw: '', pw2: '' })); setRk(k => k + 1); };", "setF(x => ({ ...x, pw: '', pw2: '' })); };")
rep("""    if (TURNSTILE_SITEKEY && (!token || token === 'none')) return setErr('Finish the security check first.');
    setBusy(true);
""", """    setBusy(true);
    const token = await botToken(check);
    if (!token) { setBusy(false); setRk(k => k + 1); return setErr('The security check didn’t finish. Check your connection, turn off any ad blocker for this page, and try again.'); }
""")
rep("<Captcha key={tab} resetKey={rk + ':' + tab} onToken={setToken} />", "<Captcha resetKey={rk} check={check} />")
rep("const pwProblem = pw => pw.length < 8 ? 'Use at least 8 characters.'", "const PW_HINT = 'At least 10 characters, with letters and a number.';\nconst pwProblem = pw => pw.length < 10 ? 'Use at least 10 characters.'")
assert s.count('At least 8 characters, with letters and a number.') == 2
s = s.replace("{prob || 'At least 8 characters, with letters and a number.'}", "{prob || PW_HINT}").replace('At least 8 characters, with letters and a number.', '{PW_HINT}')

# ---- private staff details live in their own record; the app joins them back on
rep("const Persist = {\n", """const PRIV = ['rate', 'phone', 'empCode', 'loginEmail'];
const privOf = x => { const o = { id: x.id }; PRIV.forEach(k => { if (x[k] != null && x[k] !== '' && x[k] !== 0) o[k] = x[k]; }); return o; };
const pubOf = x => { const o = { ...x }; PRIV.forEach(k => delete o[k]); return o; };
const samePriv = (a, b) => PRIV.every(k => (a || {})[k] === (b || {})[k]);
const Persist = {
""")
rep("""    const p = splitPath(path);
    if (p.coll && this.cache[p.biz] && this.cache[p.biz][p.coll]) this.cache[p.biz][p.coll].set(p.id, obj);
""", """    const p = splitPath(path); const cz = this.cache[p.biz];
    if (p.coll === 'staff') {
      const priv = privOf(obj), was = cz && cz.staffpriv && cz.staffpriv.get(p.id); obj = pubOf(obj);
      if (cz) { cz.staff.set(p.id, obj); }
      if (!samePriv(priv, was)) { if (cz) cz.staffpriv.set(p.id, priv); return Promise.all([this.write(path, p, obj), this.write(path + '#priv', { ...p, coll: 'staffpriv' }, priv)]); }
      return this.write(path, p, obj);
    }
    if (p.coll && cz && cz[p.coll]) cz[p.coll].set(p.id, obj);
    return this.write(path, p, obj);
  },
  write(path, p, obj) {
""")
rep("""    const B = { meta: { ...b.data.meta, id } }; COLLS.forEach(c => { B[c] = []; });""", """    const B = { meta: { ...b.data.meta, id } }; COLLS.forEach(c => { B[c] = []; }); const priv = new Map();""")
rep("(r.data || []).forEach(d => { if (B[d.coll]) B[d.coll].push(d.data); });", "(r.data || []).forEach(d => { if (d.coll === 'staffpriv') priv.set(d.id, d.data); else if (B[d.coll]) B[d.coll].push(d.data); });")
rep("""    this.cache[id] = {}; COLLS.forEach(c => { this.cache[id][c] = new Map(B[c].map(x => [x.id, x])); });
    return B;""", """    this.cache[id] = { staffpriv: priv }; COLLS.forEach(c => { this.cache[id][c] = new Map(B[c].map(x => [x.id, x])); });
    B.staff = this.joinStaff(this.cache[id]);
    return B;""")
rep("  subscribe(bizId, onColl, onMeta) {\n", "  joinStaff(cz) { return [...cz.staff.values()].map(x => { const o = { ...pubOf(x) }, v = cz.staffpriv.get(x.id) || {}; PRIV.forEach(k => { if (v[k] != null) o[k] = v[k]; }); return o; }); },\n  subscribe(bizId, onColl, onMeta) {\n")
rep("cache[c] = cache[c] || new Map(); }); this.cache[bizId] = cache;", "cache[c] = cache[c] || new Map(); }); cache.staffpriv = cache.staffpriv || new Map(); this.cache[bizId] = cache;")
rep("        onColl(row.coll, [...cache[row.coll].values()]);", "        if (row.coll === 'staff' || row.coll === 'staffpriv') onColl('staff', this.joinStaff(cache)); else onColl(row.coll, [...cache[row.coll].values()]);")
rep("const rows = []; COLLS.forEach(c => (B[c] || []).forEach(x => rows.push({ biz_id: B.meta.id, coll: c, id: x.id, data: x })));",
    "const rows = []; COLLS.forEach(c => (B[c] || []).forEach(x => rows.push({ biz_id: B.meta.id, coll: c, id: x.id, data: c === 'staff' ? pubOf(x) : x })));\n    B.staff.forEach(x => rows.push({ biz_id: B.meta.id, coll: 'staffpriv', id: x.id, data: privOf(x) }));")
rep("    this.cache[B.meta.id] = {}; COLLS.forEach(c => { this.cache[B.meta.id][c] = new Map((B[c] || []).map(x => [x.id, x])); });",
    "    this.cache[B.meta.id] = { staffpriv: new Map(B.staff.map(x => [x.id, privOf(x)])) }; COLLS.forEach(c => { this.cache[B.meta.id][c] = new Map((B[c] || []).map(x => [x.id, c === 'staff' ? pubOf(x) : x])); });")

# ---- signing in: two-step code, then a new password, then the business
rep("""    Persist.setUser(user);
    try {
      const list = await Persist.listBiz(); setBizList(list);""", """    Persist.setUser(user); newUserRef.current = isNew;
    try {
      if (await Mfa.needed()) { setPhase('mfa'); return; }
      if ((await Persist.memberships()).some(m => m.must_change)) { setPhase('newpw'); return; }
      refreshMfa();
      const list = await Persist.listBiz(); setBizList(list);""")
rep("  const afterAuth = useCallback(", "  const newUserRef = useRef(false); const [mfaOn, setMfaOn] = useState(null);\n  const refreshMfa = useCallback(() => { Mfa.factor().then(f => setMfaOn(!!f)).catch(() => setMfaOn(null)); }, []);\n  const afterAuth = useCallback(")
rep("  if (phase === 'setup') return <><Setup", "  if (phase === 'mfa') return <><MfaScreen onDone={() => afterAuth(Persist.user, newUserRef.current)} onLogout={logout} />{T}</>;\n  if (phase === 'newpw') return <><FirstPasswordScreen onDone={() => afterAuth(Persist.user, false)} onLogout={logout} />{T}</>;\n  if (phase === 'setup') return <><Setup")
rep("""      const { error } = await sb.auth.updateUser({ password: next });
      if (error) return { error: sbErr(error) };
      await sb.rpc('password_changed');
""", """      const error = await savePassword(cur, next); if (error) return { error };
""")
rep("setTour(false); setPhase('auth'); }", "setTour(false); setMfaOn(null); setPhase('auth'); }")
rep("refreshLogins, startTour, tour };", "refreshLogins, startTour, tour, mfaOn, refreshMfa };")
rep("payslip: XlPayslipModal }[modal.type]", "payslip: XlPayslipModal, mfa: MfaModal, audit: AuditModal }[modal.type]")
rep("<PushNudge /><div", "<MfaNudge /><PushNudge /><div")
rep("""          <MenuItem icon={KeyRound} onClick={() => setModal({ type: 'password' })}>Change password</MenuItem>
""", """          <MenuItem icon={KeyRound} onClick={() => setModal({ type: 'password' })}>Change password</MenuItem>
          {isMgr && <MenuItem icon={PhoneIcon} onClick={() => setModal({ type: 'mfa' })}>Two-step login</MenuItem>}
          {role === 'owner' && <MenuItem icon={Timer} onClick={() => setModal({ type: 'audit' })}>Change history</MenuItem>}
""")

rep('''      <form className="space-y-4" onSubmit={e => { e.preventDefault(); save(); }}>
''', '''      <form className="space-y-4" onSubmit={e => { e.preventDefault(); save(); }}>
        {!forced && <div><label className="lbl" htmlFor="pw-cur">Current password</label><input id="pw-cur" type="password" autoComplete="current-password" autoFocus className="inp" value={f.cur} onChange={e => { setF({ ...f, cur: e.target.value }); setErr(''); }} /></div>}
''')
rep('<input id="pw-a" type="password" autoComplete="new-password" autoFocus className', '<input id="pw-a" type="password" autoComplete="new-password" autoFocus={forced} className')
rep("disabled={busy || !f.a || !f.b} onClick={save}", "disabled={busy || (!forced && !f.cur) || !f.a || !f.b} onClick={save}")

# ---- staff no longer see the managers' channel
rep("    const x = deriveL(B, loc, clock.today, clock.now, me);\n", "    const x = deriveL(B, loc, clock.today, clock.now, me);\n    if (!session || session.role === 'employee') x.channels = x.channels.filter(c => c.id !== 'managers');\n")
rep("  }, [B, loc, clock, me, rawActor]);", "  }, [B, loc, clock, me, rawActor, session]);")

# ---- things the server now does for staff: hours, shout-out lines, incident numbers
rep("if (cur.in && cur.status !== 'out') c.timesheets.push(", "if (isMgrRef.current && cur.in && cur.status !== 'out') c.timesheets.push(")
rep("'kudos', d.to); sysMsg(c, 'floor',", "'kudos', d.to); if (isMgrRef.current) sysMsg(c, 'floor',")
rep("act(c, `Incident ${num} logged – ${d.type}`); }); toast(`${num} logged`);", "act(c, `Incident logged – ${d.type}`); }); toast('Incident logged');")
rep("    (B.timesheets || []).filter(t => t.loc === L.id && (t.date || '').slice(0, 7) === month)", "    (isMgr ? B.timesheets || [] : []).filter(t => t.loc === L.id && (t.date || '').slice(0, 7) === month)")
rep("function XlKudosCard({ compact }) {\n  const { B, L, setModal } = useApp();", "function XlKudosCard({ compact }) {\n  const { B, L, setModal, isMgr } = useApp();")
rep("shout-out{r.k === 1 ? '' : 's'} · {r.on} on time</span>", "shout-out{r.k === 1 ? '' : 's'}{isMgr ? ` · ${r.on} on time` : ''}</span>")
# the server keeps clock times in the business's own time zone
rep("    newB.meta.ownerUid = Persist.uid;\n", "    newB.meta.ownerUid = Persist.uid; newB.meta.tz = Intl.DateTimeFormat().resolvedOptions().timeZone;\n")
rep("  const certSig = B ?", "  useEffect(() => { if (B && isMgr && phase === 'app' && !B.meta.tz) update(c => { c.meta.tz = Intl.DateTimeFormat().resolvedOptions().timeZone; }); }, [B && B.meta.id, isMgr, phase]);\n  const certSig = B ?")

# ---- only the owner can remove a manager
rep("function PersonModal({ m, close }) {\n  const { L, actions } = useApp();", "function PersonModal({ m, close }) {\n  const { L, actions, logins, role } = useApp();")
rep("{ex && !ex.owner && <ConfirmButton", "{ex && !ex.owner && (role === 'owner' || !logins[ex.id] || logins[ex.id].role === 'employee') && <ConfirmButton")

# ---- payslip: the print button works without inline script
rep('<button onclick="window.print()">Print or save as PDF</button>', '<button id="print">Print or save as PDF</button>')
rep("w.document.write(html); w.document.close(); return; }", "w.document.write(html); w.document.close(); const pb = w.document.getElementById('print'); if (pb) pb.onclick = () => w.print(); return; }")

open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('security patch applied')
