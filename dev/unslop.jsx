/* ---------- hub pages: a short main view, with buttons that open one focused page ---------- */
function useSub(view) {
  const [sub, setSubRaw] = useState(null);
  const subRef = useRef(null); subRef.current = sub;
  useEffect(() => {
    const onView = e => { if (e.detail === view) setSubRaw(null); };
    const onPop = () => { if (subRef.current) setSubRaw(null); };
    window.addEventListener('insig:view', onView); window.addEventListener('popstate', onPop);
    return () => { window.removeEventListener('insig:view', onView); window.removeEventListener('popstate', onPop); };
  }, []);
  useEffect(() => { const m = document.querySelector('main'); if (m) m.scrollTop = 0; }, [sub]);
  const setSub = v => {
    if (v && !subRef.current) { try { history.pushState({ insigSub: v }, ''); } catch (e) {} }
    if (!v && subRef.current && history.state && history.state.insigSub) { history.back(); return; }
    setSubRaw(v);
  };
  return [sub, setSub];
}
function UsBack({ label, onClick }) {
  return <button onClick={onClick} className="inline-flex items-center gap-1 h-8 -ml-2 pl-1 pr-3 mb-2 rounded-lg text-[14px] font-medium text-muted hover:text-ink hover:bg-[#F2F4F7] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"><ChevronLeft size={18} />{label}</button>;
}
function UsSubHead({ back, onBack, title, sub, children }) {
  return <><UsBack label={back} onClick={onBack} /><PageHead title={title} sub={sub}>{children}</PageHead></>;
}
function UsHub({ children }) {
  const n = React.Children.toArray(children).filter(Boolean).length;
  return <div className="us-hub mb-6" style={{ '--n': n > 4 ? 3 : n }}>{children}</div>;
}
function UsTile({ icon: I, title, sub, n, warn, onClick }) {
  return (
    <button onClick={onClick} className="card p-4 text-left flex flex-col justify-between gap-4 min-h-[112px] hover:border-[#D0D5DD] hover:bg-[#FCFCFD] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40">
      <span className="flex items-center justify-between">
        <span className="w-9 h-9 rounded-lg bg-[#F2F4F7] text-body grid place-items-center"><I size={18} /></span>
        {n ? <span className={`text-[15px] font-semibold tnum ${warn ? 'text-[#B54708]' : 'text-ink'}`}>{n}</span> : null}
      </span>
      <span className="block">
        <span className="flex items-center gap-1 text-[15px] font-semibold text-ink">{title}<ChevronRight size={16} className="text-faint" /></span>
        <span className="block text-[13px] text-muted mt-0.5 line-clamp-2">{sub}</span>
      </span>
    </button>
  );
}
function usSetup(L) {
  const ws = mondayOf(L.today);
  const steps = [L.staff.filter(s => !s.owner).length > 0, L.shifts.some(x => x.date >= ws && x.date <= addDays(ws, 6)), L.staff.some(s => s.clock && s.clock.date === L.today), L.products.length > 0, L.tasks.length > 0, L.orders.length > 0];
  return { done: steps.filter(Boolean).length, total: steps.length, show: !L.guideHidden && steps.some(x => !x) };
}

/* ---------- team chat: a list of conversations, each opening full size ---------- */
const usWhen = (L, m) => m.date === L.today ? m.t : fmtDate(m.date);
function TeamChat() {
  const { B, L, lastRead, actor, isMgr } = useApp();
  const [open, setOpenRaw] = useState(null);
  const openRef = useRef(null); openRef.current = open;
  useEffect(() => {
    const onView = e => { if (e.detail === 'chat') setOpenRaw(null); };
    const onPop = () => { if (openRef.current) setOpenRaw(null); };
    window.addEventListener('insig:view', onView); window.addEventListener('popstate', onPop);
    return () => { window.removeEventListener('insig:view', onView); window.removeEventListener('popstate', onPop); };
  }, []);
  const setOpen = v => {
    if (v && !openRef.current) { try { history.pushState({ insigChat: v }, ''); } catch (e) {} }
    if (!v && openRef.current && history.state && history.state.insigChat) { history.back(); return; }
    setOpenRaw(v);
  };
  const posts = (B.posts || []).filter(p => p.loc === L.id).sort((a, b) => b.ts - a.ts);
  const unreadPosts = actor === 'me' ? 0 : posts.filter(p => xlReaders(L, p).some(s => s.id === actor) && !(B.acks || []).some(a => a.postId === p.id && a.staffId === actor)).length;
  const unread = c => L.messages.filter(m => m.ch === c && m.ts > (lastRead[L.id + ':' + c] || 0) && m.by !== actor).length;
  if (open === 'posts') return <div><UsBack label="Chats" onClick={() => setOpen(null)} /><XlPosts full /></div>;
  if (open) return <UsConversation ch={open} onBack={() => setOpen(null)} />;
  const rows = L.channels.map(c => {
    const ms = L.messages.filter(m => m.ch === c.id); const last = ms[ms.length - 1];
    const who = last && (last.by === 'sys' ? '' : last.by === actor ? 'You: ' : (first(sById(L, last.by)?.name) || 'Someone') + ': ');
    return { c, last, preview: last ? who + last.text.split('\n')[0] : (c.desc || 'No messages yet'), n: unread(c.id) };
  });
  return (
    <div>
      <PageHead title="Team chat" sub={`${L.name} · messages stay with this location`} />
      <div className="card overflow-hidden max-w-[880px]">
        {(posts.length > 0 || isMgr) && <UsChatRow icon={Megaphone} name="Announcements" time={posts[0] ? (posts[0].date === L.today ? posts[0].t : fmtDate(posts[0].date)) : ''} preview={posts[0] ? posts[0].title : 'Post news to the whole team'} n={unreadPosts} onClick={() => setOpen('posts')} />}
        {rows.map(r => <UsChatRow key={r.c.id} icon={r.c.id === 'handoff' ? FileText : Hash} name={r.c.name} time={r.last ? usWhen(L, r.last) : ''} preview={r.preview} n={r.n} onClick={() => setOpen(r.c.id)} />)}
      </div>
    </div>
  );
}
function UsChatRow({ icon: I, name, time, preview, n, onClick }) {
  return (
    <button onClick={onClick} className="w-full flex items-center gap-3 px-4 sm:px-5 py-3 min-h-[72px] text-left border-b border-line last:border-b-0 hover:bg-[#F9FAFB] transition-colors focus-visible:outline-none focus-visible:bg-[#F2F4F7]">
      <span className="w-11 h-11 shrink-0 rounded-full bg-brand-soft text-brand grid place-items-center"><I size={19} /></span>
      <span className="flex-1 min-w-0">
        <span className="flex items-baseline justify-between gap-3"><span className={`text-[15px] truncate ${n ? 'font-semibold text-ink' : 'font-medium text-ink'}`}>{name}</span><span className={`text-[12px] tnum shrink-0 ${n ? 'text-brand font-semibold' : 'text-faint'}`}>{time}</span></span>
        <span className="flex items-center justify-between gap-3 mt-0.5"><span className={`text-[13.5px] truncate ${n ? 'text-body' : 'text-muted'}`}>{preview}</span>{n > 0 && <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-brand text-white text-[11px] font-semibold grid place-items-center tnum shrink-0">{n}</span>}</span>
      </span>
      <ChevronRight size={16} className="text-faint shrink-0 hidden sm:block" />
    </button>
  );
}
function UsConversation({ ch, onBack }) {
  const { L, actions, markRead, actor, isMgr, setModal } = useApp();
  const [text, setText] = useState('');
  const endRef = useRef(null); const inRef = useRef(null);
  const msgs = L.messages.filter(m => m.ch === ch);
  const chan = L.channels.find(c => c.id === ch);
  useEffect(() => { markRead(ch); }, [ch, msgs.length]);
  useEffect(() => { if (endRef.current) endRef.current.scrollTop = endRef.current.scrollHeight; }, [msgs.length, ch]);
  useEffect(() => { const k = e => { if (e.key === 'Escape' && !document.querySelector('[role=dialog]')) onBack(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  const send = t => { const v = (t ?? text).trim(); if (!v) return; actions.sendMessage(ch, v); setText(''); if (inRef.current) inRef.current.focus(); };
  const items = []; let prev = null;
  msgs.forEach(m => {
    if (!prev || prev.date !== m.date) items.push({ day: m.date, id: 'd' + m.date });
    const joined = prev && prev.by === m.by && prev.date === m.date && m.by !== 'sys' && Math.abs((m.ts || 0) - (prev.ts || 0)) < 5 * 60000;
    items.push({ m, joined }); prev = m;
  });
  return (
    <div className="fixed inset-0 z-[45] bg-white flex flex-col md:static md:z-auto md:h-[calc(100dvh-128px)] md:min-h-[440px] md:rounded-2xl md:border md:border-[#EAECF0] md:shadow-card md:overflow-hidden" role="region" aria-label={`#${chan?.name || ch}`}>
      <header className="shrink-0 border-b border-line bg-white pt-[env(safe-area-inset-top)]">
        <div className="h-14 px-2 sm:px-4 flex items-center gap-2">
          <button onClick={onBack} className="inline-flex items-center gap-0.5 h-10 pl-1 pr-2 rounded-lg text-[15px] font-medium text-brand hover:bg-brand-soft transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40" aria-label="Back to chats"><ChevronLeft size={22} /><span className="hidden sm:inline">Chats</span></button>
          <span className="w-9 h-9 shrink-0 rounded-full bg-brand-soft text-brand grid place-items-center">{ch === 'handoff' ? <FileText size={17} /> : <Hash size={17} />}</span>
          <span className="flex-1 min-w-0"><span className="block text-[15px] font-semibold text-ink truncate">{chan?.name}</span>{chan?.desc && <span className="block text-[12.5px] text-muted truncate">{chan.desc}</span>}</span>
          {isMgr && ch === 'handoff' && <button className="btn btn-ghost btn-sm" onClick={() => setModal({ type: 'handoff' })}><Pencil size={14} />Write handoff</button>}
        </div>
      </header>
      <div ref={endRef} className="flex-1 overflow-y-auto overscroll-contain thin-scroll bg-[#F9FAFB] px-3 sm:px-6 py-4">
        {!msgs.length && <div className="h-full grid place-items-center"><Empty icon={MessageSquare} title="No messages yet" sub="Messages stay with this location so the next shift can read them." /></div>}
        <div className="max-w-[860px] mx-auto">
          {items.map(it => {
            if (it.day) return <div key={it.id} className="flex justify-center my-3"><span className="text-[12px] font-medium text-muted">{it.day === L.today ? 'Today' : fmtDate(it.day)}</span></div>;
            const m = it.m;
            if (m.by === 'sys') return <div key={m.id} className="flex justify-center my-2"><span className="text-[12.5px] text-muted bg-[#F2F4F7] rounded-xl px-3 py-1.5 text-center max-w-[90%] whitespace-pre-wrap">{m.text} · {m.t}</span></div>;
            const mine = m.by === actor; const s = sById(L, m.by);
            return (
              <div key={m.id} className={`flex gap-2 ${mine ? 'justify-end' : ''} ${it.joined ? 'mt-1' : 'mt-3'}`}>
                {!mine && <div className="w-8 shrink-0">{!it.joined && <Avatar s={s} size={32} />}</div>}
                <div className={`flex flex-col max-w-[78%] sm:max-w-[68%] ${mine ? 'items-end' : 'items-start'}`}>
                  {!it.joined && <div className="text-[12px] text-muted mb-1 px-1">{mine ? 'You' : (s?.name || 'Former team member')} · <span className="tnum">{m.t}</span></div>}
                  <div className={`px-3.5 py-2 text-[14.5px] leading-snug whitespace-pre-wrap break-words ${mine ? 'bg-brand text-white rounded-2xl rounded-tr-md' : 'bg-white text-ink border border-line rounded-2xl rounded-tl-md'}`}>{m.text}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="shrink-0 border-t border-line bg-white px-3 sm:px-6 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
        <div className="max-w-[860px] mx-auto">
          {ch !== 'handoff' && <div className="flex gap-2 mb-2 overflow-x-auto no-scrollbar">
            {['On my way', 'Need a hand at registers', 'Pickup shelf is full', 'Taking my break now'].map(q => <button key={q} onClick={() => send(q)} className="h-8 px-3 rounded-full border border-line text-[13px] font-medium text-body whitespace-nowrap hover:bg-[#F9FAFB] transition-colors">{q}</button>)}
          </div>}
          <form className="flex gap-2" onSubmit={e => { e.preventDefault(); send(); }}>
            <input ref={inRef} id="chat-input" className="inp h-11 rounded-full px-4" placeholder={`Message #${chan?.name || ''}`} value={text} onChange={e => setText(e.target.value)} autoComplete="off" />
            <button className="btn btn-primary h-11 w-11 p-0 rounded-full justify-center shrink-0" type="submit" aria-label="Send" disabled={!text.trim()}><Send size={17} /></button>
          </form>
        </div>
      </div>
    </div>
  );
}
function UsHandoffModal({ close }) {
  const { L, actions, actor } = useApp();
  const people = actor === 'me' ? [L.me, ...L.staff] : L.staff;
  const [ho, setHo] = useState({ out: actor, inc: '', notes: '' });
  const ld = computeLoad(L);
  const summary = `${ld.orders} open orders, ${L.tasks.filter(t => t.priority === 'urgent' && t.status !== 'done').length} urgent tasks, ${L.openShifts.filter(o => o.status !== 'filled' && o.date >= L.today).length} open shifts, ${L.equipment.filter(e => e.status === 'down').length} equipment down. Floor Load ${pctText(ld)}.`;
  const post = () => { actions.sendMessage('handoff', `Handoff ${first(sById(L, ho.out)?.name)} → ${first(sById(L, ho.inc)?.name)} at ${hhmm(L.now)}.\nOpen: ${summary}${ho.notes.trim() ? '\nNotes: ' + ho.notes.trim() : ''}`, ho.out); close(); };
  return (
    <Modal title="Shift handoff" sub="Posts to #shift-handoffs with what's open right now" onClose={close}
      footer={<><button className="btn btn-ghost" onClick={close}>Cancel</button><button className="btn btn-primary" disabled={!ho.inc} onClick={post}><Send size={15} />Post handoff</button></>}>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="lbl" htmlFor="ho-out">Outgoing lead</label><select id="ho-out" className="inp" value={ho.out} onChange={e => setHo({ ...ho, out: e.target.value })}>{people.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div><label className="lbl" htmlFor="ho-in">Incoming lead</label><select id="ho-in" className="inp" value={ho.inc} onChange={e => setHo({ ...ho, inc: e.target.value })}><option value="">Choose</option>{people.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
      </div>
      <div className="lbl mt-4">Open right now</div>
      <div className="rounded-xl bg-[#F9FAFB] border border-line p-3 text-[13.5px] text-body">{summary}</div>
      <label className="lbl mt-4" htmlFor="ho-notes">Notes</label>
      <textarea id="ho-notes" rows={4} className="inp h-auto py-2" placeholder="Anything the next lead needs to know" value={ho.notes} onChange={e => setHo({ ...ho, notes: e.target.value })} />
    </Modal>
  );
}
