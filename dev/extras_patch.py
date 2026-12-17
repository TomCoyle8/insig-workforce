# Adds compliance records, certificates, shift swaps, availability, payroll, sales and staffing,
# location reports, shout-outs, announcements, order texts and a paperwork template.
# Run after training_patch.py:  python extras_patch.py site/index.html
import os, sys
p = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
s = open(p, encoding='utf-8').read()

def rep(old, new, count=1):
    global s
    assert old in s, 'missing: ' + old[:90]
    s = s.replace(old, new, count)

def after(anchor, text, start_at=None):
    global s
    i = s.index(start_at) if start_at else 0
    j = s.index(anchor, i) + len(anchor)
    s = s[:j] + text + s[j:]

# icons
i = s.index('const GradCap = ic('); j = s.index('\n', i) + 1
s = s[:j] + "const BarChart = ic('BarChart3', 'BarChart'), Heart = ic('Heart'), ThumbsUp = ic('ThumbsUp'), Download = ic('Download'), Repeat = ic('Repeat', 'RefreshCw'), CalClock = ic('CalendarClock', 'Calendar'), BadgeCheck = ic('BadgeCheck', 'Award'), Phone = ic('Phone');\n" + s[j:]

# confirm buttons can take their own icon
rep("function ConfirmButton({ label, confirmLabel, onConfirm, className = 'btn btn-danger' }) {", "function ConfirmButton({ label, confirmLabel, onConfirm, className = 'btn btn-danger', icon: I = Trash }) {")
rep("onClick={() => armed ? onConfirm() : setArmed(true)}><Trash size={15} />{armed ? confirmLabel : label}</button>", "onClick={() => armed ? onConfirm() : setArmed(true)}><I size={15} />{armed ? confirmLabel : label}</button>")

# data
rep("'courses', 'progress'];", "'courses', 'progress', 'logs', 'certs', 'timesheets', 'avail', 'kudos', 'posts', 'acks'];")

# navigation
rep("{ id: 'ops', label: 'Store Inventory & Ops' }, { id: 'training', label: 'Training' },", "{ id: 'ops', label: 'Store Inventory & Ops' }, { id: 'training', label: 'Training' }, { id: 'reports', label: 'Reports' },")
rep("const TAB_SHORT = { ", "const TAB_SHORT = { reports: ['Reports', BarChart], ")
rep("training: Training }[curView]", "training: Training, reports: XlReports }[curView]")
rep("password: PasswordModal }[modal.type]", "password: PasswordModal, avail: XlAvailModal, cert: XlCertModal, timesheet: XlTimeModal, salesimport: XlSalesImport, kudos: XlKudosModal, post: XlPostModal, payslip: XlPayslipModal }[modal.type]")
rep("const openItem = n => n.kind === 'training' ? setView('training') :",
    "const openItem = n => n.kind === 'training' ? setView('training') : n.kind === 'cert' ? (isMgr ? (sessionStorage.setItem('xl:tab', 'compliance'), setView('reports')) : setView('me')) : n.kind === 'post' ? setView('chat') : n.kind === 'kudos' ? setView(isMgr ? 'team' : 'me') :")

# time clock keeps breaks and writes a time entry on clock-out
rep("if (a === 'in') { s.clock = { ...cur, date: today, status: 'in', in: t, out: null };", "if (a === 'in') { s.clock = { ...cur, date: today, status: 'in', in: t, out: null, breakMin: 0, breakAt: null };")
rep("if (a === 'back') { s.clock = { ...cur, status: 'in' };", "if (a === 'back') { s.clock = { ...cur, status: 'in', breakMin: (cur.breakMin || 0) + (cur.breakAt ? Math.max(0, toMin(t) - toMin(cur.breakAt)) : 0), breakAt: null };")
rep("if (a === 'out') { s.clock = { ...cur, status: 'out', out: t };",
    "if (a === 'out') { const bm = (cur.breakMin || 0) + (cur.status === 'break' && cur.breakAt ? Math.max(0, toMin(t) - toMin(cur.breakAt)) : 0); s.clock = { ...cur, status: 'out', out: t, breakMin: bm, breakAt: null }; if (cur.in && cur.status !== 'out') c.timesheets.push({ id: uid('ts'), loc: s.loc || loc, staffId: sid, date: today, in: cur.in, out: t, breakMin: bm, by: actorRef.current });")

# compliance record: every reading and checklist tick
LOGCAP = " const lgs = c.logs.filter(x => x.loc === loc); if (lgs.length > 5000) { const drop = new Set(lgs.sort((a, b) => a.ts - b.ts).slice(0, lgs.length - 5000).map(x => x.id)); c.logs = c.logs.filter(x => !drop.has(x.id)); }"
rep("const e = c.equipment.find(x => x.id === id); const was = e.status; e.reading = reading; e.status = status; e.last = { date: clockRef.current.today, t: stampT(), by: actorRef.current };",
    "const e = c.equipment.find(x => x.id === id); const was = e.status; e.reading = reading; e.status = status; e.last = { date: clockRef.current.today, t: stampT(), by: actorRef.current }; c.logs.push({ id: uid('lg'), loc, ...meta(), kind: 'equipment', ref: id, name: e.name, value: reading, status, by: actorRef.current });" + LOGCAP)
i = s.index("    toggleCheck(cid, i) {"); j = s.index("\n", i)
s = s[:i] + "    toggleCheck(cid, i) { update(c => { const cl = c.checklists.find(x => x.id === cid); const it = cl.items[i]; const today = clockRef.current.today; const undo = it.doneDate === today; if (undo) { it.doneDate = null; it.at = null; it.by = null; } else { it.doneDate = today; it.at = stampT(); it.by = actorRef.current; } c.logs.push({ id: uid('lg'), loc, ...meta(), kind: 'checklist', ref: cid, name: `${cl.name}: ${it.t}`, status: undo ? 'undone' : 'ok', by: actorRef.current });" + LOGCAP + " }); }," + s[j:]

# swaps go through their own decision
rep("const r0 = BRef.current.requests.find(r => r.id === id); if (!r0) return; const who = nm(r0.staffId);", "const r0 = BRef.current.requests.find(r => r.id === id); if (!r0) return; if (r0.kind === 'swap') { actions.decideSwap(id, ok); return; } const who = nm(r0.staffId);")
rep("c.meta.settings = { perHour: Number(f.perHour) || 2,", "c.meta.settings = { ...(c.meta.settings || {}), perHour: Number(f.perHour) || 2,")

ACTIONS = r'''
    offerSwap(shId) { const sh = BRef.current.shifts.find(x => x.id === shId); if (!sh) return; update(c => { c.requests.push({ id: uid('rq'), loc, kind: 'swap', staffId: actorRef.current, shiftId: shId, date: sh.date, start: sh.start, end: sh.end, status: 'open', ts: Date.now() }); notify(c, `${nm(actorRef.current)} needs someone to cover ${fmtDate(sh.date)}, ${sh.start} – ${sh.end}. Take it in My schedule.`, 'shift', 'all'); }); toast('Asked the team. The shift stays yours until a manager approves a swap.'); },
    coverSwap(rid) { update(c => { const r = c.requests.find(x => x.id === rid); if (!r || r.status !== 'open') return; r.status = 'pending'; r.coverBy = actorRef.current; notify(c, `${nm(actorRef.current)} will cover ${nm(r.staffId)}'s shift ${fmtDate(r.date)}, ${r.start} – ${r.end}. Approve it in Team & Shifts.`, 'request'); notify(c, `${nm(actorRef.current)} offered to cover your shift on ${fmtDate(r.date)}. A manager will confirm.`, 'shift', r.staffId); }); toast('Offered. A manager will confirm.'); },
    decideSwap(rid, ok) { update(c => { const r = c.requests.find(x => x.id === rid); if (!r) return; const sh = c.shifts.find(x => x.id === r.shiftId); r.decidedBy = actorRef.current; r.decidedAt = Date.now();
      if (ok && sh && r.coverBy) { r.status = 'approved'; sh.staffId = r.coverBy; notify(c, `You're now working ${fmtDate(sh.date)}, ${sh.start} – ${sh.end}, covering for ${first(nm(r.staffId))}`, 'shift', r.coverBy); notify(c, `${nm(r.coverBy)} is covering your shift on ${fmtDate(sh.date)}. You're off.`, 'shift', r.staffId); act(c, `${nm(r.coverBy)} covers ${nm(r.staffId)} on ${fmtDate(sh.date)}`); }
      else { r.status = 'declined'; notify(c, `The swap for ${fmtDate(r.date)} wasn't approved. You're still working it.`, 'shift', r.staffId); if (r.coverBy) notify(c, `Thanks for offering. The swap for ${fmtDate(r.date)} wasn't approved.`, 'shift', r.coverBy); } });
      toast(ok ? 'Swap approved' : 'Swap declined'); },
    saveAvail(sid, days, note) { update(c => { const ex = c.avail.find(a => a.id === sid); const st = c.staff.find(x => x.id === sid); const d = { id: sid, staffId: sid, loc: (st && st.loc) || loc, days, note, updatedAt: Date.now() }; if (ex) Object.assign(ex, d); else c.avail.push(d); if (sid === actorRef.current && !isMgrRef.current) notify(c, `${nm(sid)} updated their availability`, 'staff'); }); toast('Availability saved'); },
    saveCert(d) { update(c => { const i = d.id ? c.certs.findIndex(x => x.id === d.id) : -1; const prev = i >= 0 ? c.certs[i] : null; const st = c.staff.find(x => x.id === d.staffId);
      const next = { id: d.id || uid('ce'), loc: (st && st.loc) || loc, staffId: d.staffId, name: d.name, issued: d.issued || '', expires: d.expires || '', ref: d.ref || '', warned: prev && prev.expires === d.expires ? prev.warned || null : null, updatedAt: Date.now() };
      if (i >= 0) c.certs[i] = next; else c.certs.push(next); act(c, `Certificate saved: ${d.name} for ${nm(d.staffId)}`); }); toast('Certificate saved'); },
    deleteCert(id) { update(c => { c.certs = c.certs.filter(x => x.id !== id); }); toast('Certificate deleted'); },
    saveTimesheet(d) { update(c => { const st = c.staff.find(x => x.id === d.staffId); const i = d.id ? c.timesheets.findIndex(x => x.id === d.id) : -1;
      const next = { id: d.id || uid('ts'), loc: (st && st.loc) || loc, staffId: d.staffId, date: d.date, in: d.in, out: d.out, breakMin: d.breakMin || 0, by: actorRef.current, edited: true, editedAt: Date.now() };
      if (i >= 0) c.timesheets[i] = next; else c.timesheets.push(next);
      if (st && st.clock && (st.clock.status === 'in' || st.clock.status === 'break') && st.clock.date === d.date) st.clock = { ...st.clock, status: 'out', out: d.out };
      act(c, `Hours ${i >= 0 ? 'edited' : 'added'} for ${nm(d.staffId)} on ${fmtDate(d.date)}`); }); toast('Hours saved'); },
    deleteTimesheet(id) { update(c => { c.timesheets = c.timesheets.filter(x => x.id !== id); }); toast('Hours deleted'); },
    setPaySettings(p) { update(c => { c.meta.settings = { ...(c.meta.settings || {}), ...p }; }); },
    importSales(rows) { update(c => { rows.forEach(r => { const id = `${loc}_${r.date}`; const ex = c.sales.find(x => x.id === id); if (ex) ex.amount = r.amount; else c.sales.push({ id, loc, date: r.date, amount: r.amount }); }); act(c, `${rows.length} days of sales imported`); }); toast(`${rows.length} day${rows.length === 1 ? '' : 's'} of sales imported`); },
    giveKudos(d) { update(c => { c.kudos.push({ id: uid('ku'), loc, from: actorRef.current, to: d.to, badge: d.badge, text: d.text, ...meta() }); const lab = (XL_BADGES[d.badge] || XL_BADGES.above)[0];
      notify(c, `${nm(actorRef.current)} gave you a shout-out: ${lab}. “${d.text}”`, 'kudos', d.to); sysMsg(c, 'floor', `Shout-out for ${nm(d.to)} from ${first(nm(actorRef.current))} (${lab}): ${d.text}`); }); toast(`Shout-out sent to ${first(nm(d.to))}`); },
    addPost(d) { update(c => { c.posts.push({ id: uid('po'), loc, ...d, by: actorRef.current, ...meta() }); notify(c, `Announcement: ${d.title}${d.mustRead ? '. Please read it and confirm.' : ''}`, 'post', 'all'); act(c, `Announcement posted: ${d.title}`); }); toast('Posted. Everyone here has been told.'); },
    ackPost(pid) { update(c => { const id = `${pid}_${actorRef.current}`; if (!c.acks.some(a => a.id === id)) c.acks.push({ id, loc, postId: pid, staffId: actorRef.current, ts: Date.now() }); }); toast('Thanks for reading'); },
    remindPost(pid) { const p0 = BRef.current.posts.find(x => x.id === pid); if (!p0) return; const left = xlReaders(LRef.current, p0).filter(x => !BRef.current.acks.some(a => a.postId === pid && a.staffId === x.id));
      update(c => { left.forEach(x => notify(c, `Reminder: please read “${p0.title}” in Team Chat`, 'post', x.id)); }); toast(`Reminded ${left.length} ${left.length === 1 ? 'person' : 'people'}`); },
    setBizLogo(url) { update(c => { c.meta.logo = url; }); toast('Logo saved'); },
    deletePost(pid) { update(c => { c.posts = c.posts.filter(x => x.id !== pid); c.acks = c.acks.filter(a => a.postId !== pid); }); toast('Announcement deleted'); },
'''
i = s.index("    copyWeek(from, to) {")
s = s[:i] + ACTIONS.lstrip('\n') + s[i:]

# certificate expiry alerts, once per stage
CERT_FX = r'''
  const certSig = B ? JSON.stringify((B.certs || []).map(x => [x.id, x.expires, x.warned])) : '';
  useEffect(() => {
    if (!B || !isMgr || phase !== 'app') return;
    const today = clock.today; const soon = addDays(today, 30);
    const due = (B.certs || []).filter(x => x.expires && ((x.expires < today && x.warned !== 'expired') || (x.expires >= today && x.expires <= soon && !x.warned)));
    if (!due.length) return;
    update(c => { due.forEach(d => { const x = c.certs.find(y => y.id === d.id); if (!x) return; const st = c.staff.find(y => y.id === x.staffId); const gone = x.expires < today; x.warned = gone ? 'expired' : 'soon';
      const when = gone ? 'has expired' : `expires ${fmtDate(x.expires)}`; const base = { loc: x.loc, ts: Date.now(), date: today, t: hhmm(clock.now), kind: 'cert', read: false };
      c.notifications.push({ id: uid('n'), ...base, text: `${st ? st.name + '’s ' : ''}${x.name} ${when}`, aud: 'mgr' });
      if (st && !st.owner) c.notifications.push({ id: uid('n'), ...base, text: `Your ${x.name} certificate ${when}. Talk to your manager about renewing it.`, aud: st.id }); }); });
  }, [certSig, isMgr, clock.today, phase]);
'''
after("  const curLoc = c => c.locations.find(l => l.id === loc);\n", CERT_FX.lstrip('\n'))

# requests card understands swaps
rep("{r.kind === 'timeoff' ? 'asked for time off' : 'wants to pick up a shift'}", "{r.kind === 'timeoff' ? 'asked for time off' : r.kind === 'swap' ? `wants ${sById(L, r.coverBy)?.name || 'someone'} to cover their shift` : 'wants to pick up a shift'}")
rep('<div className="text-[12.5px] text-muted tnum">{r.kind === \'timeoff\' ?', '<div className="text-[12.5px] text-muted tnum">{r.kind === \'swap\' ? `${fmtDate(r.date)} · ${r.start} – ${r.end}${L.shifts.some(x => x.staffId === r.coverBy && x.date === r.date) ? ` · ${first(sById(L, r.coverBy)?.name)} is already working that day` : \'\'}` : r.kind === \'timeoff\' ?')

# My schedule: swaps, availability, request labels
rep("<button className=\"btn btn-ghost\" onClick={() => setModal({ type: 'timeoff' })}><Coffee size={15} />Request time off</button>",
    "<button className=\"btn btn-ghost\" onClick={() => setModal({ type: 'avail' })}><CalClock size={15} />Availability</button><button className=\"btn btn-ghost\" onClick={() => setModal({ type: 'timeoff' })}><Coffee size={15} />Request time off</button>")
i = s.index('function MySchedule()')
j = s.index('      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">', i)
s = s[:j] + '      <XlSwaps />\n' + s[j:]
rep("{r.kind === 'timeoff' ? 'Time off' : 'Pick up shift'}", "{r.kind === 'timeoff' ? 'Time off' : r.kind === 'swap' ? 'Cover for my shift' : 'Pick up shift'}")
rep("<div className=\"text-[12px] text-muted tnum\">{r.kind === 'timeoff' ?", "<div className=\"text-[12px] text-muted tnum\">{r.kind === 'swap' ? `${fmtDate(r.date)} · ${r.start} – ${r.end}` : r.kind === 'timeoff' ?")
rep("{r.status === 'pending' ? 'Waiting' :", "{r.status === 'open' ? 'Looking for cover' : r.status === 'pending' ? 'Waiting' :")
rep('{r.status === \'pending\' && <button className="icon-btn w-8 h-8" onClick={() => actions.cancelRequest(r.id)}', '{(r.status === \'pending\' || r.status === \'open\') && <button className="icon-btn w-8 h-8" onClick={() => actions.cancelRequest(r.id)}')

# My Day: announcements to read, checks due, shout-outs
rep("      <TrDueCard />\n", "      <XlMustRead />\n      <TrDueCard />\n      <XlChecksDue />\n")
i = s.index('function MySchedule()')
j = s.rindex('    </div>\n  );\n}\n', 0, i)
s = s[:j] + '      <div className="mt-5"><XlKudosCard /></div>\n' + s[j:]

# Team & Shifts: shout-outs. Team Chat: announcements. Command Center: alerts
i = s.index('function TeamShifts()')
j = s.index('      <RequestsCard />\n', i) + len('      <RequestsCard />\n')
s = s[:j] + '      <div className="mb-5"><XlKudosCard compact /></div>\n' + s[j:]
rep('<PageHead title="Team Chat" sub="Channel messages and shift handoff notes for this location" />', '<PageHead title="Team Chat" sub="Channel messages and shift handoff notes for this location" />\n      <XlPosts />')
rep("      <CalloutBanner />\n      <GettingStarted />\n", "      <CalloutBanner />\n      <XlCmdAlerts />\n      <GettingStarted />\n")

# order drawer: text the customer
i = s.index('function OrderDrawer(')
j = s.index('</dl>', i) + len('</dl>')
s = s[:j] + '\n        <XlTextCustomer o={o} />' + s[j:]

# shift modal: availability warning
i = s.index('function ShiftModal(')
j = s.index("{overlap ? 'This overlaps another shift", i)
k = s.index('\n        </div>\n', j) + len('\n        </div>')
s = s[:k] + '\n        <XlAvailWarn staffId={f.staffId} date={f.date} start={f.start} end={f.end} />' + s[k:]

# training: paperwork template
PAPER = r'''  { key: 'paperwork', title: 'New starter paperwork', desc: 'Contract, handbook and policies, each signed with a typed name.', make: () => ({
    title: 'New starter paperwork', desc: 'Read and sign your contract, the staff handbook and our policies before your first shift.',
    pages: [
      trPage('Your contract', [trBlock('text', { text: 'Replace this with your contract terms, or add a link to the PDF below.\n\n- **Role:** \n- **Hours:** \n- **Pay:** \n- **Start date:** ' }), trBlock('link', { label: 'Open your contract', url: '' }), trBlock('ack', { text: 'I have read my contract and I accept its terms.', sign: true })]),
      trPage('Staff handbook', [trBlock('text', { text: 'Replace this with your handbook, or link to it. Cover uniform, breaks, sick days, phones on the floor and how to raise a concern.' }), trBlock('ack', { text: 'I have read the staff handbook.', sign: true })]),
      trPage('Our policies', [trBlock('text', { text: '- Dignity at work and anti-bullying\n- Health and safety\n- Data protection and customer privacy\n- Social media' }), trBlock('callout', { tone: 'tip', text: 'Ask your manager if anything here isn’t clear.' }), trBlock('ack', { text: 'I have read and will follow these policies.', sign: true })]),
      trPage('Before your first shift', [trBlock('steps', { items: ['Choose your own password in the app.', 'Add your availability in My schedule.', 'Check your first shift time in My schedule.', 'Bring your uniform, or ask where to collect it.'] })]),
    ] }) },
'''
rep("  { key: 'till', title: 'Till and cash handling',", PAPER + "  { key: 'till', title: 'Till and cash handling',")

# the components themselves
src = open(os.path.join(HERE, 'extras.jsx'), encoding='utf-8').read()
rep('function App() {', src + '\nfunction App() {')

open(p, 'w', encoding='utf-8').write(s)
print('extras ok', len(s))

# phone header: logo stays left, with room from the edge and the menu button
s = open(p, encoding='utf-8').read()
old = '<div className="flex items-center gap-1 sm:gap-2 lg:w-[250px] shrink-0 pl-2 sm:pl-4 lg:pl-6 pr-1 sm:pr-2">'
assert old in s, 'header left'
s = s.replace(old, '<div className="flex items-center gap-2.5 lg:w-[250px] shrink-0 pl-4 lg:pl-6 pr-1 sm:pr-2">', 1)
open(p, 'w', encoding='utf-8').write(s)
print('header logo ok')
