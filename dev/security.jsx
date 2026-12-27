/* ---------- background bot check ----------
   Runs without showing anything. A box appears only if Cloudflare wants the person to tick it.
   Slow or failed loads are tried again, which is why the box used to go missing on phones. */
const Turnstile = {
  src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
  async load() {
    for (let n = 0; n < 4; n++) {
      if (window.turnstile) return true;
      if (n > 0 || !document.querySelector('script[src^="' + Turnstile.src + '"]')) { const s = document.createElement('script'); s.src = Turnstile.src + (n ? '&try=' + n : ''); s.async = true; document.head.appendChild(s); }
      for (let i = 0; i < 40; i++) { if (window.turnstile) return true; await new Promise(r => setTimeout(r, 150)); }
    }
    return false;
  },
};
function Captcha({ check, resetKey }) {
  const ref = useRef(null); const [state, setState] = useState('working');
  useEffect(() => {
    if (!TURNSTILE_SITEKEY) { check.current = { token: 'none', at: Infinity, state: 'ok' }; return; }
    let id = null, dead = false, fails = 0;
    const put = (st, token) => { check.current = { token: token || null, at: Date.now(), state: st, again }; if (!dead) setState(st); };
    const again = () => { put('working'); if (id != null) { try { window.turnstile.reset(id); return; } catch (e) {} } start(); };
    const start = async () => {
      if (!(await Turnstile.load())) { if (!dead) put('failed'); return; }
      if (dead || !ref.current || id != null) return;
      try {
        id = window.turnstile.render(ref.current, {
          sitekey: TURNSTILE_SITEKEY, appearance: 'interaction-only', size: 'flexible', retry: 'never', 'refresh-expired': 'auto',
          callback: t => { fails = 0; put('ok', t); },
          'before-interactive-callback': () => put('ask'),
          'expired-callback': () => put('working'), 'timeout-callback': () => again(),
          'error-callback': () => { if (dead) return true; if (++fails > 3) put('failed'); else { put('working'); setTimeout(() => { if (!dead) again(); }, 800 * fails); } return true; },
        });
      } catch (e) { put('failed'); }
    };
    put('working'); start();
    return () => { dead = true; try { if (id != null) window.turnstile.remove(id); } catch (e) {} };
  }, [resetKey]);
  if (!TURNSTILE_SITEKEY) return null;
  return (
    <div className={state === 'ask' ? 'mt-4' : ''}>
      {state === 'ask' && <p className="text-[13px] text-body mb-2">One quick check before you carry on:</p>}
      <div ref={ref} />
    </div>
  );
}
/* waits for the check to finish, so people can press Log in straight away */
async function botToken(check) {
  const t0 = Date.now(); let nudged = false;
  for (;;) {
    const c = check.current || {};
    if (c.token && Date.now() - c.at < 270000) return c.token;
    if (c.state === 'failed') return null;
    if (c.token && !nudged) { nudged = true; c.again(); }
    if (Date.now() - t0 > (c.state === 'ask' ? 120000 : 30000)) return null;
    await new Promise(r => setTimeout(r, 120));
  }
}

/* ---------- two-step login and first password ---------- */
const Mfa = {
  async needed() { const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel(); if (error) throw error; return data.nextLevel === 'aal2' && data.currentLevel !== 'aal2'; },
  async factor() { const { data, error } = await sb.auth.mfa.listFactors(); if (error) throw error; return (data.totp || [])[0] || null; },
  async verify(id, code) { const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: id, code }); return error ? (/invalid|code/i.test(error.message || '') ? 'That code is not right. Wait for a new one and try again.' : sbErr(error)) : null; },
};
const CodeInput = ({ id, value, onChange }) => <input id={id} inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={7} className="inp tnum text-[20px] tracking-[0.25em]" placeholder="000 000" value={value.length > 3 ? value.slice(0, 3) + ' ' + value.slice(3) : value} onChange={e => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))} />;
function GateScreen({ title, sub, children, onSubmit, onLogout, busy, ready, go }) {
  return (
    <div className="min-h-full grid place-items-center px-4 py-10 bg-canvas">
      <form onSubmit={e => { e.preventDefault(); if (ready && !busy) onSubmit(); }} className="w-full max-w-[440px] card p-7 sm:p-8 pop-in" noValidate>
        <Logo big />
        <h1 className="text-[21px] font-semibold tracking-tight text-ink mt-6">{title}</h1><p className="text-[14px] text-muted mt-1">{sub}</p>
        <div className="mt-5 space-y-4">{children}</div>
        <button className="btn btn-primary w-full h-11 mt-5 text-[14.5px]" disabled={busy || !ready}>{busy ? 'Checking…' : go}</button>
        <button type="button" className="text-[13px] font-semibold text-brand hover:underline mt-4" onClick={onLogout}>Log out</button>
      </form>
    </div>
  );
}
function MfaScreen({ onDone, onLogout }) {
  const [code, setCode] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setErr('');
    try { const f = await Mfa.factor(); const e = f ? await Mfa.verify(f.id, code) : null; if (e) { setErr(e); setCode(''); } else await onDone(); } catch (x) { setErr(sbErr(x)); }
    setBusy(false);
  };
  return (
    <GateScreen title="Enter your login code" sub="Open your authenticator app and type the 6-digit code for .INSIG Workforce." onSubmit={go} onLogout={onLogout} busy={busy} ready={code.length === 6} go="Continue">
      <div><label className="lbl" htmlFor="mfa-code">Login code</label><CodeInput id="mfa-code" value={code} onChange={v => { setCode(v); setErr(''); }} /></div>
      {err && <p className="text-[13.5px] text-[#B42318]" role="alert">{err}</p>}
    </GateScreen>
  );
}
async function savePassword(cur, next) {
  if (cur != null) {
    const { data, error } = await sb.rpc('check_password', { p_password: cur });
    if (error) return sbErr(error);
    if (data === 'wait') return 'Too many wrong tries. Wait 15 minutes and try again.';
    if (data !== 'ok') return 'Your current password is not right.';
  }
  const { error } = await sb.auth.updateUser(cur != null ? { password: next, current_password: cur } : { password: next });
  if (error) return sbErr(error);
  const r = await sb.rpc('password_changed'); if (r.error) return sbErr(r.error);
  await sb.auth.signOut({ scope: 'others' }).catch(() => {});
  return null;
}
function FirstPasswordScreen({ onDone, onLogout }) {
  const [f, setF] = useState({ a: '', b: '' }); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const prob = f.a ? pwProblem(f.a) : null;
  const go = async () => {
    if (prob) return setErr(prob); if (f.a !== f.b) return setErr("The two passwords don't match.");
    setBusy(true); const e = await savePassword(null, f.a).catch(sbErr); if (e) setErr(e); else await onDone(); setBusy(false);
  };
  const row = (id, label, k) => <div><label className="lbl" htmlFor={id}>{label}</label><input id={id} type="password" autoComplete="new-password" autoFocus={k === 'a'} className="inp" value={f[k]} onChange={e => { setF({ ...f, [k]: e.target.value }); setErr(''); }} /></div>;
  return (
    <GateScreen title="Choose your own password" sub="Replace the temporary password you were given before you start." onSubmit={go} onLogout={onLogout} busy={busy} ready={!!(f.a && f.b)} go="Save password">
      {row('fp-a', 'New password', 'a')}
      <p className={`text-[12.5px] !mt-1 ${prob ? 'text-[#B54708]' : 'text-muted'}`}>{prob || PW_HINT}</p>
      {row('fp-b', 'Type it again', 'b')}
      {err && <p className="text-[13.5px] text-[#B42318]" role="alert">{err}</p>}
    </GateScreen>
  );
}
function MfaModal({ close }) {
  const { toast, refreshMfa } = useApp();
  const [st, setSt] = useState({ loading: true }); const [code, setCode] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { Mfa.factor().then(f => setSt({ on: f })).catch(e => { setSt({}); setErr(sbErr(e)); }); }, []);
  const begin = async () => {
    setBusy(true); setErr('');
    try {
      const { data: old } = await sb.auth.mfa.listFactors(); for (const f of ((old && old.all) || []).filter(x => x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', issuer: '.INSIG Workforce', friendlyName: 'Authenticator app' });
      if (error) setErr(sbErr(error)); else setSt({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    } catch (e) { setErr(sbErr(e)); }
    setBusy(false);
  };
  const finish = async () => { setBusy(true); const e = await Mfa.verify(st.id, code).catch(sbErr); setBusy(false); if (e) { setErr(e); setCode(''); return; } refreshMfa(); toast('Two-step login is on'); close(); };
  const off = async () => { setBusy(true); const { error } = await sb.auth.mfa.unenroll({ factorId: st.on.id }); setBusy(false); if (error) { setErr(sbErr(error)); return; } await sb.auth.refreshSession().catch(() => {}); refreshMfa(); toast('Two-step login is off', 'warn'); close(); };
  const footer = st.loading ? null : st.on ? <><ConfirmButton className="btn btn-danger mr-auto" label="Turn off" confirmLabel="Click again to turn off" onConfirm={off} /><button className="btn btn-primary" onClick={close}>Done</button></>
    : st.id ? <><button className="btn btn-ghost" onClick={close}>Cancel</button><button className="btn btn-primary" disabled={busy || code.length !== 6} onClick={finish}>{busy ? 'Checking…' : 'Turn on'}</button></>
    : <><button className="btn btn-ghost" onClick={close}>Not now</button><button className="btn btn-primary" disabled={busy} onClick={begin}>{busy ? 'One moment…' : 'Set up'}</button></>;
  return (
    <Modal title="Two-step login" sub="A code from your phone as well as your password" onClose={close} footer={footer}>
      {st.loading ? <p className="text-[14px] text-muted">Checking…</p> : st.on ? <p className="text-[14px] text-body flex items-start gap-2"><CheckCircle size={18} className="text-[#12B76A] shrink-0" />Two-step login is on. You’ll be asked for a code each time you log in.</p>
        : st.id ? <form onSubmit={e => { e.preventDefault(); if (code.length === 6) finish(); }} className="space-y-4">
          <p className="text-[14px] text-body">Scan this with an authenticator app, such as Google Authenticator or Microsoft Authenticator. Then type the code it shows.</p>
          <img src={st.qr} alt="QR code for your authenticator app" className="w-[180px] h-[180px] mx-auto rounded-lg border border-line p-2 bg-white" />
          <p className="text-[12.5px] text-muted text-center break-all">On this phone? Type this key into the app instead: <span className="font-mono text-ink select-all">{st.secret}</span></p>
          <div><label className="lbl" htmlFor="mfa-new">Login code</label><CodeInput id="mfa-new" value={code} onChange={v => { setCode(v); setErr(''); }} /></div>
        </form>
        : <p className="text-[14px] text-body">Your login opens pay, hours and staff records. With two-step login, a stolen password isn’t enough to get in. You need a free authenticator app on your phone.</p>}
      {err && <p className="text-[13.5px] text-[#B42318] mt-3" role="alert">{err}</p>}
    </Modal>
  );
}
function MfaNudge() {
  const { role, mfaOn, setModal, view } = useApp();
  const [hide, setHide] = useState(() => (lsGet('insig:mfa-later') || 0) > Date.now());
  if (role !== 'owner' || mfaOn !== false || hide || view !== 'command') return null;
  return (
    <div className="card p-4 mb-5 flex flex-wrap items-center gap-3">
      <KeyRound size={18} className="text-brand shrink-0" /><div className="flex-1 min-w-[200px]"><div className="text-[14px] font-semibold text-ink">Protect your owner login</div><div className="text-[13px] text-muted">Add a code from your phone, so a stolen password isn’t enough.</div></div>
      <button className="btn btn-ghost btn-sm" onClick={() => { lsSet('insig:mfa-later', Date.now() + 14 * 864e5); setHide(true); }}>Later</button><button className="btn btn-primary btn-sm" onClick={() => setModal({ type: 'mfa' })}>Set up</button>
    </div>
  );
}

/* ---------- change history (owner only, written by the database) ---------- */
const AUDIT_WHAT = { staff: 'Team record', staffpriv: 'Pay or contact details', timesheets: 'Hours', certs: 'Certificate', incidents: 'Incident', requests: 'Request', progress: 'Training sign-off', login: 'Login' };
const AUDIT_FIELD = { rate: 'pay rate', phone: 'phone', empCode: 'login code', loginEmail: 'login email', in: 'in', out: 'out', breakMin: 'break', date: 'date', name: 'name', role: 'role', dept: 'department', status: 'status', access: 'access', expires: 'expiry', summary: 'details', signoffs: 'sign-off', tempPassword: 'temporary password' };
function auditLine(a) {
  const b = a.before || {}, n = a.after || {}; if (a.action === 'delete') return 'Deleted'; if (a.action === 'insert') return 'Added';
  const ks = Object.keys({ ...b, ...n }).filter(k => AUDIT_FIELD[k] && JSON.stringify(b[k]) !== JSON.stringify(n[k])); if (!ks.length) return 'Changed';
  const show = v => v == null || v === '' ? 'blank' : typeof v === 'object' ? 'updated' : v === true ? 'yes' : v === false ? 'no' : String(v).slice(0, 60);
  return ks.map(k => ['summary', 'signoffs'].includes(k) ? `${AUDIT_FIELD[k]} changed` : `${AUDIT_FIELD[k]}: ${show(b[k])} → ${show(n[k])}`).join(', ');
}
function AuditModal({ close }) {
  const { B } = useApp(); const [rows, setRows] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { sb.from('audit_log').select('id, at, actor_staff, action, coll, doc_id, before, after').eq('biz_id', B.meta.id).order('at', { ascending: false }).limit(200).then(r => { if (r.error) setErr(sbErr(r.error)); else setRows(r.data || []); }); }, []);
  const name = id => { const s = (B.staff || []).find(x => x.id === id); return s ? s.name : null; };
  const about = a => name(['staff', 'staffpriv', 'login'].includes(a.coll) ? a.doc_id : (a.after || a.before || {}).staffId || (a.after || a.before || {}).by);
  return (
    <Modal title="Change history" sub="Pay, hours, logins and other sensitive changes. Nobody can edit this list." onClose={close} footer={<button className="btn btn-primary" onClick={close}>Done</button>}>
      {err && <p className="text-[13.5px] text-[#B42318]" role="alert">{err}</p>}
      {!rows && !err && <p className="text-[14px] text-muted">Loading…</p>}
      {rows && !rows.length && <Empty icon={Timer} title="No changes yet" sub="Changes from now on are listed here." />}
      {rows && <ul className="divide-y divide-line">{rows.map(a => <li key={a.id} className="py-2.5"><div className="text-[13.5px] font-semibold text-ink">{AUDIT_WHAT[a.coll] || a.coll}{about(a) ? ` · ${about(a)}` : ''}</div><div className="text-[13px] text-body break-words">{auditLine(a)}</div><div className="text-[12px] text-muted tnum">{new Date(a.at).toLocaleString('en-IE', { dateStyle: 'medium', timeStyle: 'short' })} · {a.actor_staff ? name(a.actor_staff) || 'Someone no longer on the team' : 'Login service'}</div></li>)}</ul>}
    </Modal>
  );
}
