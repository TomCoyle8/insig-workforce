"""Adds Training, the opening animation and the new logo mark to site/index.html (run after push_patch.py)."""
import os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
p = sys.argv[1]
s = open(p, encoding='utf-8').read()
assert 'function Training()' not in s, 'already patched'

def rep(old, new, count=1):
    global s
    assert s.count(old) >= 1, 'missing: ' + old[:90]
    s = s.replace(old, new, count)

# ---------- icons (top level, before anything uses them) ----------
rep("Minus = ic('Minus'), Sparkle = ic('Rocket');",
    "Minus = ic('Minus'), Sparkle = ic('Rocket');\n"
    "const GradCap = ic('GraduationCap'), BookOpen = ic('BookOpen'), ImageIcon = ic('Image', 'ImageIcon'), PlayCircle = ic('CirclePlay', 'PlayCircle'), Heading = ic('Heading', 'Type'), AlignLeft = ic('TextAlignStart', 'AlignLeft'), Lightbulb = ic('Lightbulb'), ListOrdered = ic('ListOrdered'), LinkIcon = ic('Link'), CircleHelp = ic('CircleHelp', 'HelpCircle'), ToggleLeft = ic('ToggleLeft'), MessageText = ic('MessageSquareText', 'MessageSquare'), CheckSquare = ic('SquareCheck', 'CheckSquare'), UserCheck = ic('UserCheck'), ArrowUp = ic('ArrowUp'), ArrowDown = ic('ArrowDown'), Eye = ic('Eye'), Upload = ic('Upload'), Award = ic('Award'), SeparatorH = ic('SeparatorHorizontal', 'Minus');")

# ---------- data ----------
rep("'sales', 'requests'];", "'sales', 'requests', 'courses', 'progress'];")

# ---------- navigation ----------
rep("{ id: 'ops', label: 'Store Inventory & Ops' }, { id: 'chat', label: 'Team Chat' },",
    "{ id: 'ops', label: 'Store Inventory & Ops' }, { id: 'training', label: 'Training' }, { id: 'chat', label: 'Team Chat' },")
rep("{ id: 'orders', label: 'Orders' }, { id: 'chat', label: 'Team Chat' },",
    "{ id: 'orders', label: 'Orders' }, { id: 'training', label: 'Training' }, { id: 'chat', label: 'Team Chat' },")
rep("me: ['My Day', TabSun], schedule: ['Schedule', TabCal] };", "me: ['My Day', TabSun], schedule: ['Schedule', TabCal], training: ['Training', GradCap] };")
rep("chat: TeamChat, me: MyDay, schedule: MySchedule }[curView];", "chat: TeamChat, me: MyDay, schedule: MySchedule, training: Training }[curView];")
rep("const setView = useCallback(v => { setViewRaw(v);", "const setView = useCallback(v => { window.dispatchEvent(new CustomEvent('insig:view', { detail: v })); setViewRaw(v);")
rep("const openItem = n => isMgr ?", "const openItem = n => n.kind === 'training' ? setView('training') : isMgr ?")
rep("{ id: 'requests', label: 'Requests and answers', sub: 'Time off and shift pickups', all: true },",
    "{ id: 'requests', label: 'Requests and answers', sub: 'Time off, shift pickups and training', all: true },")

# ---------- My Day: training to do ----------
m = re.search(r"(<PageHead title=\{`Hi, \$\{first\(me\.name\)\}`\}[^\n]*?/>)", s)
assert m, 'MyDay head'
s = s.replace(m.group(1), m.group(1) + "\n      <TrDueCard />", 1)

# ---------- actions ----------
ACTIONS = r"""
    saveCourse(co) { update(c => { const i = c.courses.findIndex(x => x.id === co.id); const prev = i >= 0 ? c.courses[i] : null;
      const keep = prev ? { status: prev.status, version: prev.version, publishedAt: prev.publishedAt, firstPublishedAt: prev.firstPublishedAt, notified: prev.notified, createdAt: prev.createdAt } : { createdAt: Date.now() };
      const next = { ...co, ...keep, updatedAt: Date.now(), updatedBy: actorRef.current }; if (i >= 0) c.courses[i] = next; else c.courses.push(next); }); },
    deleteCourse(id) { update(c => { c.courses = c.courses.filter(x => x.id !== id); c.progress = c.progress.filter(x => x.courseId !== id); }); toast('Program deleted'); },
    publishCourse(id, live) { let n = 0; update(c => { const co = c.courses.find(x => x.id === id); if (!co) return;
      if (!live) { co.status = 'draft'; return; }
      co.status = 'live'; co.version = (co.version || 0) + 1; co.publishedAt = Date.now(); if (!co.firstPublishedAt) co.firstPublishedAt = co.publishedAt;
      const told = new Set(co.notified || []); const who = trAssigned(c, co).filter(s => !told.has(s.id));
      who.forEach(s => { told.add(s.id); if (s.id === actorRef.current) return; n++; c.notifications.push({ id: uid('n'), loc: s.loc || loc, ...meta(), text: `New training for you: ${co.title}${co.due ? ` · due ${fmtDate(co.due)}` : ''}`, kind: 'training', aud: s.id, read: false }); });
      co.notified = [...told]; act(c, `Training “${co.title}” published`); });
      toast(live ? 'Published. Everyone it’s for has been told.' : 'Moved back to draft. Your team can’t see it now.'); },
    saveProgress(pr, ev) { update(c => { const i = c.progress.findIndex(x => x.id === pr.id); if (i >= 0) c.progress[i] = pr; else c.progress.push(pr);
      if (ev === 'done' || ev === 'signoff') { const co = c.courses.find(x => x.id === pr.courseId); const s = c.staff.find(x => x.id === pr.staffId); if (!co) return;
        c.notifications.push({ id: uid('n'), loc: (s && s.loc) || loc, ...meta(), text: ev === 'signoff' ? `${s ? s.name : 'Someone'} finished ${co.title} and needs your sign-off` : `${s ? s.name : 'Someone'} completed ${co.title}${pr.score != null ? ` · ${pr.score}%` : ''}`, kind: 'training', aud: 'mgr', read: false }); } }); },
    signOffTraining(pid, bid) { update(c => { const pr = c.progress.find(x => x.id === pid); if (!pr) return; const co = c.courses.find(x => x.id === pr.courseId);
      pr.signoffs = { ...(pr.signoffs || {}), [bid]: { by: actorRef.current, at: Date.now() } };
      if (co && pr.status === 'signoff' && trSignoffs(co).every(b => pr.signoffs[b.id])) { pr.status = 'done'; pr.doneAt = Date.now(); const s = c.staff.find(x => x.id === pr.staffId);
        c.notifications.push({ id: uid('n'), loc: (s && s.loc) || loc, ...meta(), text: `${co.title} is complete. ${nm(actorRef.current)} signed you off.`, kind: 'training', aud: pr.staffId, read: false }); } }); toast('Signed off'); },
    resetTraining(pid) { update(c => { c.progress = c.progress.filter(x => x.id !== pid); }); toast('Progress cleared. They can start again.'); },"""
m = re.search(r"\n    removeShift\(id\) \{[^\n]*\n", s)
assert m, 'removeShift'
s = s[:m.end() - 1] + ACTIONS + s[m.end() - 1:]

# ---------- the Training components ----------
rep("function App() {", open(os.path.join(HERE, 'training.jsx'), encoding='utf-8').read() + "\nfunction App() {")

# ---------- logo mark beside the wordmark ----------
MARK = ('<svg viewBox="195 252 634 508" width={big ? 46 : 34} height={big ? 37 : 27} aria-hidden="true" className="shrink-0">'
        '<rect x="247.5" y="347.5" width="105" height="105" rx="23.1" fill="#A9BCF5" /><path d="M195 760V577.5a105 105 0 0 1 210 0V760Z" fill="#A9BCF5" />'
        '<rect x="671.5" y="347.5" width="105" height="105" rx="23.1" fill="#A9BCF5" /><path d="M619 760V577.5a105 105 0 0 1 210 0V760Z" fill="#A9BCF5" />'
        '<rect x="444.8" y="265.6" width="134.4" height="134.4" rx="29.6" fill="#355EDC" stroke="#fff" strokeWidth="28" /><path d="M377.6 788V560a134.4 134.4 0 0 1 268.8 0V788Z" fill="#355EDC" stroke="#fff" strokeWidth="28" /></svg>')
rep("function Logo({ big }) {\n  return (\n    <svg width={big ? 170 : 122}",
    "function Logo({ big }) {\n  return (\n    <span className={`inline-flex items-center ${big ? 'gap-3' : 'gap-2'}`}>" + MARK + "\n    <svg width={big ? 170 : 122}")
i = s.index("function Logo({ big }) {"); j = s.index("    </svg>\n  );\n}", i)
s = s[:j] + "    </svg></span>\n  );\n}" + s[j + len("    </svg>\n  );\n}"):]
rep("style={big ? undefined : { width: 'clamp(92px, 28vw, 122px)', height: 'auto' }}", "style={big ? undefined : { width: 'clamp(84px, 24vw, 122px)', height: 'auto' }}")

# ---------- opening animation ----------
word = open(os.path.join(HERE, 'word_parts.txt'), encoding='utf-8').read().split('\n')
dot = word[0].replace('fill="#355EDC"', 'class="sp-dot" fill="#355EDC"')
txt = word[1].replace('<path ', '<path clip-path="url(#spWipe)" ')
SPLASH_CSS = """<style>
  #splash { position: fixed; inset: 0; z-index: 9999; background: #fff; display: grid; place-items: center; transition: opacity .42s ease; }
  #splash.sp-out { opacity: 0; pointer-events: none; }
  #splash.sp-out .sp-mark { transform: scale(1.06); }
  #splash .sp-mark { width: min(40vw, 172px); height: auto; margin-bottom: 7vh; overflow: hidden; transition: transform .42s ease; }
  #splash .sp-word { position: absolute; left: 50%; bottom: calc(44px + env(safe-area-inset-bottom)); transform: translateX(-50%); width: min(21vw, 82px); }
  #splash .sp-word svg { display: block; width: 100%; height: auto; overflow: visible; }
  #splash .sp-mark > * { transform-box: fill-box; }
  #splash .sp-body { transform-origin: 50% 100%; animation: spRise .72s cubic-bezier(.2,.9,.25,1.12) both; }
  #splash .sp-head { transform-origin: 50% 50%; animation: spDrop .55s cubic-bezier(.3,1.5,.5,1) both, spBob 2.6s ease-in-out 1.5s infinite; }
  #splash .sp-c.sp-body { animation-delay: .05s; } #splash .sp-l.sp-body { animation-delay: .2s; } #splash .sp-r.sp-body { animation-delay: .28s; }
  #splash .sp-c.sp-head { animation-delay: .42s, 1.5s; } #splash .sp-l.sp-head { animation-delay: .55s, 1.9s; } #splash .sp-r.sp-head { animation-delay: .62s, 2.3s; }
  #splash .sp-dot { transform-box: fill-box; transform-origin: 50% 100%; animation: spDotDrop .75s linear .55s both; }
  @keyframes spRise { from { transform: translateY(105%); } to { transform: none; } }
  @keyframes spDrop { from { transform: translateY(-60%) scale(.5); opacity: 0; } to { transform: none; opacity: 1; } }
  @keyframes spBob { 0%, 100% { transform: none; } 50% { transform: translateY(-7%); } }
  @keyframes spDotDrop { 0% { transform: translateY(-420%); opacity: 0; animation-timing-function: cubic-bezier(.55,0,1,.45); } 12% { opacity: 1; } 45% { transform: none; animation-timing-function: ease-out; } 52% { transform: scale(1.35, .65); animation-timing-function: cubic-bezier(.2,.6,.35,1); } 70% { transform: translateY(-150%) scale(.9, 1.1); animation-timing-function: cubic-bezier(.55,0,1,.45); } 86% { transform: none; } 91% { transform: scale(1.15, .85); } 100% { transform: none; opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { #splash *, #splash { animation: none !important; transition: none !important; } }
</style>
"""
SPLASH_HTML = ('<div id="splash" role="img" aria-label=".INSIG Workforce is opening">\n'
  '<svg class="sp-mark" viewBox="195 252 634 508" aria-hidden="true">'
  '<path class="sp-l sp-body" d="M195 760V577.5a105 105 0 0 1 210 0V760Z" fill="#A9BCF5"/><rect class="sp-l sp-head" x="247.5" y="347.5" width="105" height="105" rx="23.1" fill="#A9BCF5"/>'
  '<path class="sp-r sp-body" d="M619 760V577.5a105 105 0 0 1 210 0V760Z" fill="#A9BCF5"/><rect class="sp-r sp-head" x="671.5" y="347.5" width="105" height="105" rx="23.1" fill="#A9BCF5"/>'
  '<path class="sp-c sp-body" d="M377.6 788V560a134.4 134.4 0 0 1 268.8 0V788Z" fill="#355EDC" stroke="#fff" stroke-width="28"/><rect class="sp-c sp-head" x="444.8" y="265.6" width="134.4" height="134.4" rx="29.6" fill="#355EDC" stroke="#fff" stroke-width="28"/></svg>\n'
  '<div class="sp-word"><svg viewBox="40 364 270 70" aria-hidden="true"><defs><clipPath id="spWipe"><rect x="70" y="360" width="0" height="80"><animate attributeName="width" from="0" to="245" begin="1.25s" dur="0.6s" fill="freeze" calcMode="spline" keySplines=".3 0 .2 1" keyTimes="0;1"/></rect></clipPath></defs>'
  + dot + txt + '</svg></div>\n</div>\n'
  '<script>(function () { var gone = false; window.__splashDone = function () { if (gone) return; gone = true; var el = document.getElementById("splash"); if (!el) return;'
  ' setTimeout(function () { el.classList.add("sp-out"); setTimeout(function () { el.remove(); }, 450); }, Math.max(0, 1950 - performance.now())); }; setTimeout(window.__splashDone, 12000); })();</script>\n')
rep('</head>\n<body>\n', SPLASH_CSS + '</head>\n<body>\n' + SPLASH_HTML)
rep("  const mainRef = useRef(null);\n", "  const mainRef = useRef(null);\n  useEffect(() => { if (phase !== 'boot' && window.__splashDone) window.__splashDone(); }, [phase]);\n")

open(p, 'w', encoding='utf-8').write(s)
print('ok', len(s))

# ---------- phone bottom bar: four main screens plus More ----------
s = open(p, encoding='utf-8').read()
i = s.index("function MobileTabs() {"); j = s.index("\n}\n", i) + 3
s = s[:i] + r'''const MOBILE_MAIN = { mgr: ['command', 'orders', 'board', 'team'], emp: ['me', 'schedule', 'board', 'chat'] };
function MobileTabs() {
  const { view, setView, nav, unreadCount, isMgr } = useApp();
  const [more, setMore] = useState(false);
  const pick = MOBILE_MAIN[isMgr ? 'mgr' : 'emp'];
  const main = nav.filter(n => pick.includes(n.id)); const rest = nav.filter(n => !pick.includes(n.id));
  const restOn = rest.some(n => n.id === view);
  const restDot = rest.some(n => n.id === 'chat') && unreadCount > 0;
  useEffect(() => { setMore(false); }, [view]);
  const tab = (key, lab, I, on, onClick, dot, extra) => (
    <button key={key} onClick={onClick} aria-current={on ? 'page' : undefined} aria-label={lab} {...extra}
      className={`relative flex flex-col items-center justify-center gap-1 h-[58px] text-[11px] font-semibold transition-colors ${on ? 'text-brand' : 'text-muted'}`}>
      <span className={`absolute top-0 left-1/2 -translate-x-1/2 h-[2px] w-8 rounded-full ${on ? 'bg-brand' : 'bg-transparent'}`} />
      <span className="relative"><I size={21} strokeWidth={on ? 2.2 : 1.9} />{dot && <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#F04438] border border-white" />}</span>
      <span className="leading-none truncate max-w-full px-0.5">{lab}</span>
    </button>
  );
  return (
    <>
      {more && <div className="md:hidden fixed inset-0 z-40 bg-[#0F172A]/25 fade-in" onMouseDown={e => { if (e.target === e.currentTarget) setMore(false); }}>
        <div className="absolute left-3 right-3 bg-white rounded-2xl border border-line shadow-lift p-1.5 pop-in" style={{ bottom: 'calc(66px + env(safe-area-inset-bottom))' }} role="menu" aria-label="More screens">
          {rest.map(n => { const [, I] = TAB_SHORT[n.id] || [n.label, TabHome]; const on = view === n.id; return (
            <button key={n.id} role="menuitem" data-nav={n.id} onClick={() => { setView(n.id); setMore(false); }} className={`w-full flex items-center gap-3 h-12 px-3 rounded-xl text-left text-[15px] font-semibold ${on ? 'bg-brand-soft text-brand' : 'text-ink hover:bg-[#F9FAFB]'}`}>
              <I size={20} className={on ? 'text-brand' : 'text-muted'} /><span className="flex-1">{n.label}</span>
              {n.id === 'chat' && unreadCount > 0 && <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#F04438] text-white text-[11px] font-bold grid place-items-center tnum">{unreadCount}</span>}
            </button>
          ); })}
        </div>
      </div>}
      <nav className="md:hidden shrink-0 bg-white border-t border-line z-30 relative" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label="Main">
        <div className="grid" style={{ gridTemplateColumns: `repeat(${main.length + (rest.length ? 1 : 0)}, minmax(0, 1fr))` }}>
          {main.map(n => { const [lab, I] = TAB_SHORT[n.id] || [n.label, TabHome]; return tab(n.id, lab, I, view === n.id && !more, () => setView(n.id), n.id === 'chat' && unreadCount > 0, { 'data-nav': n.id }); })}
          {rest.length > 0 && tab('more', 'More', More, restOn || more, () => setMore(m => !m), restDot, { 'aria-expanded': more, 'aria-haspopup': 'menu' })}
        </div>
      </nav>
    </>
  );
}
''' + s[j:]
open(p, 'w', encoding='utf-8').write(s)
print('mobile tabs ok')

# ---------- top bar: short labels until the screen is very wide ----------
s = open(p, encoding='utf-8').read()
old = "                {n.label}{n.id === 'chat' && unreadCount > 0 &&"
assert old in s, 'topnav label'
s = s.replace(old, "                <span title={n.label}>{(TAB_SHORT[n.id] || [n.label])[0]}</span>{n.id === 'chat' && unreadCount > 0 &&", 1)
open(p, 'w', encoding='utf-8').write(s)
print('topnav ok')

# ---------- phone header: just the people mark ----------
s = open(p, encoding='utf-8').read()
old = 'viewBox="0 0 122 40" role="img" aria-label=".INSIG Workforce" className="shrink-0 overflow-visible">'
assert old in s, 'logo svg'
s = s.replace(old, 'viewBox="0 0 122 40" role="img" aria-label=".INSIG Workforce" className={`shrink-0 overflow-visible ${big ? \'\' : \'hidden md:block\'}`}>', 1)
open(p, 'w', encoding='utf-8').write(s)
print('logo ok')

# ---------- login tabs: one line each on phones ----------
s = open(p, encoding='utf-8').read()
old = "const TABS = [['signin', 'Sign in'], ['signup', 'Create account'], ['staff', 'Employee login']];"
assert old in s, 'tabs'
s = s.replace(old, "const TABS = [['signin', 'Sign in', 'Sign in'], ['signup', 'Create account', 'Sign up'], ['staff', 'Employee login', 'Staff code']];", 1)
old = "{TABS.map(([id, label]) => <button key={id} type=\"button\" role=\"tab\" aria-selected={tab === id} onClick={() => setTab(id)} className={`h-9 rounded-lg text-[13px] font-semibold transition"
assert old in s, 'tabs btn'
s = s.replace(old, "{TABS.map(([id, label, short]) => <button key={id} type=\"button\" role=\"tab\" aria-label={label} aria-selected={tab === id} onClick={() => setTab(id)} className={`h-10 px-1 rounded-lg text-[13px] font-semibold whitespace-nowrap transition", 1)
s = s.replace("shadow-card' : 'text-muted hover:text-ink'}`}>{label}</button>)}", "shadow-card' : 'text-muted hover:text-ink'}`}><span className=\"sm:hidden\">{short}</span><span className=\"hidden sm:inline\">{label}</span></button>)}", 1)
assert '{short}</span>' in s, 'tabs label'
open(p, 'w', encoding='utf-8').write(s)
print('auth tabs ok')
