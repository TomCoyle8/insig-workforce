/* ---------- Training: programs managers build, employees complete ---------- */
const TR_BLOCKS = {
  heading: { label: 'Heading', icon: Heading, group: 'content', make: () => ({ text: '' }) },
  text: { label: 'Text', icon: AlignLeft, group: 'content', make: () => ({ text: '' }) },
  image: { label: 'Image', icon: ImageIcon, group: 'content', make: () => ({ url: '', caption: '' }) },
  video: { label: 'Video', icon: PlayCircle, group: 'content', make: () => ({ url: '' }) },
  callout: { label: 'Tip or warning', icon: Lightbulb, group: 'content', make: () => ({ tone: 'tip', text: '' }) },
  steps: { label: 'Numbered steps', icon: ListOrdered, group: 'content', make: () => ({ items: ['', ''] }) },
  link: { label: 'Link or document', icon: LinkIcon, group: 'content', make: () => ({ url: '', label: '' }) },
  divider: { label: 'Divider', icon: SeparatorH, group: 'content', make: () => ({}) },
  choice: { label: 'Multiple choice', icon: CircleHelp, group: 'check', make: () => ({ q: '', options: ['', '', ''], correct: [0], multi: false, explain: '' }) },
  truefalse: { label: 'True or false', icon: ToggleLeft, group: 'check', make: () => ({ q: '', answer: true, explain: '' }) },
  short: { label: 'Written answer', icon: MessageText, group: 'check', make: () => ({ q: '' }) },
  ack: { label: 'Read and agree', icon: CheckSquare, group: 'check', make: () => ({ text: 'I have read and understood this, and I will follow it.', sign: false }) },
  signoff: { label: 'Manager sign-off', icon: UserCheck, group: 'check', make: () => ({ text: '' }) },
};
const TR_TONES = { tip: { label: 'Tip', bg: '#EFF4FF', border: '#B2CCFF', fg: '#1D4ED8', icon: Lightbulb }, warn: { label: 'Warning', bg: '#FFFAEB', border: '#FEDF89', fg: '#B54708', icon: Alert }, info: { label: 'Note', bg: '#F9FAFB', border: '#EAECF0', fg: '#344054', icon: FileText } };
const trBlock = (type, extra) => ({ id: uid('k'), type, ...TR_BLOCKS[type].make(), ...(extra || {}) });
const trPage = (title = '', blocks = []) => ({ id: uid('pg'), title, blocks });
const trAll = co => (co.pages || []).flatMap(p => p.blocks || []);
const trGraded = co => trAll(co).filter(b => b.type === 'choice' || b.type === 'truefalse');
const trSignoffs = co => trAll(co).filter(b => b.type === 'signoff');
const trMinutes = co => Math.max(1, Math.round(trAll(co).reduce((a, b) => a + (b.type === 'text' ? String(b.text || '').split(/\s+/).length / 180 : b.type === 'steps' ? (b.items || []).length * 0.15 : b.type === 'video' ? 3 : ['choice', 'truefalse', 'short'].includes(b.type) ? 0.5 : 0.15), 0)));
const trAssigned = (B, co) => (B.staff || []).filter(s => (!co.locs || !co.locs.length || co.locs.includes(s.loc)) && (
  !co.assign || co.assign.mode === 'all' ? !s.owner : co.assign.mode === 'roles' ? !s.owner && (co.assign.roles || []).includes(s.role) : (co.assign.people || []).includes(s.id)));
const trProg = (B, co, sid) => (B.progress || []).find(p => p.courseId === co.id && p.staffId === sid);
const trCorrect = (b, a) => b.type === 'truefalse' ? a === b.answer : b.type === 'choice' ? Array.isArray(a) && a.length === (b.correct || []).length && a.every(x => b.correct.includes(x)) : null;
const trOverdue = (co, p, today) => !!co.due && today > co.due && (!p || p.status !== 'done');
const TR_STATUS = { todo: ['Not started', 'gray'], progress: ['In progress', 'blue'], failed: ['Not passed yet', 'red'], signoff: ['Needs sign-off', 'amber'], done: ['Completed', 'green'] };
const trStatus = p => (p ? p.status : 'todo') || 'todo';
const trProblems = co => {
  const out = [];
  if (!String(co.title || '').trim()) out.push('Give the program a name.');
  if (!trAll(co).length) out.push('Add at least one block to a page.');
  trAll(co).forEach(b => {
    if (b.type === 'choice') { const opts = (b.options || []).filter(o => String(o).trim()); if (!String(b.q || '').trim()) out.push('A multiple-choice question has no question text.'); else if (opts.length < 2) out.push(`“${b.q}” needs at least two answers.`); else if (!(b.correct || []).length) out.push(`“${b.q}” has no correct answer ticked.`); }
    if (b.type === 'truefalse' && !String(b.q || '').trim()) out.push('A true-or-false question has no statement.');
    if (b.type === 'short' && !String(b.q || '').trim()) out.push('A written-answer question has no question text.');
    if (b.type === 'signoff' && !String(b.text || '').trim()) out.push('A manager sign-off doesn’t say what to check.');
    if (b.type === 'image' && !b.url) out.push('An image block has no picture yet.');
    if (b.type === 'video' && !b.url) out.push('A video block has no link yet.');
  });
  return [...new Set(out)];
};
const trVideo = url => {
  const u = String(url || '').trim(); let m;
  if ((m = u.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/))) return { kind: 'frame', src: `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0` };
  if ((m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/))) return { kind: 'frame', src: `https://player.vimeo.com/video/${m[1]}` };
  if (/^https:\/\/.+\.(mp4|webm|mov)(\?.*)?$/i.test(u)) return { kind: 'file', src: u };
  return null;
};
const trSafeUrl = u => /^https:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '';
async function trUpload(file, bizId) {
  if (!file || !/^image\//.test(file.type)) throw new Error('Choose a photo or picture file.');
  const src = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That picture couldn’t be opened. Try a JPG or PNG.')); i.src = src; });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.82));
    const path = `${bizId}/${uid('img')}.jpg`;
    const { error } = await sb.storage.from('training').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
    if (error) throw new Error(error.message || 'The picture couldn’t be uploaded.');
    return sb.storage.from('training').getPublicUrl(path).data.publicUrl;
  } finally { URL.revokeObjectURL(src); }
}

/* starting points a manager can edit */
const TR_TEMPLATES = [
  { key: 'blank', title: 'Blank program', desc: 'Start from an empty page.', make: () => ({ title: '', desc: '', pages: [trPage('Introduction')] }) },
  { key: 'induction', title: 'New starter induction', desc: 'Welcome, first week, safety basics and a short quiz.', make: () => ({
    title: 'New starter induction', desc: 'Everything you need for your first week with us.',
    pages: [
      trPage('Welcome to the team', [trBlock('heading', { text: 'Welcome aboard' }), trBlock('text', { text: 'We’re glad you’re here. This short program covers how the store runs, who to ask for help, and the safety basics everyone needs on day one.\n\nIt takes about ten minutes. You can stop at any time and pick up where you left off.' }), trBlock('callout', { tone: 'tip', text: 'Your manager’s name and number are in Team Chat. If you’re ever unsure, ask. Nobody expects you to know everything in week one.' })]),
      trPage('Your first week', [trBlock('steps', { items: ['Clock in on the app when you arrive, and clock out when you leave.', 'Check My Day for the tasks and orders assigned to you.', 'Read the pinned messages in Team Chat.', 'Shadow a shift lead for your first two shifts.', 'Ask your manager to show you the fire exits and the first aid kit.'] }), trBlock('text', { text: 'Shift swaps and time off are requested in **My Schedule**. You’ll get an alert when your manager answers.' })]),
      trPage('Safety basics', [trBlock('text', { text: '- Keep walkways and fire exits clear at all times.\n- Clean up spills straight away, or block them off and tell someone.\n- Never lift something heavier than you can manage. Ask for help or use a trolley.\n- Report every accident or near miss, however small.' }), trBlock('callout', { tone: 'warn', text: 'If the fire alarm sounds, stop what you’re doing and leave by the nearest exit. Don’t go back for belongings.' })]),
      trPage('Quick check', [
        trBlock('choice', { q: 'You see a spill in an aisle. What should you do first?', options: ['Carry on and mention it at the end of your shift', 'Clean it up, or block it off and tell someone', 'Wait for a customer to report it'], correct: [1], explain: 'Spills cause slips. Deal with them straight away.' }),
        trBlock('truefalse', { q: 'You should report a near miss even if nobody got hurt.', answer: true, explain: 'Near misses show us what to fix before someone does get hurt.' }),
        trBlock('ack', { text: 'I have read the induction and I will follow the safety rules.', sign: true }),
      ]),
    ] }) },
  { key: 'till', title: 'Till and cash handling', desc: 'Opening a till, refunds, cash-up, and a manager check.', make: () => ({
    title: 'Till and cash handling', desc: 'How we take payments, give refunds and cash up.',
    pages: [
      trPage('Taking payment', [trBlock('steps', { items: ['Greet the customer and scan every item.', 'Tell them the total before they pay.', 'For cash, count the change back into their hand.', 'Offer a receipt every time.'] }), trBlock('callout', { tone: 'warn', text: 'Never leave a till open or unattended. Lock the screen when you step away.' })]),
      trPage('Refunds', [trBlock('text', { text: 'Refunds need a receipt or proof of purchase. Refunds over **€50** need a manager to approve them on the till.\n\nRefund to the same card or method the customer paid with.' })]),
      trPage('Check and sign-off', [
        trBlock('choice', { q: 'A customer wants a €70 refund with a receipt. What do you do?', options: ['Refund it straight away in cash', 'Ask a manager to approve it on the till', 'Refuse the refund'], correct: [1], explain: 'Refunds over €50 need a manager’s approval.' }),
        trBlock('truefalse', { q: 'It’s fine to leave your till open for a minute if you stay nearby.', answer: false, explain: 'Lock the till every time you step away.' }),
        trBlock('signoff', { text: 'Cashed up a till correctly with a manager watching' }),
      ]),
    ] }) },
  { key: 'food', title: 'Food safety basics', desc: 'Handwashing, fridge temperatures and allergens.', make: () => ({
    title: 'Food safety basics', desc: 'The habits that keep our customers safe.',
    pages: [
      trPage('Clean hands', [trBlock('steps', { items: ['Wet your hands with warm water.', 'Use soap and scrub for at least 20 seconds, including between your fingers.', 'Rinse and dry with a clean paper towel.'] }), trBlock('text', { text: 'Wash your hands before handling food, after breaks, after touching raw food, bins or money, and after using the toilet.' })]),
      trPage('Keep it cold', [trBlock('text', { text: 'Check the fridge and freezer readings when the app asks, and log them under **Equipment checks**. If a reading is out of range, tell a manager straight away.' }), trBlock('callout', { tone: 'warn', text: 'If you’re not sure food has been kept cold, don’t sell it. Ask a manager.' })]),
      trPage('Allergens', [trBlock('text', { text: 'If a customer asks about allergens, never guess. Check the label or ask a manager. Keep allergen-free items separate and use clean utensils.' }),
        trBlock('choice', { q: 'A customer asks if a sandwich contains nuts and you’re not sure. What do you say?', options: ['“It should be fine.”', '“Let me check the label or ask my manager.”', '“Nothing here has nuts.”'], correct: [1], explain: 'Never guess about allergens. A wrong answer can be dangerous.' }),
        trBlock('ack', { text: 'I understand the food safety rules and will follow them.', sign: false })]),
    ] }) },
];

/* text with **bold**, paragraphs and "- " lists */
function TrInline({ s }) {
  return String(s).split(/(\*\*[^*]+\*\*)/g).map((p, i) => p.length > 4 && p.startsWith('**') && p.endsWith('**') ? <strong key={i} className="font-semibold text-ink">{p.slice(2, -2)}</strong> : <React.Fragment key={i}>{p}</React.Fragment>);
}
function TrText({ text, className = '' }) {
  const paras = String(text || '').split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);
  return (
    <div className={`space-y-3 ${className}`}>
      {paras.flatMap((p, i) => { const groups = []; p.split('\n').forEach(l => { const li = /^\s*[-•*]\s+/.test(l); const g = groups[groups.length - 1]; if (g && g.li === li) g.lines.push(l); else groups.push({ li, lines: [l] }); });
        return groups.map((g, k) => g.li ? <ul key={i + '-' + k} className="list-disc pl-5 space-y-1.5">{g.lines.map((l, j) => <li key={j}><TrInline s={l.replace(/^\s*[-•*]\s+/, '')} /></li>)}</ul>
          : <p key={i + '-' + k}>{g.lines.map((l, j) => <React.Fragment key={j}>{j > 0 && <br />}<TrInline s={l} /></React.Fragment>)}</p>); })}
    </div>
  );
}
function TrBar({ value, tone = '#2563EB', className = '' }) {
  return <div className={`h-1.5 rounded-full bg-[#EAECF0] overflow-hidden ${className}`}><div className="h-full rounded-full transition-all duration-500" style={{ width: Math.max(0, Math.min(100, value)) + '%', background: tone }} /></div>;
}

/* a content block as the learner sees it */
function TrContent({ b }) {
  if (b.type === 'heading') return <h2 className="text-[20px] sm:text-[22px] font-bold tracking-tight text-ink leading-snug">{b.text}</h2>;
  if (b.type === 'text') return <TrText text={b.text} className="text-[15.5px] leading-relaxed text-body" />;
  if (b.type === 'divider') return <hr className="border-line" />;
  if (b.type === 'image') return b.url ? <figure><img src={b.url} alt={b.caption || ''} className="w-full rounded-xl border border-line bg-[#F9FAFB]" loading="lazy" />{b.caption && <figcaption className="text-[13px] text-muted mt-2">{b.caption}</figcaption>}</figure> : null;
  if (b.type === 'video') { const v = trVideo(b.url); if (!v) return b.url ? <a className="text-brand font-semibold underline" href={trSafeUrl(b.url)} target="_blank" rel="noopener noreferrer">Watch the video</a> : null;
    return <div className="rounded-xl overflow-hidden border border-line bg-black aspect-video">{v.kind === 'frame' ? <iframe src={v.src} title="Training video" className="w-full h-full" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen loading="lazy" /> : <video src={v.src} controls playsInline className="w-full h-full" />}</div>; }
  if (b.type === 'callout') { const t = TR_TONES[b.tone] || TR_TONES.tip; const I = t.icon; return <div className="flex gap-3 p-4 rounded-xl border" style={{ background: t.bg, borderColor: t.border }}><I size={18} className="shrink-0 mt-0.5" style={{ color: t.fg }} /><TrText text={b.text} className="text-[14.5px] leading-relaxed text-ink" /></div>; }
  if (b.type === 'steps') return <ol className="space-y-2.5">{(b.items || []).filter(x => String(x).trim()).map((x, i) => <li key={i} className="flex gap-3"><span className="w-7 h-7 rounded-full bg-brand-soft text-brand text-[13px] font-bold grid place-items-center shrink-0 tnum">{i + 1}</span><span className="text-[15px] leading-relaxed text-body pt-0.5"><TrInline s={x} /></span></li>)}</ol>;
  if (b.type === 'link') { const u = trSafeUrl(b.url); return u ? <a href={u} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-3.5 rounded-xl border border-line hover:border-[#B2CCFF] hover:bg-[#F9FAFB] transition"><span className="w-9 h-9 rounded-lg bg-brand-soft text-brand grid place-items-center shrink-0"><LinkIcon size={17} /></span><span className="flex-1"><span className="block text-[14.5px] font-semibold text-ink truncate">{b.label || 'Open link'}</span><span className="block text-[12.5px] text-muted truncate">{u.replace(/^https:\/\//, '')}</span></span><ArrowRight size={16} className="text-faint" /></a> : null; }
  return null;
}

/* a question or check as the learner sees it */
function TrCheck({ b, n, a, done, onAnswer, onCheck }) {
  const box = 'rounded-2xl border p-4 sm:p-5';
  if (b.type === 'choice' || b.type === 'truefalse') {
    const opts = b.type === 'truefalse' ? ['True', 'False'] : (b.options || []).map(String);
    const picked = b.type === 'truefalse' ? (a === true ? [0] : a === false ? [1] : []) : (a || []);
    const right = b.type === 'truefalse' ? [b.answer ? 0 : 1] : (b.correct || []);
    const ok = done && trCorrect(b, done.a);
    const tap = i => { if (done) return; if (b.type === 'truefalse') onAnswer(i === 0); else if (b.multi) onAnswer(picked.includes(i) ? picked.filter(x => x !== i) : [...picked, i].sort()); else onAnswer([i]); };
    return (
      <div className={`${box} ${done ? (ok ? 'border-[#ABEFC6] bg-[#F6FEF9]' : 'border-[#FECDCA] bg-[#FFFBFA]') : 'border-line bg-white'}`}>
        <div className="text-[12.5px] font-semibold text-muted mb-1">Question {n}{b.type === 'choice' && b.multi ? ' · choose all that apply' : ''}</div>
        <div className="text-[16px] font-semibold text-ink leading-snug">{b.q}</div>
        <div className="mt-3.5 space-y-2" role={b.multi ? 'group' : 'radiogroup'} aria-label={b.q}>
          {opts.map((o, i) => { if (b.type === 'choice' && !o.trim()) return null; const on = picked.includes(i); const isRight = done && right.includes(i); const isWrong = done && on && !right.includes(i);
            return (
              <button key={i} type="button" role={b.multi ? 'checkbox' : 'radio'} aria-checked={on} disabled={!!done} onClick={() => tap(i)}
                className={`w-full flex items-center gap-3 min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left text-[15px] transition ${isRight ? 'border-[#47CD89] bg-[#ECFDF3] text-[#05603A] font-semibold' : isWrong ? 'border-[#F97066] bg-[#FEF3F2] text-[#B42318]' : on ? 'border-[#2563EB] bg-[#EFF4FF] text-ink font-semibold' : 'border-[#D0D5DD] bg-white text-body hover:border-[#98A2B3]'}`}>
                <span className={`w-5 h-5 shrink-0 grid place-items-center border-2 ${b.multi ? 'rounded-md' : 'rounded-full'} ${isRight ? 'border-[#12B76A] bg-[#12B76A] text-white' : isWrong ? 'border-[#F04438] bg-[#F04438] text-white' : on ? 'border-[#2563EB] bg-[#2563EB] text-white' : 'border-[#D0D5DD]'}`}>{(on || isRight) && (isWrong ? <X size={12} strokeWidth={3} /> : <Check size={12} strokeWidth={3} />)}</span>
                <span className="flex-1">{o}</span>
              </button>
            ); })}
        </div>
        {done ? <div className="mt-3.5 flex gap-2 text-[14px]">{ok ? <CheckCircle size={18} className="text-[#12B76A] shrink-0" /> : <Alert size={18} className="text-[#F04438] shrink-0" />}<div><span className={`font-semibold ${ok ? 'text-[#05603A]' : 'text-[#B42318]'}`}>{ok ? 'Correct.' : 'Not quite.'}</span>{b.explain && <span className="text-body"> {b.explain}</span>}</div></div>
          : <button type="button" className="btn btn-primary mt-3.5" disabled={!picked.length} onClick={onCheck}>Check answer</button>}
      </div>
    );
  }
  if (b.type === 'short') return (
    <div className={`${box} border-line bg-white`}>
      <label className="block"><span className="block text-[12.5px] font-semibold text-muted mb-1">Question {n} · written answer</span><span className="block text-[16px] font-semibold text-ink leading-snug mb-3">{b.q}</span>
        <textarea className="inp h-auto py-2.5 min-h-[96px] leading-relaxed" value={a || ''} onChange={e => onAnswer(e.target.value)} placeholder="Type your answer" maxLength={2000} /></label>
      <div className="text-[12.5px] text-muted mt-1.5">Your manager can read this answer.</div>
    </div>
  );
  if (b.type === 'ack') { const v = a || {}; return (
    <div className={`${box} ${v.ok ? 'border-[#ABEFC6] bg-[#F6FEF9]' : 'border-line bg-white'}`}>
      <button type="button" role="checkbox" aria-checked={!!v.ok} onClick={() => onAnswer({ ...v, ok: !v.ok })} className="w-full flex items-start gap-3 text-left">
        <span className={`mt-0.5 w-6 h-6 rounded-md border-2 grid place-items-center shrink-0 ${v.ok ? 'bg-[#12B76A] border-[#12B76A] text-white' : 'border-[#D0D5DD] bg-white'}`}>{v.ok && <Check size={15} strokeWidth={3} />}</span>
        <span className="text-[15px] font-medium text-ink leading-snug">{b.text}</span>
      </button>
      {b.sign && <label className="block mt-3.5"><span className="lbl">Type your full name to sign</span><input className="inp" value={v.name || ''} onChange={e => onAnswer({ ...v, name: e.target.value })} autoComplete="name" /></label>}
    </div>
  ); }
  if (b.type === 'signoff') return (
    <div className={`${box} border-[#FEDF89] bg-[#FFFCF5] flex gap-3`}>
      <UserCheck size={20} className="text-[#B54708] shrink-0 mt-0.5" />
      <div><div className="text-[15px] font-semibold text-ink">Manager sign-off: {b.text}</div><div className="text-[13.5px] text-body mt-1">A manager checks this with you in person and signs it off in the app. You can keep going.</div>{done && done.by && <div className="text-[13px] font-semibold text-[#027A48] mt-1.5">Signed off</div>}</div>
    </div>
  );
  return null;
}
const trNeeds = (b, a, done) => b.type === 'choice' || b.type === 'truefalse' ? !!done : b.type === 'short' ? !!String(a || '').trim() : b.type === 'ack' ? !!(a && a.ok && (!b.sign || String(a.name || '').trim().length > 1)) : true;

/* the learner's view of a program, full screen */
function TrPlayer({ co, preview, onClose }) {
  const { B, actor, actions, L } = useApp();
  const prev = preview ? null : trProg(B, co, actor);
  const graded = trGraded(co), signs = trSignoffs(co);
  const fresh = () => ({ id: `${co.id}_${actor}`, courseId: co.id, staffId: actor, loc: (L.me && L.me.loc) || L.id, version: co.version || 1, status: 'progress', page: 0, answers: {}, checked: {}, attempts: 1, startedAt: Date.now() });
  const [p, setP] = useState(() => prev ? structuredClone(prev) : null);
  const [page, setPage] = useState(-1);
  const scrollRef = useRef(null);
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; }, [page]);
  useEffect(() => { const h = e => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);
  const save = (np, ev) => { setP(np); if (!preview) actions.saveProgress(np, ev); };
  const pages = co.pages || [];
  const total = pages.length;
  const cur = page >= 0 && page < total ? pages[page] : null;
  const ans = (p && p.answers) || {}, chk = (p && p.checked) || {};
  const setAns = (bid, v) => setP(x => ({ ...x, answers: { ...x.answers, [bid]: v } }));
  const check = b => setP(x => ({ ...x, checked: { ...x.checked, [b.id]: { a: x.answers[b.id], ok: trCorrect(b, x.answers[b.id]) } } }));
  const qNum = {}; let qn = 0; pages.forEach(pg => (pg.blocks || []).forEach(b => { if (['choice', 'truefalse', 'short'].includes(b.type)) qNum[b.id] = ++qn; }));
  const start = () => { if (p && p.status === 'progress') { setPage(Math.min(p.page || 0, total - 1)); return; } const np = fresh(); setP(np); if (!preview) actions.saveProgress(np); setPage(0); };
  const ready = cur ? (cur.blocks || []).every(b => trNeeds(b, ans[b.id], chk[b.id])) : false;
  const next = () => {
    if (page < total - 1) { const np = { ...p, page: page + 1 }; save(np); setPage(page + 1); return; }
    const right = graded.filter(b => chk[b.id] && chk[b.id].ok).length;
    const score = graded.length ? Math.round(right / graded.length * 100) : null;
    const pass = score == null || score >= (co.passMark || 0);
    const signed = signs.every(b => p.signoffs && p.signoffs[b.id]);
    const status = !pass ? 'failed' : signs.length && !signed ? 'signoff' : 'done';
    const np = { ...p, page: total, score, status, finishedAt: Date.now(), doneAt: status === 'done' ? Date.now() : null, best: Math.max(p.best || 0, score || 0) };
    save(np, status); setPage(total);
  };
  const back = () => setPage(x => Math.max(-1, x - 1));
  const pct = page < 0 ? 0 : page >= total ? 100 : Math.round(page / total * 100);
  const st = trStatus(p);
  const signer = id => { const s = (B.staff || []).find(x => x.id === id); return s ? s.name : 'a manager'; };
  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col fade-in" role="dialog" aria-modal="true" aria-label={co.title}>
      <div className="shrink-0 border-b border-line" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="h-14 flex items-center gap-2 px-2 sm:px-4">
          <button className="icon-btn" onClick={onClose} aria-label="Close training"><X size={20} /></button>
          <div className="flex-1 min-w-0"><div className="text-[14.5px] font-semibold text-ink truncate">{co.title || 'Untitled program'}</div><div className="text-[12px] text-muted tnum">{page < 0 ? `${total} page${total === 1 ? '' : 's'} · about ${trMinutes(co)} min` : page >= total ? 'Finished' : `Page ${page + 1} of ${total}`}</div></div>
          {preview && <Pill tone="amber">Preview</Pill>}
        </div>
        <TrBar value={pct} className="rounded-none h-1" />
      </div>
      <div ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain thin-scroll">
        <div className="max-w-[680px] mx-auto px-4 sm:px-6 py-6 sm:py-10">
          {page < 0 && (
            <div className="pop-in">
              <div className="w-14 h-14 rounded-2xl bg-brand-soft text-brand grid place-items-center mb-5"><GradCap size={28} /></div>
              <h1 className="text-[26px] sm:text-[30px] font-bold tracking-tight text-ink leading-tight" style={{ textWrap: 'balance' }}>{co.title || 'Untitled program'}</h1>
              {co.desc && <p className="text-[15.5px] text-body mt-2 leading-relaxed">{co.desc}</p>}
              <div className="flex flex-wrap gap-2 mt-5">
                <Pill tone="gray"><BookOpen size={12} />{total} page{total === 1 ? '' : 's'}</Pill><Pill tone="gray"><Clock size={12} />About {trMinutes(co)} min</Pill>
                {graded.length > 0 && <Pill tone="gray"><CircleHelp size={12} />{graded.length} question{graded.length === 1 ? '' : 's'} · pass at {co.passMark || 0}%</Pill>}
                {co.due && <Pill tone={trOverdue(co, p, L.today) ? 'red' : 'gray'}><Clock size={12} />Due {fmtDate(co.due)}</Pill>}
              </div>
              {preview && <p className="text-[13.5px] text-muted mt-5">This is how your team sees it. Nothing you answer here is saved.</p>}
              {(st === 'done' || st === 'signoff') && p && <div className="mt-6"><TrResultCard co={co} p={p} signer={signer} /></div>}
              {st === 'failed' && p && <p className="mt-6 text-[14px] text-body">Last time you scored <b className="text-ink">{p.score}%</b>. You need {co.passMark}% to pass. Have another go.</p>}
            </div>
          )}
          {cur && (
            <div className="space-y-6 pop-in" key={cur.id}>
              {cur.title && <div className="text-[13px] font-semibold text-brand">{cur.title}</div>}
              {(cur.blocks || []).map(b => TR_BLOCKS[b.type] && TR_BLOCKS[b.type].group === 'check'
                ? <TrCheck key={b.id} b={b} n={qNum[b.id]} a={ans[b.id]} done={b.type === 'signoff' ? (p && p.signoffs && p.signoffs[b.id]) : chk[b.id]} onAnswer={v => setAns(b.id, v)} onCheck={() => check(b)} />
                : <TrContent key={b.id} b={b} />)}
              {!(cur.blocks || []).length && <p className="text-[14px] text-muted">This page is empty.</p>}
            </div>
          )}
          {page >= total && p && (
            <div className="pop-in text-center">
              <TrResultCard co={co} p={p} signer={signer} big />
            </div>
          )}
        </div>
      </div>
      <div className="shrink-0 border-t border-line bg-white" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="max-w-[680px] mx-auto px-4 sm:px-6 py-3 flex items-center gap-2">
          {page < 0 && <>
            <div className="flex-1" />
            {(st === 'todo' || st === 'progress') && <button className="btn btn-primary h-11 px-6" onClick={start} disabled={!total}>{st === 'progress' && p && p.page > 0 ? 'Continue where you left off' : 'Start'}<ArrowRight size={16} /></button>}
            {st === 'failed' && <button className="btn btn-primary h-11 px-6" onClick={() => { const np = { ...fresh(), attempts: (p.attempts || 1) + 1, signoffs: p.signoffs || {}, best: p.best || 0 }; save(np); setPage(0); }}><RotateCcw size={16} />Try again</button>}
            {(st === 'done' || st === 'signoff') && <button className="btn btn-ghost h-11" onClick={() => setPage(0)}><Eye size={16} />Look back through it</button>}
          </>}
          {cur && <>
            <button className="btn btn-ghost h-11" onClick={back}><ChevronLeft size={16} />Back</button>
            <div className="flex-1 text-[12.5px] text-muted text-center hidden sm:block">{!ready && (p && p.status === 'progress' || preview) ? 'Answer everything on this page to continue' : ''}</div>
            <div className="flex-1 sm:hidden" />
            {p && p.status !== 'progress' && !preview
              ? <button className="btn btn-primary h-11 px-5" onClick={() => setPage(page < total - 1 ? page + 1 : -1)}>{page < total - 1 ? 'Next' : 'Done'}<ArrowRight size={16} /></button>
              : <button className="btn btn-primary h-11 px-5" disabled={!ready} onClick={next}>{page < total - 1 ? 'Continue' : 'Finish'}<ArrowRight size={16} /></button>}
          </>}
          {page >= total && <><div className="flex-1" />
            {p && p.status === 'failed' && <button className="btn btn-ghost h-11" onClick={() => { const np = { ...fresh(), attempts: (p.attempts || 1) + 1, signoffs: p.signoffs || {}, best: p.best || 0 }; save(np); setPage(0); }}><RotateCcw size={16} />Try again</button>}
            <button className="btn btn-primary h-11 px-6" onClick={onClose}>Close</button></>}
        </div>
      </div>
    </div>
  );
}
function TrResultCard({ co, p, signer, big }) {
  const ok = p.status === 'done', wait = p.status === 'signoff', fail = p.status === 'failed';
  const signs = trSignoffs(co);
  return (
    <div className={`rounded-2xl border p-5 sm:p-6 ${big ? 'text-center' : ''} ${ok ? 'border-[#ABEFC6] bg-[#F6FEF9]' : wait ? 'border-[#FEDF89] bg-[#FFFCF5]' : 'border-[#FECDCA] bg-[#FFFBFA]'}`}>
      <div className={`${big ? 'mx-auto w-16 h-16 mb-4' : 'w-11 h-11 mb-3'} rounded-full grid place-items-center ${ok ? 'bg-[#DCFAE6] text-[#079455]' : wait ? 'bg-[#FEF0C7] text-[#B54708]' : 'bg-[#FEE4E2] text-[#D92D20]'}`}>{ok ? <Award size={big ? 32 : 22} /> : wait ? <UserCheck size={big ? 30 : 21} /> : <RotateCcw size={big ? 28 : 20} />}</div>
      <div className={`${big ? 'text-[24px]' : 'text-[18px]'} font-bold tracking-tight text-ink`}>{ok ? 'Training complete' : wait ? 'Nearly there' : 'Not passed yet'}</div>
      <div className="text-[14.5px] text-body mt-1.5 leading-relaxed">
        {p.score != null && <>You scored <b className="text-ink tnum">{p.score}%</b>{fail ? `. You need ${co.passMark}% to pass, so have another look and try again.` : '. '}</>}
        {wait && 'A manager still needs to sign off the practical part with you.'}
        {ok && `Finished ${p.doneAt ? fmtDate(dstr(new Date(p.doneAt))) : ''}.`}
      </div>
      {signs.length > 0 && !fail && <ul className={`mt-3 space-y-1 text-[13.5px] ${big ? 'inline-block text-left' : ''}`}>{signs.map(b => { const s = p.signoffs && p.signoffs[b.id]; return <li key={b.id} className="flex items-center gap-2">{s ? <CheckCircle size={15} className="text-[#12B76A]" /> : <Clock size={15} className="text-[#F79009]" />}<span className="text-body">{b.text}{s ? ` · signed off by ${signer(s.by)}` : ' · waiting'}</span></li>; })}</ul>}
    </div>
  );
}

/* a learner's list of their own programs */
function TrMyList({ heading }) {
  const { B, actor, L } = useApp();
  const [open, setOpen] = useState(null);
  const mine = (B.courses || []).filter(co => co.status === 'live' && trAssigned(B, co).some(s => s.id === actor));
  const todo = mine.filter(co => trStatus(trProg(B, co, actor)) !== 'done').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const done = mine.filter(co => trStatus(trProg(B, co, actor)) === 'done');
  const openCo = open && (B.courses || []).find(c => c.id === open);
  if (heading && !mine.length) return null;
  return (
    <div className={heading ? 'mb-8' : ''}>
      {heading && <h2 className="text-[16px] font-semibold text-ink mb-3">{heading}</h2>}
      {!mine.length && <div className="card"><Empty icon={GradCap} title="No training for you yet" sub="When your manager gives you training, it shows up here and you get an alert." /></div>}
      {todo.length > 0 && <>
        {!heading && <div className="sec-label mb-2">To do · {todo.length}</div>}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4 mb-6">
          {todo.map(co => { const p = trProg(B, co, actor); const st = trStatus(p); const pct = st === 'progress' && p ? Math.round((p.page || 0) / Math.max(1, co.pages.length) * 100) : st === 'signoff' ? 100 : 0; const late = trOverdue(co, p, L.today);
            return (
              <button key={co.id} onClick={() => setOpen(co.id)} className="card p-5 text-left hover:border-[#B2CCFF] hover:shadow-lift transition flex flex-col">
                <div className="flex items-start gap-3"><span className="w-10 h-10 rounded-xl bg-brand-soft text-brand grid place-items-center shrink-0"><GradCap size={20} /></span>
                  <div className="flex-1"><div className="text-[15px] font-semibold text-ink leading-snug">{co.title}</div><div className="text-[12.5px] text-muted mt-0.5">{co.pages.length} page{co.pages.length === 1 ? '' : 's'} · about {trMinutes(co)} min</div></div></div>
                {co.desc && <p className="text-[13.5px] text-body mt-3 line-clamp-2">{co.desc}</p>}
                <div className="mt-auto pt-4"><TrBar value={pct} tone={st === 'signoff' ? '#F79009' : st === 'failed' ? '#F04438' : '#2563EB'} />
                  <div className="flex items-center justify-between mt-2.5 gap-2"><Pill tone={late ? 'red' : TR_STATUS[st][1]}>{late ? `Overdue · ${fmtDate(co.due)}` : st === 'todo' && co.due ? `Due ${fmtDate(co.due)}` : TR_STATUS[st][0]}</Pill>
                    <span className="text-[13.5px] font-semibold text-brand flex items-center gap-1">{st === 'todo' ? 'Start' : st === 'progress' ? 'Continue' : st === 'failed' ? 'Try again' : 'View'}<ArrowRight size={14} /></span></div></div>
              </button>
            ); })}
        </div>
      </>}
      {done.length > 0 && !heading && <>
        <div className="sec-label mb-2">Completed · {done.length}</div>
        <div className="card divide-y divide-[#EAECF0]">
          {done.map(co => { const p = trProg(B, co, actor); return (
            <button key={co.id} onClick={() => setOpen(co.id)} className="w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-[#F9FAFB] first:rounded-t-2xl last:rounded-b-2xl">
              <span className="w-9 h-9 rounded-full bg-[#DCFAE6] text-[#079455] grid place-items-center shrink-0"><Award size={18} /></span>
              <span className="flex-1"><span className="block text-[14.5px] font-semibold text-ink">{co.title}</span><span className="block text-[12.5px] text-muted tnum">{p.doneAt ? `Completed ${fmtDate(dstr(new Date(p.doneAt)))}` : 'Completed'}{p.score != null ? ` · ${p.score}%` : ''}</span></span>
              <ChevronRight size={16} className="text-faint" />
            </button>
          ); })}
        </div>
      </>}
      {openCo && <TrPlayer co={openCo} onClose={() => setOpen(null)} />}
    </div>
  );
}

/* small card for My Day */
function TrDueCard() {
  const { B, actor, setView, L } = useApp();
  const todo = (B.courses || []).filter(co => co.status === 'live' && trAssigned(B, co).some(s => s.id === actor) && !['done', 'signoff'].includes(trStatus(trProg(B, co, actor))));
  if (!todo.length) return null;
  const late = todo.filter(co => trOverdue(co, trProg(B, co, actor), L.today)).length;
  return (
    <button onClick={() => setView('training')} className={`w-full card p-4 mb-5 flex items-center gap-3 text-left hover:shadow-lift transition ${late ? 'border-[#FECDCA]' : 'border-[#B2CCFF]'}`}>
      <span className={`w-10 h-10 rounded-xl grid place-items-center shrink-0 ${late ? 'bg-[#FEF3F2] text-[#D92D20]' : 'bg-brand-soft text-brand'}`}><GradCap size={20} /></span>
      <span className="flex-1"><span className="block text-[14.5px] font-semibold text-ink">{todo.length === 1 ? todo[0].title : `${todo.length} training programs to do`}</span><span className="block text-[12.5px] text-muted">{late ? `${late} overdue. ` : ''}Takes a few minutes on your phone.</span></span>
      <span className="text-[13.5px] font-semibold text-brand flex items-center gap-1">Open<ArrowRight size={14} /></span>
    </button>
  );
}

/* builder: one block's editor */
function TrField({ label, children, hint }) {
  return <label className="block"><span className="lbl">{label}</span>{children}{hint && <span className="block text-[12px] text-muted mt-1">{hint}</span>}</label>;
}
function TrBlockEdit({ b, idx, count, onChange, onMove, onDup, onDel, bizId }) {
  const { toast } = useApp();
  const def = TR_BLOCKS[b.type]; const I = def.icon;
  const set = patch => onChange({ ...b, ...patch });
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const upload = async f => { if (!f) return; setBusy(true); try { set({ url: await trUpload(f, bizId) }); } catch (e) { toast(e.message || 'Upload failed', 'warn'); } setBusy(false); };
  const v = b.type === 'video' && b.url ? trVideo(b.url) : null;
  return (
    <div className={`card p-4 sm:p-5 ${def.group === 'check' ? 'border-l-[3px] border-l-[#2563EB]' : ''}`}>
      <div className="flex items-center gap-2 mb-3">
        <span className="w-7 h-7 rounded-lg bg-[#F2F4F7] text-[#475467] grid place-items-center shrink-0"><I size={15} /></span>
        <span className="flex-1 text-[13px] font-semibold text-ink">{def.label}</span>
        <button className="icon-btn w-8 h-8" disabled={idx === 0} onClick={() => onMove(-1)} aria-label="Move up"><ArrowUp size={15} /></button>
        <button className="icon-btn w-8 h-8" disabled={idx === count - 1} onClick={() => onMove(1)} aria-label="Move down"><ArrowDown size={15} /></button>
        <button className="icon-btn w-8 h-8" onClick={onDup} aria-label="Duplicate block"><Copy size={15} /></button>
        <button className="icon-btn w-8 h-8 hover:text-[#B42318]" onClick={onDel} aria-label="Delete block"><Trash size={15} /></button>
      </div>
      {b.type === 'heading' && <input className="inp text-[16px] font-semibold" value={b.text} onChange={e => set({ text: e.target.value })} placeholder="Section heading" aria-label="Heading" />}
      {(b.type === 'text' || b.type === 'callout') && <>
        {b.type === 'callout' && <div className="flex gap-1.5 mb-2.5">{Object.entries(TR_TONES).map(([k, t]) => <button key={k} type="button" onClick={() => set({ tone: k })} className={`chip ${b.tone === k ? 'border-[#2563EB] bg-[#EFF4FF] text-[#1D4ED8]' : 'border-[#D0D5DD] text-body bg-white'}`}>{t.label}</button>)}</div>}
        <textarea className="inp h-auto py-2.5 min-h-[110px] leading-relaxed" value={b.text} onChange={e => set({ text: e.target.value })} placeholder={b.type === 'text' ? 'Write the information here.' : 'What should they keep in mind?'} aria-label="Text" />
        <div className="text-[12px] text-muted mt-1.5">Leave a blank line between paragraphs. Start lines with “- ” for a list, and wrap words in **two stars** for bold.</div>
      </>}
      {b.type === 'image' && <>
        {b.url ? <div className="relative"><img src={b.url} alt="" className="w-full max-h-[320px] object-contain rounded-xl border border-line bg-[#F9FAFB]" /><button className="btn btn-ghost btn-sm absolute top-2 right-2" onClick={() => set({ url: '' })}><X size={14} />Remove</button></div>
          : <div className="rounded-xl border-2 border-dashed border-[#D0D5DD] p-5 text-center" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); upload(e.dataTransfer.files[0]); }}>
              <ImageIcon size={22} className="mx-auto text-faint" />
              <div className="text-[13.5px] text-body mt-2">Drop a photo here, or</div>
              <button type="button" className="btn btn-soft mt-2.5" disabled={busy} onClick={() => fileRef.current && fileRef.current.click()}><Upload size={15} />{busy ? 'Uploading…' : 'Choose a photo'}</button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => { upload(e.target.files[0]); e.target.value = ''; }} />
              <div className="text-[12px] text-muted mt-3">Or paste a link to a picture:</div>
              <input className="inp mt-1.5" placeholder="https://…" onBlur={e => { const u = trSafeUrl(e.target.value); if (u) set({ url: u }); else if (e.target.value.trim()) toast('Use a link that starts with https://', 'warn'); }} aria-label="Picture link" />
            </div>}
        <input className="inp mt-2.5" value={b.caption} onChange={e => set({ caption: e.target.value })} placeholder="Caption (optional)" aria-label="Caption" />
      </>}
      {b.type === 'video' && <>
        <input className="inp" value={b.url} onChange={e => set({ url: e.target.value.trim() })} placeholder="Paste a YouTube or Vimeo link" aria-label="Video link" />
        <div className={`text-[12px] mt-1.5 ${b.url && !v ? 'text-[#B42318]' : 'text-muted'}`}>{b.url && !v ? 'That link can’t be played here. It will show as a link to open instead.' : 'YouTube, Vimeo, or a direct link to an .mp4 file. Unlisted YouTube videos work too.'}</div>
        {v && <div className="mt-2.5 max-w-[360px]"><TrContent b={b} /></div>}
      </>}
      {b.type === 'steps' && <div className="space-y-2">
        {(b.items || []).map((x, i) => <div key={i} className="flex items-center gap-2"><span className="w-6 text-[13px] font-bold text-muted text-right tnum">{i + 1}.</span><input className="inp" value={x} onChange={e => set({ items: b.items.map((y, j) => j === i ? e.target.value : y) })} placeholder={`Step ${i + 1}`} aria-label={`Step ${i + 1}`} /><button className="icon-btn" disabled={b.items.length < 2} onClick={() => set({ items: b.items.filter((_, j) => j !== i) })} aria-label={`Remove step ${i + 1}`}><X size={15} /></button></div>)}
        <button className="btn btn-ghost btn-sm" onClick={() => set({ items: [...(b.items || []), ''] })}><Plus size={14} />Add step</button>
      </div>}
      {b.type === 'link' && <div className="grid sm:grid-cols-2 gap-2.5"><input className="inp" value={b.label} onChange={e => set({ label: e.target.value })} placeholder="Button text, e.g. Staff handbook" aria-label="Link text" /><input className="inp" value={b.url} onChange={e => set({ url: e.target.value.trim() })} placeholder="https://…" aria-label="Link address" /></div>}
      {b.type === 'divider' && <hr className="border-line" />}
      {b.type === 'choice' && <div className="space-y-2.5">
        <input className="inp font-medium" value={b.q} onChange={e => set({ q: e.target.value })} placeholder="Question" aria-label="Question" />
        <div className="text-[12.5px] text-muted">Tick the correct answer{b.multi ? 's' : ''}.</div>
        {(b.options || []).map((o, i) => { const on = (b.correct || []).includes(i); return (
          <div key={i} className="flex items-center gap-2">
            <button type="button" role={b.multi ? 'checkbox' : 'radio'} aria-checked={on} aria-label={`Answer ${i + 1} is correct`} onClick={() => set({ correct: b.multi ? (on ? b.correct.filter(x => x !== i) : [...b.correct, i].sort()) : [i] })} className={`w-6 h-6 shrink-0 grid place-items-center border-2 ${b.multi ? 'rounded-md' : 'rounded-full'} ${on ? 'border-[#12B76A] bg-[#12B76A] text-white' : 'border-[#D0D5DD] bg-white'}`}>{on && <Check size={13} strokeWidth={3} />}</button>
            <input className="inp" value={o} onChange={e => set({ options: b.options.map((y, j) => j === i ? e.target.value : y) })} placeholder={`Answer ${i + 1}`} aria-label={`Answer ${i + 1}`} />
            <button className="icon-btn" disabled={b.options.length <= 2} onClick={() => set({ options: b.options.filter((_, j) => j !== i), correct: (b.correct || []).filter(x => x !== i).map(x => x > i ? x - 1 : x) })} aria-label={`Remove answer ${i + 1}`}><X size={15} /></button>
          </div>
        ); })}
        <div className="flex flex-wrap items-center gap-2">
          {b.options.length < 8 && <button className="btn btn-ghost btn-sm" onClick={() => set({ options: [...b.options, ''] })}><Plus size={14} />Add answer</button>}
          <label className="inline-flex items-center gap-2 text-[13px] text-body ml-auto"><input type="checkbox" className="w-4 h-4 accent-[#2563EB]" checked={!!b.multi} onChange={e => set({ multi: e.target.checked, correct: e.target.checked ? b.correct : (b.correct || []).slice(0, 1) })} />More than one is correct</label>
        </div>
        <input className="inp" value={b.explain} onChange={e => set({ explain: e.target.value })} placeholder="Why this is the answer (shown after they answer, optional)" aria-label="Explanation" />
      </div>}
      {b.type === 'truefalse' && <div className="space-y-2.5">
        <input className="inp font-medium" value={b.q} onChange={e => set({ q: e.target.value })} placeholder="Statement, e.g. Fire exits can be blocked for a few minutes." aria-label="Statement" />
        <div className="flex items-center gap-2"><span className="text-[13px] text-body">The correct answer is</span>{[true, false].map(x => <button key={String(x)} type="button" onClick={() => set({ answer: x })} className={`chip ${b.answer === x ? 'border-[#12B76A] bg-[#ECFDF3] text-[#027A48]' : 'border-[#D0D5DD] text-body bg-white'}`}>{x ? 'True' : 'False'}</button>)}</div>
        <input className="inp" value={b.explain} onChange={e => set({ explain: e.target.value })} placeholder="Why (shown after they answer, optional)" aria-label="Explanation" />
      </div>}
      {b.type === 'short' && <><input className="inp font-medium" value={b.q} onChange={e => set({ q: e.target.value })} placeholder="Question, e.g. What would you do if a customer became aggressive?" aria-label="Question" /><div className="text-[12px] text-muted mt-1.5">Not marked. You can read every answer in the program’s results.</div></>}
      {b.type === 'ack' && <><textarea className="inp h-auto py-2.5 min-h-[70px]" value={b.text} onChange={e => set({ text: e.target.value })} aria-label="Statement to agree to" />
        <label className="inline-flex items-center gap-2 text-[13px] text-body mt-2.5"><input type="checkbox" className="w-4 h-4 accent-[#2563EB]" checked={!!b.sign} onChange={e => set({ sign: e.target.checked })} />Ask them to type their name as a signature</label></>}
      {b.type === 'signoff' && <><input className="inp font-medium" value={b.text} onChange={e => set({ text: e.target.value })} placeholder="What a manager checks in person, e.g. Operates the baler safely" aria-label="What to check" /><div className="text-[12px] text-muted mt-1.5">The program only counts as complete once a manager signs this off in the results.</div></>}
    </div>
  );
}
function TrAddBlock({ onAdd }) {
  const groups = [['content', 'Information'], ['check', 'Questions and checks']];
  return (
    <div className="rounded-2xl border border-dashed border-[#D0D5DD] p-3 sm:p-4 bg-[#FCFCFD]">
      {groups.map(([g, label]) => <div key={g} className="mb-2 last:mb-0">
        <div className="text-[12px] font-semibold text-muted mb-1.5 px-1">{label}</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {Object.entries(TR_BLOCKS).filter(([, d]) => d.group === g).map(([k, d]) => { const I = d.icon; return (
            <button key={k} type="button" onClick={() => onAdd(k)} className="flex items-center gap-2 h-10 px-2.5 rounded-lg bg-white border border-line text-[13px] font-medium text-ink hover:border-[#84ADFF] hover:text-brand transition"><I size={15} className="shrink-0 text-muted" /><span className="truncate">{d.label}</span></button>
          ); })}
        </div>
      </div>)}
    </div>
  );
}

/* builder: the whole program */
function TrBuilder({ initial, onClose }) {
  const { B, actions, toast, role } = useApp();
  const [d, setD] = useState(() => structuredClone(initial));
  const [pi, setPi] = useState(0);
  const [preview, setPreview] = useState(false);
  const [saved, setSaved] = useState(true);
  const [problems, setProblems] = useState(null);
  const latest = useRef(d); latest.current = d;
  const dirty = useRef(false);
  const skip = useRef(true);
  useEffect(() => { if (skip.current) { skip.current = false; return; } dirty.current = true; setSaved(false); const t = setTimeout(() => { actions.saveCourse(latest.current); dirty.current = false; setSaved(true); }, 700); return () => clearTimeout(t); }, [d]);
  useEffect(() => () => { if (dirty.current) actions.saveCourse(latest.current); }, []);
  const edit = fn => setD(x => { const n = structuredClone(x); fn(n); return n; });
  const page = d.pages[Math.min(pi, d.pages.length - 1)];
  const P = Math.min(pi, d.pages.length - 1);
  const roles = [...new Set((B.staff || []).filter(s => !s.owner).map(s => s.role).filter(Boolean))].sort();
  const people = (B.staff || []).slice().sort((a, b) => a.name.localeCompare(b.name));
  const assigned = trAssigned(B, d);
  const live = d.status === 'live';
  const publish = () => { const pr = trProblems(d); if (pr.length) { setProblems(pr); return; } setProblems(null); actions.saveCourse(latest.current); dirty.current = false; setSaved(true); actions.publishCourse(d.id, true); setD(x => ({ ...x, status: 'live' })); skip.current = true; };
  const moveBlock = (i, dir) => edit(n => { const bl = n.pages[P].blocks; const j = i + dir; if (j < 0 || j >= bl.length) return; [bl[i], bl[j]] = [bl[j], bl[i]]; });
  const movePage = (i, dir) => { edit(n => { const j = i + dir; if (j < 0 || j >= n.pages.length) return; [n.pages[i], n.pages[j]] = [n.pages[j], n.pages[i]]; }); setPi(i + dir); };
  const setAssign = patch => edit(n => { n.assign = { mode: 'all', roles: [], people: [], ...(n.assign || {}), ...patch }; });
  const a = d.assign || { mode: 'all' };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <button className="btn btn-ghost" onClick={onClose}><ChevronLeft size={16} />Training</button>
        <span className="text-[12.5px] text-muted flex items-center gap-1.5 ml-1">{saved ? <><Cloud size={14} />Saved</> : 'Saving…'}</span>
        <div className="flex-1" />
        <Pill tone={live ? 'green' : 'gray'}>{live ? 'Live' : 'Draft'}</Pill>
        <button className="btn btn-ghost" onClick={() => setPreview(true)} disabled={!trAll(d).length}><Eye size={16} />Preview</button>
        {!live && <button className="btn btn-primary" onClick={publish}><Send size={15} />Publish</button>}
        {live && <button className="btn btn-primary" onClick={publish}><Send size={15} />Update and notify new people</button>}
      </div>
      {problems && <div className="card p-4 mb-5 border-[#FECDCA] bg-[#FFFBFA]"><div className="flex items-center gap-2 text-[14px] font-semibold text-[#B42318]"><Alert size={16} />Fix these before publishing</div><ul className="list-disc pl-6 mt-2 space-y-1 text-[13.5px] text-body">{problems.map(x => <li key={x}>{x}</li>)}</ul></div>}
      <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_300px] gap-5 items-start">
        <aside className="lg:sticky lg:top-0">
          <div className="sec-label mb-2 px-1">Pages</div>
          <div className="flex lg:flex-col gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1 pb-1">
            {d.pages.map((pg, i) => (
              <button key={pg.id} onClick={() => setPi(i)} className={`shrink-0 lg:w-full flex items-center gap-2 h-10 px-3 rounded-lg text-left text-[13.5px] font-medium border transition ${i === P ? 'bg-brand-soft border-[#B2CCFF] text-brand' : 'bg-white border-line text-ink hover:bg-[#F9FAFB]'}`}>
                <span className="tnum text-[12px] font-bold opacity-60">{i + 1}</span><span className="truncate max-w-[160px]">{pg.title || 'Untitled page'}</span><span className="ml-auto text-[11.5px] text-muted tnum hidden lg:inline">{pg.blocks.length}</span>
              </button>
            ))}
            <button onClick={() => { edit(n => { n.pages.push(trPage('')); }); setPi(d.pages.length); }} className="shrink-0 lg:w-full flex items-center gap-2 h-10 px-3 rounded-lg text-[13.5px] font-medium text-muted hover:text-brand hover:bg-[#F9FAFB]"><Plus size={15} />Add page</button>
          </div>
        </aside>
        <section className="min-w-0 space-y-3">
          <div className="card p-4 sm:p-5">
            <input className="w-full text-[22px] sm:text-[24px] font-bold tracking-tight text-ink bg-transparent outline-none placeholder:text-[#98A2B3]" value={d.title} onChange={e => edit(n => { n.title = e.target.value; })} placeholder="Program name" aria-label="Program name" />
            <textarea className="w-full mt-1 text-[14.5px] text-body bg-transparent outline-none resize-none placeholder:text-[#98A2B3]" rows={2} value={d.desc || ''} onChange={e => edit(n => { n.desc = e.target.value; })} placeholder="What it covers, in a sentence (optional)" aria-label="Description" />
          </div>
          <div className="flex items-center gap-2 pt-2">
            <input className="inp font-semibold" value={page.title} onChange={e => edit(n => { n.pages[P].title = e.target.value; })} placeholder={`Page ${P + 1} title`} aria-label="Page title" />
            <button className="icon-btn" disabled={P === 0} onClick={() => movePage(P, -1)} aria-label="Move page earlier"><ArrowUp size={16} /></button>
            <button className="icon-btn" disabled={P === d.pages.length - 1} onClick={() => movePage(P, 1)} aria-label="Move page later"><ArrowDown size={16} /></button>
            <button className="icon-btn hover:text-[#B42318]" disabled={d.pages.length < 2} onClick={() => { if (page.blocks.length && !confirm(`Delete “${page.title || 'this page'}” and its ${page.blocks.length} block${page.blocks.length === 1 ? '' : 's'}?`)) return; edit(n => { n.pages.splice(P, 1); }); setPi(Math.max(0, P - 1)); }} aria-label="Delete page"><Trash size={16} /></button>
          </div>
          {page.blocks.map((b, i) => <TrBlockEdit key={b.id} b={b} idx={i} count={page.blocks.length} bizId={B.meta.id}
            onChange={nb => edit(n => { n.pages[P].blocks[i] = nb; })} onMove={dir => moveBlock(i, dir)}
            onDup={() => edit(n => { n.pages[P].blocks.splice(i + 1, 0, { ...structuredClone(b), id: uid('k') }); })} onDel={() => edit(n => { n.pages[P].blocks.splice(i, 1); })} />)}
          {!page.blocks.length && <p className="text-[13.5px] text-muted px-1">This page is empty. Add information, a picture or a question below.</p>}
          <TrAddBlock onAdd={t => edit(n => { n.pages[P].blocks.push(trBlock(t)); })} />
          {P < d.pages.length - 1 ? <button className="btn btn-ghost w-full" onClick={() => setPi(P + 1)}>Next page<ArrowRight size={15} /></button>
            : <button className="btn btn-ghost w-full" onClick={() => { edit(n => { n.pages.push(trPage('')); }); setPi(d.pages.length); }}><Plus size={15} />Add another page</button>}
        </section>
        <aside className="lg:col-span-2 xl:col-span-1 space-y-4 xl:sticky xl:top-0">
          <div className="card p-4 sm:p-5 space-y-4">
            <div className="text-[15px] font-semibold text-ink">Settings</div>
            <div>
              <span className="lbl">Who needs to do it</span>
              <div className="flex flex-wrap gap-1.5">{[['all', 'Everyone'], ['roles', 'By role'], ['people', 'Pick people']].map(([k, l]) => <button key={k} type="button" onClick={() => setAssign({ mode: k })} className={`chip ${a.mode === k ? 'border-[#2563EB] bg-[#EFF4FF] text-[#1D4ED8]' : 'border-[#D0D5DD] text-body bg-white'}`}>{l}</button>)}</div>
              {a.mode === 'roles' && <div className="mt-2.5 flex flex-wrap gap-1.5">{roles.length ? roles.map(r => { const on = (a.roles || []).includes(r); return <button key={r} type="button" onClick={() => setAssign({ roles: on ? a.roles.filter(x => x !== r) : [...(a.roles || []), r] })} className={`chip ${on ? 'border-[#2563EB] bg-[#EFF4FF] text-[#1D4ED8]' : 'border-[#D0D5DD] text-body bg-white'}`}>{on && <Check size={13} />}{r}</button>; }) : <span className="text-[13px] text-muted">Add people to your team first.</span>}</div>}
              {a.mode === 'people' && <div className="mt-2.5 max-h-[220px] overflow-y-auto thin-scroll -mx-1 px-1 space-y-0.5">{people.map(s => { const on = (a.people || []).includes(s.id); return (
                <label key={s.id} className="flex items-center gap-2.5 py-1.5 cursor-pointer"><input type="checkbox" className="w-4 h-4 accent-[#2563EB]" checked={on} onChange={() => setAssign({ people: on ? a.people.filter(x => x !== s.id) : [...(a.people || []), s.id] })} /><Avatar s={s} size={26} /><span className="text-[13.5px] text-ink flex-1 truncate">{s.name}</span><span className="text-[12px] text-muted truncate">{s.role}</span></label>
              ); })}</div>}
              <div className="text-[12.5px] text-muted mt-2">{assigned.length} {assigned.length === 1 ? 'person' : 'people'} will be asked to do this{a.mode === 'all' ? ' (everyone except the owner)' : ''}.</div>
            </div>
            {B.locations.length > 1 && <div>
              <span className="lbl">Locations</span>
              <div className="flex flex-wrap gap-1.5"><button type="button" onClick={() => edit(n => { n.locs = []; })} className={`chip ${!(d.locs || []).length ? 'border-[#2563EB] bg-[#EFF4FF] text-[#1D4ED8]' : 'border-[#D0D5DD] text-body bg-white'}`}>All</button>
                {B.locations.map(l => { const on = (d.locs || []).includes(l.id); return <button key={l.id} type="button" onClick={() => edit(n => { n.locs = on ? n.locs.filter(x => x !== l.id) : [...(n.locs || []), l.id]; })} className={`chip ${on ? 'border-[#2563EB] bg-[#EFF4FF] text-[#1D4ED8]' : 'border-[#D0D5DD] text-body bg-white'}`}>{l.name}</button>; })}</div>
            </div>}
            <TrField label="Due date (optional)"><input type="date" className="inp" value={d.due || ''} onChange={e => edit(n => { n.due = e.target.value || null; })} /></TrField>
            {trGraded(d).length > 0 && <TrField label="Pass mark" hint={`${trGraded(d).length} marked question${trGraded(d).length === 1 ? '' : 's'}. People below this score can try again.`}>
              <select className="inp" value={d.passMark ?? 80} onChange={e => edit(n => { n.passMark = Number(e.target.value); })}>{[0, 50, 60, 70, 75, 80, 90, 100].map(x => <option key={x} value={x}>{x === 0 ? 'No pass mark' : `${x}%`}</option>)}</select>
            </TrField>}
            <div className="text-[12.5px] text-muted flex items-center gap-1.5"><Clock size={13} />Takes about {trMinutes(d)} min · {d.pages.length} page{d.pages.length === 1 ? '' : 's'}</div>
          </div>
          <div className="card p-4 sm:p-5 space-y-2.5">
            {live && <button className="btn btn-ghost w-full" onClick={() => { actions.publishCourse(d.id, false); setD(x => ({ ...x, status: 'draft' })); skip.current = true; }}>Move back to draft</button>}
            <button className="btn btn-ghost w-full" onClick={() => { const c = { ...structuredClone(latest.current), id: uid('co'), title: `${latest.current.title || 'Untitled'} (copy)`, status: 'draft', firstPublishedAt: null, publishedAt: null, notified: [], version: 0 }; actions.saveCourse(c); toast('Copy made. It’s in your drafts.'); }}><Copy size={15} />Make a copy</button>
            <ConfirmButton label="Delete program" confirmLabel="Delete it and everyone’s progress" className="btn btn-danger w-full" onConfirm={() => { dirty.current = false; actions.deleteCourse(d.id); onClose(); }} />
          </div>
        </aside>
      </div>
      {preview && <TrPlayer co={d} preview onClose={() => setPreview(false)} />}
    </div>
  );
}

/* results for one program */
function TrResults({ co, onClose, onEdit }) {
  const { B, actions, L, isMgr } = useApp();
  const [openRow, setOpenRow] = useState(null);
  const list = trAssigned(B, co);
  const extra = (B.progress || []).filter(p => p.courseId === co.id && !list.some(s => s.id === p.staffId)).map(p => (B.staff || []).find(s => s.id === p.staffId)).filter(Boolean);
  const rows = [...list, ...extra].map(s => ({ s, p: trProg(B, co, s.id) }));
  const order = { signoff: 0, failed: 1, progress: 2, todo: 3, done: 4 };
  rows.sort((x, y) => order[trStatus(x.p)] - order[trStatus(y.p)] || x.s.name.localeCompare(y.s.name));
  const done = rows.filter(r => trStatus(r.p) === 'done').length;
  const scores = rows.map(r => r.p && r.p.score).filter(x => x != null);
  const signs = trSignoffs(co), shorts = trAll(co).filter(b => b.type === 'short');
  const signer = id => { const s = (B.staff || []).find(x => x.id === id); return s ? first(s.name) : 'a manager'; };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <button className="btn btn-ghost" onClick={onClose}><ChevronLeft size={16} />Training</button>
        <div className="flex-1" />
        <button className="btn btn-ghost" onClick={onEdit}><Pencil size={15} />Edit program</button>
      </div>
      <PageHead title={co.title || 'Untitled program'} sub={`${rows.length} ${rows.length === 1 ? 'person' : 'people'} · ${co.due ? 'due ' + fmtDate(co.due) : 'no due date'}`} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <Stat label="Completed" value={`${done}/${rows.length}`} sub={rows.length ? `${Math.round(done / rows.length * 100)}% of the team` : 'Nobody assigned'} />
        <Stat label="Average score" value={scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) + '%' : '—'} sub={co.passMark ? `Pass mark ${co.passMark}%` : 'No pass mark'} />
        <Stat label="Waiting for sign-off" value={rows.filter(r => trStatus(r.p) === 'signoff').length} sub="Practical checks to do" tone={rows.some(r => trStatus(r.p) === 'signoff') ? '#B54708' : undefined} />
        <Stat label="Overdue" value={rows.filter(r => trOverdue(co, r.p, L.today)).length} sub={co.due ? `After ${fmtDate(co.due)}` : 'No due date set'} tone={rows.some(r => trOverdue(co, r.p, L.today)) ? '#B42318' : undefined} />
      </div>
      <div className="card divide-y divide-[#EAECF0]">
        {!rows.length && <Empty icon={Users} title="Nobody is assigned yet" sub="Edit the program and choose who needs to do it." />}
        {rows.map(({ s, p }) => { const st = trStatus(p); const late = trOverdue(co, p, L.today); const isOpen = openRow === s.id; const canOpen = p && (signs.length || shorts.length);
          return (
            <div key={s.id}>
              <div className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                <Avatar s={s} size={34} />
                <div className="flex-1 min-w-[150px]"><div className="text-[14px] font-semibold text-ink">{s.name}</div><div className="text-[12.5px] text-muted tnum">{s.role}{p && p.score != null ? ` · ${p.score}%` : ''}{p && p.attempts > 1 ? ` · ${p.attempts} tries` : ''}{p && p.doneAt ? ` · done ${fmtDate(dstr(new Date(p.doneAt)))}` : ''}</div></div>
                <Pill tone={late ? 'red' : TR_STATUS[st][1]}>{late && st !== 'signoff' ? 'Overdue' : TR_STATUS[st][0]}</Pill>
                {canOpen && <button className="btn btn-ghost btn-sm" onClick={() => setOpenRow(isOpen ? null : s.id)}>{st === 'signoff' ? 'Sign off' : 'Answers'}<ChevronDown size={14} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} /></button>}
              </div>
              {isOpen && p && <div className="px-4 pb-4 sm:pl-[62px] space-y-3 fade-in">
                {signs.map(b => { const so = p.signoffs && p.signoffs[b.id]; return (
                  <div key={b.id} className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-line bg-[#FCFCFD]">
                    <UserCheck size={17} className={so ? 'text-[#12B76A]' : 'text-[#F79009]'} /><span className="flex-1 min-w-[160px] text-[13.5px] text-ink">{b.text}</span>
                    {so ? <span className="text-[12.5px] font-semibold text-[#027A48]">Signed off by {signer(so.by)}</span> : isMgr && <button className="btn btn-primary btn-sm" onClick={() => actions.signOffTraining(p.id, b.id)}><Check size={14} />Sign off</button>}
                  </div>
                ); })}
                {shorts.map(b => <div key={b.id} className="p-3 rounded-xl border border-line"><div className="text-[12.5px] font-semibold text-muted">{b.q}</div><div className="text-[14px] text-ink mt-1 whitespace-pre-wrap">{(p.answers && p.answers[b.id]) || <span className="text-faint">No answer yet</span>}</div></div>)}
                <div className="flex justify-end"><ConfirmButton icon={RotateCcw} label="Make them start again" confirmLabel="Clear their progress" className="btn btn-ghost btn-sm" onConfirm={() => actions.resetTraining(p.id)} /></div>
              </div>}
            </div>
          ); })}
      </div>
    </div>
  );
}

/* manager's training page */
function TrManage() {
  const { B, L, actions } = useApp();
  const [mode, setMode] = useState({ v: 'list' });
  const [picking, setPicking] = useState(false);
  const [preview, setPreview] = useState(null);
  useEffect(() => { const h = e => { if (e.detail === 'training') { setMode({ v: 'list' }); setPicking(false); } }; window.addEventListener('insig:view', h); return () => window.removeEventListener('insig:view', h); }, []);
  const courses = (B.courses || []).slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const liveC = courses.filter(c => c.status === 'live');
  const pairs = liveC.flatMap(co => trAssigned(B, co).map(s => ({ co, s, p: trProg(B, co, s.id) })));
  const doneN = pairs.filter(x => trStatus(x.p) === 'done').length;
  const waiting = pairs.filter(x => trStatus(x.p) === 'signoff');
  const overdue = pairs.filter(x => trOverdue(x.co, x.p, L.today));
  if (mode.v === 'edit') return <TrBuilder key={mode.draft.id} initial={mode.draft} onClose={() => setMode({ v: 'list' })} />;
  const resCo = mode.v === 'results' && courses.find(c => c.id === mode.id);
  if (resCo) return <TrResults co={resCo} onClose={() => setMode({ v: 'list' })} onEdit={() => setMode({ v: 'edit', draft: resCo })} />;
  const create = t => { const base = t.make(); const co = { id: uid('co'), ...base, status: 'draft', assign: { mode: 'all', roles: [], people: [] }, locs: [], passMark: 80, due: null, version: 0, notified: [] }; actions.saveCourse(co); setPicking(false); setMode({ v: 'edit', draft: co }); };
  return (
    <div>
      <PageHead title="Training" sub="Build programs your team works through on their phone, then see who has finished.">
        <button className="btn btn-primary" onClick={() => setPicking(true)}><Plus size={16} />New program</button>
      </PageHead>
      <TrMyList heading="Your own training" />
      {courses.length > 0 && <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <Stat label="Live programs" value={liveC.length} sub={`${courses.length - liveC.length} draft${courses.length - liveC.length === 1 ? '' : 's'}`} icon={GradCap} />
        <Stat label="Completed" value={pairs.length ? Math.round(doneN / pairs.length * 100) + '%' : '—'} sub={`${doneN} of ${pairs.length} assignments`} icon={Award} />
        <Stat label="Waiting for sign-off" value={waiting.length} sub="Practical checks" icon={UserCheck} tone={waiting.length ? '#B54708' : undefined} />
        <Stat label="Overdue" value={overdue.length} sub="Past their due date" icon={Clock} tone={overdue.length ? '#B42318' : undefined} />
      </div>}
      {waiting.length > 0 && <div className="card p-5 mb-5 border-[#FEDF89]">
        <div className="flex items-center gap-2 mb-3"><h2 className="text-[16px] font-semibold text-ink">Waiting for your sign-off</h2><span className="count-pill">{waiting.length}</span></div>
        <ul className="space-y-2">{waiting.map(({ co, s, p }) => { const todo = trSignoffs(co).filter(b => !(p.signoffs && p.signoffs[b.id])); return (
          <li key={p.id} className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-line">
            <Avatar s={s} size={32} />
            <div className="flex-1 min-w-[180px]"><div className="text-[13.5px] font-semibold text-ink">{s.name} · {co.title}</div><div className="text-[12.5px] text-muted">{todo.map(b => b.text).join(' · ')}</div></div>
            <button className="btn btn-ghost btn-sm" onClick={() => setMode({ v: 'results', id: co.id })}>Details</button>
            <button className="btn btn-primary btn-sm" onClick={() => todo.forEach(b => actions.signOffTraining(p.id, b.id))}><Check size={14} />Sign off</button>
          </li>
        ); })}</ul>
      </div>}
      {!courses.length ? (
        <div className="card p-6 sm:p-10">
          <div className="max-w-[520px] mx-auto text-center">
            <div className="w-14 h-14 rounded-2xl bg-brand-soft text-brand grid place-items-center mx-auto"><GradCap size={28} /></div>
            <h2 className="text-[20px] font-bold text-ink mt-4">Train your team without the paperwork</h2>
            <p className="text-[14.5px] text-muted mt-2 leading-relaxed">Make a program with pages of information, pictures, videos and questions. Your team works through it on their phone, and you see who has passed. Start from scratch or from one of the ready-made programs.</p>
            <button className="btn btn-primary mt-5" onClick={() => setPicking(true)}><Plus size={16} />Make your first program</button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
          {courses.map(co => { const as = trAssigned(B, co); const dn = as.filter(s => trStatus(trProg(B, co, s.id)) === 'done').length; const live = co.status === 'live';
            return (
              <div key={co.id} className="card p-5 flex flex-col">
                <div className="flex items-start gap-3">
                  <span className={`w-10 h-10 rounded-xl grid place-items-center shrink-0 ${live ? 'bg-brand-soft text-brand' : 'bg-[#F2F4F7] text-[#667085]'}`}><GradCap size={20} /></span>
                  <div className="flex-1"><div className="text-[15px] font-semibold text-ink leading-snug">{co.title || 'Untitled program'}</div><div className="text-[12.5px] text-muted mt-0.5">{co.pages.length} page{co.pages.length === 1 ? '' : 's'} · about {trMinutes(co)} min{trGraded(co).length ? ` · ${trGraded(co).length} questions` : ''}</div></div>
                  <Pill tone={live ? 'green' : 'gray'}>{live ? 'Live' : 'Draft'}</Pill>
                </div>
                {co.desc && <p className="text-[13.5px] text-body mt-3 line-clamp-2">{co.desc}</p>}
                <div className="mt-auto pt-4">
                  {live ? <><TrBar value={as.length ? dn / as.length * 100 : 0} tone="#12B76A" /><div className="flex justify-between text-[12.5px] text-muted mt-2 tnum"><span>{dn} of {as.length} finished</span><span>{co.due ? `Due ${fmtDate(co.due)}` : 'No due date'}</span></div></>
                    : <div className="text-[12.5px] text-muted">Not published yet. Only managers can see drafts.</div>}
                  <div className="flex flex-wrap gap-2 mt-3.5">
                    <button className="btn btn-ghost btn-sm flex-1" onClick={() => setMode({ v: 'edit', draft: co })}><Pencil size={14} />Edit</button>
                    <button className="btn btn-ghost btn-sm flex-1" onClick={() => setPreview(co)} disabled={!trAll(co).length}><Eye size={14} />Preview</button>
                    {live && <button className="btn btn-soft btn-sm flex-1" onClick={() => setMode({ v: 'results', id: co.id })}>Results</button>}
                  </div>
                </div>
              </div>
            ); })}
        </div>
      )}
      {picking && <Modal title="New training program" sub="Start from scratch, or from a ready-made program you can change." onClose={() => setPicking(false)} width="sm:max-w-2xl">
        <div className="grid sm:grid-cols-2 gap-2.5">
          {TR_TEMPLATES.map(t => (
            <button key={t.key} onClick={() => create(t)} className="flex items-start gap-3 p-4 rounded-xl border border-line text-left hover:border-[#84ADFF] hover:bg-[#F9FAFB] transition">
              <span className={`w-9 h-9 rounded-lg grid place-items-center shrink-0 ${t.key === 'blank' ? 'bg-[#F2F4F7] text-[#475467]' : 'bg-brand-soft text-brand'}`}>{t.key === 'blank' ? <Plus size={18} /> : <BookOpen size={18} />}</span>
              <span><span className="block text-[14.5px] font-semibold text-ink">{t.title}</span><span className="block text-[13px] text-muted mt-0.5">{t.desc}</span></span>
            </button>
          ))}
        </div>
      </Modal>}
      {preview && <TrPlayer co={preview} preview onClose={() => setPreview(null)} />}
    </div>
  );
}
function Training() {
  const { isMgr } = useApp();
  if (isMgr) return <TrManage />;
  return <div><PageHead title="Training" sub="Work through these at your own pace. Your progress saves as you go." /><TrMyList /></div>;
}
