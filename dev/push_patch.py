"""Phone and computer notifications for .INSIG Workforce. Run after mobile_patch.py:
python push_patch.py site/index.html"""
import sys
p = sys.argv[1]
s = open(p, encoding='utf-8').read()

def rep(a, b, n=1):
    global s
    c = s.count(a)
    assert c == n, f'expected {n} of {a[:70]!r}, found {c}'
    s = s.replace(a, b)

# ---------- the notifications code, settings sheet and one-time prompt ----------
rep('function ConfirmButton(', r'''const PhoneIcon = ic('Smartphone'), BellRing = ic('BellRing', 'Bell');
const PUSH_TYPES = [
  { id: 'requests', label: 'Requests and answers', sub: 'Time off and shift pickups', all: true },
  { id: 'shifts', label: 'Shifts', sub: 'Shifts you are given, changes and open shifts', all: true },
  { id: 'callouts', label: 'Call-outs', sub: 'When someone can’t make their shift' },
  { id: 'orders', label: 'New orders', sub: 'Pickup, curbside and delivery orders' },
  { id: 'ops', label: 'Equipment and checks', sub: 'Problems found on the floor' },
  { id: 'chat', label: 'Team chat', sub: 'Every message in your location', all: true },
];
const PUSH_DEFAULT = ['requests', 'shifts', 'callouts', 'orders', 'ops'];
const Push = {
  ios: /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  standalone: () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true,
  supported: () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext,
  perm: () => ('Notification' in window ? Notification.permission : 'unsupported'),
  on: () => !!lsGet('insig-push-on') && Push.perm() === 'granted',
  bytes: k => { const t = k.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(t + '='.repeat((4 - t.length % 4) % 4)), c => c.charCodeAt(0)); },
  same: (a, b) => { a = new Uint8Array(a); return a.length === b.length && a.every((x, i) => x === b[i]); },
  async call(body) {
    const { data, error } = await sb.functions.invoke('push', { body });
    if (error) { let msg = error.message; try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (e) {} throw new Error(msg); }
    return data || {};
  },
  async current() { if (!Push.supported()) return null; const r = await navigator.serviceWorker.getRegistration(); return r ? r.pushManager.getSubscription() : null; },
  async status() { const sub = await Push.current(); if (!sub) { lsSet('insig-push-on', false); return { on: false }; } const st = await Push.call({ action: 'status', endpoint: sub.endpoint }); lsSet('insig-push-on', !!st.on); return { ...st, endpoint: sub.endpoint }; },
  async enable(types) {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error(perm === 'denied' ? 'blocked' : 'Notifications weren’t allowed. Tap Turn on again and choose Allow.');
    const { key } = await Push.call({ action: 'key' });
    const appKey = Push.bytes(key);
    if (!(await navigator.serviceWorker.getRegistration())) await navigator.serviceWorker.register('sw.js');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && sub.options && sub.options.applicationServerKey && !Push.same(sub.options.applicationServerKey, appKey)) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey });
    await Push.call({ action: 'subscribe', sub: sub.toJSON(), types });
    lsSet('insig-push-on', true);
    return sub.endpoint;
  },
  async disable() {
    const sub = await Push.current();
    if (sub) { await Push.call({ action: 'unsubscribe', endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
    lsSet('insig-push-on', false);
  },
  async forget() { if (Push.supported() && lsGet('insig-push-on')) await Push.disable(); },
};
function PushSwitch({ on, onChange, label, sub, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={onChange} className="w-full flex items-center gap-3 py-2.5 text-left disabled:opacity-60">
      <span className="flex-1"><span className="block text-[14px] font-medium text-ink">{label}</span><span className="block text-[12.5px] text-muted">{sub}</span></span>
      <span className={`relative w-10 h-6 rounded-full transition-colors ${on ? 'bg-[#2563EB]' : 'bg-[#D0D5DD]'}`}><span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} /></span>
    </button>
  );
}
function PushModal({ close }) {
  const { isMgr, toast } = useApp();
  const types = PUSH_TYPES.filter(t => t.all || isMgr);
  const needsHome = Push.ios && !Push.standalone();
  const supported = Push.supported() && !needsHome;
  const [st, setSt] = useState({ loading: supported });
  const [sel, setSel] = useState(PUSH_DEFAULT);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const load = () => Push.status().then(x => { setSt({ ...x, loading: false }); if (x.types) setSel(x.types); }).catch(e => { setSt({ on: false, loading: false }); setErr(e.message); });
  useEffect(() => { if (supported) load(); }, []);
  const blocked = supported && Push.perm() === 'denied';
  const run = async (what, fn) => { setBusy(what); setErr(''); try { await fn(); } catch (e) { setErr(e.message === 'blocked' ? 'Notifications are blocked for this site. Allow them in your browser or phone settings, then try again.' : (e.message || 'Something went wrong. Try again.')); } setBusy(''); };
  const turnOn = () => run('on', async () => { await Push.enable(sel); await load(); toast('Notifications are on for this device'); });
  const turnOff = () => run('off', async () => { await Push.disable(); setSt({ on: false }); toast('Notifications are off for this device'); });
  const test = () => run('test', async () => { await Push.call({ action: 'test', endpoint: st.endpoint }); toast('Test sent. It should arrive in a few seconds.'); });
  const toggle = id => { const next = sel.includes(id) ? sel.filter(x => x !== id) : sel.concat(id); setSel(next); if (st.on) Push.call({ action: 'prefs', endpoint: st.endpoint, types: next }).catch(e => setErr(e.message)); };
  const footer = !supported ? <button className="btn btn-primary" onClick={close}>OK</button>
    : st.on ? <><button className="btn btn-ghost" onClick={turnOff} disabled={!!busy}>{busy === 'off' ? 'Turning off…' : 'Turn off'}</button><button className="btn btn-ghost" onClick={test} disabled={!!busy}>{busy === 'test' ? 'Sending…' : 'Send a test'}</button><button className="btn btn-primary" onClick={close}>Done</button></>
    : <><button className="btn btn-ghost" onClick={close}>Not now</button><button className="btn btn-primary" onClick={turnOn} disabled={!!busy || st.loading || blocked || !sel.length}>{busy === 'on' ? 'Turning on…' : 'Turn on notifications'}</button></>;
  return (
    <Modal title="Phone notifications" sub="Get alerts on this device, even when the app is closed." onClose={close} footer={footer}>
      {needsHome ? (
        <div className="space-y-3 text-[14px] text-[#344054]">
          <p>On iPhone and iPad, notifications only work from the app on your Home Screen:</p>
          <ol className="list-decimal pl-5 space-y-1.5"><li>Tap the <b>Share</b> button in Safari.</li><li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open .INSIG Workforce from your Home Screen, log in, and come back here.</li></ol>
          <p className="text-[13px] text-muted">This needs iOS 16.4 or newer.</p>
        </div>
      ) : !supported ? (
        <p className="text-[14px] text-[#344054]">This browser can’t show notifications. Try Chrome, Edge, Firefox or Safari on a computer, Chrome on Android, or the Home Screen app on iPhone.</p>
      ) : (
        <div>
          <div className={`flex items-center gap-2.5 rounded-xl px-3.5 py-3 text-[13.5px] font-medium ${st.on ? 'bg-[#ECFDF3] text-[#067647]' : 'bg-[#F2F4F7] text-[#475467]'}`}>
            <PhoneIcon size={17} />{st.loading ? 'Checking this device…' : st.on ? 'On for this device' : blocked ? 'Blocked for this site' : 'Off for this device'}
          </div>
          {blocked && !st.on && <p className="text-[13.5px] text-[#344054] mt-3">Notifications are blocked for this site. Allow them in your browser or phone settings (look for Notifications under this site), then open this again.</p>}
          <div className="sec-label mt-5 mb-1">Send me</div>
          <div className="divide-y divide-[#EAECF0]">{types.map(t => <PushSwitch key={t.id} on={sel.includes(t.id)} onChange={() => toggle(t.id)} label={t.label} sub={t.sub} disabled={!!busy} />)}</div>
          {err && <p className="text-[13.5px] text-[#B42318] font-medium mt-3" role="alert">{err}</p>}
          <p className="text-[12.5px] text-muted mt-4">Each phone or computer is set up on its own. Signing out turns notifications off on that device.</p>
        </div>
      )}
    </Modal>
  );
}
function PushNudge() {
  const { tour, setModal } = useApp();
  const [gone, setGone] = useState(() => !!lsGet('insig-push-nudged'));
  const needsHome = Push.ios && !Push.standalone();
  if (gone || tour || Push.on()) return null;
  if (!needsHome && (!Push.supported() || Push.perm() !== 'default')) return null;
  const done = () => { lsSet('insig-push-nudged', true); setGone(true); };
  return (
    <div className="card mb-5 p-4 flex flex-wrap items-center gap-3 fade-in" role="region" aria-label="Notifications">
      <span className="w-10 h-10 rounded-xl bg-[#EFF4FF] text-[#2563EB] grid place-items-center shrink-0"><BellRing size={19} /></span>
      <div className="flex-1 min-w-[200px]">
        <div className="text-[14.5px] font-semibold text-ink">Get alerts on this {Push.ios || /Android/.test(navigator.userAgent) ? 'phone' : 'device'}</div>
        <div className="text-[13px] text-muted">{needsHome ? 'Add the app to your Home Screen first, then turn on notifications.' : 'Requests, shift changes and call-outs as notifications, even when the app is closed.'}</div>
      </div>
      <div className="flex gap-2 w-full sm:w-auto">
        <button className="btn btn-ghost flex-1 sm:flex-none" onClick={done}>Not now</button>
        <button className="btn btn-primary flex-1 sm:flex-none" onClick={() => { done(); setModal({ type: 'push' }); }}>{needsHome ? 'Show me how' : 'Turn on'}</button>
      </div>
    </div>
  );
}
function ConfirmButton(''')

# the sheet is opened like the app's other sheets
rep('const M = modal && { task: TaskModal,', 'const M = modal && { push: PushModal, task: TaskModal,')
rep('refreshLogins, startTour };', 'refreshLogins, startTour, tour };')

# a "Phone notifications" row at the bottom of the bell menu
rep('''            ))}
          </div>
        </Menu2>
        {!isMgr && <span className="hidden sm:flex''', '''            ))}
          </div>
          <button data-close onClick={() => setModal({ type: 'push' })} className="w-full mt-1 flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg border-t border-line text-left hover:bg-[#F9FAFB]">
            <PhoneIcon size={16} className="text-brand" /><span className="flex-1 text-[13.5px] font-semibold text-ink">Phone notifications</span><span className="text-[12.5px] text-muted">{Push.on() ? 'On' : 'Off'}</span><ChevronRight size={15} className="text-faint" />
          </button>
        </Menu2>
        {!isMgr && <span className="hidden sm:flex''')

# the one-time prompt above each screen
rep('<div className="fade-in"><View /></div>', '<PushNudge /><div className="fade-in"><View /></div>')

# signing out stops this device getting someone else's alerts
rep("    try { await sb.auth.signOut(); } catch (e) {}\n    Persist.setUser(null); setPhase('auth');",
    "    await Push.forget().catch(() => {});\n    try { await sb.auth.signOut(); } catch (e) {}\n    Persist.setUser(null); setPhase('auth');")

# ---------- shift alerts for the person whose shift it is ----------
rep("addShift(d) { update(c => { c.shifts.push({ id: uid('sh'), loc, ...d }); act(c, `${nm(d.staffId)} scheduled ${fmtDate(d.date)} ${d.start} – ${d.end}`); });",
    "addShift(d) { update(c => { c.shifts.push({ id: uid('sh'), loc, ...d }); act(c, `${nm(d.staffId)} scheduled ${fmtDate(d.date)} ${d.start} – ${d.end}`); if (d.staffId && d.staffId !== actorRef.current) notify(c, `You're working ${fmtDate(d.date)}, ${d.start} – ${d.end}`, 'shift', d.staffId); });")
rep("updateShift(id, d) { update(c => { Object.assign(c.shifts.find(x => x.id === id), d); }); toast('Shift updated'); },",
    "updateShift(id, d) { update(c => { const sh = c.shifts.find(x => x.id === id); const was = { ...sh }; Object.assign(sh, d); const me = actorRef.current; "
    "if (was.staffId && was.staffId !== sh.staffId && was.staffId !== me) notify(c, `Your shift on ${fmtDate(was.date)} (${was.start} – ${was.end}) was given to someone else`, 'shift', was.staffId); "
    "if (sh.staffId && sh.staffId !== me && (sh.staffId !== was.staffId || sh.date !== was.date || sh.start !== was.start || sh.end !== was.end)) notify(c, sh.staffId !== was.staffId ? `You're working ${fmtDate(sh.date)}, ${sh.start} – ${sh.end}` : `Your shift changed: ${fmtDate(sh.date)}, ${sh.start} – ${sh.end}`, 'shift', sh.staffId); }); toast('Shift updated'); },")
rep("removeShift(id) { update(c => { c.shifts = c.shifts.filter(x => x.id !== id); }); toast('Shift removed'); },",
    "removeShift(id) { update(c => { const sh = c.shifts.find(x => x.id === id); c.shifts = c.shifts.filter(x => x.id !== id); if (sh && sh.staffId && sh.staffId !== actorRef.current && sh.date >= clockRef.current.today) notify(c, `Your shift on ${fmtDate(sh.date)} (${sh.start} – ${sh.end}) was cancelled`, 'shift', sh.staffId); }); toast('Shift removed'); },")
rep("update(c => { src.forEach(x => { const nd = addDays(x.date, 7); if (!c.shifts.some(y => y.staffId === x.staffId && y.date === nd)) { c.shifts.push({ id: uid('sh'), loc, staffId: x.staffId, date: nd, start: x.start, end: x.end }); added++; } }); act(c, `Copied last week's schedule`); });",
    "update(c => { const got = new Map(); src.forEach(x => { const nd = addDays(x.date, 7); if (!c.shifts.some(y => y.staffId === x.staffId && y.date === nd)) { c.shifts.push({ id: uid('sh'), loc, staffId: x.staffId, date: nd, start: x.start, end: x.end }); added++; if (!got.has(x.staffId) || nd < got.get(x.staffId)) got.set(x.staffId, nd); } }); act(c, `Copied last week's schedule`); got.forEach((first, sid) => { if (sid !== actorRef.current) notify(c, `Your shifts from ${fmtDate(first)} are up`, 'shift', sid); }); });")

open(p, 'w', encoding='utf-8').write(s)
print('push patched', p)
