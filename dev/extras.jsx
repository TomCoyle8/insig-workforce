/* ---------- extras: compliance records, certificates, shift swaps, availability, payroll, sales and staffing, reports, shout-outs, announcements ---------- */
const XL_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const XL_DAYS_FULL = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
const xlDow = d => (parseD(d).getDay() + 6) % 7;
const xlHrs = t => { if (!t.in || !t.out) return 0; let m = toMin(t.out) - toMin(t.in); if (m < 0) m += 1440; return Math.max(0, m - (Number(t.breakMin) || 0)) / 60; };
const xlCell = v => { if (typeof v === 'number') return String(Math.round(v * 100) / 100); let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function xlCsv(name, rows) {
  const blob = new Blob(['﻿' + rows.map(r => r.map(xlCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const xlDates = (a, b) => { const out = []; for (let d = a; d <= b && out.length < 400; d = addDays(d, 1)) out.push(d); return out; };
const xlStaff = (B, id) => (B.staff || []).find(s => s.id === id);
const xlSales = (B, loc, d) => (((B.sales || []).find(x => x.loc === loc && x.date === d) || {}).amount || 0) + (B.orders || []).filter(o => o.loc === loc && o.date === d).reduce((a, o) => a + orderTotal(o), 0);
const xlLabour = (B, loc, d) => (B.shifts || []).filter(x => x.loc === loc && x.date === d).reduce((a, x) => { const s = xlStaff(B, x.staffId); return a + (s ? (Number(s.rate) || 0) * shiftHours(x.start, x.end) : 0); }, 0);
const xlSchedHrs = (B, loc, d, sid) => (B.shifts || []).filter(x => x.loc === loc && x.date === d && (!sid || x.staffId === sid)).reduce((a, x) => a + shiftHours(x.start, x.end), 0);
const xlCertState = (c, today) => !c.expires ? ['No expiry', 'gray'] : c.expires < today ? ['Expired', 'red'] : c.expires <= addDays(today, 30) ? ['Expires soon', 'amber'] : ['Valid', 'green'];
const XL_CERTS = ['Food safety (HACCP) Level 1', 'Food safety (HACCP) Level 2', 'Manual handling', 'First aid', 'Fire warden', 'Safe Pass', 'Forklift licence', 'Responsible serving of alcohol'];
const XL_BADGES = { above: ['Above and beyond', Sparkle], customer: ['Customer hero', Heart], team: ['Team player', Users], save: ['Saved the day', ThumbsUp] };
const xlNum = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
function xlAvailIssue(B, L, sid, date, start, end) {
  if (!sid || !date) return null;
  if (offOn(L, sid, date)) return 'has approved time off that day';
  const a = (B.avail || []).find(x => x.id === sid); const d = a && a.days && a.days[xlDow(date)]; const day = XL_DAYS_FULL[xlDow(date)];
  if (!d) return null;
  if (d.off) return `said they can’t work on ${day}`;
  if (d.from && start && toMin(start) < toMin(d.from)) return `is only free from ${d.from} on ${day}`;
  if (d.to && end && toMin(end) > toMin(d.to)) return `is only free until ${d.to} on ${day}`;
  return null;
}
function XlTabs({ tabs, value, onChange, label }) {
  return (
    <div className="flex gap-1 p-1 rounded-xl bg-[#F2F4F7] overflow-x-auto mb-5 w-full sm:w-fit" role="tablist" aria-label={label}>
      {tabs.map(([id, lab]) => <button key={id} type="button" role="tab" aria-selected={value === id} onClick={() => onChange(id)} className={`h-9 px-3.5 rounded-lg text-[13.5px] font-semibold whitespace-nowrap transition ${value === id ? 'bg-white text-ink shadow-card' : 'text-muted hover:text-ink'}`}>{lab}</button>)}
    </div>
  );
}
function XlCardHead({ title, sub, children }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
      <div><h2 className="text-[16px] font-semibold text-ink">{title}</h2>{sub && <p className="text-[13px] text-muted mt-0.5">{sub}</p>}</div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

/* ---------- availability ---------- */
function XlAvailModal({ m, close }) {
  const { B, L, actor, actions } = useApp();
  const sid = m.staffId || actor; const s = sById(L, sid); const self = sid === actor;
  const cur = (B.avail || []).find(a => a.id === sid);
  const [days, setDays] = useState(() => XL_DAYS.map((_, i) => ({ off: false, from: '', to: '', ...((cur && cur.days && cur.days[i]) || {}) })));
  const [note, setNote] = useState(cur ? cur.note || '' : '');
  const set = (i, p) => setDays(d => d.map((x, j) => j === i ? { ...x, ...p } : x));
  const bad = days.some(d => !d.off && d.from && d.to && toMin(d.to) <= toMin(d.from));
  return (
    <Modal title="Availability" sub={s ? `${s.name} · when ${self ? 'you' : 'they'} can work each week` : ''} onClose={close}
      footer={<><button className="btn btn-ghost" onClick={close}>Cancel</button><button className="btn btn-primary" disabled={bad} onClick={() => { actions.saveAvail(sid, days, note.trim()); close(); }}>Save</button></>}>
      <p className="text-[13px] text-muted mb-3">Managers get a warning if they schedule {self ? 'you' : 'them'} outside these times. Leave the times empty if any time that day is fine.</p>
      <ul className="divide-y divide-line border border-line rounded-xl">
        {days.map((d, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
            <span className="w-9 text-[13.5px] font-semibold text-ink">{XL_DAYS[i]}</span>
            <div className="flex rounded-lg bg-[#F2F4F7] p-0.5" role="radiogroup" aria-label={`${XL_DAYS[i]}`}>
              {[[false, 'Can work'], [true, 'Can’t work']].map(([v, lab]) => <button key={lab} type="button" role="radio" aria-checked={d.off === v} onClick={() => set(i, { off: v })} className={`h-7 px-2.5 rounded-md text-[12.5px] font-semibold whitespace-nowrap ${d.off === v ? 'bg-white text-ink shadow-card' : 'text-muted'}`}>{lab}</button>)}
            </div>
            {!d.off && <div className="flex items-center gap-1.5 ml-auto">
              <input type="time" step="900" aria-label={`${XL_DAYS[i]} from`} className="inp !h-8 !w-[100px] tnum !text-[13px]" value={d.from} onChange={e => set(i, { from: e.target.value })} />
              <span className="text-muted text-[12px]">to</span>
              <input type="time" step="900" aria-label={`${XL_DAYS[i]} until`} className="inp !h-8 !w-[100px] tnum !text-[13px]" value={d.to} onChange={e => set(i, { to: e.target.value })} />
            </div>}
          </li>
        ))}
      </ul>
      {bad && <p className="text-[13px] text-[#B42318] mt-2">One of the days ends before it starts.</p>}
      <div className="mt-4"><label className="lbl" htmlFor="av-note">Anything else <span className="text-faint font-normal">· optional</span></label><input id="av-note" className="inp" maxLength={160} placeholder="e.g. College on Tuesday mornings until May" value={note} onChange={e => setNote(e.target.value)} /></div>
    </Modal>
  );
}
function XlAvailWarn({ staffId, date, start, end }) {
  const { B, L } = useApp();
  const p = xlAvailIssue(B, L, staffId, date, start, end); const s = sById(L, staffId); const a = (B.avail || []).find(x => x.id === staffId);
  if (!p && !(a && a.note)) return null;
  return (
    <div className={`rounded-lg p-3 text-[13px] ${p ? 'bg-[#FFFAEB] text-[#B54708]' : 'bg-[#F9FAFB] text-body'}`}>
      {p && <span className="block font-semibold">{first(s && s.name)} {p}.</span>}
      {a && a.note && <span className="block">{first(s && s.name)}’s note: {a.note}</span>}
    </div>
  );
}

/* ---------- shift swaps (on My schedule) ---------- */
function XlSwaps() {
  const { L, actor, actions, setModal } = useApp();
  const me = L.staff.find(s => s.id === actor); if (!me) return null;
  const reqs = L.requests.filter(r => r.kind === 'swap');
  const mineUp = L.shifts.filter(x => x.staffId === me.id && (x.date > L.today || (x.date === L.today && toMin(x.start) > L.now))).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(0, 6);
  const openFor = sh => reqs.find(r => r.shiftId === sh.id && (r.status === 'open' || r.status === 'pending'));
  const others = reqs.filter(r => r.status === 'open' && r.staffId !== me.id && r.date >= L.today && L.shifts.some(x => x.id === r.shiftId) && !L.shifts.some(x => x.staffId === me.id && x.date === r.date) && !offOn(L, me.id, r.date));
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 mb-5">
      <div className="card p-5">
        <XlCardHead title="Can’t make a shift?" sub="Ask the team to cover it. You keep the shift until a manager approves the swap.">
          <button className="btn btn-ghost btn-sm" onClick={() => setModal({ type: 'avail' })}><CalClock size={14} />My availability</button>
        </XlCardHead>
        <ul className="space-y-2">{mineUp.map(sh => { const r = openFor(sh); const cov = r && r.coverBy && sById(L, r.coverBy); return (
          <li key={sh.id} className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-line">
            <div className="flex-1 min-w-[150px]"><div className="text-[13.5px] font-semibold text-ink tnum">{sh.date === L.today ? 'Today' : fmtDate(sh.date)} · {sh.start} – {sh.end}</div>
              {r && <div className="text-[12.5px] text-muted">{cov ? `${first(cov.name)} offered to cover. Waiting for a manager.` : 'Waiting for someone to offer'}</div>}</div>
            {r ? <><Pill tone={cov ? 'blue' : 'amber'}>{cov ? 'Covered' : 'Asked'}</Pill><button className="icon-btn w-8 h-8" onClick={() => actions.cancelRequest(r.id)} aria-label="Cancel the cover request"><X size={15} /></button></>
              : <button className="btn btn-ghost btn-sm" onClick={() => actions.offerSwap(sh.id)}><Repeat size={14} />Ask for cover</button>}
          </li>
        ); })}</ul>
        {!mineUp.length && <Empty icon={Clock} title="No upcoming shifts" />}
      </div>
      <div className="card p-5">
        <XlCardHead title="Teammates who need cover" sub="Only shifts on days you’re free are shown." />
        <ul className="space-y-2">{others.map(r => { const s = sById(L, r.staffId); return (
          <li key={r.id} className="flex items-center gap-3 p-3 rounded-xl border border-line">
            <Avatar s={s} size={32} />
            <div className="flex-1"><div className="text-[13.5px] font-semibold text-ink">{s ? s.name : 'A teammate'}</div><div className="text-[12.5px] text-muted tnum">{fmtDate(r.date)} · {r.start} – {r.end}</div></div>
            <button className="btn btn-primary btn-sm" onClick={() => actions.coverSwap(r.id)}>I’ll cover it</button>
          </li>
        ); })}</ul>
        {!others.length && <Empty icon={Repeat} title="Nobody needs cover right now" />}
      </div>
    </div>
  );
}

/* ---------- certificates ---------- */
function XlCertModal({ m, close }) {
  const { B, L, actions } = useApp();
  const ex = m.edit ? (B.certs || []).find(c => c.id === m.edit) : null;
  const [f, setF] = useState(ex ? { staffId: ex.staffId, name: ex.name, issued: ex.issued || '', expires: ex.expires || '', ref: ex.ref || '' } : { staffId: m.staffId || (L.staff[0] && L.staff[0].id) || '', name: '', issued: L.today, expires: addDays(L.today, 730), ref: '' });
  const ok = f.staffId && f.name.trim() && (!f.expires || !f.issued || f.expires >= f.issued);
  return (
    <Modal title={ex ? 'Edit certificate' : 'Add a certificate'} sub="You and they get an alert 30 days before it runs out" onClose={close}
      footer={<>{ex && <button className="btn btn-danger mr-auto" onClick={() => { actions.deleteCert(ex.id); close(); }}><Trash size={15} />Delete</button>}<button className="btn btn-ghost" onClick={close}>Cancel</button><button className="btn btn-primary" disabled={!ok} onClick={() => { actions.saveCert({ ...(ex || {}), ...f, name: f.name.trim(), ref: f.ref.trim() }); close(); }}>Save</button></>}>
      <div className="space-y-4">
        <div><label className="lbl" htmlFor="ce-who">Team member</label><select id="ce-who" className="inp" value={f.staffId} onChange={e => setF({ ...f, staffId: e.target.value })}>{L.staff.map(s => <option key={s.id} value={s.id}>{s.name} · {s.role}</option>)}</select></div>
        <div><label className="lbl" htmlFor="ce-name">Certificate</label><input id="ce-name" className="inp" list="ce-list" maxLength={80} placeholder="e.g. Manual handling" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /><datalist id="ce-list">{XL_CERTS.map(x => <option key={x} value={x} />)}</datalist></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="lbl" htmlFor="ce-iss">Issued</label><input id="ce-iss" type="date" className="inp tnum" value={f.issued} onChange={e => setF({ ...f, issued: e.target.value })} /></div>
          <div><label className="lbl" htmlFor="ce-exp">Expires <span className="text-faint font-normal">· optional</span></label><input id="ce-exp" type="date" className="inp tnum" value={f.expires} onChange={e => setF({ ...f, expires: e.target.value })} /></div>
        </div>
        <div><label className="lbl" htmlFor="ce-ref">Certificate number <span className="text-faint font-normal">· optional</span></label><input id="ce-ref" className="inp" maxLength={60} value={f.ref} onChange={e => setF({ ...f, ref: e.target.value })} /></div>
      </div>
    </Modal>
  );
}

/* ---------- time entries ---------- */
function XlTimeModal({ m, close }) {
  const { B, L, actions } = useApp();
  const ex = m.edit ? (B.timesheets || []).find(t => t.id === m.edit) : null;
  const [f, setF] = useState(ex ? { staffId: ex.staffId, date: ex.date, in: ex.in, out: ex.out || '', breakMin: ex.breakMin || 0 } : { staffId: m.staffId || (L.staff[0] && L.staff[0].id) || '', date: m.date || L.today, in: m.in || L.open, out: '', breakMin: 30 });
  const ok = f.staffId && f.date && f.in && f.out && f.date <= L.today;
  const hrs = ok ? xlHrs(f) : 0;
  return (
    <Modal title={ex ? 'Edit hours' : 'Add hours'} sub="For a missed clock-in or clock-out" onClose={close}
      footer={<>{ex && <button className="btn btn-danger mr-auto" onClick={() => { actions.deleteTimesheet(ex.id); close(); }}><Trash size={15} />Delete</button>}<button className="btn btn-ghost" onClick={close}>Cancel</button><button className="btn btn-primary" disabled={!ok} onClick={() => { actions.saveTimesheet({ ...(ex || {}), ...f, breakMin: Math.max(0, xlNum(f.breakMin)) }); close(); }}>Save</button></>}>
      <div className="space-y-4">
        <div><label className="lbl" htmlFor="tm-who">Team member</label><select id="tm-who" className="inp" value={f.staffId} onChange={e => setF({ ...f, staffId: e.target.value })}>{L.staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="col-span-2 sm:col-span-1"><label className="lbl" htmlFor="tm-d">Date</label><input id="tm-d" type="date" max={L.today} className="inp tnum" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></div>
          <div><label className="lbl" htmlFor="tm-in">In</label><input id="tm-in" type="time" className="inp tnum" value={f.in} onChange={e => setF({ ...f, in: e.target.value })} /></div>
          <div><label className="lbl" htmlFor="tm-out">Out</label><input id="tm-out" type="time" className="inp tnum" value={f.out} onChange={e => setF({ ...f, out: e.target.value })} /></div>
          <div className="col-span-2 sm:col-span-1"><label className="lbl" htmlFor="tm-br">Break (min)</label><input id="tm-br" type="number" min="0" step="5" className="inp tnum" value={f.breakMin} onChange={e => setF({ ...f, breakMin: e.target.value })} /></div>
        </div>
        <div className="rounded-lg bg-[#F9FAFB] p-3 text-[13px] text-body tnum">{ok ? `${hrs.toFixed(2)} paid hours` : 'Fill in the times to see the hours.'}</div>
      </div>
    </Modal>
  );
}

/* ---------- daily sales import ---------- */
function XlSalesImport({ close }) {
  const { actions } = useApp();
  const [text, setText] = useState('');
  const rows = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const [a, b] = l.split(/[,;\t]/).map(x => (x || '').trim().replace(/^"|"$/g, ''));
    let d = null; let m;
    if ((m = a.match(/^(\d{4})-(\d{2})-(\d{2})$/))) d = a;
    else if ((m = a.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) d = `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
    const n = Number(String(b || '').replace(/[€,\s]/g, ''));
    return d && Number.isFinite(n) && n >= 0 ? { date: d, amount: n } : null;
  });
  const good = rows.filter(Boolean);
  const load = e => { const fl = e.target.files && e.target.files[0]; if (!fl) return; const r = new FileReader(); r.onload = () => setText(String(r.result || '')); r.readAsText(fl); };
  return (
    <Modal title="Import daily sales" sub="From your till’s end-of-day report" onClose={close}
      footer={<><button className="btn btn-ghost" onClick={close}>Cancel</button><button className="btn btn-primary" disabled={!good.length} onClick={() => { actions.importSales(good); close(); }}>Import {good.length || ''} day{good.length === 1 ? '' : 's'}</button></>}>
      <div className="space-y-3">
        <p className="text-[13px] text-muted">One day per line: the date, then the takings. For example <span className="font-mono text-ink">2026-12-01, 1840.50</span> or <span className="font-mono text-ink">01/12/2026, 1840.50</span>. A day you import replaces the register sales logged for it.</p>
        <label className="btn btn-ghost btn-sm w-fit cursor-pointer"><Upload size={14} />Choose a CSV file<input type="file" accept=".csv,text/csv,text/plain" className="sr-only" onChange={load} /></label>
        <textarea className="inp !h-40 py-2 font-mono text-[13px]" aria-label="Sales lines" value={text} onChange={e => setText(e.target.value)} placeholder={'2026-12-01, 1840.50\n2026-12-02, 1622.00'} />
        {text.trim() && <p className={`text-[13px] ${rows.length - good.length ? 'text-[#B54708]' : 'text-muted'}`}>{good.length} day{good.length === 1 ? '' : 's'} ready{rows.length - good.length ? `, ${rows.length - good.length} line${rows.length - good.length === 1 ? '' : 's'} couldn’t be read (a header row is fine to skip)` : ''}.</p>}
      </div>
    </Modal>
  );
}

/* ---------- shout-outs ---------- */
function XlKudosModal({ m, close }) {
  const { L, actor, actions } = useApp();
  const people = L.staff.filter(s => s.id !== actor);
  const [f, setF] = useState({ to: m.to || (people[0] && people[0].id) || '', badge: 'above', text: '' });
  const ok = f.to && f.text.trim().length >= 3;
  return (
    <Modal title="Give a shout-out" sub="It goes to them and to the #floor channel" onClose={close}
      footer={<><button className="btn btn-ghost" onClick={close}>Cancel</button><button className="btn btn-primary" disabled={!ok} onClick={() => { actions.giveKudos({ ...f, text: f.text.trim() }); close(); }}><Send size={15} />Send</button></>}>
      {!people.length ? <Empty icon={Users} title="Nobody else on the team yet" /> : <div className="space-y-4">
        <div><label className="lbl" htmlFor="ku-to">Who</label><select id="ku-to" className="inp" value={f.to} onChange={e => setF({ ...f, to: e.target.value })}>{people.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div><span className="lbl">For</span><div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Shout-out type">
          {Object.entries(XL_BADGES).map(([k, [lab, I]]) => <button key={k} type="button" role="radio" aria-checked={f.badge === k} onClick={() => setF({ ...f, badge: k })} className={`flex items-center gap-2 h-11 px-3 rounded-xl border text-[13.5px] font-semibold text-left ${f.badge === k ? 'border-brand bg-brand-soft text-brand' : 'border-line text-body hover:border-[#84ADFF]'}`}><I size={16} />{lab}</button>)}
        </div></div>
        <div><label className="lbl" htmlFor="ku-t">What they did</label><textarea id="ku-t" className="inp !h-24 py-2" maxLength={200} placeholder="e.g. Stayed late to help unload the delivery" value={f.text} onChange={e => setF({ ...f, text: e.target.value })} /></div>
      </div>}
    </Modal>
  );
}
function XlKudosCard({ compact }) {
  const { B, L, setModal } = useApp();
  const mine = (B.kudos || []).filter(k => k.loc === L.id).sort((a, b) => b.ts - a.ts);
  const month = L.today.slice(0, 7);
  const board = useMemo(() => {
    const score = {};
    mine.filter(k => (k.date || '').slice(0, 7) === month).forEach(k => { (score[k.to] = score[k.to] || { k: 0, on: 0 }).k++; });
    (B.timesheets || []).filter(t => t.loc === L.id && (t.date || '').slice(0, 7) === month).forEach(t => { const sh = L.shifts.find(x => x.staffId === t.staffId && x.date === t.date); if (sh && toMin(t.in) <= toMin(sh.start) + 5) (score[t.staffId] = score[t.staffId] || { k: 0, on: 0 }).on++; });
    return Object.entries(score).map(([id, v]) => ({ s: sById(L, id), ...v })).filter(r => r.s).sort((a, b) => b.k - a.k || b.on - a.on).slice(0, 3);
  }, [B.kudos, B.timesheets, L.id, month]);
  return (
    <div className="card p-5">
      <XlCardHead title="Shout-outs" sub={compact ? null : 'Thank a teammate for something they did'}><button className="btn btn-ghost btn-sm" onClick={() => setModal({ type: 'kudos' })}><Heart size={14} />Give a shout-out</button></XlCardHead>
      <div className={`grid grid-cols-1 ${board.length ? 'md:grid-cols-[minmax(0,1fr)_240px]' : ''} gap-4`}>
        <ul className="space-y-2.5">{mine.slice(0, compact ? 3 : 4).map(k => { const to = sById(L, k.to); const from = sById(L, k.from); const [lab, I] = XL_BADGES[k.badge] || XL_BADGES.above; return (
          <li key={k.id} className="flex items-start gap-3">
            <span className="w-8 h-8 rounded-lg bg-brand-soft text-brand grid place-items-center shrink-0"><I size={15} /></span>
            <div className="min-w-0"><div className="text-[13.5px] text-ink"><b>{to ? to.name : 'A teammate'}</b> · {lab}</div><div className="text-[13px] text-body">{k.text}</div><div className="text-[12px] text-muted">from {from ? first(from.name) : 'a teammate'} · {k.date === L.today ? 'today' : fmtDate(k.date)}</div></div>
          </li>
        ); })}</ul>
        {!mine.length && <p className="text-[13.5px] text-muted">No shout-outs yet. Be the first.</p>}
        {board.length > 0 && <div className="rounded-xl bg-[#F9FAFB] p-4">
          <div className="sec-label mb-2">This month</div>
          <ol className="space-y-2">{board.map((r, i) => <li key={r.s.id} className="flex items-center gap-2.5"><span className="w-5 text-[13px] font-bold text-muted tnum">{i + 1}</span><Avatar s={r.s} size={28} /><span className="flex-1 min-w-0"><span className="block text-[13.5px] font-semibold text-ink truncate">{r.s.name}</span><span className="block text-[12px] text-muted tnum">{r.k} shout-out{r.k === 1 ? '' : 's'} · {r.on} on time</span></span></li>)}</ol>
        </div>}
      </div>
    </div>
  );
}

/* ---------- announcements with read receipts ---------- */
function XlPostModal({ close }) {
  const { actions } = useApp();
  const [f, setF] = useState({ title: '', body: '', mustRead: true });
  const ok = f.title.trim() && f.body.trim();
  return (
    <Modal title="New announcement" sub="Everyone at this location gets an alert" onClose={close}
      footer={<><button className="btn btn-ghost" onClick={close}>Cancel</button><button className="btn btn-primary" disabled={!ok} onClick={() => { actions.addPost({ title: f.title.trim(), body: f.body.trim(), mustRead: f.mustRead }); close(); }}><Megaphone size={15} />Post</button></>}>
      <div className="space-y-4">
        <div><label className="lbl" htmlFor="po-t">Title</label><input id="po-t" className="inp" maxLength={90} placeholder="e.g. New opening hours from Monday" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></div>
        <div><label className="lbl" htmlFor="po-b">Message</label><textarea id="po-b" className="inp !h-32 py-2" maxLength={2000} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} /><p className="text-[12px] text-faint mt-1">**bold** and lines starting with “- ” work.</p></div>
        <label className="flex items-start gap-2.5 cursor-pointer"><input type="checkbox" className="mt-0.5 w-4 h-4 accent-[#2563EB]" checked={f.mustRead} onChange={e => setF({ ...f, mustRead: e.target.checked })} /><span className="text-[13.5px] text-body"><b className="text-ink">Everyone must confirm they’ve read it.</b> It stays on their My Day until they do, and you can see who hasn’t.</span></label>
      </div>
    </Modal>
  );
}
const xlReaders = (L, p) => L.staff.filter(s => s.id !== p.by && !s.owner);
function XlPostItem({ p }) {
  const { B, L, actor, isMgr, actions } = useApp();
  const [open, setOpen] = useState(false);
  const acks = (B.acks || []).filter(a => a.postId === p.id); const readers = xlReaders(L, p);
  const done = readers.filter(s => acks.some(a => a.staffId === s.id)); const left = readers.filter(s => !done.includes(s));
  const mine = acks.some(a => a.staffId === actor); const by = sById(L, p.by);
  return (
    <li className={`p-4 rounded-xl border ${p.mustRead && !isMgr && !mine ? 'border-[#B2CCFF] bg-[#F5F8FF]' : 'border-line'}`}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="flex-1 min-w-[160px]"><div className="text-[14.5px] font-semibold text-ink">{p.title}</div><div className="text-[12px] text-muted">{by ? first(by.name) : 'A manager'} · {p.date === L.today ? 'today' : fmtDate(p.date)}{p.mustRead ? ' · must read' : ''}</div></div>
        {isMgr && <ConfirmButton label="Delete" confirmLabel="Delete it?" className="btn btn-ghost btn-sm" onConfirm={() => actions.deletePost(p.id)} />}
      </div>
      <TrText text={p.body} className="mt-2 text-[13.5px]" />
      <div className="flex flex-wrap items-center gap-2 mt-3">
        {isMgr ? <>
          <button className="text-[13px] font-semibold text-brand hover:underline tnum" aria-expanded={open} onClick={() => setOpen(o => !o)}>Read by {done.length} of {readers.length}</button>
          {left.length > 0 && <button className="btn btn-ghost btn-sm ml-auto" onClick={() => actions.remindPost(p.id)}><Bell size={14} />Remind {left.length}</button>}
        </> : mine ? <span className="text-[13px] font-semibold text-[#027A48] flex items-center gap-1"><Check size={14} />You’ve read this</span>
          : <button className="btn btn-primary btn-sm" onClick={() => actions.ackPost(p.id)}><Check size={14} />{p.mustRead ? 'I’ve read this' : 'Got it'}</button>}
      </div>
      {isMgr && open && <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
        <div><div className="sec-label mb-1">Not read yet</div>{left.length ? left.map(s => <div key={s.id} className="text-body">{s.name}</div>) : <div className="text-muted">Everyone has read it</div>}</div>
        <div><div className="sec-label mb-1">Read</div>{done.length ? done.map(s => { const a = acks.find(x => x.staffId === s.id); return <div key={s.id} className="text-body">{s.name} <span className="text-muted tnum">· {new Date(a.ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span></div>; }) : <div className="text-muted">Nobody yet</div>}</div>
      </div>}
    </li>
  );
}
function XlPosts() {
  const { B, L, isMgr, setModal } = useApp();
  const [all, setAll] = useState(false);
  const posts = (B.posts || []).filter(p => p.loc === L.id).sort((a, b) => b.ts - a.ts);
  if (!posts.length && !isMgr) return null;
  return (
    <div className="card p-5 mb-5">
      <XlCardHead title="Announcements" sub={isMgr ? 'Post news to the whole team and see who has read it' : null}>{isMgr && <button className="btn btn-primary btn-sm" onClick={() => setModal({ type: 'post' })}><Plus size={15} />New announcement</button>}</XlCardHead>
      <ul className="space-y-2.5">{posts.slice(0, all ? 20 : 2).map(p => <XlPostItem key={p.id} p={p} />)}</ul>
      {!posts.length && <p className="text-[13.5px] text-muted">Nothing posted yet.</p>}
      {posts.length > 2 && <button className="text-[13px] font-semibold text-brand hover:underline mt-3" onClick={() => setAll(a => !a)}>{all ? 'Show fewer' : `Show all ${posts.length}`}</button>}
    </div>
  );
}
function XlMustRead() {
  const { B, L, actor, setView } = useApp();
  const left = (B.posts || []).filter(p => p.loc === L.id && p.mustRead && p.by !== actor && !(B.acks || []).some(a => a.postId === p.id && a.staffId === actor));
  if (!left.length) return null;
  return (
    <div className="card p-5 mb-5 border-[#B2CCFF]">
      <XlCardHead title={left.length === 1 ? 'Please read this announcement' : `Please read ${left.length} announcements`} />
      <ul className="space-y-2.5">{left.slice(0, 3).map(p => <XlPostItem key={p.id} p={p} />)}</ul>
      {left.length > 3 && <button className="text-[13px] font-semibold text-brand hover:underline mt-3" onClick={() => setView('chat')}>See them all in Team Chat</button>}
    </div>
  );
}

/* ---------- My Day: equipment checks due ---------- */
function XlChecksDue() {
  const { L, setModal } = useApp();
  const due = L.equipment.filter(e => !(e.last && e.last.date === L.today));
  if (!due.length) return null;
  return (
    <div className="card p-5 mb-5">
      <XlCardHead title="Checks due today" sub="Log a reading for each one. It’s saved to the compliance record." />
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">{due.map(e => (
        <li key={e.id} className="flex items-center gap-3 p-3 rounded-xl border border-line">
          <span className="w-8 h-8 rounded-lg bg-[#FEF0C7] text-[#B54708] grid place-items-center shrink-0"><Thermo size={15} /></span>
          <div className="flex-1 min-w-0"><div className="text-[13.5px] font-semibold text-ink truncate">{e.name}</div><div className="text-[12px] text-muted truncate">{e.range || 'No range set'}</div></div>
          <button className="btn btn-soft btn-sm" onClick={() => setModal({ type: 'reading', id: e.id })}>Log</button>
        </li>
      ))}</ul>
    </div>
  );
}

/* ---------- Command Center: things that need a manager ---------- */
function XlCmdAlerts() {
  const { B, L, setView } = useApp();
  const ids = new Set(L.staff.map(s => s.id));
  const certs = (B.certs || []).filter(c => ids.has(c.staffId) && c.expires && c.expires <= addDays(L.today, 30));
  const stuck = L.staff.filter(s => s.clock && (s.clock.status === 'in' || s.clock.status === 'break') && s.clock.date < L.today);
  if (!certs.length && !stuck.length) return null;
  const go = tab => { try { sessionStorage.setItem('xl:tab', tab); } catch (e) {} setView('reports'); };
  return (
    <div className="flex flex-col sm:flex-row gap-3 mb-5">
      {certs.length > 0 && <button onClick={() => go('compliance')} className="flex-1 flex items-center gap-3 p-3.5 rounded-xl border border-[#FEDF89] bg-[#FFFAEB] text-left hover:border-[#FDB022]">
        <BadgeCheck size={18} className="text-[#B54708] shrink-0" /><span className="flex-1 text-[13.5px] text-[#93370D]"><b>{certs.length} certificate{certs.length === 1 ? '' : 's'}</b> expired or expiring in the next 30 days</span><ChevronRight size={16} className="text-[#B54708]" /></button>}
      {stuck.length > 0 && <button onClick={() => go('payroll')} className="flex-1 flex items-center gap-3 p-3.5 rounded-xl border border-[#FEDF89] bg-[#FFFAEB] text-left hover:border-[#FDB022]">
        <Clock size={18} className="text-[#B54708] shrink-0" /><span className="flex-1 text-[13.5px] text-[#93370D]"><b>{stuck.map(s => first(s.name)).join(', ')}</b> didn’t clock out. Fix the hours before payroll.</span><ChevronRight size={16} className="text-[#B54708]" /></button>}
    </div>
  );
}

/* ---------- orders: text the customer ---------- */
function XlTextCustomer({ o }) {
  const { L } = useApp();
  const raw = String(o.phone || '').trim(); if (!raw) return null;
  const msg = o.status === 'ready' ? `Hi ${first(o.customer)}, your order #${o.num} is ready to collect at ${L.biz.name}${L.name ? ' ' + L.name : ''}. See you soon!`
    : o.status === 'collected' ? `Hi ${first(o.customer)}, thanks for your order #${o.num} from ${L.biz.name}.`
    : `Hi ${first(o.customer)}, a quick update on your order #${o.num} from ${L.biz.name}: `;
  let wa = raw.replace(/[^\d+]/g, ''); wa = wa.startsWith('+') ? wa.slice(1) : wa.startsWith('00') ? wa.slice(2) : wa.startsWith('0') ? '353' + wa.slice(1) : wa;
  return (
    <div className="rounded-xl border border-line p-3.5">
      <div className="text-[13.5px] font-semibold text-ink">{o.status === 'ready' ? 'Tell the customer it’s ready' : 'Message the customer'}</div>
      <p className="text-[12.5px] text-muted mt-0.5">Opens your phone’s messages or WhatsApp with this text filled in: “{msg}”</p>
      <div className="flex gap-2 mt-2.5">
        <a className="btn btn-primary btn-sm" href={`sms:${raw.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(msg)}`}><MessageSquare size={14} />Text</a>
        <a className="btn btn-ghost btn-sm" href={`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <a className="btn btn-ghost btn-sm" href={`tel:${raw.replace(/[^\d+]/g, '')}`}><Phone size={14} />Call</a>
      </div>
    </div>
  );
}

/* ---------- Reports: sales and staffing ---------- */
function XlBar({ value, max, tone = '#2563EB' }) {
  return <div className="h-2 rounded-full bg-[#F2F4F7] overflow-hidden"><div className="h-full rounded-full" style={{ width: `${max ? Math.min(100, value / max * 100) : 0}%`, background: tone }} /></div>;
}
function XlSalesTab() {
  const { B, L, setModal } = useApp();
  const past = xlDates(addDays(L.today, -13), L.today).map(d => { const s = xlSales(B, L.id, d); const lab = xlLabour(B, L.id, d); return { d, s, lab, pct: s ? lab / s * 100 : null }; });
  const max = Math.max(1, ...past.map(r => r.s));
  const rated = L.staff.filter(s => Number(s.rate) > 0); const avgRate = rated.length ? rated.reduce((a, s) => a + Number(s.rate), 0) / rated.length : 0;
  const next = xlDates(L.today, addDays(L.today, 6)).map(d => {
    const hist = [1, 2, 3, 4].map(k => xlSales(B, L.id, addDays(d, -7 * k))).filter(v => v > 0);
    const fc = hist.length ? hist.reduce((a, v) => a + v, 0) / hist.length : null;
    const want = fc != null && avgRate ? fc * L.laborTarget / 100 / avgRate : null;
    const sched = xlSchedHrs(B, L.id, d); return { d, fc, want, sched, n: hist.length };
  });
  const tot = past.reduce((a, r) => ({ s: a.s + r.s, lab: a.lab + r.lab }), { s: 0, lab: 0 });
  const anyFc = next.some(r => r.fc != null);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Stat label="Sales, last 14 days" value={money(tot.s, 0)} sub={`${money(tot.s / 14, 0)} a day on average`} icon={TrendingUp} />
        <Stat label="Scheduled labour" value={money(tot.lab, 0)} sub="Same 14 days, at current pay rates" icon={DollarSign} />
        <Stat label="Labour % of sales" value={tot.s ? `${(tot.lab / tot.s * 100).toFixed(1)}%` : '—'} tone={tot.s && tot.lab / tot.s * 100 > L.laborTarget ? '#B42318' : undefined} sub={`Target ${L.laborTarget}%`} icon={Gauge} />
        <Stat label="Average pay rate" value={avgRate ? money(avgRate) : '—'} sub={avgRate ? `Across ${rated.length} people with a rate` : 'Add pay rates in Team & Shifts'} icon={Users} />
      </div>
      <div className="card p-5">
        <XlCardHead title="Staffing guide for the next 7 days" sub={`Hours that keep labour near ${L.laborTarget}% of sales, based on the same weekday over the last 4 weeks`} />
        {!anyFc ? <Empty icon={TrendingUp} title="Not enough sales history yet" sub="Log register sales each day on the Command Center, or import your till’s daily totals. Suggestions appear after a week." action={<button className="btn btn-ghost btn-sm" onClick={() => setModal({ type: 'salesimport' })}><Upload size={14} />Import daily sales</button>} />
          : !avgRate ? <Empty icon={DollarSign} title="Add pay rates to get suggested hours" sub="Open a team member in Team & Shifts and fill in their hourly rate." />
          : <div className="overflow-x-auto -mx-5 px-5"><table className="w-full text-[13.5px] min-w-[520px]">
            <thead><tr className="text-left text-[12px] text-muted"><th className="font-semibold py-2 pr-3">Day</th><th className="font-semibold py-2 pr-3 text-right">Expected sales</th><th className="font-semibold py-2 pr-3 text-right">Suggested hours</th><th className="font-semibold py-2 pr-3 text-right">Scheduled</th><th className="font-semibold py-2">Verdict</th></tr></thead>
            <tbody className="divide-y divide-line">{next.map(r => { const diff = r.want != null ? r.sched - r.want : null; const close = diff != null && Math.abs(diff) <= Math.max(2, r.want * 0.1); return (
              <tr key={r.d}><td className="py-2.5 pr-3 font-semibold text-ink whitespace-nowrap">{r.d === L.today ? 'Today' : fmtDate(r.d)}</td>
                <td className="py-2.5 pr-3 text-right tnum">{r.fc != null ? money(r.fc, 0) : '—'}</td>
                <td className="py-2.5 pr-3 text-right tnum">{r.want != null ? r.want.toFixed(1) : '—'}</td>
                <td className="py-2.5 pr-3 text-right tnum">{r.sched.toFixed(1)}</td>
                <td className="py-2.5">{diff == null ? <span className="text-muted">No history for this day</span> : close ? <Pill tone="green">About right</Pill> : diff < 0 ? <Pill tone="amber">{(-diff).toFixed(1)} hrs short</Pill> : <Pill tone="red">{diff.toFixed(1)} hrs over</Pill>}</td></tr>
            ); })}</tbody></table></div>}
      </div>
      <div className="card p-5">
        <XlCardHead title="Sales and labour, last 14 days" sub="Sales are register takings plus orders. Labour is the scheduled hours at current pay rates.">
          <button className="btn btn-ghost btn-sm" onClick={() => setModal({ type: 'salesimport' })}><Upload size={14} />Import daily sales</button>
          <button className="btn btn-ghost btn-sm" onClick={() => xlCsv(`sales-labour-${L.code || 'store'}.csv`, [['Date', 'Sales', 'Scheduled labour', 'Labour %'], ...past.map(r => [r.d, r.s, r.lab, r.pct == null ? '' : r.pct])])}><Download size={14} />CSV</button>
        </XlCardHead>
        <ul className="space-y-2">{past.slice().reverse().map(r => (
          <li key={r.d} className="grid grid-cols-[88px_minmax(0,1fr)_86px_64px] items-center gap-3 text-[13px]">
            <span className="font-semibold text-ink whitespace-nowrap">{r.d === L.today ? 'Today' : fmtDate(r.d)}</span>
            <XlBar value={r.s} max={max} />
            <span className="text-right tnum text-body">{money(r.s, 0)}</span>
            <span className={`text-right tnum font-semibold ${r.pct != null && r.pct > L.laborTarget ? 'text-[#B42318]' : 'text-muted'}`}>{r.pct == null ? '—' : `${r.pct.toFixed(0)}%`}</span>
          </li>
        ))}</ul>
      </div>
    </div>
  );
}

/* ---------- Reports: payroll ---------- */
function XlPayrollTab() {
  const { B, L, actions, setModal } = useApp();
  const ws = mondayOf(L.today);
  const [range, setRange] = useState({ key: 'last', from: addDays(ws, -7), to: addDays(ws, -1) });
  const [openId, setOpenId] = useState(null);
  const pick = k => setRange(k === 'this' ? { key: k, from: ws, to: addDays(ws, 6) } : k === 'last' ? { key: k, from: addDays(ws, -7), to: addDays(ws, -1) } : k === 'two' ? { key: k, from: addDays(ws, -14), to: addDays(ws, -1) } : { ...range, key: 'custom' });
  const st = B.meta.settings || {}; const otAfter = st.otAfter || 40; const otRate = st.otRate || 1.5;
  const ents = (B.timesheets || []).filter(t => t.loc === L.id && t.date >= range.from && t.date <= range.to);
  const ids = [...new Set([...L.staff.map(s => s.id), ...ents.map(t => t.staffId)])];
  const rows = ids.map(id => {
    const s = sById(L, id) || xlStaff(B, id); const mine = ents.filter(t => t.staffId === id).sort((a, b) => (a.date + a.in).localeCompare(b.date + b.in));
    const wk = {}; mine.forEach(t => { const k = mondayOf(t.date); wk[k] = (wk[k] || 0) + xlHrs(t); });
    const worked = Object.values(wk).reduce((a, v) => a + v, 0); const ot = Object.values(wk).reduce((a, v) => a + Math.max(0, v - otAfter), 0);
    const sched = xlDates(range.from, range.to).reduce((a, d) => a + xlSchedHrs(B, L.id, d, id), 0); const rate = Number(s && s.rate) || 0;
    return { id, s, mine, worked, ot, reg: worked - ot, sched, rate, gross: rate * (worked - ot + ot * otRate) };
  }).filter(r => r.s && (r.worked || r.sched)).sort((a, b) => a.s.name.localeCompare(b.s.name));
  const tot = rows.reduce((a, r) => ({ worked: a.worked + r.worked, ot: a.ot + r.ot, gross: a.gross + r.gross, sched: a.sched + r.sched }), { worked: 0, ot: 0, gross: 0, sched: 0 });
  const stuck = L.staff.filter(s => s.clock && (s.clock.status === 'in' || s.clock.status === 'break') && s.clock.date < L.today);
  const name = `payroll-${L.code || 'store'}-${range.from}-to-${range.to}`;
  return (
    <div className="space-y-5">
      {stuck.map(s => <div key={s.id} className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl border border-[#FEDF89] bg-[#FFFAEB] text-[13.5px] text-[#93370D]">
        <Clock size={17} className="shrink-0" /><span className="flex-1"><b>{s.name}</b> clocked in on {fmtDate(s.clock.date)} at {s.clock.in} and never clocked out, so those hours aren’t counted.</span>
        <button className="btn btn-ghost btn-sm" onClick={() => { setModal({ type: 'timesheet', staffId: s.id, date: s.clock.date, in: s.clock.in }); }}>Add their hours</button>
      </div>)}
      <div className="card p-5">
        <div className="flex flex-wrap items-end gap-3 mb-4">
          <div className="flex gap-1 p-1 rounded-xl bg-[#F2F4F7]" role="radiogroup" aria-label="Pay period">
            {[['this', 'This week'], ['last', 'Last week'], ['two', 'Last 2 weeks'], ['custom', 'Dates']].map(([k, lab]) => <button key={k} type="button" role="radio" aria-checked={range.key === k} onClick={() => pick(k)} className={`h-8 px-3 rounded-lg text-[13px] font-semibold whitespace-nowrap ${range.key === k ? 'bg-white text-ink shadow-card' : 'text-muted'}`}>{lab}</button>)}
          </div>
          {range.key === 'custom' && <div className="flex items-center gap-2"><input type="date" aria-label="From" className="inp !h-9 !w-[150px] tnum" value={range.from} onChange={e => setRange({ ...range, from: e.target.value })} /><span className="text-muted text-[13px]">to</span><input type="date" aria-label="To" className="inp !h-9 !w-[150px] tnum" value={range.to} onChange={e => setRange({ ...range, to: e.target.value })} /></div>}
          <div className="flex items-center gap-2 text-[13px] text-body sm:ml-auto">
            <label htmlFor="ot-a">Overtime after</label><input id="ot-a" type="number" min="1" max="80" className="inp !h-9 !w-[64px] tnum" value={otAfter} onChange={e => actions.setPaySettings({ otAfter: Math.max(1, xlNum(e.target.value)) })} />
            <label htmlFor="ot-r">hrs a week, at</label><input id="ot-r" type="number" min="1" max="3" step="0.25" className="inp !h-9 !w-[64px] tnum" value={otRate} onChange={e => actions.setPaySettings({ otRate: Math.max(1, xlNum(e.target.value)) })} /><span>×</span>
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
          <Stat label="Hours worked" value={tot.worked.toFixed(1)} sub={`${tot.sched.toFixed(1)} were scheduled`} icon={Clock} />
          <Stat label="Overtime" value={tot.ot.toFixed(1)} tone={tot.ot ? '#B54708' : undefined} sub={`Over ${otAfter} hrs in a week`} icon={Timer} />
          <Stat label="Gross pay" value={money(tot.gross, 0)} sub="Before tax and deductions" icon={DollarSign} />
          <Stat label="People paid" value={rows.filter(r => r.worked).length} sub={`${fmtDate(range.from)} – ${fmtDate(range.to)}`} icon={Users} />
        </div>
        <div className="flex flex-wrap gap-2 mb-3">
          <button className="btn btn-primary btn-sm" disabled={!rows.length} onClick={() => xlCsv(name + '.csv', [['Name', 'Role', 'Scheduled hours', 'Hours worked', 'Regular hours', 'Overtime hours', 'Hourly rate', 'Gross pay'], ...rows.map(r => [r.s.name, r.s.role, r.sched, r.worked, r.reg, r.ot, r.rate, r.gross])])}><Download size={14} />Payroll CSV</button>
          <button className="btn btn-ghost btn-sm" disabled={!ents.length} onClick={() => xlCsv(name + '-entries.csv', [['Name', 'Date', 'In', 'Out', 'Break minutes', 'Hours'], ...ents.sort((a, b) => (a.date + a.in).localeCompare(b.date + b.in)).map(t => [(xlStaff(B, t.staffId) || {}).name || '', t.date, t.in, t.out, t.breakMin || 0, xlHrs(t)])])}><Download size={14} />Every clock-in (CSV)</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setModal({ type: 'timesheet' })}><Plus size={14} />Add hours</button>
        </div>
        {!rows.length ? <Empty icon={Clock} title="No hours in this period" sub="Hours are recorded when people clock out on the app." /> :
          <div className="overflow-x-auto -mx-5 px-5"><table className="w-full text-[13.5px] min-w-[720px]">
            <thead><tr className="text-left text-[12px] text-muted"><th className="font-semibold py-2 pr-3">Name</th><th className="font-semibold py-2 pr-3 text-right">Scheduled</th><th className="font-semibold py-2 pr-3 text-right">Worked</th><th className="font-semibold py-2 pr-3 text-right">Overtime</th><th className="font-semibold py-2 pr-3 text-right">Rate</th><th className="font-semibold py-2 text-right">Gross</th><th className="py-2"><span className="sr-only">Payslip</span></th></tr></thead>
            <tbody className="divide-y divide-line">{rows.map(r => <React.Fragment key={r.id}>
              <tr className="cursor-pointer hover:bg-[#FCFCFD]" onClick={() => setOpenId(openId === r.id ? null : r.id)}>
                <td className="py-2.5 pr-3"><button className="flex items-center gap-2 font-semibold text-ink text-left" aria-expanded={openId === r.id}><ChevronRight size={14} className={`text-muted transition ${openId === r.id ? 'rotate-90' : ''}`} />{r.s.name}</button></td>
                <td className="py-2.5 pr-3 text-right tnum text-muted">{r.sched.toFixed(1)}</td>
                <td className={`py-2.5 pr-3 text-right tnum ${Math.abs(r.worked - r.sched) > 1 ? 'font-semibold text-ink' : ''}`}>{r.worked.toFixed(2)}</td>
                <td className={`py-2.5 pr-3 text-right tnum ${r.ot ? 'text-[#B54708] font-semibold' : 'text-muted'}`}>{r.ot ? r.ot.toFixed(2) : '—'}</td>
                <td className="py-2.5 pr-3 text-right tnum">{r.rate ? money(r.rate) : <span className="text-[#B54708]">No rate</span>}</td>
                <td className="py-2.5 text-right tnum font-semibold text-ink">{money(r.gross)}</td>
                <td className="py-2.5 pl-3 text-right"><button className="btn btn-ghost btn-sm" disabled={!r.worked} onClick={e => { e.stopPropagation(); setModal({ type: 'payslip', staffId: r.id, from: range.from, to: range.to, reg: r.reg, ot: r.ot, worked: r.worked, rate: r.rate, otRate, gross: r.gross }); }}><FileText size={14} />Payslip</button></td>
              </tr>
              {openId === r.id && <tr><td colSpan={7} className="pb-3 pt-0">
                <ul className="rounded-xl bg-[#F9FAFB] divide-y divide-line">{r.mine.map(t => <li key={t.id} className="flex items-center gap-3 px-3 py-2 text-[13px] tnum"><span className="w-[110px] font-semibold text-ink">{fmtDate(t.date)}</span><span className="flex-1 text-body">{t.in} – {t.out}{t.breakMin ? ` · ${t.breakMin} min break` : ''}{t.edited ? ' · edited' : ''}</span><span className="text-ink">{xlHrs(t).toFixed(2)} h</span><button className="icon-btn w-7 h-7" aria-label={`Edit ${fmtDate(t.date)}`} onClick={() => setModal({ type: 'timesheet', edit: t.id })}><Pencil size={13} /></button></li>)}
                  {!r.mine.length && <li className="px-3 py-2 text-[13px] text-muted">No clock-ins in this period.</li>}</ul>
              </td></tr>}
            </React.Fragment>)}</tbody>
          </table></div>}
        <p className="text-[12px] text-faint mt-3">Gross pay is hours × rate, with overtime at {otRate}×. Check it against your payroll software before you pay anyone.</p>
      </div>
    </div>
  );
}

/* ---------- Reports: compliance ---------- */
function XlComplianceTab() {
  const { B, L, setModal } = useApp();
  const [from, setFrom] = useState(addDays(L.today, -6)); const [to, setTo] = useState(L.today);
  const ids = new Set(L.staff.map(s => s.id));
  const certs = (B.certs || []).filter(c => ids.has(c.staffId)).sort((a, b) => (a.expires || '9999').localeCompare(b.expires || '9999'));
  const logs = (B.logs || []).filter(x => x.loc === L.id && x.date >= from && x.date <= to).map(x => ({ date: x.date, t: x.t, type: x.kind === 'equipment' ? 'Equipment check' : 'Checklist', item: x.name, result: x.kind === 'equipment' ? `${x.value || ''}${x.status && x.status !== 'ok' ? ` (${x.status === 'down' ? 'out of service' : 'needs attention'})` : ''}` : x.status === 'undone' ? 'Unticked' : 'Done', bad: x.status === 'down' || x.status === 'warn', by: x.by }));
  const inc = L.incidents.filter(i => i.date >= from && i.date <= to).map(i => ({ date: i.date, t: i.t, type: 'Incident', item: `${i.num} · ${i.type}${i.where ? ' · ' + i.where : ''}`, result: `${i.summary} (${i.status})`, bad: i.status === 'Open', by: i.by }));
  const recs = [...logs, ...inc].sort((a, b) => (b.date + b.t).localeCompare(a.date + a.t));
  const who = id => { const s = sById(L, id) || xlStaff(B, id); return s ? s.name : ''; };
  const eqDone = L.equipment.filter(e => e.last && e.last.date === L.today).length;
  const clDone = L.checklists.reduce((a, c) => a + c.items.filter(i => i.doneDate === L.today).length, 0); const clAll = L.checklists.reduce((a, c) => a + c.items.length, 0);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Stat label="Equipment checked today" value={`${eqDone}/${L.equipment.length}`} tone={eqDone < L.equipment.length ? '#B54708' : undefined} sub={L.equipment.length - eqDone ? `${L.equipment.length - eqDone} still to do` : 'All done'} icon={Thermo} />
        <Stat label="Checklist items today" value={`${clDone}/${clAll}`} sub={L.checklists.map(c => c.name).join(', ') || 'No checklists'} icon={ListChecks} />
        <Stat label="Open incidents" value={L.incidents.filter(i => i.status === 'Open').length} icon={Flag} />
        <Stat label="Certificates" value={certs.length} tone={certs.some(c => c.expires && c.expires < L.today) ? '#B42318' : undefined} sub={`${certs.filter(c => c.expires && c.expires <= addDays(L.today, 30)).length} expired or due in 30 days`} icon={BadgeCheck} />
      </div>
      <div className="card p-5">
        <XlCardHead title="Certificates" sub="Training and licences that run out. Alerts go out 30 days before."><button className="btn btn-primary btn-sm" onClick={() => setModal({ type: 'cert' })}><Plus size={15} />Add certificate</button></XlCardHead>
        {!certs.length ? <Empty icon={BadgeCheck} title="No certificates recorded" sub="Add food safety, first aid, manual handling and other certificates so nothing lapses." /> :
          <ul className="divide-y divide-line">{certs.map(c => { const s = sById(L, c.staffId); const [lab, tone] = xlCertState(c, L.today); return (
            <li key={c.id}><button className="w-full flex flex-wrap items-center gap-3 py-2.5 text-left hover:bg-[#FCFCFD]" onClick={() => setModal({ type: 'cert', edit: c.id })}>
              <Avatar s={s} size={30} /><span className="flex-1 min-w-[160px]"><span className="block text-[13.5px] font-semibold text-ink">{c.name}</span><span className="block text-[12.5px] text-muted">{s ? s.name : ''}{c.ref ? ` · ${c.ref}` : ''}</span></span>
              <span className="text-[13px] text-body tnum">{c.expires ? `Expires ${fmtDate(c.expires)}` : 'No expiry'}</span><Pill tone={tone}>{lab}</Pill>
            </button></li>
          ); })}</ul>}
      </div>
      <div className="card p-5">
        <XlCardHead title="Compliance record" sub="Every equipment reading, checklist tick and incident, with who did it and when. Show it to an inspector or download it.">
          <div className="flex items-center gap-2"><input type="date" aria-label="From" className="inp !h-9 !w-[148px] tnum" value={from} max={to} onChange={e => setFrom(e.target.value)} /><span className="text-muted text-[13px]">to</span><input type="date" aria-label="To" className="inp !h-9 !w-[148px] tnum" value={to} min={from} onChange={e => setTo(e.target.value)} /></div>
          <button className="btn btn-ghost btn-sm" disabled={!recs.length} onClick={() => xlCsv(`compliance-${L.code || 'store'}-${from}-to-${to}.csv`, [['Date', 'Time', 'Type', 'Item', 'Result', 'By'], ...recs.map(r => [r.date, r.t, r.type, r.item, r.result, who(r.by)])])}><Download size={14} />CSV</button>
        </XlCardHead>
        {!recs.length ? <Empty icon={ClipboardCheck} title="Nothing recorded in these dates" sub="Readings and checklist ticks are saved here from now on." /> :
          <div className="overflow-x-auto -mx-5 px-5"><table className="w-full text-[13px] min-w-[640px]">
            <thead><tr className="text-left text-[12px] text-muted"><th className="font-semibold py-2 pr-3">When</th><th className="font-semibold py-2 pr-3">Type</th><th className="font-semibold py-2 pr-3">Item</th><th className="font-semibold py-2 pr-3">Result</th><th className="font-semibold py-2">By</th></tr></thead>
            <tbody className="divide-y divide-line">{recs.slice(0, 300).map((r, i) => <tr key={i}><td className="py-2 pr-3 whitespace-nowrap tnum text-muted">{fmtDate(r.date)} {r.t}</td><td className="py-2 pr-3 whitespace-nowrap">{r.type}</td><td className="py-2 pr-3 text-ink font-semibold">{r.item}</td><td className={`py-2 pr-3 ${r.bad ? 'text-[#B42318] font-semibold' : 'text-body'}`}>{r.result}</td><td className="py-2 whitespace-nowrap text-body">{who(r.by)}</td></tr>)}</tbody>
          </table>{recs.length > 300 && <p className="text-[12px] text-muted mt-2">Showing the latest 300. The CSV has all {recs.length}.</p>}</div>}
      </div>
    </div>
  );
}

/* ---------- Reports: every location ---------- */
function XlLocationsTab() {
  const { B, L, setLoc } = useApp();
  const [days, setDays] = useState(7);
  const from = addDays(L.today, -(days - 1)); const ds = xlDates(from, L.today);
  const live = (B.courses || []).filter(c => c.status === 'live');
  const rows = B.locations.map(l => {
    const sales = ds.reduce((a, d) => a + xlSales(B, l.id, d), 0); const lab = ds.reduce((a, d) => a + xlLabour(B, l.id, d), 0);
    const hrs = (B.timesheets || []).filter(t => t.loc === l.id && t.date >= from).reduce((a, t) => a + xlHrs(t), 0);
    const orders = (B.orders || []).filter(o => o.loc === l.id && o.status === 'collected' && (o.doneDate || o.date) >= from).length;
    const inc = (B.incidents || []).filter(i => i.loc === l.id && i.date >= from).length;
    const checks = (B.logs || []).filter(x => x.loc === l.id && x.date >= from && x.status !== 'undone').length;
    let need = 0, done = 0; live.forEach(co => trAssigned(B, co).filter(s => s.loc === l.id).forEach(s => { need++; const p = trProg(B, co, s.id); if (p && p.status === 'done') done++; }));
    return { l, sales, lab, pct: sales ? lab / sales * 100 : null, hrs, orders, inc, checks, train: need ? Math.round(done / need * 100) : null, people: (B.staff || []).filter(s => s.loc === l.id).length };
  });
  const tgt = L.laborTarget;
  return (
    <div className="card p-5">
      <XlCardHead title="Every location side by side" sub={`Last ${days} days`}>
        <div className="flex gap-1 p-1 rounded-xl bg-[#F2F4F7]" role="radiogroup" aria-label="Period">{[7, 30].map(n => <button key={n} type="button" role="radio" aria-checked={days === n} onClick={() => setDays(n)} className={`h-8 px-3 rounded-lg text-[13px] font-semibold ${days === n ? 'bg-white text-ink shadow-card' : 'text-muted'}`}>{n} days</button>)}</div>
        <button className="btn btn-ghost btn-sm" onClick={() => xlCsv(`locations-last-${days}-days.csv`, [['Location', 'Team', 'Sales', 'Scheduled labour', 'Labour %', 'Hours worked', 'Orders handed off', 'Incidents', 'Checks logged', 'Training complete %'], ...rows.map(r => [r.l.name, r.people, r.sales, r.lab, r.pct == null ? '' : r.pct, r.hrs, r.orders, r.inc, r.checks, r.train == null ? '' : r.train])])}><Download size={14} />CSV</button>
      </XlCardHead>
      <div className="overflow-x-auto -mx-5 px-5"><table className="w-full text-[13.5px] min-w-[760px]">
        <thead><tr className="text-left text-[12px] text-muted"><th className="font-semibold py-2 pr-3">Location</th><th className="font-semibold py-2 pr-3 text-right">Sales</th><th className="font-semibold py-2 pr-3 text-right">Labour %</th><th className="font-semibold py-2 pr-3 text-right">Hours worked</th><th className="font-semibold py-2 pr-3 text-right">Orders</th><th className="font-semibold py-2 pr-3 text-right">Incidents</th><th className="font-semibold py-2 pr-3 text-right">Checks</th><th className="font-semibold py-2 text-right">Training</th></tr></thead>
        <tbody className="divide-y divide-line">{rows.map(r => (
          <tr key={r.l.id}>
            <td className="py-2.5 pr-3"><button className="text-left" onClick={() => r.l.id !== L.id && setLoc(r.l.id)}><span className="block font-semibold text-ink">{r.l.name}{r.l.id === L.id && <span className="text-[12px] font-medium text-muted"> · viewing</span>}</span><span className="block text-[12px] text-muted">{r.people} people</span></button></td>
            <td className="py-2.5 pr-3 text-right tnum">{money(r.sales, 0)}</td>
            <td className={`py-2.5 pr-3 text-right tnum font-semibold ${r.pct != null && r.pct > tgt ? 'text-[#B42318]' : 'text-ink'}`}>{r.pct == null ? '—' : `${r.pct.toFixed(1)}%`}</td>
            <td className="py-2.5 pr-3 text-right tnum">{r.hrs.toFixed(1)}</td>
            <td className="py-2.5 pr-3 text-right tnum">{r.orders}</td>
            <td className={`py-2.5 pr-3 text-right tnum ${r.inc ? 'text-[#B54708] font-semibold' : ''}`}>{r.inc}</td>
            <td className="py-2.5 pr-3 text-right tnum">{r.checks}</td>
            <td className="py-2.5 text-right tnum">{r.train == null ? '—' : `${r.train}%`}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {B.locations.length < 2 && <p className="text-[13px] text-muted mt-3">Add another location from the location menu to compare stores here.</p>}
    </div>
  );
}

function XlReports() {
  const { L } = useApp();
  const [tab, setTab] = useState(() => { let t = null; try { t = sessionStorage.getItem('xl:tab'); sessionStorage.removeItem('xl:tab'); } catch (e) {} return ['sales', 'payroll', 'compliance', 'locations'].includes(t) ? t : 'sales'; });
  return (
    <div>
      <PageHead title="Reports" sub={`${L.name} · sales and staffing, payroll, compliance and every location`} />
      <XlTabs label="Reports" value={tab} onChange={setTab} tabs={[['sales', 'Sales & staffing'], ['payroll', 'Payroll'], ['compliance', 'Compliance'], ['locations', 'Locations']]} />
      {tab === 'sales' && <XlSalesTab />}
      {tab === 'payroll' && <XlPayrollTab />}
      {tab === 'compliance' && <XlComplianceTab />}
      {tab === 'locations' && <XlLocationsTab />}
    </div>
  );
}

/* ---------- payslips: company logo, Workforce watermark, print or save as PDF ---------- */
const xlEsc = v => String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const XL_MARK = '<svg viewBox="195 252 634 508" xmlns="http://www.w3.org/2000/svg"><rect x="247.5" y="347.5" width="105" height="105" rx="23.1" fill="#A9BCF5"/><path d="M195 760V577.5a105 105 0 0 1 210 0V760Z" fill="#A9BCF5"/><rect x="671.5" y="347.5" width="105" height="105" rx="23.1" fill="#A9BCF5"/><path d="M619 760V577.5a105 105 0 0 1 210 0V760Z" fill="#A9BCF5"/><rect x="444.8" y="265.6" width="134.4" height="134.4" rx="29.6" fill="#355EDC" stroke="#fff" stroke-width="28"/><path d="M377.6 788V560a134.4 134.4 0 0 1 268.8 0V788Z" fill="#355EDC" stroke="#fff" stroke-width="28"/></svg>';
function xlPayslipHtml(d) {
  const e = xlEsc; const m = n => money(n);
  const lines = [['Regular hours', d.reg, d.rate, d.reg * d.rate], ...(d.ot > 0 ? [[`Overtime (${d.otRate}×)`, d.ot, d.rate * d.otRate, d.ot * d.rate * d.otRate]] : [])];
  const ded = d.deductions.filter(x => x.amount > 0); const dedTot = ded.reduce((a, x) => a + x.amount, 0);
  const logo = trSafeUrl(d.logo) || (/^data:image\//.test(d.logo || '') ? d.logo : '');
  const brand = (h) => `<span class="brand" style="--h:${h}px"><span class="mk">${XL_MARK}</span><span class="wm-t"><span class="ins"><i></i>INSIG</span><span class="wf">Workforce</span></span></span>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Payslip · ${e(d.name)} · ${e(d.periodText)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Figtree:wght@500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet">
<style>
@page { size: A4; margin: 14mm; }
:root { --blue: #355EDC; --blue-d: #2448B8; --sky: #A9BCF5; --soft: #EEF2FD; --line: #DCE4FA; --ink: #141729; --muted: #5B6585; }
* { box-sizing: border-box; } body { margin: 0; font: 13px/1.5 "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--ink); background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { position: relative; max-width: 780px; margin: 0 auto; padding: 0 0 28px; overflow: hidden; }
.wm { position: absolute; left: 0; right: 0; top: 230px; display: flex; flex-direction: column; align-items: center; pointer-events: none; z-index: 0; transform: rotate(-22deg); opacity: .07; }
.wm svg { width: 360px; height: auto; } .wm span { font: 700 120px/1 Figtree, sans-serif; letter-spacing: -4px; color: var(--blue); margin-top: 6px; }
.content { position: relative; z-index: 1; }
.band { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 18px 26px; border-radius: 0 0 18px 18px; background: linear-gradient(120deg, var(--soft), #fff 70%); border-bottom: 3px solid var(--blue); }
.brand { display: inline-flex; align-items: center; gap: calc(var(--h) * .28); } .brand .mk svg { height: var(--h); width: auto; display: block; }
.wm-t { display: flex; flex-direction: column; line-height: 1; } .ins { font: 800 calc(var(--h) * .34) "Plus Jakarta Sans", sans-serif; letter-spacing: .3px; display: inline-flex; align-items: flex-end; gap: 2px; }
.ins i { display: inline-block; width: calc(var(--h) * .11); height: calc(var(--h) * .11); border-radius: 2px; background: var(--blue); margin-bottom: calc(var(--h) * .05); }
.wf { font: 600 calc(var(--h) * .58) Figtree, sans-serif; letter-spacing: -.4px; color: var(--blue); margin-top: 2px; }
.doc { text-align: right; } .doc small { display: block; font-size: 11px; font-weight: 700; letter-spacing: 1.6px; color: var(--blue); } .doc b { font: 700 22px Figtree, sans-serif; } .doc div { color: var(--muted); font-size: 12px; }
.emp { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 22px 26px 4px; }
.logo { max-height: 56px; max-width: 200px; object-fit: contain; display: block; margin-bottom: 6px; }
.co { font-size: 17px; font-weight: 700; } .muted { color: var(--muted); }
.meta { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 18px 26px 6px; }
.meta div { background: var(--soft); border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; } .meta span { font-size: 11.5px; color: var(--muted); } .meta b { display: block; font-size: 14px; margin-top: 1px; }
.sec { margin: 0 26px; } h2 { font: 700 13px "Plus Jakarta Sans", sans-serif; color: var(--blue); margin: 24px 0 4px; letter-spacing: .2px; }
table { width: 100%; border-collapse: collapse; } th { text-align: left; font-size: 11.5px; color: var(--muted); font-weight: 600; padding: 8px 0; border-bottom: 1.5px solid var(--sky); }
td { padding: 9px 0; border-bottom: 1px solid var(--line); } .r { text-align: right; } .num { font-variant-numeric: tabular-nums; } .tot td { font-weight: 700; border-bottom: 0; }
.net { margin: 26px 26px 0; display: flex; justify-content: space-between; align-items: center; border-radius: 16px; padding: 18px 22px; color: #fff; background: linear-gradient(120deg, var(--blue), var(--blue-d)); }
.net span { font-weight: 600; } .net b { font: 700 28px Figtree, sans-serif; letter-spacing: -.5px; }
.note { margin: 18px 26px 0; padding: 12px 14px; border: 1px dashed var(--sky); border-radius: 12px; background: #fff; }
footer { margin: 34px 26px 0; display: flex; justify-content: space-between; align-items: center; gap: 16px; font-size: 11px; color: var(--muted); border-top: 1px solid var(--line); padding-top: 12px; }
.bar { position: sticky; top: 0; z-index: 5; background: #fff; border-bottom: 1px solid var(--line); padding: 10px; text-align: center; }
.bar button { font: 600 14px "Plus Jakarta Sans", system-ui, sans-serif; background: var(--blue); color: #fff; border: 0; border-radius: 10px; padding: 10px 18px; cursor: pointer; }
@media print { .bar { display: none; } .wm { position: fixed; top: 32%; } }
@media (max-width: 620px) { .meta { grid-template-columns: repeat(2, 1fr); } .band, .emp { padding-left: 16px; padding-right: 16px; } .meta, .sec, .net, .note, footer { margin-left: 16px; margin-right: 16px; } .wm span { font-size: 70px; } .wm svg { width: 200px; } }
</style></head><body>
<div class="bar"><button onclick="window.print()">Print or save as PDF</button></div>
<div class="page"><div class="wm" aria-hidden="true">${XL_MARK}<span>Workforce</span></div><div class="content">
<div class="band">${brand(40)}<div class="doc"><small>PAYSLIP</small><b>${e(d.periodText)}</b><div>Paid ${e(d.payDateText)}</div></div></div>
<div class="emp"><div>${logo ? `<img class="logo" src="${e(logo)}" alt="">` : ''}<div class="co">${e(d.company)}</div><div class="muted">${e(d.locName)}${d.address ? ' · ' + e(d.address) : ''}</div></div></div>
<div class="meta"><div><span>Employee</span><b>${e(d.name)}</b></div><div><span>Role</span><b>${e(d.role || '—')}</b></div><div><span>Pay date</span><b>${e(d.payDateText)}</b></div><div><span>Hours worked</span><b class="num">${d.worked.toFixed(2)}</b></div></div>
<div class="sec"><h2>Earnings</h2><table><thead><tr><th>Description</th><th class="r">Hours</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>
${lines.map(l => `<tr><td>${e(l[0])}</td><td class="r num">${l[1].toFixed(2)}</td><td class="r num">${m(l[2])}</td><td class="r num">${m(l[3])}</td></tr>`).join('')}
<tr class="tot"><td>Gross pay</td><td></td><td></td><td class="r num">${m(d.gross)}</td></tr></tbody></table>
<h2>Deductions</h2><table><tbody>${ded.length ? ded.map(x => `<tr><td>${e(x.label)}</td><td class="r num">−${m(x.amount)}</td></tr>`).join('') : '<tr><td class="muted">None entered</td><td></td></tr>'}
<tr class="tot"><td>Total deductions</td><td class="r num">${ded.length ? '−' : ''}${m(dedTot)}</td></tr></tbody></table></div>
<div class="net"><span>Net pay</span><b class="num">${m(d.gross - dedTot)}</b></div>
${d.note ? `<div class="note">${e(d.note)}</div>` : ''}
<footer><span>Hours from clock-ins recorded on .INSIG Workforce. Deductions entered by ${e(d.company)}.</span>${brand(22)}</footer>
</div></div></body></html>`;
}

function XlPayslipModal({ m, close }) {
  const { B, L, actions, toast } = useApp();
  const s = sById(L, m.staffId) || xlStaff(B, m.staffId);
  const [f, setF] = useState({ payDate: L.today, paye: '', usc: '', prsi: '', other: '', otherLabel: 'Other', note: '' });
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const ded = [['PAYE (income tax)', xlNum(f.paye)], ['USC', xlNum(f.usc)], ['PRSI', xlNum(f.prsi)], [f.otherLabel.trim() || 'Other', xlNum(f.other)]].map(([label, amount]) => ({ label, amount: Math.max(0, amount) }));
  const net = m.gross - ded.reduce((a, x) => a + x.amount, 0);
  const upload = async e => { const fl = e.target.files && e.target.files[0]; e.target.value = ''; if (!fl) return; setBusy(true); try { const url = await trUpload(fl, B.meta.id); actions.setBizLogo(url); } catch (err) { toast(err.message || 'The logo couldn’t be uploaded', 'warn'); } setBusy(false); };
  const open = () => {
    const html = xlPayslipHtml({ name: s ? s.name : '', role: s && s.role, company: B.meta.name, logo: B.meta.logo, locName: L.name, address: L.address, periodText: `${fmtDate(m.from)} – ${fmtDate(m.to)}`, payDateText: fmtDate(f.payDate), reg: m.reg, ot: m.ot, worked: m.worked, rate: m.rate, otRate: m.otRate, gross: m.gross, deductions: ded, note: f.note.trim() });
    const w = window.open('', '_blank');
    if (w) { w.document.open(); w.document.write(html); w.document.close(); return; }
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' })); const a = document.createElement('a'); a.href = url; a.download = `payslip-${(s ? s.name : 'staff').replace(/\s+/g, '-').toLowerCase()}-${m.to}.html`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const money2 = (id, label, key) => <div><label className="lbl" htmlFor={id}>{label}</label><input id={id} type="number" min="0" step="0.01" inputMode="decimal" className="inp tnum" placeholder="0.00" value={f[key]} onChange={e => setF({ ...f, [key]: e.target.value })} /></div>;
  return (
    <Modal title={`Payslip · ${s ? s.name : ''}`} sub={`${fmtDate(m.from)} – ${fmtDate(m.to)} · gross ${money(m.gross)}`} onClose={close} width="sm:max-w-xl"
      footer={<><button className="btn btn-ghost" onClick={close}>Cancel</button><button className="btn btn-primary" disabled={net < 0} onClick={open}><FileText size={15} />Create payslip</button></>}>
      <div className="space-y-4">
        <div className="flex items-center gap-3 p-3 rounded-xl border border-line">
          <div className="w-[88px] h-12 rounded-lg bg-[#F9FAFB] border border-line grid place-items-center overflow-hidden shrink-0">{B.meta.logo ? <img src={B.meta.logo} alt="Company logo" className="max-w-full max-h-full object-contain" /> : <Building size={18} className="text-faint" />}</div>
          <div className="flex-1 min-w-0"><div className="text-[13.5px] font-semibold text-ink">Company logo</div><div className="text-[12.5px] text-muted">{B.meta.logo ? 'Shown at the top of every payslip' : 'Upload it once and it goes on every payslip'}</div></div>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => fileRef.current && fileRef.current.click()}><Upload size={14} />{busy ? 'Uploading…' : B.meta.logo ? 'Change' : 'Upload'}</button>
          <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={upload} aria-label="Company logo file" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 sm:col-span-1"><label className="lbl" htmlFor="ps-d">Pay date</label><input id="ps-d" type="date" className="inp tnum" value={f.payDate} onChange={e => setF({ ...f, payDate: e.target.value })} /></div>
          <div className="col-span-2 sm:col-span-1 rounded-xl bg-[#F9FAFB] p-3 text-[13px] text-body tnum self-end">{m.reg.toFixed(2)} h × {money(m.rate)}{m.ot > 0 ? ` + ${m.ot.toFixed(2)} h overtime` : ''}</div>
        </div>
        <div>
          <div className="lbl">Deductions</div>
          <p className="text-[12.5px] text-muted -mt-1 mb-2">Copy these from your payroll software or Revenue. The app doesn’t work out tax.</p>
          <div className="grid grid-cols-3 gap-3">{money2('ps-paye', 'PAYE', 'paye')}{money2('ps-usc', 'USC', 'usc')}{money2('ps-prsi', 'PRSI', 'prsi')}</div>
          <div className="grid grid-cols-2 gap-3 mt-3"><div><label className="lbl" htmlFor="ps-ol">Other deduction</label><input id="ps-ol" className="inp" maxLength={40} value={f.otherLabel} onChange={e => setF({ ...f, otherLabel: e.target.value })} /></div>{money2('ps-o', 'Amount', 'other')}</div>
        </div>
        <div><label className="lbl" htmlFor="ps-n">Note on the payslip <span className="text-faint font-normal">· optional</span></label><input id="ps-n" className="inp" maxLength={200} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></div>
        <div className={`flex items-center justify-between rounded-xl p-3.5 ${net < 0 ? 'bg-[#FEF3F2] text-[#B42318]' : 'bg-[#101828] text-white'}`}><span className="text-[13.5px] font-semibold">{net < 0 ? 'Deductions are more than the gross pay' : 'Net pay'}</span><span className="text-[18px] font-bold tnum">{money(net)}</span></div>
      </div>
    </Modal>
  );
}
