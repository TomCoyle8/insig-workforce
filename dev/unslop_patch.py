"""Unslop pass + hub pages + messages-style chat. Run after extras_patch.py."""
import sys, os, re
p = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
s = open(p, encoding='utf-8').read()

def rep(a, b, n=1):
    global s
    assert a in s, 'missing: ' + a[:90]
    s = s.replace(a, b, n) if n else s.replace(a, b)

def fn_range(name):
    i = s.index('\nfunction %s() {' % name) + 1
    j = s.index('\n}\n', i) + 3
    return i, j

def edit_fn(name, f):
    global s
    i, j = fn_range(name)
    s = s[:i] + f(s[i:j]) + s[j:]

def wrap(lines, start_pat, cond, indent):
    """Wrap the element opened on the first line containing start_pat (at `indent` spaces) in {cond && ...}."""
    pad = ' ' * indent
    for k, ln in enumerate(lines):
        if start_pat in ln and ln.startswith(pad + '<'):
            break
    else:
        raise AssertionError('wrap start: ' + start_pat)
    if ln.rstrip().endswith('/>') or ln.rstrip().endswith('</div>'):
        lines[k] = pad + '{' + cond + ' && ' + ln[indent:].rstrip() + '}'
        return
    lines[k] = pad + '{' + cond + ' && ' + ln[indent:]
    for e in range(k + 1, len(lines)):
        if lines[e].startswith(pad + '</') and not lines[e].startswith(pad + ' '):
            lines[e] = lines[e].rstrip() + '}'
            return
    raise AssertionError('wrap end: ' + start_pat)

def set_line(lines, pat, new):
    for k, ln in enumerate(lines):
        if pat in ln:
            lines[k] = new(ln) if callable(new) else new
            return
    raise AssertionError('line: ' + pat)

# ---- styles: hub grid
rep("    .card { @apply bg-white border border-[#EAECF0] rounded-2xl shadow-card; }",
    "    .card { @apply bg-white border border-[#EAECF0] rounded-2xl shadow-card; }\n"
    "    .us-hub { display: grid; gap: 12px; grid-template-columns: repeat(2, minmax(0, 1fr)); }\n"
    "    @media (min-width: 1024px) { .us-hub { grid-template-columns: repeat(var(--n, 4), minmax(0, 1fr)); } }")

# ---- chat: new list + conversation (old one kept under another name, unused)
rep('\nfunction TeamChat() {', '\nfunction TeamChatOld() {')
rep('function XlPosts() {', 'function XlPosts({ full }) {')
rep("  const { B, L, isMgr, setModal } = useApp();\n  const [all, setAll] = useState(false);\n  const posts = (B.posts || []).filter(p => p.loc === L.id)",
    "  const { B, L, isMgr, setModal } = useApp();\n  const [all, setAll] = useState(!!full);\n  const posts = (B.posts || []).filter(p => p.loc === L.id)")
rep('post: XlPostModal, ', 'post: XlPostModal, handoff: UsHandoffModal, ')

# ---- Command Center: numbers, one chart, buttons for the rest
def cc(t):
    t = t.replace("const { L, setModal, openTask, openOrder, setView, setFilters } = useApp();",
                  "const { L, setModal, openTask, openOrder, setView, setFilters } = useApp();\n  const [sub, setSub] = useSub('command'); const setup = usSetup(L);", 1)
    L_ = t.split('\n')
    set_line(L_, '<PageHead title="Command Center"', lambda ln: ln.replace('<PageHead title="Command Center"', '{sub && <UsSubHead back="Command Center" onBack={() => setSub(null)} title={{ setup: \'Finish setting up\', floor: \'Floor load\', attention: \'Needs attention\', activity: \'Activity\' }[sub]} sub={L.name} />}\n      {!sub && <PageHead title="Command Center"'))
    set_line(L_, '      </PageHead>', '      </PageHead>}')
    set_line(L_, '      <CalloutBanner />', '      {!sub && <><CalloutBanner /><XlCmdAlerts /></>}')
    set_line(L_, '      <XlCmdAlerts />', '')
    set_line(L_, '      <GettingStarted />', "      {sub === 'setup' && <GettingStarted />}")
    # stats: four that matter
    wrap(L_, '<Stat label="Floor Load"', 'false', 8)
    wrap(L_, '<Stat label="Open tasks"', 'false', 8)
    set_line(L_, 'grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4 mb-6', lambda ln: ln.replace('<div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4 mb-6">', '{!sub && <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 mb-6">'))
    # close the stats grid: first 6-space </div> after it
    k = next(i for i, ln in enumerate(L_) if 'xl:grid-cols-4 gap-3 sm:gap-4 mb-6' in ln)
    e = next(i for i in range(k + 1, len(L_)) if L_[i] == '      </div>')
    L_[e] = '      </div>}\n      {!sub && <UsHub>\n        {setup.show && <UsTile icon={ListChecks} title="Finish setting up" sub={`${setup.done} of ${setup.total} done`} onClick={() => setSub(\'setup\')} />}\n        <UsTile icon={Gauge} title="Floor load" sub={`${pctText(ld)} · ${ls.label} · ${crew.length} working`} onClick={() => setSub(\'floor\')} />\n        <UsTile icon={Alert} title="Needs attention" n={att.length} warn={att.length > 0} sub={att.length ? (att[0].title || att[0].text || \'Open items\') : \'All clear\'} onClick={() => setSub(\'attention\')} />\n        <UsTile icon={Timer} title="Activity" sub={openT.length ? `${openT.length} open tasks${overdue ? ` · ${overdue} past due` : \'\'}` : \'Today on the floor\'} onClick={() => setSub(\'activity\')} />\n      </UsHub>}'
    L_ = '\n'.join(L_).split('\n')
    # charts grid: pulse on the main page, floor load in its own page
    set_line(L_, '<div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-5 mb-5">', '      <div className={sub ? \'space-y-5 mb-5\' : \'mb-5\'}>')
    wrap(L_, '<div className="card p-5 sm:p-6 xl:col-span-2">', '!sub', 8)
    wrap(L_, '<div className="card p-5 sm:p-6 flex flex-col">', "sub === 'floor'", 8)
    set_line(L_, '<div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">', '      <div className="space-y-5">')
    wrap(L_, '<div className="card p-5">', "sub === 'floor'", 8)
    wrap(L_, '<div className="card p-5">', "sub === 'attention'", 8)
    wrap(L_, '<div className="card p-5 lg:col-span-2 xl:col-span-1">', "sub === 'activity'", 8)
    t = '\n'.join(L_)
    t = t.replace('Live Floor Pulse</h2>', 'Floor today</h2>')
    t = t.replace('<Pill tone="green"><span className="w-1.5 h-1.5 rounded-full bg-[#12B76A] live-dot" />Live</Pill>', '<span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted"><span className="w-2 h-2 rounded-[2px] bg-brand" />Live</span>')
    return t
edit_fn('CommandCenter', cc)

# ---- Team & Shifts: the rota is the page
def ts(t):
    t = t.replace("const { L, setModal, actions } = useApp();", "const { L, setModal, actions } = useApp();\n  const [sub, setSub] = useSub('team');", 1)
    L_ = t.split('\n')
    set_line(L_, '<PageHead title="Team & Shifts"', lambda ln: ln.replace('<PageHead title="Team & Shifts" sub={`Week of ${fmtDate(ws)} – ${fmtDate(days[6])}`}>', '{sub && <UsSubHead back="Team & Shifts" onBack={() => setSub(null)} title={{ requests: \'Requests\', open: \'Open shifts\', clock: \'Clock board\', kudos: \'Shout-outs\' }[sub]} sub={sub === \'clock\' ? fmtLong(L.today) : L.name} />}\n      {!sub && <PageHead title="Team & Shifts" sub={`Week of ${fmtDate(ws)} – ${fmtDate(days[6])} · ${totalHrs.toFixed(1)} hrs · ${money(weekCost, 0)} labour`}>'))
    set_line(L_, "setModal({ type: 'callout' })}><UserX size={15} />Record call-out</button>", '')
    set_line(L_, "setModal({ type: 'access' })}><Users size={15} />Employee logins</button>", '')
    set_line(L_, '      </PageHead>', '      </PageHead>}')
    set_line(L_, '      <CalloutBanner />', '      {!sub && <CalloutBanner />}')
    set_line(L_, '      <RequestsCard />', "      {sub === 'requests' && (L.requests.some(r => r.status === 'pending') ? <RequestsCard /> : <div className=\"card p-5\"><Empty icon={CheckCircle} title=\"Nothing waiting\" sub=\"Time off, swaps and shift pickups show up here.\" /></div>)}")
    set_line(L_, '<div className="mb-5"><XlKudosCard compact /></div>', "      {sub === 'kudos' && <XlKudosCard />}")
    wrap(L_, '<div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">', 'false', 6)
    k = next(i for i, ln in enumerate(L_) if '<div className="card overflow-hidden mb-5">' in ln)
    L_[k] = ("      {!sub && <UsHub>\n"
             "        <UsTile icon={Clock} title=\"Requests\" n={L.requests.filter(r => r.status === 'pending').length} warn sub={L.requests.some(r => r.status === 'pending') ? 'Waiting for you' : 'Nothing waiting'} onClick={() => setSub('requests')} />\n"
             "        <UsTile icon={Megaphone} title=\"Open shifts\" n={openList.length} warn sub={openList.length ? 'Need someone' : 'Everything covered'} onClick={() => setSub('open')} />\n"
             "        <UsTile icon={Timer} title=\"Clock board\" sub={`${L.staff.filter(s => s.status === 'in').length} in · ${L.staff.filter(s => s.status === 'break').length} on break`} onClick={() => setSub('clock')} />\n"
             "        <UsTile icon={Heart} title=\"Shout-outs\" sub=\"Thank a teammate\" onClick={() => setSub('kudos')} />\n"
             "        <UsTile icon={KeyRound} title=\"Employee logins\" sub=\"Codes and passwords\" onClick={() => setModal({ type: 'access' })} />\n"
             "        <UsTile icon={UserX} title=\"Record call-out\" sub=\"Someone can’t make it\" onClick={() => setModal({ type: 'callout' })} />\n"
             "      </UsHub>}\n"
             + L_[k])
    L_ = '\n'.join(L_).split('\n')
    wrap(L_, '<div className="card overflow-hidden mb-5">', '!sub', 6)
    set_line(L_, '<div className="grid grid-cols-1 xl:grid-cols-2 gap-5">', '      <div>')
    wrap(L_, '<div className="card p-5">', "sub === 'open'", 8)
    wrap(L_, '<div className="card p-5">', "sub === 'clock'", 8)
    t = '\n'.join(L_)
    return t.replace('<Plus size={16} />Assign Shift</button>', '<Plus size={16} />Assign shift</button>')
edit_fn('TeamShifts', ts)

# ---- My Day: clock and next shift, buttons for the rest
def md(t):
    t = t.replace("const { L, actor, actions, setView } = useApp();", "const { L, actor, actions, setView } = useApp();\n  const [sub, setSub] = useSub('me');", 1)
    t = t.replace("const checklist = L.checklists", "const checksDue = L.equipment.filter(e => !(e.last && e.last.date === L.today)).length;\n  const checklist = L.checklists", 1)
    L_ = t.split('\n')
    set_line(L_, '<PageHead title={`Hi, ${first(me.name)}`}', lambda ln: ln.replace('<PageHead title={`Hi, ${first(me.name)}`}', '{sub ? <UsSubHead back="My day" onBack={() => setSub(null)} title={{ tasks: \'My tasks\', orders: \'My orders\', checks: \'Checks due today\', kudos: \'Shout-outs\' }[sub]} sub={fmtLong(L.today)} /> : <PageHead title="My day"').rstrip()[:-2] + ' />}')
    set_line(L_, '      <XlMustRead />', '      {!sub && <XlMustRead />}')
    set_line(L_, '      <TrDueCard />', '      {!sub && <TrDueCard />}')
    set_line(L_, '      <XlChecksDue />', "      {sub === 'checks' && (checksDue ? <XlChecksDue /> : <div className=\"card p-5\"><Empty icon={CheckCircle} title=\"All checked\" sub=\"Every piece of equipment has a reading today.\" /></div>)}")
    gi = [i for i, ln in enumerate(L_) if ln.startswith('      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5')]
    assert len(gi) == 2, gi
    L_[gi[0]] = "      <div className={sub ? '' : 'grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 mb-6'}>\n      <div className={sub ? '' : 'contents'}>"
    L_[gi[1]] = "      <div className={sub ? '' : 'contents'}>"
    L_ = '\n'.join(L_).split('\n')
    wrap(L_, '<div className="card p-5 sm:p-6 lg:col-span-1 flex flex-col">', '!sub', 8)
    wrap(L_, '<div className="card p-5 sm:p-6 lg:col-span-2">', "sub === 'tasks'", 8)
    wrap(L_, '<div className="card p-5 lg:col-span-2">', "sub === 'orders'", 8)
    wrap(L_, '<div className="card p-5">', '!sub', 8)
    k = next(i for i, ln in enumerate(L_) if '<div className="mt-5"><XlKudosCard /></div>' in ln)
    L_[k] = ("      </div>\n      {sub === 'kudos' && <XlKudosCard />}\n"
             "      {!sub && <UsHub>\n"
             "        <UsTile icon={ListChecks} title=\"My tasks\" n={myTasks.length} sub={myTasks.length ? (myTasks[0].title || 'Assigned to you') : `${openTasks.length} open to pick up`} onClick={() => setSub('tasks')} />\n"
             "        <UsTile icon={Package} title=\"My orders\" n={myOrders.length} sub={myOrders.length ? 'Assigned to you' : `${openOrders.length} waiting for someone`} onClick={() => setSub('orders')} />\n"
             "        <UsTile icon={Thermo} title=\"Checks due\" n={checksDue} warn sub={checksDue ? 'Equipment to check today' : 'All checked today'} onClick={() => setSub('checks')} />\n"
             "        <UsTile icon={Heart} title=\"Shout-outs\" sub=\"Thanks from the team\" onClick={() => setSub('kudos')} />\n"
             "      </UsHub>}")
    return '\n'.join(L_)
edit_fn('MyDay', md)

# ---- Stock: the item list is the page, the rest are buttons
def st(t):
    L_ = t.split('\n')
    set_line(L_, '<PageHead title="Store Inventory & Ops"', lambda ln: "      {tab !== 'stock' && <UsBack label=\"Stock\" onClick={() => setTab('stock')} />}\n" + ln.replace('<PageHead title="Store Inventory & Ops" sub="Stock on the floor, equipment, daily checklists and incidents">', "<PageHead title={tab === 'stock' ? 'Stock & checks' : tabs.find(x => x[0] === tab)[1]} sub={tab === 'stock' ? 'Stock on the floor, with equipment, checklists and incidents a tap away' : L.name}>"))
    k = next(i for i, ln in enumerate(L_) if ln.startswith('      <div className="flex gap-1 mb-5 border-b border-line overflow-x-auto no-scrollbar">'))
    assert L_[k + 2] == '      </div>', L_[k + 2]
    L_[k] = ("      {tab === 'stock' && <UsHub>\n"
             "        <UsTile icon={Thermo} title=\"Equipment checks\" n={eqIssues} warn sub={eqIssues ? 'Need attention' : `${L.equipment.length} items, all fine`} onClick={() => setTab('equip')} />\n"
             "        <UsTile icon={ClipboardCheck} title=\"Checklists\" sub={`${L.checklists.length} lists · opening, closing and more`} onClick={() => setTab('check')} />\n"
             "        <UsTile icon={Flag} title=\"Incident log\" n={openInc} warn sub={openInc ? 'Open incidents' : 'Nothing open'} onClick={() => setTab('inc')} />\n"
             "      </UsHub>}")
    L_[k + 1] = ''; L_[k + 2] = ''
    return '\n'.join(L_)
edit_fn('InventoryOps', st)
rep("const [tab, setTab] = useState('stock');", "const [tab, setTabRaw] = useState('stock');\n  const [usSub, setUsSub] = useSub('ops'); useEffect(() => { if (!usSub) setTabRaw('stock'); }, [usSub]);\n  const setTab = v => { setTabRaw(v); setUsSub(v === 'stock' ? null : v); };")

# ---- quieter type, words and motion across the app
s = re.sub(r'(?<=[\s"`\'])font-bold(?=[\s"`\'])', 'font-semibold', s)
s = s.replace('shadow transition-all', 'shadow transition-[left]')
s = s.replace('transition-all', 'transition')
for a, b in [('Auto-Balance Floor', 'Balance the floor'), ('Rebalance Tasks', 'Rebalance tasks'), ("label: 'Store Inventory & Ops'", "label: 'Stock & checks'"),
             ("title: 'Store Inventory & Ops'", "title: 'Stock & checks'"), ("label: 'Team Chat'", "label: 'Team chat'")]:
    s = s.replace(a, b)

s = s.replace('\nfunction App() {', '\n' + open(os.path.join(here, 'unslop.jsx'), encoding='utf-8').read() + '\nfunction App() {', 1)
open(p, 'w', encoding='utf-8').write(s)
print('unslop ok', len(s))
