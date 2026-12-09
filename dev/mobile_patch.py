"""Phone layout pass for the hosted build. Usage: python mobile_patch.py site/index.html"""
import sys
p = sys.argv[1]
s = open(p, encoding='utf-8').read()

def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count:
        raise SystemExit(f'expected {count} match(es), found {n}: {old[:90]!r}')
    s = s.replace(old, new)

# ---------- head ----------
rep('<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
    '<meta name="mobile-web-app-capable" content="yes">\n'
    '<meta name="apple-mobile-web-app-capable" content="yes">\n'
    '<meta name="apple-mobile-web-app-status-bar-style" content="default">\n'
    '<meta name="apple-mobile-web-app-title" content="INSIG">\n'
    '<link rel="apple-touch-icon" href="icon-192.png">')

rep('  .tour-hl {', '''  /* phones */
  html, body { overscroll-behavior-y: none; -webkit-text-size-adjust: 100%; }
  #root { height: 100vh; height: 100dvh; }
  button, a, label, select, [role=button] { -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
  @media (max-width: 767px) {
    input, select, textarea { font-size: 16px !important; }
    .btn { min-height: 42px; }
    .btn.btn-sm { min-height: 38px; }
    .icon-btn { min-width: 40px; min-height: 40px; }
    .snap-cols { scroll-snap-type: x mandatory; scroll-padding-left: 16px; }
    .snap-cols > section { scroll-snap-align: start; width: calc(100vw - 52px) !important; }
  }
  @media (hover: none) { .hover\\:-translate-y-px:hover { transform: none; } }
  .tour-hl {''')

# ---------- home page links can open a login tab: app/?start=signup or ?start=staff ----------
rep("const [authTab, setAuthTab] = useState('signin');",
    "const [authTab, setAuthTab] = useState(() => { const v = new URLSearchParams(location.search).get('start'); return v === 'signup' || v === 'staff' ? v : 'signin'; });")

# ---------- icons ----------
rep("DollarSign = ic('DollarSign')", "DollarSign = ic('Euro', 'DollarSign')")
rep("const Search = ic('Search'),",
    "const TabHome = ic('LayoutDashboard', 'House', 'Home'), TabBoard = ic('SquareKanban', 'Kanban', 'Columns3', 'Columns'), TabStock = ic('Boxes', 'Package2', 'Package'), TabChat = ic('MessageSquare', 'MessageCircle'), TabSun = ic('Sun'), TabCal = ic('CalendarDays', 'Calendar');\nconst Search = ic('Search'),")

# ---------- money shown in dollars ----------
rep('>${Number(s.rate).toFixed(2)}/hr<', '>{money(s.rate)}/hr<')

# ---------- top bar: shorter on phones ----------
rep('<header className="h-16 bg-white border-b border-line flex items-center shrink-0 relative z-30">',
    '<header className="h-14 md:h-16 bg-white border-b border-line flex items-center shrink-0 relative z-30" style={{ paddingTop: \'env(safe-area-inset-top)\', boxSizing: \'content-box\' }}>')

rep('<div className="flex items-center gap-2 lg:w-[250px] shrink-0 pl-3 sm:pl-4 lg:pl-6 pr-2">',
    '<div className="flex items-center gap-1 sm:gap-2 lg:w-[250px] shrink-0 pl-2 sm:pl-4 lg:pl-6 pr-1 sm:pr-2">')
rep('<div className="flex items-center gap-1 sm:gap-1.5 pr-3 sm:pr-4 lg:pr-6 shrink-0">',
    '<div className="flex items-center gap-0.5 sm:gap-1.5 pr-2 sm:pr-4 lg:pr-6 shrink-0">')
rep('<ChevronDown size={15} className={`text-muted transition-transform ${open ? \'rotate-180\' : \'\'}`} />\n          </button>\n        )}>\n          <div className="px-2.5 pt-1 pb-2 sec-label">',
    '<ChevronDown size={15} className={`hidden sm:block text-muted transition-transform ${open ? \'rotate-180\' : \'\'}`} />\n          </button>\n        )}>\n          <div className="px-2.5 pt-1 pb-2 sec-label">')
rep('<button onClick={toggle} className="flex items-center gap-2 h-9 pl-1.5 pr-2 rounded-lg hover:bg-[#F2F4F7] transition" aria-label="Switch location">',
    '<button onClick={toggle} className="flex items-center gap-2 h-10 sm:h-9 px-2 sm:pl-1.5 sm:pr-2 rounded-lg hover:bg-[#F2F4F7] transition" aria-label="Switch location">')
rep('<svg width={big ? 170 : 122} height={big ? 56 : 40}', '<svg width={big ? 170 : 122} height={big ? 56 : 40} style={big ? undefined : { width: \'clamp(92px, 28vw, 122px)\', height: \'auto\' }}')

rep('<button onClick={toggle} className="ml-1 rounded-full', '<button onClick={toggle} className="ml-0.5 sm:ml-1 rounded-full')

# ---------- bottom tab bar replaces the scrolling tab strip ----------
old_tabs = s[s.index('function MobileTabs() {'):s.index('/* ---------- sidebar ---------- */')]
rep(old_tabs, '''const TAB_SHORT = { command: ['Home', TabHome], orders: ['Orders', Package], board: ['Board', TabBoard], team: ['Team', Users], ops: ['Stock', TabStock], chat: ['Chat', TabChat], me: ['My Day', TabSun], schedule: ['Schedule', TabCal] };
function MobileTabs() {
  const { view, setView, nav, unreadCount } = useApp();
  return (
    <nav className="md:hidden shrink-0 bg-white border-t border-line z-30" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label="Main">
      <div className="grid" style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}>
        {nav.map(n => { const [lab, I] = TAB_SHORT[n.id] || [n.label, TabHome]; const on = view === n.id; return (
          <button key={n.id} data-nav={n.id} onClick={() => setView(n.id)} aria-current={on ? 'page' : undefined} aria-label={n.label}
            className={`relative flex flex-col items-center justify-center gap-1 h-[58px] text-[11px] font-semibold transition-colors ${on ? 'text-brand' : 'text-muted'}`}>
            <span className={`absolute top-0 left-1/2 -translate-x-1/2 h-[2px] w-8 rounded-full ${on ? 'bg-brand' : 'bg-transparent'}`} />
            <span className="relative"><I size={21} strokeWidth={on ? 2.2 : 1.9} />{n.id === 'chat' && unreadCount > 0 && <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#F04438] border border-white" />}</span>
            <span className="leading-none truncate max-w-full px-0.5">{lab}</span>
          </button>
        ); })}
      </div>
    </nav>
  );
}

''')

# move the tab bar under the content so it sits at the bottom of the screen
rep('''        <TopNav />
        <MobileTabs />
        <div className="flex-1 flex min-h-0">''', '''        <TopNav />
        <div className="flex-1 flex min-h-0">''')
rep('''              <div className="fade-in"><View /></div>
            </div>
          </main>
        </div>''', '''              <div className="fade-in"><View /></div>
            </div>
          </main>
        </div>
        <MobileTabs />''')
rep('<div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8" key={curView + L.id}>',
    '<div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-8 sm:py-8" key={curView + L.id}>')

# ---------- toasts at the top on phones, walkthrough above the tab bar ----------
rep('<div className="fixed bottom-4 right-4 left-4 sm:left-auto z-[70] flex flex-col items-end gap-2 pointer-events-none" aria-live="polite">',
    '<div className="fixed top-[calc(10px+env(safe-area-inset-top))] md:top-auto md:bottom-4 right-3 left-3 md:right-4 md:left-auto z-[70] flex flex-col items-end gap-2 pointer-events-none" aria-live="polite">')
rep('<div className="fixed z-[70] bottom-4 right-4 left-4 sm:left-auto sm:w-[380px] card shadow-lift p-5 pop-in" role="dialog" aria-label="Walkthrough" aria-live="polite">',
    '<div className="fixed z-[65] bottom-[calc(68px+env(safe-area-inset-bottom))] md:bottom-4 right-3 left-3 md:left-auto md:right-4 md:w-[380px] card shadow-lift p-5 pop-in" role="dialog" aria-label="Walkthrough" aria-live="polite">')

# ---------- sheets and drawers ----------
rep('<div className={`w-full ${width} bg-white rounded-t-2xl sm:rounded-2xl shadow-lift border border-line max-h-[92%] flex flex-col pop-in`} role="dialog" aria-modal="true" aria-label={title}>\n        <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-line">',
    '<div className={`w-full ${width} bg-white rounded-t-2xl sm:rounded-2xl shadow-lift border border-line max-h-[92%] max-h-[92dvh] flex flex-col pop-in`} role="dialog" aria-modal="true" aria-label={title}>\n        <div className="sm:hidden mx-auto mt-2 -mb-1 w-10 h-1 rounded-full bg-[#D0D5DD]" aria-hidden="true" />\n        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 pt-4 sm:pt-5 pb-4 border-b border-line">')
rep('<div className="px-6 py-5 overflow-y-auto thin-scroll">{children}</div>\n        {footer && <div className="px-6 py-4 border-t border-line flex flex-wrap justify-end gap-2 bg-[#FCFCFD] rounded-b-2xl">{footer}</div>}',
    '<div className="px-5 sm:px-6 py-5 overflow-y-auto overscroll-contain thin-scroll">{children}</div>\n        {footer && <div className="px-5 sm:px-6 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))] sm:pb-4 border-t border-line flex flex-wrap justify-end gap-2 bg-[#FCFCFD] sm:rounded-b-2xl">{footer}</div>}')
rep('<aside className="w-full sm:w-[460px] h-full bg-white border-l border-line shadow-lift flex flex-col slide-in" role="dialog" aria-label={label}>',
    '<aside className="w-full sm:w-[460px] h-full bg-white border-l border-line shadow-lift flex flex-col slide-in overscroll-contain" style={{ paddingTop: \'env(safe-area-inset-top)\', paddingBottom: \'env(safe-area-inset-bottom)\' }} role="dialog" aria-label={label}>')

# ---------- boards snap one column at a time ----------
rep('<div className="flex gap-5 overflow-x-auto thin-scroll pb-4 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 items-start">',
    '<div className="snap-cols flex gap-3 sm:gap-5 overflow-x-auto thin-scroll pb-4 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 items-start">', count=2)

# ---------- chat fits the phone screen (and the class list was not being applied) ----------
rep('''<div className="card overflow-hidden grid grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] ${isMgr ? 'xl:grid-cols-[220px_minmax(0,1fr)_320px]' : ''} h-[calc(100vh-230px)] min-h-[520px]">''',
    '''<div className={`card overflow-hidden grid grid-cols-1 grid-rows-[auto_minmax(0,1fr)] md:grid-rows-1 md:grid-cols-[220px_minmax(0,1fr)] ${isMgr ? 'xl:grid-cols-[220px_minmax(0,1fr)_320px]' : ''} h-[calc(100dvh-250px)] md:h-[calc(100vh-230px)] min-h-[360px] md:min-h-[520px]`}>''')

# ---------- Team & Shifts: one day at a time on phones ----------
rep('function TeamShifts() {', '''function PhoneWeek({ L, staff, days, deptColor, setModal }) {
  const [day, setDay] = useState(() => days.includes(L.today) ? L.today : days[0]);
  const d = days.includes(day) ? day : days[0];
  const os = L.openShifts.filter(o => o.date === d && o.status !== 'filled');
  return (
    <div className="md:hidden">
      <div className="grid grid-cols-7 gap-1 px-3 py-3 border-b border-line">
        {days.map(x => { const on = x === d; const n = L.shifts.filter(sh => sh.date === x).length; return (
          <button key={x} onClick={() => setDay(x)} className={`flex flex-col items-center py-1.5 rounded-xl transition ${on ? 'bg-brand text-white' : x === L.today ? 'text-brand' : 'text-body'}`}>
            <span className="text-[11px] font-semibold">{fmtDay(x).slice(0, 2)}</span>
            <span className="text-[16px] font-bold tnum leading-tight">{parseD(x).getDate()}</span>
            <span className={`mt-0.5 w-1 h-1 rounded-full ${n ? (on ? 'bg-white' : 'bg-brand') : 'bg-transparent'}`} />
          </button>
        ); })}
      </div>
      <ul className="divide-y divide-line">
        {staff.map(s => { const sh = L.shifts.find(x => x.staffId === s.id && x.date === d); const co = sh && d === L.today && s.status === 'callout'; return (
          <li key={s.id} className="flex items-center gap-3 px-4 py-3">
            <button className="flex items-center gap-3 flex-1 text-left" onClick={() => setModal({ type: 'person', id: s.id })}>
              <Avatar s={s} size={36} dot />
              <span className="flex-1"><span className="block font-semibold text-ink text-[14px] truncate">{s.name}</span><span className="block text-[12.5px] truncate" style={{ color: deptColor(s.dept) }}>{s.role}</span></span>
            </button>
            {sh ? <button onClick={() => setModal({ type: 'shift', edit: sh.id })} className={`shrink-0 rounded-lg px-3 py-2 text-[13px] font-semibold tnum border ${co ? 'striped border-[#FDA29B] text-[#B42318]' : ''}`} style={co ? undefined : { background: deptColor(s.dept) + '12', borderColor: deptColor(s.dept) + '33', color: '#1D2939' }}>{co ? 'Called out' : `${sh.start} – ${sh.end}`}</button>
              : offOn(L, s.id, d) ? <span className="shrink-0 rounded-lg px-3 py-2 text-[13px] font-semibold text-[#027A48] bg-[#ECFDF3]">Time off</span>
              : <button onClick={() => setModal({ type: 'shift', staffId: s.id, date: d })} className="shrink-0 inline-flex items-center gap-1 h-10 px-3 rounded-lg border border-dashed border-[#D0D5DD] text-[13px] font-semibold text-muted" aria-label={`Add shift for ${s.name} on ${fmtDate(d)}`}><Plus size={15} />Shift</button>}
          </li>
        ); })}
        {os.map(o => (
          <li key={o.id} className="px-4 py-3 bg-[#FFFCF5]"><button onClick={() => setModal({ type: 'fill', id: o.id })} className="w-full flex items-center gap-3 text-left"><Megaphone size={17} className="text-[#B54708]" /><span className="flex-1 text-[14px] font-semibold text-[#B54708]">Open shift</span><span className="text-[13px] font-semibold tnum text-[#B54708]">{o.start} – {o.end}</span></button></li>
        ))}
        <li className="px-4 py-3"><button className="flex items-center gap-2 text-[13.5px] font-semibold text-[#B54708]" onClick={() => setModal({ type: 'openshift' })}><Megaphone size={16} />Post an open shift <Plus size={14} /></button></li>
      </ul>
    </div>
  );
}
function TeamShifts() {''')
rep('''        <div className="overflow-x-auto thin-scroll">
          <table className="w-full min-w-[1080px] text-[13px]">''', '''        <><PhoneWeek L={L} staff={staff} days={days} deptColor={deptColor} setModal={setModal} /><div className="hidden md:block overflow-x-auto thin-scroll">
          <table className="w-full min-w-[1080px] text-[13px]">''')
i = s.index('<table className="w-full min-w-[1080px] text-[13px]">')
j = s.index('          </table>\n        </div>}', i)
s = s[:j] + '          </table>\n        </div></>}' + s[j + len('          </table>\n        </div>}'):]
rep('''        <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-line">
          <div className="flex items-center gap-1">
            <button className="icon-btn w-8 h-8" onClick={() => setWs(addDays(ws, -7))}''', '''        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 sm:px-5 py-3 border-b border-line">
          <div className="flex items-center gap-1">
            <button className="icon-btn w-8 h-8" onClick={() => setWs(addDays(ws, -7))}''')

# ---------- stock: cards on phones ----------
rep('''          <div className="overflow-x-auto">
            <table className="w-full text-[13.5px] min-w-[900px]">''', '''          <ul className="md:hidden divide-y divide-line">
            {prods.map(p => { const [lab, tone] = stockState(p); const pct = p.par ? Math.min(100, p.onHand / p.par * 100) : 100; return (
              <li key={p.id} className="px-4 py-3.5">
                <div className="flex items-start gap-3">
                  <button className="flex-1 text-left" onClick={() => setModal({ type: 'product', id: p.id })}><span className="block font-semibold text-ink text-[14.5px] leading-snug">{p.name}</span><span className="block text-[12.5px] text-muted tnum">{[p.sku, p.bay, money(p.price)].filter(Boolean).join(' · ')}</span></button>
                  <Pill tone={tone}>{lab === 'Out' ? 'Out of stock' : lab}</Pill>
                </div>
                <div className="flex items-center gap-2 mt-2.5">
                  <button className="icon-btn border border-line" onClick={() => actions.adjustStock(p.id, -1)} aria-label={`One less ${p.name}`}><Minus size={16} /></button>
                  <span className="tnum text-center min-w-[64px]"><b className="text-ink text-[15px]">{p.onHand}</b> <span className="text-muted text-[13px]">/ {p.par || '—'}</span></span>
                  <button className="icon-btn border border-line" onClick={() => actions.adjustStock(p.id, 1)} aria-label={`One more ${p.name}`}><Plus size={16} /></button>
                  <span className="flex-1 h-1.5 rounded-full bg-[#F2F4F7] overflow-hidden"><span className="block h-full rounded-full" style={{ width: pct + '%', background: tone === 'red' ? '#F04438' : tone === 'amber' ? '#F79009' : '#12B76A' }} /></span>
                </div>
                {(p.inbound || lab !== 'OK') && <div className="flex flex-wrap gap-2 mt-2.5">
                  {p.inbound && <button className="btn btn-ghost btn-sm" onClick={() => actions.receive(p.id)}><PackageCheck size={14} />Receive {p.inbound.qty}</button>}
                  {lab !== 'OK' && (p.taskId && L.tasks.some(t => t.id === p.taskId && t.status !== 'done')
                    ? <button className="btn btn-soft btn-sm" onClick={() => openTask(p.taskId)}>Task open</button>
                    : <button className="btn btn-ghost btn-sm" onClick={() => actions.restock(p.id)}><Plus size={14} />Restock task</button>)}
                </div>}
              </li>
            ); })}
            {!prods.length && <li><Empty icon={Search} title="No products match" /></li>}
          </ul>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-[13.5px] min-w-[900px]">''')
rep('<div className="p-3 border-b border-line"><input id="prod-q" className="inp max-w-[320px]"',
    '<div className="p-3 border-b border-line"><input id="prod-q" type="search" className="inp md:max-w-[320px]"')

# ---------- handed-off orders: a list on phones ----------
rep('''        <div className="overflow-x-auto">
          <table className="w-full text-[13.5px] min-w-[640px]">''', '''        <ul className="md:hidden divide-y divide-line">
          {done.map(o => (
            <li key={o.id}><button className="w-full flex items-center gap-3 px-4 py-3 text-left" onClick={() => openOrder(o.id)}>
              <span className="flex-1"><span className="block text-[14px] font-semibold text-ink tnum">#{o.num} · {o.customer}</span><span className="block text-[12.5px] text-muted tnum">{o.channel} · {orderItems(o)} items · {o.doneAt}</span></span>
              <span className="text-[14px] font-semibold tnum text-ink">{money(orderTotal(o))}</span>
            </button></li>
          ))}
          {!done.length && <li><Empty icon={PackageCheck} title="Nothing handed off yet today" /></li>}
        </ul>
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-[13.5px] min-w-[640px]">''')

# ---------- employee week: one compact row per day on phones ----------
rep('''<li key={d} className={`p-3 min-h-[92px] ${d === L.today ? 'bg-[#F5F8FF]' : ''}`}>
              <div className={`text-[12.5px] font-semibold ${d === L.today ? 'text-brand' : 'text-muted'}`}>{fmtDay(d)} {parseD(d).getDate()}</div>
              {sh ? <div className="mt-2 rounded-lg''', '''<li key={d} className={`px-4 py-3 sm:p-3 sm:min-h-[92px] flex items-center justify-between gap-3 sm:block ${d === L.today ? 'bg-[#F5F8FF]' : ''}`}>
              <div className={`text-[13.5px] sm:text-[12.5px] font-semibold ${d === L.today ? 'text-brand' : 'text-muted'}`}>{fmtDay(d)} {parseD(d).getDate()}</div>
              {sh ? <div className="sm:mt-2 text-right sm:text-left rounded-lg''')
rep('''off ? <div className="mt-2 text-[12.5px] font-semibold text-[#027A48]">Time off</div> : <div className="mt-2 text-[12.5px] text-faint">Off</div>}''',
    '''off ? <div className="sm:mt-2 text-[12.5px] font-semibold text-[#027A48]">Time off</div> : <div className="sm:mt-2 text-[12.5px] text-faint">Off</div>}''')

# ---------- date + time rows: date gets its own line on phones ----------
for k in ('sh', 'os'):
    rep('<div className="grid grid-cols-3 gap-3">\n          <div><label className="lbl" htmlFor="%s-date">' % k,
        '<div className="grid grid-cols-2 sm:grid-cols-3 gap-3">\n          <div className="col-span-2 sm:col-span-1"><label className="lbl" htmlFor="%s-date">' % k)

open(p, 'w', encoding='utf-8').write(s)
print('patched', p)
