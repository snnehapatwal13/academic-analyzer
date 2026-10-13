"use strict";


/* ========== icons and small builders ========== */
const I = {
  brain: '<path d="M9 4a3 3 0 0 0-3 3v.5A3 3 0 0 0 4 10.3 3 3 0 0 0 5 15a3 3 0 0 0 3 3h1V4zM15 4a3 3 0 0 1 3 3v.5a3 3 0 0 1 2 2.8 3 3 0 0 1-1 4.7 3 3 0 0 1-3 3h-1V4z"/>',
  grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
  alert: '<path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5"/>',
  layers: '<path d="M12 2 2 7l10 5 10-5-10-5zM2 12l10 5 10-5M2 17l10 5 10-5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.5-2.3 1a7 7 0 0 0-2-1.2L14.2 2h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.3-1-2 3.5 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.5 2.3-1a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.3 1 2-3.5-2-1.5c.1-.4.1-.8.1-1.2z"/>',
  sync: '<path d="M21 12a9 9 0 0 1-15.5 6.2M3 12a9 9 0 0 1 15.5-6.2M21 4v5h-5M3 20v-5h5"/>',
  tag: '<path d="M20.6 13.4 12 22l-9-9 8.6-8.6a2 2 0 0 1 1.4-.6H20a2 2 0 0 1 2 2v6.2a2 2 0 0 1-.6 1.4zM16.5 7.5h.01"/>',
  scale: '<path d="M12 3v18M5 7h14M5 7l-3 7a4 4 0 0 0 6 0zM19 7l-3 7a4 4 0 0 0 6 0z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  school: '<path d="M3 21h18M5 21V10l7-5 7 5v11M9 21v-5h6v5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v4h1"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>',
  copy: '<path d="M9 9h11v11H9zM5 15V4h11"/>',
  mail: '<path d="M3 5h18v14H3zM3 7l9 6 9-6"/>'
};
const svg = k => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + (I[k] || '') + '</svg>';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PILL = { Strong: 'p-ok', Average: 'p-info', 'Needs improvement': 'p-warn', Weak: 'p-bad', Low: 'p-ok', Medium: 'p-warn', High: 'p-bad',
  Strength: 'p-ok', 'Average area': 'p-info', Weakness: 'p-bad', Provisional: 'p-prov', Improving: 'p-ok', 'Gradually improving': 'p-ok', Declining: 'p-bad', Stable: 'p-mute', Fluctuating: 'p-warn',
  'Consistently strong': 'p-ok', 'Consistently weak': 'p-bad', 'Insufficient data': 'p-prov', Recommended: 'p-mute', Assigned: 'p-info', 'In progress': 'p-warn', Completed: 'p-info', Reassessed: 'p-ok',
  Pending: 'p-warn', Approved: 'p-ok', Declined: 'p-bad', Done: 'p-ok', Saved: 'p-info', Sent: 'p-info' };
const pill = (v, cls) => v ? '<span class="pill ' + (cls || PILL[v] || 'p-mute') + '">' + esc(v) + '</span>' : '';
const confPill = c => pill(c, c === 'High' ? 'p-ok' : c === 'Low' ? 'p-bad' : 'p-warn');
const riskPill = (r, esc8) => pill(r) + (esc8 ? ' <span class="pill p-mute" title="Raised one level">raised</span>' : '');
const src = (kind, ...args) => '<button type="button" class="src" data-src="' + esc([kind].concat(args).join('|')) + '" title="Show the assessments behind this number" aria-label="Show the assessments behind this number">i</button>';
function panel(title, body, right) { return '<section class="panel"><div class="panel-head"><h2>' + esc(title) + '</h2>' + (right ? '<div class="right">' + right + '</div>' : '') + '</div>' + body + '</section>'; }
function listPanel(title, rows, right, empty) {
  return panel(title, '<div class="rows">' + (rows.length ? rows.map(r => '<div class="row"><div class="ri" style="background:' + r[3] + '18;color:' + r[3] + '">' + svg(r[2]) + '</div><div class="rt"><b>' + r[0] + '</b><small>' + r[1] + '</small></div><div class="rr">' + (r[4] || '') + '</div></div>').join('')
    : '<div class="row"><div class="rt"><small>' + esc(empty || 'Nothing waiting.') + '</small></div></div>') + '</div>', right);
}
function table(cols, rows, opts) {
  opts = opts || {};
  return '<div class="tw"><table class="t"' + (opts.minw ? ' style="min-width:' + opts.minw + 'px"' : '') + '><thead><tr>' + cols.map((c, i) => '<th' + (opts.right && opts.right.indexOf(i) >= 0 ? ' style="text-align:right"' : '') + '>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>' +
    (rows.length ? rows.join('') : '<tr><td colspan="' + cols.length + '" style="text-align:center;color:var(--muted);padding:18px">' + esc(opts.empty || 'Nothing here yet.') + '</td></tr>') +
    (opts.filterable ? '<tr class="emptyrow" hidden><td colspan="' + cols.length + '" style="text-align:center;color:var(--muted);padding:18px">No rows match your search or filters.</td></tr>' : '') + '</tbody></table></div>';
}
const tr = (cells, attrs) => '<tr' + (attrs ? ' ' + attrs : '') + '>' + cells.map(c => '<td>' + c + '</td>').join('') + '</tr>';
function bullets(title, items) { return panel(title, '<div class="panel-body"><ul class="bullets">' + items.map(i => '<li>' + i + '</li>').join('') + '</ul></div>'); }
const note = t => '<div class="note">' + svg('info') + '<span>' + t + '</span></div>';
function tabs(group, items, active) {
  return '<div class="tabs" role="tablist" data-group="' + group + '">' + items.map((t, i) => '<button type="button" role="tab" aria-selected="' + (i === active ? 'true' : 'false') + '" data-tabi="' + i + '">' + esc(t) + '</button>').join('') + '</div>';
}
function rangeTrack(cur, low, high) {
  const ticks = [CFG.risk.passMark, CFG.risk.medium, CFG.risk.low].map(v => '<span class="tick" style="left:' + v + '%" title="' + v + '%"></span>').join('');
  return '<div class="track" title="Current ' + Math.round(cur) + '% · predicted ' + low + '–' + high + '%"><span class="base"></span>' + ticks + '<span class="rng" style="left:' + low + '%;width:' + Math.max(1, high - low) + '%"></span><span class="cur" style="left:' + Math.max(0, Math.min(99.5, cur)) + '%"></span></div>';
}
const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(d) { return String(d.getDate()).padStart(2, '0') + ' ' + MONS[d.getMonth()] + ' ' + d.getFullYear(); }
function parseD(s) { const p = s.split(' '); return new Date(+p[2], MONS.indexOf(p[1]), +p[0]); }
const isoToD = v => { const m = v.split('-'); return fmtDate(new Date(+m[0], +m[1] - 1, +m[2])); };
const dToIso = s => { const d = parseD(s); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const subjOpts = (sel, withAll) => (withAll ? '<option value="ALL"' + (sel === 'ALL' ? ' selected' : '') + '>Overall</option>' : '') + STRUCT.map(s => '<option value="' + s.id + '"' + (s.id === sel ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('');
const stuOpts = sel => STUDENTS.map(s => '<option value="' + s.id + '"' + (s.id === sel ? ' selected' : '') + '>' + esc(s.name) + ' · ' + esc(s.adm) + '</option>').join('');
const HUES = [210, 160, 20, 280, 340, 45, 190, 100, 320, 240, 70, 10];
function avatar(s) { const h = HUES[Number(s.id) % HUES.length]; const ini = s.name.split(' ').map(w => w[0]).slice(0, 2).join(''); return '<span class="av" style="background:hsl(' + h + ' 70% 91%);color:hsl(' + h + ' 55% 28%)">' + esc(ini) + '</span>'; }
const stuCell = (s, sub) => '<div class="stuc">' + avatar(s) + '<div class="stu"><b>' + esc(s.name) + '</b><small>' + esc(sub || s.adm) + '</small></div></div>';
const iab = (act, ctx, title, ico, extra) => '<button type="button" class="ia' + (act.indexOf('del') >= 0 ? ' danger' : '') + '" data-act="' + act + '" data-ctx="' + esc(ctx) + '" title="' + esc(title) + '" aria-label="' + esc(title) + '"' + (extra || '') + '>' + svg(ico) + '</button>';
function fieldList(title, fields) {
  return panel(title, '<div class="panel-body"><div class="fieldsgrid">' + fields.map(f => '<div class="f"><b>' + esc(f[0]) + (f[2] ? ' <span class="req">*</span>' : '') + '</b><small>' + esc(f[1]) + '</small></div>').join('') + '</div></div>');
}

/* ----- searchable, filterable, paged tables: the rows carry data-s (search text) and data-f-* (filter values) ----- */
const fa = (filters, search) => ' data-s="' + esc(String(search).toLowerCase()) + '"' + Object.keys(filters || {}).map(k => ' data-f-' + k + '="' + esc(filters[k]) + '"').join('');
function tbar(tid, cfg) {
  const filters = (cfg.filters || []).map(f => '<label class="lbl">' + esc(f.label) + ' <select class="selectf" data-tf="' + tid + '|' + f.k + '" aria-label="' + esc(f.label) + '"><option value="all">All</option>' + f.opts.map(o => '<option value="' + esc(o) + '">' + esc(o) + '</option>').join('') + '</select></label>').join('');
  const search = cfg.noSearch ? '' : '<span class="search">' + svg('search') + '<input type="search" data-tq="' + tid + '" placeholder="' + esc(cfg.search || 'Search') + '" aria-label="' + esc(cfg.search || 'Search') + '"></span>';
  const pager = '<span class="pager"><span data-count></span>' + (cfg.size ? '<button type="button" data-tp="' + tid + '|-1" aria-label="Previous page">' + svg('left') + '</button><button type="button" data-tp="' + tid + '|1" aria-label="Next page">' + svg('right') + '</button>' : '') + '</span>';
  return '<div class="toolbar">' + search + filters + (cfg.extra || '') + pager + '</div>';
}
function dpanel(tid, cfg, cols, rows, opts) {
  opts = Object.assign({}, opts, { filterable: true });
  return '<section class="panel" data-tid="' + tid + '" data-size="' + (cfg.size || 0) + '">' + (cfg.title ? '<div class="panel-head"><h2>' + esc(cfg.title) + '</h2>' + (cfg.right ? '<div class="right">' + cfg.right + '</div>' : '') + '</div>' : '') + tbar(tid, cfg) + table(cols, rows, opts) + '</section>';
}
function applyTables() {
  document.querySelectorAll('[data-tid]').forEach(box => {
    const tid = box.dataset.tid, size = +box.dataset.size || 0;
    const st = UI.tbl[tid] || (UI.tbl[tid] = { q: '', f: {}, p: 0 });
    const q = box.querySelector('[data-tq]'); if (q && q !== document.activeElement) q.value = st.q;
    box.querySelectorAll('[data-tf]').forEach(sel => { sel.value = st.f[sel.dataset.tf.split('|')[1]] || 'all'; });
    const rows = Array.prototype.slice.call(box.querySelectorAll('tbody tr[data-s]'));
    const needle = st.q.trim().toLowerCase();
    const match = rows.filter(r => r.dataset.s.indexOf(needle) >= 0 && Object.keys(st.f).every(k => !st.f[k] || st.f[k] === 'all' || r.getAttribute('data-f-' + k) === st.f[k]));
    const pages = size ? Math.max(1, Math.ceil(match.length / size)) : 1;
    if (st.p >= pages) st.p = pages - 1; if (st.p < 0) st.p = 0;
    rows.forEach(r => { r.hidden = true; });
    (size ? match.slice(st.p * size, st.p * size + size) : match).forEach(r => { r.hidden = false; });
    const er = box.querySelector('.emptyrow'); if (er) er.hidden = match.length > 0 || rows.length === 0;
    const from = match.length ? (size ? st.p * size + 1 : 1) : 0, to = size ? Math.min(match.length, st.p * size + size) : match.length;
    const c = box.querySelector('[data-count]'); if (c) c.textContent = (from ? from + '–' + to : '0') + ' of ' + match.length + (match.length !== rows.length ? ' (filtered from ' + rows.length + ')' : '');
    const bs = box.querySelectorAll('[data-tp]'); if (bs.length === 2) { bs[0].disabled = st.p <= 0; bs[1].disabled = st.p >= pages - 1; }
  });
}

/* ========== UI state ========== */
const UI = { tab: {}, stu: null, subj: null, open: {}, openDom: {}, whatif: {}, wi: {}, wiStu: null, wiSubj: null, hmSubj: null, hmBand: 'all', rqSubj: null, tbl: {},
  help: { sid: null, topic: '', kind: 'Help with this topic', msg: '' } };
const TEACHER = { name: 'Kavita Rao', role: 'Class teacher' };
let ACTIVITY = [];
const SESSION_ACT = [];
const nowHM = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
function addActivity(title, sub, icon, color, status) { SESSION_ACT.unshift([esc(title), esc(sub) + ' · ' + nowHM(), icon, color, pill(status)]); rebuildActivity(); }
/* the feed shows what you did in this session first, then what the stored records say happened */
function rebuildActivity() {
  const d = [['Recompute finished', CLASS_NAME + ' · config v' + CFG.version + ' · as_of ' + STATE.asOf, 'sync', '#16a34a', pill('Done')]];
  STATE.interventions.slice().sort((a, b) => b.iid - a.iid).slice(0, 5).forEach(i => {
    const who = stuById(i.stu) ? stuById(i.stu).name : '';
    if (i.status === 'Reassessed') d.push(['Reassessment saved', esc(who) + ' · ' + esc(i.topic) + ' · ' + Math.round(i.before) + '% → ' + Math.round(i.after) + '% · ' + (i.completed || ''), 'file', '#16a34a', pill('Reassessed')]);
    else if (i.status === 'Completed') d.push(['Practice completed', esc(who) + ' · ' + esc(i.topic) + ' · ' + (i.completed || ''), 'check', '#2563eb', pill('Completed')]);
    else if (i.status === 'In progress') d.push(['Practice started', esc(who) + ' · ' + esc(i.topic) + ' · ' + i.start, 'clock', '#f67000', pill('In progress')]);
    else d.push(['Practice assigned', esc(who) + ' · ' + esc(i.topic) + ' · due ' + i.due, 'clock', '#2563eb', pill('Assigned')]);
  });
  ACTIVITY = SESSION_ACT.concat(d);
}
/* first load: pick sensible defaults that exist in the loaded class */
function initUiDefaults() {
  const first = STRUCT.length ? STRUCT[0].id : null;
  if (!UI.stu || !stuById(UI.stu)) UI.stu = STUDENT_A.id;
  if (!UI.wiStu || !stuById(UI.wiStu)) UI.wiStu = STUDENT_A.id;
  ['subj', 'wiSubj', 'hmSubj', 'rqSubj'].forEach(k => { if (!UI[k] || (UI[k] !== 'ALL' && !SUBJ(UI[k]))) UI[k] = first; });
  if (!UI.help.sid || !SUBJ(UI.help.sid)) UI.help.sid = first;
  if (first && !Object.keys(UI.open).length) UI.open[key(STUDENT_A.id, first)] = true;
}

/* ========== pages ========== */
function classSummary() { return STUDENTS.map(s => ({ s: s, o: overallReport(s), pri: priorities(s) })); }
function pendingReqs() { return STATE.requests.filter(r => r.status === 'Pending'); }
function scheduleRows() {
  const rows = [], today = STATE.today;
  STATE.interventions.filter(i => /Assigned|In progress/.test(i.status)).map(i => ({ i: i, d: parseD(i.due) })).sort((a, b) => a.d - b.d).slice(0, 3).forEach(x => {
    const days = Math.round((x.d - today) / 864e5);
    rows.push([esc(stuById(x.i.stu).name) + ' · ' + esc(x.i.topic) + ' practice due', x.i.due + ' · ' + (days < 0 ? (-days) + ' days overdue' : days === 0 ? 'today' : 'in ' + days + ' days'), 'clock', days < 0 ? '#e02424' : '#2563eb', pill(x.i.status)]);
  });
  STATE.interventions.filter(i => i.status === 'Completed').slice(0, 2).forEach(i => rows.push(['Reassessment ' + i.reassess + ' to mark', esc(stuById(i.stu).name) + ' · ' + esc(i.topic) + ' · practice completed ' + i.completed, 'file', '#f67000', '<button class="btn ghost sm" type="button" data-go="overview/reassessments">Enter marks</button>']));
  PLANNED.forEach(p => rows.push([esc(p.title) + ' · ' + esc(SUBJ(p.sid).name), p.date + ' · covers ' + p.topics.map(t => esc(t[0])).join(', '), 'layers', '#7859fc', pill('Scheduled', 'p-info')]));
  rows.push(['Nightly full sync', 'Tomorrow 02:00 · students, enrolments, assessments, marks', 'sync', '#838383', '']);
  rows.push(['Yearly exam', 'Mar 2027 · the prediction target, never an input', 'target', '#838383', '']);
  return rows;
}
function pDashboard() {
  const C = classSummary();
  const cnt = r => C.filter(x => x.o.risk === r).length;
  const avgP = r1(C.reduce((a, x) => a + x.o.P, 0) / C.length);
  const act = STATE.interventions.filter(i => /Assigned|In progress/.test(i.status));
  const pend = STATE.interventions.filter(i => i.status === 'Completed');
  const nreq = pendingReqs().length;
  const hero = '<section class="hero"><div><div class="hl">' + fmtDate(STATE.today) + ' · ' + CLASS_NAME + '</div><h2>Good morning, Kavita</h2><p>' + cnt('High') + ' of ' + STUDENTS.length + ' students are at High risk, ' + nreq + ' student request' + (nreq === 1 ? ' is' : 's are') + ' waiting and ' + pend.length + ' reassessment' + (pend.length === 1 ? '' : 's') + ' need marks. Figures update within 5 minutes of marks being published.</p></div>' +
    '<div class="hbtns"><button class="btn light" type="button" data-go="overview/risk-queue">Open risk queue</button><button class="btn lightg" type="button" data-go="overview/interventions">Interventions</button></div></section>';
  const cards = [
    [String(STUDENTS.length), 'Students in ' + CLASS_NAME, 'Active enrolments, 2026–27', 'users', '#2563eb', 'setup/students'],
    [String(cnt('High')), 'High risk', 'Overall predicted below ' + CFG.risk.medium + '%', 'alert', '#e02424', 'overview/risk-queue'],
    [String(cnt('Medium')), 'Medium risk', CFG.risk.medium + '–' + (CFG.risk.low - 1) + '% predicted', 'alert', '#f67000', 'overview/risk-queue'],
    [String(cnt('Low')), 'Low risk', CFG.risk.low + '%+ predicted', 'check', '#16a34a', 'overview/risk-queue'],
    [fmt1(avgP) + '%', 'Class predicted average', 'Midpoint of overall predictions', 'target', '#7859fc', 'overview/risk-queue'],
    [String(act.length), 'Interventions running', 'Assigned or in progress', 'clock', '#2563eb', 'overview/interventions'],
    [String(pend.length + nreq), 'Waiting on you', pend.length + ' to mark · ' + nreq + ' student request' + (nreq === 1 ? '' : 's'), 'file', '#f67000', 'overview/reassessments'],
    [STATE.asOf.slice(0, 6), 'Last recompute', STATE.asOf.slice(12) + ' · config v' + CFG.version, 'sync', '#16a34a', 'setup/sync']
  ];
  const cardsHtml = '<div class="cards">' + cards.map(c => '<button class="card" type="button" data-go="' + c[5] + '"><div><div class="v">' + c[0] + '</div><div class="l">' + c[1] + '</div><div class="sub">' + esc(c[2]) + '</div></div><div class="ci" style="--ck:' + c[4] + '">' + svg(c[3]) + '</div></button>').join('') + '</div>';

  const bySubj = STRUCT.map(s => {
    const rs = STUDENTS.map(st => subjectReport(st, s.id).pr.risk);
    const n = rs.length, h = rs.filter(r => r === 'High').length, m = rs.filter(r => r === 'Medium').length, l = n - h - m;
    return '<div class="stackrow"><span>' + esc(s.name) + '</span><span class="bar"><i style="width:' + (l / n * 100) + '%;background:var(--band-strong)"></i><i style="width:' + (m / n * 100) + '%;background:var(--band-ni)"></i><i style="width:' + (h / n * 100) + '%;background:var(--band-weak)"></i></span><b class="num">' + h + ' H · ' + m + ' M · ' + l + ' L</b></div>';
  }).join('');
  const riskPanel = panel('Risk by subject · ' + CLASS_NAME, '<div class="panel-body grid" style="gap:11px">' + bySubj +
    '<div class="legend"><span><i style="background:var(--band-strong)"></i>Low</span><span><i style="background:var(--band-ni)"></i>Medium</span><span><i style="background:var(--band-weak)"></i>High</span></div>' +
    note('Risk starts from the predicted midpoint and is raised one level, never lowered, when the trend is Declining, confidence is Low or the low end is below the pass mark (' + CFG.risk.passMark + '%).') + '</div>',
    '<button class="btn ghost sm" type="button" data-go="overview/risk-queue">Open risk queue</button>');

  const att = [];
  pendingReqs().forEach(r => att.push([esc(stuById(r.stu).name) + ' asked for help · ' + esc(r.topic), esc(SUBJ(r.sid).name) + ' · ' + esc(r.kind) + ' · ' + r.at, 'help', '#7859fc', '<button class="btn ghost sm" type="button" data-go="overview/reassessments">Review</button>']));
  C.filter(x => x.o.risk === 'High').sort((a, b) => a.o.P - b.o.P).slice(0, 3).forEach(x => att.push([esc(x.s.name) + ' · High risk', 'Overall ' + x.o.low + '–' + x.o.high + '%' + (x.pri[0] ? ' · top priority ' + esc(x.pri[0].name) + ' (' + fmt1(x.pri[0].priority) + ')' : ''), 'alert', '#e02424', '<button class="btn ghost sm" type="button" data-stu="' + x.s.id + '" data-go="overview/student-report">Open report</button>']));
  STUDENTS.forEach(s => STRUCT.forEach(sub => { const r = subjectReport(s, sub.id); if (r.pr.escalated && r.f.trend === 'Declining') att.push([esc(s.name) + ' · ' + sub.name + ' declining', 'Risk raised from ' + r.pr.baseRisk + ' to ' + r.pr.risk + ' · slope ' + fmt1(r.f.slope) + ' per assessment', 'trend', '#f67000', '<button class="btn ghost sm" type="button" data-stu="' + s.id + '" data-subj="' + sub.id + '" data-go="overview/student-report">Review</button>']); }));
  pend.forEach(i => att.push(['Reassessment to mark · ' + esc(stuById(i.stu).name), esc(i.topic) + ' · practice completed ' + i.completed, 'file', '#2563eb', '<button class="btn ghost sm" type="button" data-go="overview/reassessments">Enter marks</button>']));
  STRUCT.forEach(s => { const f = features(STUDENT_A, s.id); if (f.cov < CFG.range.covBelow) att.push([s.name + ' coverage ' + Math.round(f.cov) + '%', 'Below ' + CFG.range.covBelow + '% of the final paper assessed, so ranges are widened. Untested: ' + topicsOf(s.id).filter(t => !TAGS[s.id][t.name] || !TAGS[s.id][t.name].length).map(t => esc(t.name) + ' ' + t.w.toFixed(2)).join(', '), 'layers', '#7859fc', '<button class="btn ghost sm" type="button" data-go="setup/assessments">Schedule</button>']); });
  const attention = listPanel('Needs your attention', att.slice(0, 7), '<span class="chip">Your classes only</span>');

  const sched = listPanel('Today’s schedule', scheduleRows(), '<span class="lbl">Date <b style="color:var(--fg)">' + fmtDate(STATE.today) + '</b></span>');
  const recent = listPanel('Recent activities', ACTIVITY.slice(0, 7), '<span class="chip">Latest first</span>');

  /* class prediction over time: the service replays the prediction rule after each assessment; the page averages it over the class */
  const rsid = STRUCT[0].id, byA = {}, order = [];
  STUDENTS.forEach(st => { const sub = repSub(st, rsid); if (!sub) return; sub.history.forEach(h => { if (h.kind !== 'assessment') return; if (!byA[h.assessment_id]) { byA[h.assessment_id] = { t: h.event.replace('After ', ''), date: h.date, vs: [] }; order.push(h.assessment_id); } byA[h.assessment_id].vs.push(h.P); }); });
  order.sort((a, b) => byA[a].date < byA[b].date ? -1 : byA[a].date > byA[b].date ? 1 : 0);
  const replay = order.map(id => ({ t: byA[id].t, v: byA[id].vs.reduce((a, b) => a + b, 0) / byA[id].vs.length }));
  if (!replay.length) replay.push({ t: 'no assessments yet', v: 0 });
  const lo = Math.floor(Math.min.apply(null, replay.map(x => x.v)) / 5) * 5 - 5, hi = Math.ceil(Math.max.apply(null, replay.map(x => x.v)) / 5) * 5 + 5;
  const trend = panel('Class prediction over time · ' + SUBJ(rsid).name, '<div class="panel-body grid" style="gap:8px"><div class="spark">' + replay.map((x, i) => '<i class="' + (i === replay.length - 1 ? 'hi' : '') + '" style="height:' + Math.max(6, (x.v - lo) / (hi - lo) * 100) + '%" title="After ' + esc(x.t) + ': ' + fmt1(x.v) + '%"></i>').join('') + '</div>' +
    '<div class="legend">' + replay.map(x => '<span>After ' + esc(x.t) + ' · ' + fmt1(x.v) + '%</span>').join('') + '</div>' + note('Average predicted ' + SUBJ(rsid).name + ' score of the class, replayed with the prediction rule after each assessment. Bars run from ' + lo + '% to ' + hi + '%.') + '</div>');

  const tmeans = [];
  STRUCT.forEach(s => topicsOf(s.id).forEach(t => { const vs = STUDENTS.map(st => topicStats(st, s.id, t.name)).filter(Boolean); if (vs.length) tmeans.push({ s: s.name, t: t.name, w: t.w, v: vs.reduce((a, x) => a + x.pct, 0) / vs.length, weak: vs.filter(x => x.label === 'Weakness').length }); }));
  tmeans.sort((a, b) => a.v - b.v);
  const weakest = panel('Weakest topics in the class', table(['Topic', 'Subject', 'Exam weight', 'Class average', 'Students weak'], tmeans.slice(0, 6).map(x => tr([esc(x.t), esc(x.s), '<span class="num">' + x.w.toFixed(2) + '</span>', '<span class="num">' + fmt1(x.v) + '%</span> ' + pill(band(x.v)), '<span class="num">' + x.weak + ' of ' + STUDENTS.length + '</span>'])), { minw: 520 }),
    '<button class="btn ghost sm" type="button" data-go="overview/heatmap">Open heatmap</button>');
  const quick = panel('Quick actions', '<div class="panel-body"><div class="setup">' + [
    ['Open the risk queue', 'High first, then gap to target', 'alert', 'overview/risk-queue'],
    ['Look at the topic heatmap', 'Students × topics, by band', 'grid', 'overview/heatmap'],
    ['Assign interventions', 'From recommended priority topics', 'clock', 'overview/interventions'],
    ['Enter reassessment marks', 'Updates the prediction', 'file', 'overview/reassessments'],
    ['Open reports', 'Ten reports, copy as CSV', 'chart', 'overview/reports'],
    ['Create an assessment', 'Raise coverage of untested topics', 'tag', 'setup/assessments']
  ].map(q => '<button class="scard" type="button" data-go="' + q[3] + '"><div class="si">' + svg(q[2]) + '</div><div><b>' + q[0] + '</b><small>' + q[1] + '</small></div></button>').join('') + '</div></div>');
  return hero + cardsHtml + '<div class="g2">' + riskPanel + attention + '</div><div class="g2">' + sched + recent + '</div><div class="g2">' + trend + weakest + '</div>' + quick;
}

function pRiskQueue() {
  const sid = UI.rqSubj;
  const rows = STUDENTS.map(s => {
    if (sid === 'ALL') { const o = overallReport(s); return { s: s, P: o.P, low: o.low, high: o.high, conf: o.conf, trend: o.trend, risk: o.risk, esc8: false, reasons: [], pri: priorities(s)[0] }; }
    const r = subjectReport(s, sid);
    return { s: s, P: r.pr.P, low: r.pr.low, high: r.pr.high, conf: r.pr.conf, trend: r.f.trend, risk: r.pr.risk, esc8: r.pr.escalated, reasons: r.pr.reasons, pri: priorities(s).filter(p => p.sid === sid)[0] };
  });
  const target = CFG.priority.target;
  rows.forEach(r => { r.gap = (r.s.target != null ? r.s.target : target) - r.P; });
  rows.sort((a, b) => RISK_ORDER[a.risk] - RISK_ORDER[b.risk] || b.gap - a.gap);
  const tabIdx = STRUCT.map(s => s.id).concat(['ALL']).indexOf(sid);
  const trends = Array.from(new Set(rows.map(r => r.trend)));
  const body = rows.map((r, i) => tr([
    '<span class="num">' + (i + 1) + '</span>', stuCell(r.s, r.s.adm + ' · ' + r.s.section),
    '<span class="num">' + fmt1(r.P) + '%</span>', '<span class="num">' + r.low + '–' + r.high + '%</span>', confPill(r.conf), pill(r.trend),
    riskPill(r.risk, r.esc8) + (r.reasons.length && r.esc8 ? '<div><small style="color:var(--muted)">' + esc(r.reasons.join('; ')) + '</small></div>' : ''),
    '<span class="num">' + (r.gap > 0 ? '+' : '') + fmt1(r.gap) + '</span>' + (r.s.target != null ? ' <small style="color:var(--muted)">target ' + r.s.target + '</small>' : ''),
    r.pri ? esc(r.pri.name) + ' <small style="color:var(--muted)">' + fmt1(r.pri.priority) + '</small>' : '<small style="color:var(--muted)">None</small>',
    '<div class="acts"><button class="btn ghost sm" type="button" data-stu="' + r.s.id + '" data-subj="' + (sid === 'ALL' ? STRUCT[0].id : sid) + '" data-go="overview/student-report">Report</button></div>'
  ], 'class="click" data-rowstu="' + r.s.id + '"' + fa({ risk: r.risk, trend: r.trend }, r.s.name + ' ' + r.s.adm + ' ' + (r.pri ? r.pri.name : ''))));
  return tabs('rq', STRUCT.map(s => s.name).concat(['Overall']), tabIdx) +
    dpanel('rq-' + sid, { size: 8, search: 'Search name, admission no or topic', filters: [{ k: 'risk', label: 'Risk', opts: ['High', 'Medium', 'Low'] }, { k: 'trend', label: 'Trend', opts: trends }], extra: '<span class="lbl">Target <b style="color:var(--fg)">' + target + '%</b></span>' },
      ['#', 'Student', 'Predicted', 'Range', 'Confidence', 'Trend', 'Risk', 'Gap to target', 'Top priority topic', 'Action'], body, { right: [9], minw: 980 }) +
    bullets('How the queue is built', [
      'Risk is read from the predicted midpoint P: Low at ' + CFG.risk.low + '+, Medium ' + CFG.risk.medium + '–' + (CFG.risk.low - 1) + ', High below ' + CFG.risk.medium + '.',
      'It is raised one level, once, if the trend is Declining, confidence is Low, or the low end is below the pass mark (' + CFG.risk.passMark + '%) or the student’s own target. It is never lowered.',
      'Within a risk level, students with the largest gap between P and the target come first, so the ones with the most to gain are at the top.',
      'The Overall tab averages subject predictions by each subject’s final-exam marks.'
    ]);
}

function pHeatmap() {
  const sid = UI.hmSubj, bandSel = UI.hmBand;
  const ts = topicsOf(sid);
  const head = '<tr><th class="left">Student</th>' + ts.map(t => '<th title="' + esc(t.domain) + '">' + esc(t.name) + '<br><span style="font-weight:500;color:var(--muted)">' + t.w.toFixed(2) + '</span></th>').join('') + '</tr>';
  const cls = b => b === 'Strong' ? 'b-strong' : b === 'Average' ? 'b-avg' : b === 'Needs improvement' ? 'b-ni' : 'b-weak';
  const body = STUDENTS.map(s => '<tr' + fa({}, s.name + ' ' + s.adm) + '><td class="left">' + stuCell(s) + '</td>' + ts.map(t => {
    const st = topicStats(s, sid, t.name);
    if (!st) return '<td class="c b-none' + (bandSel !== 'all' ? ' dim' : '') + '" title="Not assessed yet">—</td>';
    return '<td class="c ' + cls(st.band) + (st.label === 'Provisional' ? ' prov' : '') + (bandSel !== 'all' && st.band !== bandSel ? ' dim' : '') + '" data-src="topic|' + s.id + '|' + sid + '|' + esc(t.name) + '" title="' + esc(t.name) + ': ' + fmt1(st.pct) + '% · ' + st.band + (st.label === 'Provisional' ? ' · provisional' : '') + '">' + Math.round(st.pct) + '</td>';
  }).join('') + '</tr>').join('');
  return tabs('hm', STRUCT.map(s => s.name), STRUCT.findIndex(s => s.id === sid)) +
    '<section class="panel" data-tid="hm" data-size="0">' + tbar('hm', { search: 'Search student', extra: '<label class="lbl">Highlight band <select class="selectf" data-pick="hmband" aria-label="Highlight band"><option value="all">All bands</option>' + BAND_NAMES.map(b => '<option' + (b === bandSel ? ' selected' : '') + '>' + b + '</option>').join('') + '</select></label>' }) +
    '<div class="tw" style="padding:8px 10px"><table class="hm"><thead>' + head + '</thead><tbody>' + body + '<tr class="emptyrow" hidden><td colspan="' + (ts.length + 1) + '" style="text-align:center;color:var(--muted);padding:18px">No students match.</td></tr></tbody></table></div>' +
    '<div class="panel-body"><div class="legend"><span><i style="background:#16a34a66"></i>Strong ≥ ' + CFG.bands.strong + '</span><span><i style="background:#2563eb55"></i>Average ' + CFG.bands.average + '–' + (CFG.bands.strong - 1) + '</span><span><i style="background:#f6700066"></i>Needs improvement ' + CFG.bands.ni + '–' + (CFG.bands.average - 1) + '</span><span><i style="background:#e0242466"></i>Weak &lt; ' + CFG.bands.ni + '</span><span><i style="background:#fff;outline:1px dashed #777"></i>Provisional, fewer than ' + CFG.provisionalMin + ' assessments</span><span><i style="background:#f1f1f3"></i>Not assessed yet</span></div>' + '<div style="margin-top:8px">' + note('Cell = weighted topic %, colour = band. Click a cell for the assessments behind it. The number under each topic is its exam weight.') + '</div></div></section>';
}
const BAND_NAMES = ['Strong', 'Average', 'Needs improvement', 'Weak'];

/* Student report: shared by the teacher view and the student/parent view */
function reportHtml(stuId, studentSide) {
  const stu = stuById(stuId), o = overallReport(stu);
  const head = '<section class="panel"><div class="panel-body"><div class="bigline">' +
    '<div><div class="v">' + Math.round(o.current) + '%</div><div class="l">Overall current performance ' + src('overall', stu.id) + '</div></div>' +
    '<div><div class="v">' + o.low + '–' + o.high + '%</div><div class="l">Predicted final, an estimate</div></div>' +
    '<div><div class="v">' + riskPill(o.risk) + '</div><div class="l">Overall risk</div></div>' +
    '<div><div class="v">' + confPill(o.conf) + '</div><div class="l">Confidence</div></div>' +
    '<div><div class="v">' + pill(o.trend) + '</div><div class="l">Trend</div></div></div></div></section>';
  const rows = [];
  o.subs.forEach(r => {
    const k = key(stu.id, r.sid), open = !!UI.open[k];
    rows.push(tr([
      '<span class="caret">' + (open ? '▾' : '▸') + '</span><b>' + esc(r.name) + '</b>',
      '<span class="num">' + Math.round(r.f.Hraw) + '%</span>' + src('subject', stu.id, r.sid), pill(r.f.trend),
      '<span class="num">' + r.pr.low + '–' + r.pr.high + '%</span>' + src('pred', stu.id, r.sid),
      rangeTrack(r.f.Hraw, r.pr.low, r.pr.high), confPill(r.pr.conf), riskPill(r.pr.risk, r.pr.escalated)
    ], 'class="click" data-toggle="' + k + '"'));
    if (!open) return;
    SUBJ(r.sid).domains.forEach(d => {
      const ds = domainStats(stu, r.sid, d.name);
      const dk = key(stu.id, r.sid, d.name), dopen = !!UI.openDom[dk];
      if (!ds) { rows.push(tr(['<span style="padding-left:18px;color:var(--muted)">' + esc(d.name) + '</span>', '<small style="color:var(--muted)">Not assessed yet</small>', '', '', '', '', ''], 'class="sub1"')); return; }
      rows.push(tr(['<span style="padding-left:14px"><span class="caret">' + (dopen ? '▾' : '▸') + '</span>' + esc(d.name) + '</span>', '<span class="num">' + Math.round(ds.pct) + '%</span> ' + pill(ds.band), pill(ds.trend), '<small style="color:var(--muted)">Domain risk</small>', '', '', riskPill(ds.risk)], 'class="click sub1" data-toggledom="' + dk + '"'));
      if (!dopen) return;
      d.topics.forEach(t => {
        const ts = topicStats(stu, r.sid, t[0]);
        if (!ts) { rows.push(tr(['<span style="padding-left:44px;color:var(--muted)">' + esc(t[0]) + ' · ' + t[1].toFixed(2) + '</span>', '<small style="color:var(--muted)">Not assessed · assumed at R</small>', '', '', '', '', ''], 'class="sub2"')); return; }
        rows.push(tr(['<span style="padding-left:44px">' + esc(t[0]) + ' <small style="color:var(--muted)">· weight ' + t[1].toFixed(2) + '</small></span>',
          '<span class="num">' + Math.round(ts.pct) + '%</span>' + src('topic', stu.id, r.sid, t[0]) + ' ' + pill(ts.band),
          pill(ts.trend), pill(ts.label) + (ts.ov ? ' <small style="color:var(--muted)">was ' + Math.round(ts.ov.before) + '%</small>' : ''),
          '<small style="color:var(--muted)">n = ' + ts.n + '</small>', ts.priority != null ? '<small>Priority <b class="num">' + fmt1(ts.priority) + '</b></small>' : '', ''], 'class="sub2"'));
      });
    });
  });
  const subjTable = panel('Subjects · current vs predicted', table(['Subject', 'Current', 'Trend', 'Predicted final', 'Range (tick marks: pass ' + CFG.risk.passMark + ', ' + CFG.risk.medium + ', ' + CFG.risk.low + ')', 'Confidence', 'Risk'], rows, { minw: 860 }) +
    '<div class="panel-body">' + note('Click a subject to see its domains, and a domain to see its topics. The <b>i</b> buttons list the assessments behind each number. Higher levels sum marks; they never average the averages below them.') + '</div>',
    '<span class="chip">as_of ' + STATE.asOf + '</span><span class="chip">config v' + CFG.version + '</span>');
  const doms = [];
  STRUCT.forEach(s => s.domains.forEach(d => { const ds = domainStats(stu, s.id, d.name); if (ds) doms.push(ds); }));
  const strong = doms.filter(d => d.band === 'Strong'), avg = doms.filter(d => d.band === 'Average');
  const weakT = [];
  STRUCT.forEach(s => topicsOf(s.id).forEach(t => { const st = topicStats(stu, s.id, t.name); if (st && st.label === 'Weakness') weakT.push(st); }));
  weakT.sort((a, b) => a.pct - b.pct);
  const pri = priorities(stu).slice(0, 3);
  const sw = panel('Strengths and priority areas', '<div class="panel-body"><dl class="kv">' +
    '<dt>Strong areas</dt><dd>' + (strong.map(d => esc(d.name) + ' ' + Math.round(d.pct) + '%').join(', ') || '—') + '</dd>' +
    '<dt>Average areas</dt><dd>' + (avg.map(d => esc(d.name) + ' ' + Math.round(d.pct) + '%').join(', ') || '—') + '</dd>' +
    '<dt>Weak areas</dt><dd>' + (weakT.map(t => esc(t.name) + ' ' + Math.round(t.pct) + '%').join(', ') || 'None') + '</dd>' +
    '<dt>Priority (score)</dt><dd>' + (pri.map((p, i) => (i + 1) + '. ' + esc(p.name) + ' <b class="num">' + fmt1(p.priority) + '</b>').join(' · ') || 'None') + '</dd></dl>' +
    '<div style="margin-top:10px">' + note('Priority = (' + CFG.priority.target + ' − topic %) × exam weight × trend factor (Declining ' + CFG.priority.fDeclining + ', Stable or Fluctuating ' + CFG.priority.fFlat + ', Improving ' + CFG.priority.fImproving + '). Only Weakness labels resting on ' + CFG.provisionalMin + '+ assessments are ranked.') + '</div></div>');
  const sel = o.subs.find(s => s.sid === UI.subj) || o.subs[0];
  const f = sel.f, pr = sel.pr;
  const domRisk = SUBJ(sel.sid).domains.map(d => domainStats(stu, sel.sid, d.name)).filter(Boolean).map(d => esc(d.name) + ' ' + d.risk).join(', ');
  const explain = panel(sel.name + ', explained', '<div class="panel-body grid" style="gap:10px">' +
    '<div class="formula">H ' + fmt1(f.H) + ', R ' + fmt1(f.R) + ', trend ' + (f.slope >= 0 ? '+' : '') + fmt1(f.slope) + (Math.abs(f.slope) > CFG.pred.clamp ? ' (capped to ' + (pr.T > 0 ? '+' : '') + pr.T + ')' : '') + '\nP = ' + CFG.pred.wH + ' × ' + fmt1(f.H) + ' + ' + CFG.pred.wR + ' × ' + fmt1(f.R) + ' + ' + fmt1(pr.T) + ' = ' + fmt1(pr.base) +
    (pr.shift ? '\nAfter reassessment: ' + fmt1(pr.base) + ' + ' + fmt1(pr.shift) + ' = ' + fmt1(pr.P) : '') + '\nRange ' + pr.low + '–' + pr.high + '% (h ≈ ' + pr.h + ')</div>' +
    '<dl class="kv"><dt>Domain risk</dt><dd>' + domRisk + '</dd><dt>Main factors</dt><dd>' + sel.factors.map(esc).join('; ') + '</dd><dt>Confidence</dt><dd>' + pr.conf + ' · ' + esc(pr.confWhy) + '</dd><dt>Risk</dt><dd>' + pr.risk + (pr.escalated ? ' (raised from ' + pr.baseRisk + ': ' + esc(pr.reasons.join('; ')) + ')' : ' · base ' + pr.baseRisk + ', no escalation') + '</dd></dl></div>',
    '<select class="selectf" data-pick="subj" aria-label="Subject to explain">' + subjOpts(sel.sid) + '</select>');
  const chart = progressChart(stu, sel.sid);
  const recs = recommendations(stu);
  const ivs = STATE.interventions.filter(i => i.stu === stu.id);
  const next = [];
  ivs.forEach(i => next.push([esc(i.topic) + ' · ' + esc(SUBJ(i.sid).name), esc(REC_RULES.find(r => r.id === i.rule).action) + ' · ' + i.start + ' to ' + i.due, 'clock', '#2563eb', pill(i.status)]));
  recs.topicRecs.forEach(r => next.push([esc(r.topic) + ' · ' + esc(r.subject) + ' · ' + Math.round(r.pct) + '%', esc(r.rule.action) + ' · ' + esc(r.rule.load) + ', ' + CFG.rec.cycleDays / 7 + ' weeks, then a short reassessment', 'target', '#f67000', studentSide ? pill('Recommended') : '<button class="btn ghost sm" type="button" data-assign="' + stu.id + '|' + r.sid + '|' + esc(r.topic) + '">Assign</button>']));
  recs.extra.forEach(r => next.push([esc(r.subject) + ' · ' + esc(r.why), esc(r.rule.action) + (r.topics ? ': ' + r.topics.slice(0, 3).map(t => esc(t.name) + ' ' + t.w.toFixed(2)).join(', ') : ''), 'layers', '#7859fc', pill(r.rule.load, 'p-mute')]));
  const todo = listPanel('What to do next', next, '<span class="chip">Max ' + CFG.rec.maxActive + ' active topics</span>', 'No priority topics. Keep going.');
  const hist = (repSub(stu, sel.sid) ? repSub(stu, sel.sid).history : []).map(h => tr([isoToD(h.date), esc(h.event), '<span class="num">' + fmt1(h.P) + '%</span>', '<span class="num">' + h.low + '–' + h.high + '%</span>', confPill(h.confidence), riskPill(h.risk, h.escalated)]));
  const histP = panel('Prediction history · ' + sel.name, table(['As of', 'Event', 'Predicted', 'Range', 'Confidence', 'Risk'], hist, { minw: 560, empty: 'Needs at least two assessments.' }) + '<div class="panel-body">' + note('Results are append-only with an as_of date, so any past state can be replayed.') + '</div>');
  return head + subjTable + '<div class="g2">' + explain + sw + '</div><div class="g2">' + chart + todo + '</div>' + histP;
}
function progressChart(stu, sid) {
  const asm = ASM[sid], ys = stu.scores[sid];
  const pts = ys.map((v, i) => v === null ? null : { i: i, v: v }).filter(Boolean);
  const W = 460, H = 200, L = 40, R = 16, T = 18, B = 34;
  const vals = pts.map(p => p.v);
  const lo = Math.max(0, Math.floor((Math.min.apply(null, vals) - 8) / 10) * 10), hi = Math.min(100, Math.ceil((Math.max.apply(null, vals) + 8) / 10) * 10);
  const X = i => L + (asm.length === 1 ? 0 : i * (W - L - R) / (asm.length - 1));
  const Y = v => T + (hi - v) * (H - T - B) / (hi - lo);
  const fit = lsq(vals);
  const grid = [];
  for (let g = lo; g <= hi; g += 10) grid.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(g) + '" y2="' + Y(g) + '" stroke="#ececef"/><text x="' + (L - 6) + '" y="' + (Y(g) + 3.5) + '" font-size="10" text-anchor="end" fill="#6f6f74">' + g + '%</text>');
  const line = pts.map((p, k) => (k ? 'L' : 'M') + X(p.i) + ' ' + Y(p.v)).join(' ');
  const x0 = pts[0].i, x1 = pts[pts.length - 1].i;
  const tl = pts.length >= 2 ? '<line x1="' + X(x0) + '" y1="' + Y(fit.intercept) + '" x2="' + X(x1) + '" y2="' + Y(fit.intercept + fit.slope * (pts.length - 1)) + '" stroke="#6f6f74" stroke-dasharray="4 4" stroke-width="1.2"/>' : '';
  const dots = pts.map(p => '<circle cx="' + X(p.i) + '" cy="' + Y(p.v) + '" r="4" fill="var(--info)"/><text x="' + X(p.i) + '" y="' + (Y(p.v) - 9) + '" font-size="10.5" font-weight="600" text-anchor="middle" fill="#222">' + p.v + '%</text>').join('');
  const xl = asm.map((a, i) => '<text x="' + X(i) + '" y="' + (H - 14) + '" font-size="10" text-anchor="middle" fill="#6f6f74">' + esc(a.title) + '</text>').join('');
  return panel('Progress · ' + SUBJ(sid).name, '<div class="panel-body"><div class="tw"><svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;min-width:380px;height:auto" role="img" aria-label="Score per assessment with least-squares trend">' + grid.join('') + tl + '<path d="' + line + '" fill="none" stroke="var(--info)" stroke-width="2"/>' + dots + xl + '</svg></div>' +
    note('Dashed line = least-squares trend used by the trend engine: ' + (fit.slope >= 0 ? '+' : '') + fmt1(fit.slope) + ' points per assessment, residual SD ' + fmt1(fit.sd) + ' → ' + ((repSub(stu, sid) || {}).trend || '') + '.') + '</div>');
}
function pStudentReport() {
  const stu = stuById(UI.stu);
  return '<div class="pagehead" style="margin-top:-2px"><label class="lbl">Student <select class="selectf" data-pick="stu">' + stuOpts(UI.stu) + '</select></label>' +
    '<div class="right"><span class="chip">' + (stu.target != null ? 'Student target ' + stu.target + '% (replaces the pass-mark rule)' : 'No student target · pass mark ' + CFG.risk.passMark + '% applies') + '</span><button class="btn ghost sm" type="button" data-act="stu-target" data-ctx="' + stu.id + '">Set target</button></div></div>' + reportHtml(UI.stu, false);
}

function ivRow(i, studentSide) {
  const s = stuById(i.stu), rule = REC_RULES.find(r => r.id === i.rule);
  const btns = [];
  if (!studentSide) {
    if (i.status === 'Assigned') btns.push('<button class="btn ghost sm" type="button" data-iv="start" data-id="' + i.id + '">Start</button>');
    if (i.status === 'In progress') btns.push('<button class="btn ghost sm" type="button" data-iv="complete" data-id="' + i.id + '">Mark completed</button>');
    if (i.status === 'Completed') btns.push('<button class="btn sm" type="button" data-iv="marks" data-id="' + i.id + '">Enter reassessment</button>');
  }
  const ba = i.after != null ? '<span class="num">' + Math.round(i.before) + '% → ' + i.after + '%</span>' : '<span class="num">' + Math.round(i.before) + '%</span>';
  const pc = i.predAfter ? '<span class="num">' + i.predBefore.low + '–' + i.predBefore.high + ' → ' + i.predAfter.low + '–' + i.predAfter.high + '%</span> ' + riskPill(i.predAfter.risk) : '<small style="color:var(--muted)">After reassessment</small>';
  return tr(['<span class="mono">' + i.id + '</span>', stuCell(s, SUBJ(i.sid).name), esc(i.topic), '<span style="white-space:normal">' + esc(rule.action) + '</span>', esc(rule.load), i.start, i.due, pill(i.status), ba, pc, '<div class="acts">' + btns.join('') + '</div>'],
    fa({ subject: SUBJ(i.sid).name, status: i.status }, s.name + ' ' + i.topic + ' ' + i.id));
}
function pInterventions() {
  const st = ['All', 'Recommended', 'Assigned', 'In progress', 'Completed', 'Reassessed'];
  const t = UI.tab.iv || 0;
  const recRows = [];
  STUDENTS.forEach(s => recommendations(s).topicRecs.forEach(r => recRows.push(tr(['—', stuCell(s, r.subject), esc(r.topic), '<span style="white-space:normal">' + esc(r.rule.action) + '</span>', esc(r.rule.load), '—', '—', pill('Recommended'), '<span class="num">' + Math.round(r.pct) + '%</span>', '<small style="color:var(--muted)">Priority ' + fmt1(r.priority) + '</small>', '<div class="acts"><button class="btn sm" type="button" data-assign="' + s.id + '|' + r.sid + '|' + esc(r.topic) + '">Assign</button></div>'],
    fa({ subject: r.subject, status: 'Recommended' }, s.name + ' ' + r.topic)))));
  let rows = [];
  if (t === 0 || t === 1) rows = rows.concat(recRows);
  if (t !== 1) rows = rows.concat(STATE.interventions.filter(i => t === 0 || i.status === st[t]).map(i => ivRow(i)));
  const counts = st.map((s, i) => i === 0 ? '' : i === 1 ? recRows.length : STATE.interventions.filter(x => x.status === s).length);
  return tabs('iv', st.map((s, i) => s + (i ? ' (' + counts[i] + ')' : '')), t) +
    dpanel('iv-' + t, { size: 8, search: 'Search student, topic or ID', filters: [{ k: 'subject', label: 'Subject', opts: STRUCT.map(s => s.name) }] },
      ['ID', 'Student', 'Topic', 'Action', 'Load', 'Start', 'Due', 'Status', 'Topic % before → after', 'Prediction change', 'Action'], rows, { minw: 1180, empty: 'Nothing in this state.' }) +
    '<div class="g2">' + bullets('Lifecycle', ['Recommended → Assigned → In progress → Completed → Reassessed.', 'At most ' + CFG.rec.maxActive + ' priority topics are active per student, on a ' + CFG.rec.cycleDays + '-day cycle. Assign is refused when a student already has ' + CFG.rec.maxActive + '.', 'Marking an intervention completed creates a 10–15 question topic test of type Reassessment, weight 1.0.', 'Entering its result updates the topic % and moves the prediction: P′ = P + Σ (new − old) × exam weight.', 'A topic leaves the loop when it reaches ' + CFG.rec.exitPct + '%+ on two assessments.']) +
    bullets('Where practice sets come from', ['The school’s topic-tagged question bank.', 'Teacher-uploaded worksheets where no bank exists.', 'Recommendations are rules from a school-editable table, not AI.']) + '</div>';
}
function pReassessments() {
  const pend = STATE.interventions.filter(i => i.status === 'Completed');
  const done = STATE.interventions.filter(i => i.status === 'Reassessed');
  const reqs = STATE.requests.slice().sort((a, b) => (a.status === 'Pending' ? 0 : 1) - (b.status === 'Pending' ? 0 : 1));
  const reqRows = reqs.map(r => tr(['<span class="mono">' + r.id + '</span>', stuCell(stuById(r.stu), SUBJ(r.sid).name), esc(r.topic), esc(r.kind), '<span style="white-space:normal">' + esc(r.msg || '—') + '</span>', r.at, pill(r.status) + (r.reason ? '<div><small style="color:var(--muted)">' + esc(r.reason) + '</small></div>' : ''),
    r.status === 'Pending' ? '<div class="acts"><button class="btn sm" type="button" data-act="req-ok" data-ctx="' + r.id + '">Approve</button><button class="btn ghost sm" type="button" data-act="req-no" data-ctx="' + r.id + '">Decline</button></div>' : ''],
    fa({ status: r.status }, stuById(r.stu).name + ' ' + r.topic + ' ' + r.id)));
  return dpanel('sreq', { size: 6, title: 'Student requests', search: 'Search student or topic', filters: [{ k: 'status', label: 'Status', opts: ['Pending', 'Approved', 'Declined'] }] }, ['ID', 'Student', 'Topic', 'Type', 'Message', 'Raised', 'Status', 'Action'], reqRows, { minw: 900, empty: 'No student requests yet.' }) +
    panel('Waiting for marks', table(['Reassessment', 'Student', 'Subject', 'Topic', 'Type', 'Weight', 'Practice completed', 'Topic % now', 'Action'], pend.map(i => tr(['<span class="mono">' + i.reassess + '</span>', esc(stuById(i.stu).name), esc(SUBJ(i.sid).name), esc(i.topic), 'Reassessment · 10–15 questions', '1.0', i.completed, '<span class="num">' + Math.round(i.before) + '%</span>', '<div class="acts"><button class="btn sm" type="button" data-iv="marks" data-id="' + i.id + '">Enter marks</button></div>'])), { minw: 900, empty: 'No reassessment is waiting. Mark an intervention completed to create one.' })) +
    panel('Reassessed · effect on the prediction', table(['Reassessment', 'Student', 'Topic', 'Exam weight', 'Before', 'After', 'Shift in subject estimate', 'Subject range', 'Risk after'], done.map(i => tr(['<span class="mono">' + i.reassess + '</span>', esc(stuById(i.stu).name), esc(i.topic), topicInfo(i.sid, i.topic).w.toFixed(2), Math.round(i.before) + '%', i.after + '%', '<span class="num">' + (i.delta >= 0 ? '+' : '') + fmt1(i.delta) + '</span>', '<span class="num">' + i.predBefore.low + '–' + i.predBefore.high + ' → ' + i.predAfter.low + '–' + i.predAfter.high + '%</span>', riskPill(i.predAfter.risk)])), { minw: 900, empty: 'Nothing reassessed yet.' })) +
    bullets('Rules', ['Reassessments are topic-only. They update topic % but stay out of the subject trend line.', 'The subject prediction shifts by the measured topic change times its exam weight.', 'Approving a student request assigns practice on that topic, subject to the ' + CFG.rec.maxActive + ' active topic limit.', 'In the service the new topic % is computed from the reassessment marks. In this prototype you type the updated topic %.']);
}

/* What-if: the analytics service computes every estimate (POST /students/{id}/what-if). Nothing is stored. */
function wiRows(stu, sid) {
  const s = repSub(stu, sid);
  return topicsOf(sid).map(t => { const st = topicStats(stu, sid, t.name); return { name: t.name, id: t.id, w: t.w, tested: !!st, cur: st ? st.pct : (s ? s.R : 0) }; });
}
async function fetchCustom(stu, sid, k) {
  const t = UI.whatif[k] || {}, targets = {};
  Object.keys(t).forEach(n => { const id = topicId(sid, n); if (id != null) targets[id] = t[n]; });
  UI.wi[k].custom = Object.keys(targets).length ? await api('POST', '/students/' + stu.sid + '/what-if', { subject_id: SUBJ(sid).sid, targets: targets }) : null;
}
async function fetchWhatIf(stu, sid) {
  const k = key(stu.id, sid), base = '/students/' + stu.sid + '/what-if', subject_id = SUBJ(sid).sid;
  UI.wi[k] = { loading: true };
  try {
    const res = await Promise.all([api('POST', base, { subject_id: subject_id, scenario: 'plus10' }), api('POST', base, { subject_id: subject_id, scenario: 'practice' })]);
    UI.wi[k] = { plus: res[0], prac: res[1], custom: null };
    await fetchCustom(stu, sid, k);
  } catch (e) { UI.wi[k] = { error: e.message }; }
  if (current === 'overview/what-if' || current === 'student/what-if') renderPage();
}
function pWhatIf(studentSide) {
  const stu = stuById(studentSide ? ME : UI.wiStu), sid = UI.wiSubj, k = key(stu.id, sid);
  const pick = (studentSide ? '' : '<label class="lbl">Student <select class="selectf" data-pick="wistu">' + stuOpts(stu.id) + '</select></label>') + '<label class="lbl">Subject <select class="selectf" data-pick="wisubj">' + subjOpts(sid) + '</select></label>';
  const head = '<div class="pagehead" style="margin-top:-2px">' + pick + '</div>';
  const W = UI.wi[k];
  if (!W) { fetchWhatIf(stu, sid); return head + panel('What-if', '<div class="panel-body">Asking the analytics service…</div>'); }
  if (W.loading) return head + panel('What-if', '<div class="panel-body">Asking the analytics service…</div>');
  if (W.error) return head + '<div class="warnbox">' + esc(W.error) + '</div>';
  const rep = subjectReport(stu, sid), rows = wiRows(stu, sid), cur = W.plus.current, targets = UI.whatif[k] || {};
  const scen = [['Current performance continues', null], ['Weak topics improve by 10 points', W.plus], ['Recommended practice completed', W.prac]].map(s => {
    const r = s[1];
    const est = r ? r.estimate : cur;
    const ch = r ? Object.keys(r.targets).map(id => { const row = rows.find(x => String(x.id) === id); return { name: TNAME[id], target: r.targets[id], d: r.targets[id] - row.cur, w: row.w }; }) : [];
    const calc = ch.length ? fmt1(cur.P) + ' + ' + r.rho + ' × (' + ch.map(c => fmt1(c.d * c.w)).join(' + ') + ')' : fmt1(cur.P);
    const load = {}; ch.forEach(c => { load[c.name] = c.target; });
    return tr([esc(s[0]), ch.map(c => esc(c.name) + ' +' + Math.round(c.d)).join(', ') || 'None', '<span class="mono">' + calc + '</span>', '<b class="num">' + est.low + '–' + est.high + '%</b>',
      ch.length ? '<button class="btn ghost sm" type="button" data-scen="' + JSON.stringify(load).replace(/"/g, '&quot;') + '">Load into sliders</button>' : '']);
  });
  const sliders = rows.map(r => { const v = targets[r.name] !== undefined ? targets[r.name] : r.cur; return '<div class="slide"><span>' + esc(r.name) + ' <small style="color:var(--muted)">· ' + r.w.toFixed(2) + (r.tested ? '' : ' · untested, at R') + '</small></span><input type="range" min="0" max="100" step="1" value="' + Math.round(v) + '" data-wi="' + esc(r.name) + '" aria-label="Expected % for ' + esc(r.name) + '"><b class="num">' + Math.round(v) + '%</b></div>'; }).join('');
  const est = W.custom ? W.custom.estimate : { P: cur.P, low: cur.low, high: cur.high, risk: rep.pr.risk };
  const formula = W.custom ? fmt1(cur.P) + ' + ' + W.custom.rho + ' × ' + fmt1(W.custom.weighted_sum) + ' = ' + fmt1(est.P) + ' ± ' + rep.pr.h : 'Move a slider to see an estimate. Current P = ' + fmt1(cur.P) + ' ± ' + rep.pr.h;
  return head +
    panel('Scenarios · ' + SUBJ(sid).name + ' (current P = ' + fmt1(cur.P) + ')', table(['Scenario', 'Topic changes assumed', 'Calculation', 'Estimated final', ''], scen, { minw: 760 }) +
      '<div class="panel-body">' + note('P<sub>scenario</sub> = P + ρ × Σ Δ × exam weight, with ρ = ' + CFG.whatif.rho + ' because planned improvement rarely transfers in full. “Practice completed” assumes +' + CFG.whatif.gainUnder50 + ' for topics under 50% and +' + CFG.whatif.gain50to59 + ' for 50–59%.') + '</div>') +
    '<div class="g2">' + panel('Custom scenario · slide any topic', '<div class="panel-body">' + sliders + '</div>', '<button class="btn ghost sm" type="button" data-wireset="1">Reset</button>') +
    panel('Estimate', '<div class="panel-body grid" style="gap:12px"><div class="bigline"><div><div class="v">' + est.low + '–' + est.high + '%</div><div class="l">Estimated final range</div></div><div><div class="v">' + riskPill(est.risk) + '</div><div class="l">Risk at this estimate</div></div></div>' +
      '<div class="formula">' + formula + '</div>' +
      '<div class="warnbox">This is an estimate. It is never stored as the official prediction, and each topic is capped at 100%.</div>' +
      note('A large gain on a topic that carries little of the paper moves the subject estimate only a little. Pick topics by marks at stake, not by how low the score looks.') + '</div>') + '</div>';
}

function pSchool() {
  const rows = CLASSES.map(c => { const m = CLASS_SUMMARIES[c.class_id] || {}; return tr(['<b>Class ' + c.grade + '</b> <small style="color:var(--muted)">' + esc(c.academic_year) + '</small>' + (c.class_id === CLASS_ID ? ' ' + pill('Open', 'p-info') : ''),
    m.students, m.high, m.medium, m.low, fmt1(m.predicted_average || 0) + '%', pill('Live', 'p-ok')]); });
  return panel('Risk distribution by class', table(['Class', 'Students', 'High', 'Medium', 'Low', 'Average predicted', 'Source'], rows, { minw: 620 })) +
    panel('Prediction accuracy after finals', '<div class="panel-body grid" style="gap:10px">' + table(['Metric', 'Target', 'This year'], [
      tr(['Mean absolute error vs actual final', '≤ 6 percentage points', '<small style="color:var(--muted)">After the Yearly exam</small>']),
      tr(['Range hit rate (actual inside predicted range)', '≥ 80%', '<small style="color:var(--muted)">After the Yearly exam</small>']),
      tr(['High-risk recall (scored < 55 and were flagged High)', '≥ 70%', '<small style="color:var(--muted)">After the Yearly exam</small>'])
    ], { minw: 560 }) + note('Accuracy is measured once final results arrive. The per-school backtest on last year’s results is Phase 1.5; ML replaces the rule only if it beats it on MAE and hit rate on a held-out year.') + '</div>');
}

/* ---- reports (copy as CSV; downloads are blocked inside an artifact) ---- */
const REPORTS = [
  { id: 'perf', name: 'Class performance summary', desc: 'Current %, predicted score, range, confidence, risk and trend per student.',
    build: () => ({ cols: ['Student', 'Admission no', 'Current %', 'Predicted %', 'Range', 'Confidence', 'Risk', 'Trend'], rows: STUDENTS.map(s => { const o = overallReport(s); return [s.name, s.adm, fmt1(o.current), fmt1(o.P), o.low + '–' + o.high, o.conf, o.risk, o.trend]; }) }) },
  { id: 'subj', name: 'Subject performance', desc: 'Weighted current % of every student in each subject.',
    build: () => ({ cols: ['Student'].concat(STRUCT.map(s => s.name)), rows: STUDENTS.map(s => [s.name].concat(STRUCT.map(x => fmt1(features(s, x.id).Hraw)))) }) },
  { id: 'riskd', name: 'Risk distribution', desc: 'High, Medium and Low counts per subject.',
    build: () => ({ cols: ['Subject', 'High', 'Medium', 'Low'], rows: STRUCT.map(s => { const rs = STUDENTS.map(st => subjectReport(st, s.id).pr.risk); return [s.name, rs.filter(r => r === 'High').length, rs.filter(r => r === 'Medium').length, rs.filter(r => r === 'Low').length]; }) }) },
  { id: 'topicw', name: 'Topic weakness', desc: 'Class average and number of students weak per topic, weakest first.',
    build: () => { const out = []; STRUCT.forEach(s => topicsOf(s.id).forEach(t => { const vs = STUDENTS.map(st => topicStats(st, s.id, t.name)).filter(Boolean); if (vs.length) out.push([s.name, t.name, t.w.toFixed(2), fmt1(vs.reduce((a, x) => a + x.pct, 0) / vs.length), vs.filter(x => x.label === 'Weakness').length]); })); out.sort((a, b) => a[3] - b[3]); return { cols: ['Subject', 'Topic', 'Exam weight', 'Class average %', 'Students weak'], rows: out }; } },
  { id: 'prio', name: 'Priority topics per student', desc: 'Top three weak topics per subject with their priority score.',
    build: () => { const out = []; STUDENTS.forEach(s => priorities(s).forEach((p, i) => out.push([s.name, i + 1, p.subject, p.name, fmt1(p.pct), p.trend, fmt1(p.priority)]))); return { cols: ['Student', 'Rank', 'Subject', 'Topic', 'Topic %', 'Trend', 'Priority score'], rows: out }; } },
  { id: 'trend', name: 'Trend report', desc: 'Slope, residual SD and label for every student and subject.',
    build: () => { const out = []; STUDENTS.forEach(s => STRUCT.forEach(x => { const f = features(s, x.id); out.push([s.name, x.name, fmt1(f.slopeRaw), fmt1(f.sd), f.n, f.trend]); })); return { cols: ['Student', 'Subject', 'Slope per assessment', 'Residual SD', 'Assessments', 'Trend'], rows: out }; } },
  { id: 'cov', name: 'Coverage report', desc: 'Share of the final paper assessed so far in each subject, and the untested topics.',
    build: () => ({ cols: ['Subject', 'Assessed share of final paper %', 'Untested topics'], rows: STRUCT.map(s => [s.name, Math.round(coverage(STUDENT_A, s.id)), topicsOf(s.id).filter(t => !TAGS[s.id][t.name] || !TAGS[s.id][t.name].length).map(t => t.name + ' ' + t.w.toFixed(2)).join('; ') || 'None']) }) },
  { id: 'iveff', name: 'Intervention effectiveness', desc: 'Topic % and prediction before and after each reassessment.',
    build: () => ({ cols: ['Student', 'Subject', 'Topic', 'Before %', 'After %', 'Shift in estimate', 'Range before', 'Range after', 'Risk after'], rows: STATE.interventions.filter(i => i.status === 'Reassessed').map(i => [stuById(i.stu).name, SUBJ(i.sid).name, i.topic, Math.round(i.before), i.after, fmt1(i.delta), i.predBefore.low + '–' + i.predBefore.high, i.predAfter.low + '–' + i.predAfter.high, i.predAfter.risk]) }) },
  { id: 'ivlog', name: 'Intervention log', desc: 'Every intervention with its status and dates.',
    build: () => ({ cols: ['ID', 'Student', 'Subject', 'Topic', 'Status', 'Start', 'Due'], rows: STATE.interventions.map(i => [i.id, stuById(i.stu).name, SUBJ(i.sid).name, i.topic, i.status, i.start, i.due]) }) },
  { id: 'cfglog', name: 'Configuration log', desc: 'Every saved config version and what changed.',
    build: () => ({ cols: ['Version', 'Saved', 'By', 'Change'], rows: CFG_HISTORY.map(h => ['v' + h.v, h.at, h.by, h.change]) }) }
];
function toCsv(b) { const q = v => '"' + String(v).replace(/"/g, '""') + '"'; return [b.cols.map(q).join(',')].concat(b.rows.map(r => r.map(q).join(','))).join('\n'); }
function pReports() {
  return '<div class="cards">' + [[String(REPORTS.length), 'Reports', 'All computed from stored results'], ['CSV', 'Export', 'Copy to the clipboard'], [CLASS_NAME, 'Scope', 'The class chosen at the top']].map(c => '<div class="card"><div><div class="v">' + c[0] + '</div><div class="l">' + c[1] + '</div><div class="sub">' + c[2] + '</div></div></div>').join('') + '</div>' +
    panel('Reports', '<div class="panel-body"><div class="setup">' + REPORTS.map(r => '<button class="scard reportcard" type="button" data-act="report" data-ctx="' + r.id + '"><div class="si">' + svg('chart') + '</div><div><b>' + esc(r.name) + '</b><small>' + esc(r.desc) + '</small><br><small class="cnt">' + r.build().rows.length + ' rows</small></div></button>').join('') + '</div></div>') +
    bullets('Rules', ['Filters are intersected with your classes on the server.', 'A downloaded file cannot be started from inside this prototype, so every report opens as a table with a Copy CSV button.', 'The prediction-accuracy report appears after the Yearly exam, once actual results exist to compare with.']);
}
function reportModal(id) {
  const r = REPORTS.find(x => x.id === id), b = r.build();
  openModal({ title: r.name, wide: true, body: '<span class="lbl">' + b.rows.length + ' rows · as_of ' + STATE.asOf + ' · config v' + CFG.version + '</span>' + table(b.cols, b.rows.map(row => tr(row.map(c => esc(c)))), { minw: 640, empty: 'Nothing to report yet.' }) + '<div id="csvfall"></div>',
    actions: [{ label: 'Copy CSV', run: f => {
      const csv = toCsv(b);
      const fall = () => { document.getElementById('csvfall').innerHTML = '<label class="fl"><span>Select all and copy</span><textarea class="ta" readonly>' + esc(csv) + '</textarea></label>'; const t = document.querySelector('#csvfall textarea'); if (t) { t.focus(); t.select(); } toast('Your browser blocked the clipboard. The CSV is selected below, press Ctrl or Cmd + C.', 1); };
      try { navigator.clipboard.writeText(csv).then(() => toast('Copied ' + b.rows.length + ' rows as CSV.')).catch(fall); } catch (e) { fall(); }
      return false;
    } }] });
}

/* ---- setup pages with search, filters, paging and add / edit / delete ---- */
function weightCheck() {
  return panel('Exam-weight check', table(['Subject', 'Final max marks', 'Topics', 'Sum of exam weights', ''], STRUCT.map(s => { const sum = topicsOf(s.id).reduce((a, t) => a + t.w, 0); return tr(['<b>' + esc(s.name) + '</b>', '<span class="num">' + s.final + '</span>', topicsOf(s.id).length, '<b class="num">' + sum.toFixed(2) + '</b>', Math.abs(sum - 1) < 1e-9 ? pill('Sums to 1.00', 'p-ok') : pill('Must sum to 1.00', 'p-bad')]); }), { minw: 560 }));
}
function pStructure() {
  const rows = [];
  STRUCT.forEach(s => s.domains.forEach(d => {
    if (!d.topics.length) rows.push(tr([esc(s.name), esc(d.name), '<small style="color:var(--muted)">No topics yet</small>', '—', pill('Not assessed', 'p-mute'), '<div class="acts">' + iab('dom-del', s.id + '|' + d.name, 'Delete domain', 'trash') + '</div>'], fa({ subject: s.name }, s.name + ' ' + d.name)));
    d.topics.forEach(t => {
      const used = TAGS[s.id][t[0]] && TAGS[s.id][t[0]].length;
      rows.push(tr([esc(s.name), esc(d.name), '<b>' + esc(t[0]) + '</b>', '<span class="num">' + t[1].toFixed(2) + '</span>', used ? pill('Assessed in ' + TAGS[s.id][t[0]].length, 'p-ok') : pill('Not assessed', 'p-mute'),
        '<div class="acts">' + iab('topic-view', s.id + '|' + t[0], 'View', 'eye') + iab('topic-edit', s.id + '|' + t[0], 'Edit weight', 'edit') + iab('topic-del', s.id + '|' + t[0], 'Delete', 'trash') + '</div>'], fa({ subject: s.name }, s.name + ' ' + d.name + ' ' + t[0])));
    });
  }));
  return '<div class="cards">' + [['CBSE', 'Board template in use', 'Cloned 01 Jun 2026'], ['Class 10', 'Class', 'Academic year 2026–27'], [String(STRUCT.length), 'Subjects', 'As defined by the board'], [String(STRUCT.reduce((a, s) => a + topicsOf(s.id).length, 0)), 'Topics', 'Smallest unit any mark is tagged to']].map(c => '<div class="card"><div><div class="v">' + c[0] + '</div><div class="l">' + c[1] + '</div><div class="sub">' + c[2] + '</div></div></div>').join('') + '</div>' +
    weightCheck() +
    dpanel('struct', { size: 10, title: 'Class 10 · Subject → Domain → Topic', search: 'Search subject, domain or topic', filters: [{ k: 'subject', label: 'Subject', opts: STRUCT.map(s => s.name) }],
      right: '<button class="btn ghost sm" type="button" data-act="dom-add" data-ctx="">+ Add domain</button><button class="btn sm" type="button" data-act="topic-add" data-ctx="">+ Add topic</button>' },
      ['Subject', 'Domain', 'Topic', 'Exam weight', 'Status', 'Action'], rows, { minw: 760, right: [5] }) +
    fieldList('Add topic form fields', [['Subject', 'Choose from the class’s subjects', 1], ['Domain', 'Choose a domain of that subject', 1], ['Topic name', 'Unique within the subject', 1], ['Exam weight', 'Share of the final paper, 0 to 1', 1]]) +
    bullets('Rules', ['The hierarchy stops at four levels: Class, Subject, Domain, Topic. Sections are a filter, not a level.', 'Each topic carries exam_weight, its share of the final paper from the board blueprint. Weights in a subject sum to 1.00.', 'A topic that already has marks cannot be deleted; its history must stay replayable.', 'Platform board templates (CBSE, ICSE, IGCSE, state boards) are cloned per school. A school never sees another school’s structure.', 'Every table and query is scoped by school_id.']);
}
function pAssessments() {
  const rows = [];
  STRUCT.forEach(s => ASM[s.id].forEach((a, i) => {
    const tags = topicsOf(s.id).filter(t => TAGS[s.id][t.name] && TAGS[s.id][t.name].indexOf(i) >= 0).map(t => t.name);
    rows.push(tr(['<span class="mono">' + a.id + '</span>', esc(s.name), esc(a.title), esc(typeById(a.type).short), '<span class="num">' + typeById(a.type).w + '</span>', a.date, '<span class="num">' + a.max + '</span>', '<span style="white-space:normal">' + esc(tags.join(', ')) + '</span>', pill('Synced from myMschool', 'p-info'), '<div class="acts">' + iab('asm-view', 'asm|' + a.id, 'View', 'eye') + iab('asm-lock', '', 'Marks come from the ERP, so synced assessments are read-only', 'edit', ' disabled') + iab('asm-lock', '', 'Synced assessments cannot be deleted', 'trash', ' disabled') + '</div>'],
      fa({ subject: s.name, type: typeById(a.type).short }, a.id + ' ' + s.name + ' ' + a.title + ' ' + tags.join(' '))));
  }));
  PLANNED.forEach(p => rows.push(tr(['<span class="mono">' + p.id + '</span>', esc(SUBJ(p.sid).name), esc(p.title), esc(typeById(p.type).short), '<span class="num">' + typeById(p.type).w + '</span>', p.date, '<span class="num">' + p.max + '</span>', '<span style="white-space:normal">' + p.topics.map(t => esc(t[0]) + ' ' + t[1]).join(', ') + '</span>', pill('Scheduled', 'p-warn'),
    '<div class="acts">' + iab('asm-view', 'plan|' + p.id, 'View', 'eye') + iab('plan-edit', p.id, 'Edit', 'edit') + iab('plan-del', p.id, 'Delete', 'trash') + '</div>'], fa({ subject: SUBJ(p.sid).name, type: typeById(p.type).short }, p.id + ' ' + SUBJ(p.sid).name + ' ' + p.title + ' ' + p.topics.map(t => t[0]).join(' ')))));
  STATE.interventions.filter(i => i.reassess).forEach(i => rows.push(tr(['<span class="mono">' + i.reassess + '</span>', esc(SUBJ(i.sid).name), 'Reassessment · ' + esc(i.topic), 'Reassessment', '1', i.completed, '15 Q', esc(i.topic), pill(i.status === 'Reassessed' ? 'Marked' : 'Waiting for marks', i.status === 'Reassessed' ? 'p-ok' : 'p-warn'), '<div class="acts">' + iab('asm-view', 'ra|' + i.id, 'View', 'eye') + '</div>'],
    fa({ subject: SUBJ(i.sid).name, type: 'Reassessment' }, i.reassess + ' ' + SUBJ(i.sid).name + ' ' + i.topic + ' reassessment'))));
  rows.push(tr(['<span class="mono">YR</span>', 'All subjects', 'Yearly exam', 'Yearly (final)', '—', 'Mar 2027', '100', 'Every topic', pill('Prediction target', 'p-mute'), ''], fa({ subject: 'All', type: 'Yearly' }, 'yearly exam final')));
  const typeNames = Array.from(new Set(TYPES.filter(t => !t.final).map(t => t.short).concat(['Reassessment'])));
  return dpanel('asm', { size: 8, title: 'Assessments · ' + CLASS_NAME, search: 'Search ID, subject, title or topic', filters: [{ k: 'subject', label: 'Subject', opts: STRUCT.map(s => s.name) }, { k: 'type', label: 'Type', opts: typeNames }],
    right: '<button class="btn sm" type="button" data-act="asm-new" data-ctx="">+ Create assessment</button>' },
    ['ID', 'Subject', 'Title', 'Type', 'Weight', 'Date', 'Max marks', 'Topics tagged', 'Source', 'Action'], rows, { minw: 1120, right: [9] }) +
    fieldList('Create assessment form fields', [['Subject', 'One of the class’s subjects', 1], ['Type', 'Sets the weight from Assessment Types', 1], ['Title', 'Shown in reports and tooltips', 1], ['Date', 'When it will be held', 1], ['Max marks', 'Must equal the sum of marks per topic', 1], ['Topics and marks', 'Up to three topics, each with its marks', 1]]) +
    bullets('Rules', ['Marks for synced assessments come from myMschool Exam Management and stay read-only here. A scheduled assessment can be edited or deleted until marks are published.', 'Phase 1 stores one score row per student, per assessment, per topic. Phase 2 adds one row per question from answer sheets; the engines read both the same way.', 'The final exam (Yearly or board) is the prediction target and never an input for the same year.', 'Absent students are excluded, not counted as zero.', 'A topic still to be taught this term stays out of the priority list until it has been assessed.']);
}
function pTypes() {
  const rows = TYPES.map(t => tr([esc(t.name), t.final ? '—' : '<b class="num">' + t.w + '</b>', esc(t.erp), t.final ? pill('Prediction target, never an input', 'p-mute') : t.id === 're' ? pill('Topic-only, outside the trend line', 'p-info') : t.custom ? pill('Custom', 'p-info') : pill('Input', 'p-ok'),
    '<div class="acts">' + iab('type-view', t.id, 'View', 'eye') + (t.final ? '' : iab('type-edit', t.id, 'Edit', 'edit') + iab('type-del', t.id, 'Delete', 'trash')) + '</div>'], fa({}, t.name)));
  return dpanel('types', { title: 'Assessment-type weights · editable per school', search: 'Search type', right: '<button class="btn sm" type="button" data-act="type-add" data-ctx="">+ Add type</button>' }, ['Assessment type', 'Weight', 'Maps to myMschool term', 'Role', 'Action'], rows, { minw: 700, right: [4] }) +
    '<section class="panel"><div class="panel-body grid" style="gap:8px"><div class="formula">Level % = Σ (w × marks obtained) ÷ Σ (w × max marks) × 100</div>' + note('w is the assessment-type weight. Higher levels sum marks; they never average the averages below them. Overall % averages subject percentages weighted by each subject’s final-exam max marks. Changing a weight saves a new config version and recomputes. A type that is already in use cannot be deleted.') + '</div></section>' +
    fieldList('Add type form fields', [['Name', 'Shown in assessments and reports', 1], ['Weight', 'Greater than 0; defaults range from 0.25 to 3.0', 1], ['Maps to myMschool term', 'Optional text for the sync mapping', 0]]);
}
const CFG_FIELDS = [
  ['Bands', [['bands.strong', 'Strong from (%)'], ['bands.average', 'Average from (%)'], ['bands.ni', 'Needs improvement from (%)'], ['provisionalMin', 'Assessments before a label is final']]],
  ['Strength & weakness', [['strength.pct', 'Strength: weighted % at least'], ['strength.latest', 'Strength: latest score at least'], ['strength.weak', 'Weakness: weighted % below'], ['strength.inconsistentSd', 'Inconsistent: residual SD at least'], ['priority.target', 'Priority target (%)']]],
  ['Trend', [['trend.minN', 'Insufficient below n'], ['trend.fluctSd', 'Fluctuating: residual SD at least'], ['trend.slope', 'Improving / Declining: |slope| at least'], ['priority.fDeclining', 'Priority factor, Declining'], ['priority.fImproving', 'Priority factor, Improving']]],
  ['Prediction', [['pred.wH', 'w_H (historical)'], ['pred.wR', 'w_R (recent)'], ['pred.clamp', 'Trend clamp ±'], ['range.base', 'Range base h'], ['range.cap', 'Range cap']]],
  ['Risk', [['risk.low', 'Low risk from P'], ['risk.medium', 'Medium risk from P'], ['risk.passMark', 'Pass mark (%)']]],
  ['Recommendations & what-if', [['rec.maxActive', 'Active topics per student'], ['rec.cycleDays', 'Cycle length (days)'], ['whatif.rho', 'Realisation factor ρ']]]
];
const getP = p => p.split('.').reduce((o, k) => o[k], CFG);
function pThresholds() {
  const groups = CFG_FIELDS.map(g => panel(g[0], '<div class="panel-body"><div class="form">' + g[1].map(f => '<label class="fl"><span>' + esc(f[1]) + '</span><input type="number" step="any" id="cfg-' + f[0].replace('.', '-') + '" data-cfg="' + f[0] + '" value="' + getP(f[0]) + '"></label>').join('') + '</div></div>')).join('');
  return '<div class="pagehead" style="margin-top:-2px"><span class="chip">Current: config v' + CFG.version + '</span><button class="btn sm" type="button" data-savecfg="1" style="margin-left:auto">Save as new version</button></div>' +
    '<div class="g2">' + groups + '</div>' +
    panel('Version history', table(['Version', 'Saved', 'By', 'Change'], CFG_HISTORY.slice().reverse().map(h => tr(['<b>v' + h.v + '</b>', h.at, esc(h.by), '<span style="white-space:normal">' + esc(h.change) + '</span>'])), { minw: 560 })) +
    note('Thresholds live in analytics_config keyed by school and version. Saving never edits an old version, so every stored result still names the rules that made it.');
}
function pRecRules() {
  const rows = REC_RULES.map(r => tr([esc(r.cond), '<span style="white-space:normal">' + esc(r.action) + '</span>', esc(r.load), r.custom ? pill('Manual, not auto-applied', 'p-info') : pill('Built in', 'p-mute'), '<button type="button" class="pill ' + (r.on ? 'p-ok' : 'p-mute') + '" data-act="rule-toggle" data-ctx="' + r.id + '" title="Click to switch">' + (r.on ? 'On' : 'Off') + '</button>',
    '<div class="acts">' + iab('rule-edit', r.id, 'Edit', 'edit') + iab('rule-del', r.id, 'Delete', 'trash') + '</div>'], fa({ status: r.on ? 'On' : 'Off' }, r.cond + ' ' + r.action)));
  return dpanel('rules', { title: 'Recommendation rules · school-editable', search: 'Search condition or action', filters: [{ k: 'status', label: 'Status', opts: ['On', 'Off'] }], right: '<button class="btn sm" type="button" data-act="rule-add" data-ctx="">+ Add rule</button>' },
    ['Condition', 'Action', 'Default load', 'Kind', 'On', 'Action'], rows, { minw: 860, right: [5] }) +
    '<div class="g2">' + bullets('Limits', ['At most ' + CFG.rec.maxActive + ' priority topics are active per student at a time.', 'Default cycle: ' + CFG.rec.cycleDays + ' days of practice, then a short reassessment.', 'Every action ends in a reassessment that updates the prediction.']) +
    bullets('Rules, not AI', ['Each priority topic maps to one action from this table.', 'Switching a built-in rule Off removes its recommendations immediately. Built-in rules cannot be deleted.', 'A manual rule is a note for teachers; the engine does not apply it on its own.', 'An LLM may later rewrite the plan as friendlier text, from stored numbers only. That is not in the MVP.']) + '</div>';
}
function pStudents() {
  const rows = STUDENTS.map(s => { const o = overallReport(s); const nA = activeInterventions(s.id).length; return tr([stuCell(s), s.section, '<span class="num">' + Math.round(o.current) + '%</span>', '<span class="num">' + o.low + '–' + o.high + '%</span>', riskPill(o.risk), s.target != null ? '<b class="num">' + s.target + '%</b>' : '<small style="color:var(--muted)">None</small>', '<span class="num">' + nA + '</span>', pill('Active', 'p-ok'),
    '<div class="acts">' + iab('stu-view', s.id, 'Open report', 'eye') + iab('stu-target', s.id, 'Set target', 'target') + '</div>'], fa({ risk: o.risk }, s.name + ' ' + s.adm)); });
  return dpanel('stus', { size: 8, title: 'Students · synced from myMschool', search: 'Search name or admission number', filters: [{ k: 'risk', label: 'Risk', opts: ['High', 'Medium', 'Low'] }] },
    ['Student', 'Section', 'Current', 'Predicted range', 'Risk', 'Student target', 'Active topics', 'Enrolment', 'Action'], rows, { minw: 960, right: [8] }) +
    fieldList('Student target form fields', [['Student', 'From the synced student record', 1], ['Target %', 'Leave empty to use the school pass mark', 0]]) +
    bullets('Rules', ['Students, classes and subjects are read-only copies from myMschool. Names and enrolment are changed in the ERP, not here.', 'A school can set a student target (for example 90% for board toppers). The “low end below target” rule then replaces the pass-mark rule for that student.', 'Every figure is scoped by school_id.']);
}
function pSync() {
  return '<div class="cards">' + [['< 5 min', 'Recompute target', 'From marks published to new results'], [STATE.syncLog[0].recompute, 'Last recompute', STATE.syncLog[0].at], ['02:00', 'Nightly full sync', 'Students, classes, marks, backfill'], ['Read-only', 'ERP access', 'myMschool MySQL stays the system of record']].map(c => '<div class="card"><div><div class="v">' + c[0] + '</div><div class="l">' + c[1] + '</div><div class="sub">' + c[2] + '</div></div></div>').join('') + '</div>' +
    dpanel('sync', { size: 6, title: 'Sync and recompute log', search: 'Search trigger or scope', right: '<button class="btn ghost sm" type="button" data-recompute="1">Recompute now</button><button class="btn sm" type="button" data-fullsync="1">Run full sync</button>' },
      ['When', 'Trigger', 'What was read', 'Rows', 'Recompute', 'Status'], STATE.syncLog.map(l => tr([l.at, esc(l.kind), '<span style="white-space:normal">' + esc(l.what) + '</span>', '<span class="num">' + l.rows + '</span>', l.recompute, pill(l.ok ? 'Done within 5 min' : 'Late', l.ok ? 'p-ok' : 'p-bad')], fa({}, l.kind + ' ' + l.what))), { minw: 820 }) +
    panel('Pipeline', '<div class="panel-body">' + table(['Stage', 'Reads', 'Writes', 'Trigger'], [
      ['ERP sync', 'myMschool students, classes, exam marks', 'student, enrolment, assessment, score', 'Marks published; nightly full sync'],
      ['Performance engine', 'score, question_topic, assessment_type.weight', 'performance_record (4 levels)', 'New or changed scores'],
      ['Trend engine', 'performance_record history', 'trend on subject and domain records', 'After performance run'],
      ['Strength & weakness', 'performance_record, topic.exam_weight', 'priority areas', 'After trend run'],
      ['Prediction engine', 'performance_record, trend, coverage, config', 'prediction_record (+ factors)', 'After priority run; on what-if request'],
      ['Recommendation engine', 'priority areas, prediction_record, rule table', 'recommendation, intervention', 'After prediction run'],
      ['Reassessment', 'intervention due dates', 'new assessment + score rows', 'Intervention completed or due'],
      ['Dashboard API', 'all result tables', '—', 'User request (read only)']
    ].map(r => tr(r)), { minw: 760 }) + '</div>');
}

/* ---- student side ---- */
function pMyReport() { return reportHtml(ME, true); }
function pMyPlan() {
  const stu = stuById(ME);
  const recs = recommendations(stu), ivs = STATE.interventions.filter(i => i.stu === ME);
  const pri = priorities(stu).slice(0, 3);
  const cards = '<div class="cards">' + pri.map(p => '<div class="card"><div><div class="v">' + Math.round(p.pct) + '%</div><div class="l">' + esc(p.name) + ' · ' + esc(p.subject) + '</div><div class="sub">Priority ' + fmt1(p.priority) + ' · exam weight ' + p.w.toFixed(2) + ' · ' + esc(p.trend) + '</div></div><div class="ci" style="--ck:#f67000">' + svg('target') + '</div></div>').join('') + '</div>';
  const rows = ivs.map(i => ivRow(i, true));
  recs.topicRecs.forEach(r => rows.push(tr(['—', stuCell(stu, r.subject), esc(r.topic), '<span style="white-space:normal">' + esc(r.rule.action) + '</span>', esc(r.rule.load), '—', '—', pill('Recommended'), Math.round(r.pct) + '%', '<small style="color:var(--muted)">Your teacher assigns it</small>', ''], fa({ subject: r.subject, status: 'Recommended' }, r.topic))));
  return (pri.length ? cards : '<div class="okbox">No priority topics right now.</div>') +
    dpanel('myplan', { title: 'My practice plan', search: 'Search topic', filters: [{ k: 'subject', label: 'Subject', opts: STRUCT.map(s => s.name) }] }, ['ID', 'Student', 'Topic', 'Action', 'Load', 'Start', 'Due', 'Status', 'Topic %', 'Prediction change', ''], rows, { minw: 1080, empty: 'Nothing assigned yet.' }) +
    bullets('How the plan works', ['Your teacher picks up to ' + CFG.rec.maxActive + ' topics at a time, for ' + CFG.rec.cycleDays / 7 + ' weeks of practice.', 'After the practice there is a short topic test (10–15 questions).', 'Its result updates your topic % and your predicted range.', 'Want help sooner? Use <b>Ask For Help</b> in the menu.']);
}
function pMyProgress() {
  const stu = stuById(ME);
  return '<div class="pagehead" style="margin-top:-2px"><label class="lbl">Subject <select class="selectf" data-pick="subj">' + subjOpts(UI.subj) + '</select></label></div>' + progressChart(stu, UI.subj) +
    panel('My assessments · ' + SUBJ(UI.subj).name, table(['Date', 'Assessment', 'Type', 'Weight', 'Marks', '%'], ASM[UI.subj].map((a, i) => { const v = stu.scores[UI.subj][i]; return tr([a.date, esc(a.title), esc(typeById(a.type).short), typeById(a.type).w, v === null ? 'Absent' : '<span class="num">' + fmt1(v / 100 * a.max) + ' / ' + a.max + '</span>', v === null ? '—' : v + '%']); }), { minw: 560 }));
}
function pHelp() {
  const stu = stuById(ME), h = UI.help;
  const tested = topicsOf(h.sid).filter(t => topicStats(stu, h.sid, t.name));
  if (!tested.some(t => t.name === h.topic)) h.topic = tested.length ? tested[0].name : '';
  const mine = STATE.requests.filter(r => r.stu === ME);
  const form = panel('Ask your teacher', '<div class="panel-body"><div class="form">' +
    '<label class="fl"><span>Subject <span class="req">*</span></span><select id="hf-sid" data-hf="sid">' + subjOpts(h.sid) + '</select></label>' +
    '<label class="fl"><span>Topic <span class="req">*</span></span><select id="hf-topic" data-hf="topic">' + tested.map(t => '<option' + (t.name === h.topic ? ' selected' : '') + '>' + esc(t.name) + '</option>').join('') + '</select><small>Only topics you have been assessed on</small></label>' +
    '<label class="fl"><span>What do you need? <span class="req">*</span></span><select id="hf-kind" data-hf="kind">' + ['Help with this topic', 'A short topic test'].map(k => '<option' + (k === h.kind ? ' selected' : '') + '>' + k + '</option>').join('') + '</select></label>' +
    '<label class="fl wide"><span>Message</span><textarea class="ta" id="hf-msg" data-hf="msg" placeholder="Tell your teacher what is difficult">' + esc(h.msg) + '</textarea></label></div>' +
    '<div class="rowflex" style="margin-top:12px"><button class="btn" type="button" data-act="help-send" data-ctx="">Send to my teacher</button><span class="lbl">Your teacher decides whether to assign practice. You can have up to ' + CFG.rec.maxActive + ' active topics.</span></div></div>');
  return form + dpanel('myreq', { title: 'My requests', search: 'Search topic', filters: [{ k: 'status', label: 'Status', opts: ['Pending', 'Approved', 'Declined'] }] }, ['ID', 'Subject', 'Topic', 'Type', 'Raised', 'Status'], mine.map(r => tr(['<span class="mono">' + r.id + '</span>', esc(SUBJ(r.sid).name), esc(r.topic), esc(r.kind), r.at, pill(r.status) + (r.reason ? '<div><small style="color:var(--muted)">' + esc(r.reason) + '</small></div>' : '')], fa({ status: r.status }, r.topic + ' ' + r.id))), { minw: 620, empty: 'You have not sent any request yet.' }) +
    bullets('Rules', ['A request goes to your class teacher. It does not change your marks or your prediction.', 'If approved, the practice appears under What To Do Next with its dates.', 'Students cannot assign themselves interventions.']);
}

/* ========== page registry ========== */
const API = {
  perf: 'GET /students/{id}/performance?level=topic', pred: 'GET /students/{id}/predictions', whatif: 'POST /students/{id}/what-if',
  queue: 'GET /classes/{id}/risk-queue', heat: 'GET /classes/{id}/topic-heatmap', ivNew: 'POST /interventions', ivPatch: 'PATCH /interventions/{id}', recompute: 'POST /recompute'
};
const PROPOSED = ' ‹proposed›';
const PAGES = {
  'overview/dashboard': { name: 'Class Dashboard', icon: 'grid', key: 'academic_intelligence.overview.class_dashboard', desc: 'The chosen class at a glance: risk counts, what needs you today, schedule, recent activity and the weakest topics.', render: pDashboard,
    api: [API.queue, API.heat, 'GET /classes/{id}/summary' + PROPOSED], db: ['Reads performance_record, prediction_record, recommendation, intervention', 'Filtered by school_id and the teacher’s classes'],
    rules: ['Nothing is computed in the browser in production. Every number comes from the analytics API and carries as_of and config_version.', 'Counts use the latest record per student; older records stay for replay.'], fr: ['FR-16'], tasks: ['T10', 'T11'] },
  'overview/risk-queue': { name: 'Risk Queue', icon: 'alert', key: 'academic_intelligence.overview.risk_queue', desc: 'Students sorted High risk first, then by the gap between their predicted score and the target.', render: pRiskQueue,
    api: [API.queue, API.pred], db: ['Reads prediction_record (latest per student and subject)'], rules: ['Base risk from P, raised once on Declining trend, Low confidence or low end below pass mark / target. Never lowered.', 'Overall averages subject predictions by final-exam marks.'], fr: ['FR-11', 'FR-16'], tasks: ['T7', 'T10', 'T11'] },
  'overview/heatmap': { name: 'Topic Heatmap', icon: 'layers', key: 'academic_intelligence.overview.topic_heatmap', desc: 'Students × topics for one subject. Each cell is the weighted topic % and its band.', render: pHeatmap,
    api: [API.heat, API.perf], db: ['Reads performance_record at topic level'], rules: ['Provisional cells (fewer than 2 assessments) have a dashed outline and are never ranked.', 'Untested topics are grey and stay out of priority until assessed.'], fr: ['FR-05', 'FR-06', 'FR-07', 'FR-16'], tasks: ['T4', 'T10', 'T11'] },
  'overview/student-report': { name: 'Student Report', icon: 'file', key: 'academic_intelligence.overview.student_report', desc: 'Current vs predicted range per subject, risk, strengths and priority topics, with drill-down from subject to domain to topic.', render: pStudentReport,
    api: [API.perf, 'GET /students/{id}/performance?level=domain', API.pred], db: ['Reads performance_record (4 levels), prediction_record (+ factors JSON), recommendation, intervention'],
    rules: ['Every number opens the assessments behind it.', 'Predictions are ranges with confidence and factors, never a promise.', 'Labels need 2+ assessments; otherwise they are provisional.'], fr: ['FR-05', 'FR-06', 'FR-07', 'FR-08', 'FR-09', 'FR-10', 'FR-11', 'FR-12', 'FR-13', 'FR-16'], tasks: ['T4', 'T5', 'T6', 'T7', 'T10', 'T11'] },
  'overview/interventions': { name: 'Intervention Tracker', icon: 'clock', key: 'academic_intelligence.overview.intervention_tracker', desc: 'Assign recommended practice, track it to completion and see how each reassessment moved the prediction.', render: pInterventions,
    api: [API.ivNew, API.ivPatch, 'GET /interventions?class={id}' + PROPOSED], db: ['recommendation (priority_rank, action_type, resource_ref, status)', 'intervention (start_date, due_date, completed_at, reassessment_id)'],
    rules: ['Max 3 active priority topics per student; default two-week cycle.', 'Completion creates a Reassessment assessment of weight 1.0.'], fr: ['FR-14', 'FR-15', 'FR-16'], tasks: ['T8', 'T10', 'T11'] },
  'overview/reassessments': { name: 'Reassessments', icon: 'check', key: 'academic_intelligence.overview.reassessments', desc: 'Student requests, short topic tests and their marks. Marks move the prediction.', render: pReassessments,
    api: [API.ivPatch, API.recompute, 'GET /student-requests' + PROPOSED, 'PATCH /student-requests/{id}' + PROPOSED], db: ['New assessment (type Reassessment) + score rows', 'intervention.reassessment_id links back', 'New prediction_record appended', 'Student requests: table not in the PRD'],
    rules: ['Topic-only: updates topic %, stays out of the subject trend line.', 'P′ = P + Σ (new − old) × exam_weight.'], fr: ['FR-15'], tasks: ['T8', 'T9'] },
  'overview/what-if': { name: 'What-if Simulator', icon: 'sliders', chip: 'Phase 1.5', key: 'academic_intelligence.overview.what_if', desc: 'Try hypothetical topic gains and see the estimated final range. Results are estimates and never stored.', render: () => pWhatIf(false),
    api: [API.whatif], db: ['Reads prediction_record and performance_record. Writes nothing.'], rules: ['ρ = 0.7 by default, recalibrated yearly from how much reassessment gains showed up in finals.', 'Any single topic is capped at 100%; the result is always a range.'], fr: ['FR-17'], tasks: ['Phase 1.5'] },
  'overview/reports': { name: 'Reports & Analytics', icon: 'chart', key: 'academic_intelligence.overview.reports', desc: 'Ten reports computed from stored results, each copied as CSV.', render: pReports,
    api: ['GET /reports/{reportKey}' + PROPOSED], db: ['Reads every result table. Writes nothing.'], rules: ['Filters are intersected with your classes on the server.'], fr: ['FR-16'], tasks: ['T10', 'T11'] },
  'overview/school': { name: 'School Analytics', icon: 'school', chip: 'Not in MVP', key: 'academic_intelligence.overview.school_analytics', desc: 'Risk distribution by class and subject, weakest topics school-wide and prediction accuracy after finals.', render: pSchool,
    api: ['GET /schools/{id}/analytics' + PROPOSED], db: ['Reads prediction_record across classes'], rules: ['Admin and principal only.', 'School-wide analytics are outside the MVP; the PRD lists them under the dashboard views.'], fr: ['FR-16', 'FR-18'], tasks: ['Phase 1.5'] },
  'setup/structure': { name: 'Academic Structure', icon: 'list', key: 'academic_intelligence.setup.academic_structure', desc: 'Class → Subject → Domain → Topic for your school and board, with each topic’s share of the final paper.', render: pStructure,
    api: ['GET /structure?class={id}' + PROPOSED, 'POST /topics' + PROPOSED, 'PUT /topics/{id}' + PROPOSED, 'DELETE /topics/{id}' + PROPOSED], db: ['school, class, subject, domain, topic (exam_weight, is_core)'], rules: ['Four levels only. Board templates are cloned per school.'], fr: ['FR-01'], tasks: ['T1', 'T2'] },
  'setup/assessments': { name: 'Assessments & Tagging', icon: 'tag', key: 'academic_intelligence.setup.assessments', desc: 'Assessments synced from myMschool Exam Management or scheduled here, each tagged to topics with marks per topic.', render: pAssessments,
    api: ['GET /assessments?class={id}' + PROPOSED, 'POST /assessments' + PROPOSED, 'PUT /assessments/{id}' + PROPOSED, 'DELETE /assessments/{id}' + PROPOSED], db: ['assessment, question, question_topic, score (question_id null in Phase 1)'], rules: ['Final exam is never an input.', 'Absent rows are excluded.'], fr: ['FR-02', 'FR-03', 'FR-04'], tasks: ['T3'] },
  'setup/types': { name: 'Assessment Types & Weights', icon: 'scale', key: 'academic_intelligence.setup.assessment_types', desc: 'Weight per assessment type, mapped to myMschool exam terms.', render: pTypes,
    api: ['GET /config' + PROPOSED, 'PUT /config' + PROPOSED], db: ['assessment_type (name, weight, is_final)', 'analytics_config (school_id, version)'], rules: ['Defaults: Pre-board 3.0, Half-yearly 2.0, PT 1.5, Class test 1.0, Reassessment 1.0, Quiz 0.5, Assignment 0.5, Practice 0.25.'], fr: ['FR-03', 'FR-05'], tasks: ['T2', 'T4'] },
  'setup/thresholds': { name: 'Thresholds & Rules', icon: 'settings', key: 'academic_intelligence.setup.thresholds', desc: 'Bands, trend, prediction, risk and recommendation settings, saved as numbered versions.', render: pThresholds,
    api: ['GET /config' + PROPOSED, 'PUT /config' + PROPOSED, API.recompute], db: ['analytics_config keyed by school_id and version'], rules: ['Every stored result records the config version it used.', 'Weights w_H and w_R are later calibrated per school by grid search on last year’s data.'], fr: ['FR-06', 'FR-11'], tasks: ['T2'] },
  'setup/rec-rules': { name: 'Recommendation Rules', icon: 'target', key: 'academic_intelligence.setup.recommendation_rules', desc: 'The rule table that maps each priority topic to one action.', render: pRecRules,
    api: ['GET /recommendation-rules' + PROPOSED, 'PUT /recommendation-rules/{id}' + PROPOSED], db: ['Rule table (school-editable)', 'recommendation'], rules: ['Rules, not AI.'], fr: ['FR-14'], tasks: ['T8'] },
  'setup/students': { name: 'Students & Targets', icon: 'users', key: 'academic_intelligence.setup.students', desc: 'Students synced from myMschool, with their current risk and an optional student target.', render: pStudents,
    api: ['GET /classes/{id}/students' + PROPOSED, 'PUT /students/{id}/target' + PROPOSED], db: ['student, enrolment (read-only copies)', 'Target: stored with the school config'], rules: ['A student target replaces the pass-mark rule for that student.'], fr: ['FR-02', 'FR-11'], tasks: ['T3', 'T7'] },
  'setup/sync': { name: 'ERP Sync & Recompute', icon: 'sync', key: 'academic_intelligence.setup.erp_sync', desc: 'Read-only sync from myMschool and the event-driven recompute pipeline.', render: pSync,
    api: [API.recompute, 'POST /sync/full' + PROPOSED], db: ['Writes student, enrolment, assessment, score', 'Job scheduler: Celery or RQ + Redis'], rules: ['Recompute runs within 5 minutes of marks being published.', 'The ERP stays the system of record for marks.'], fr: ['FR-02'], tasks: ['T3', 'T9'] },
  'student/report': { name: 'My Report', icon: 'file', side: 'student', desc: 'Where you stand in every subject, your estimated final range and what is holding it down.', render: pMyReport,
    api: [API.perf, API.pred], db: ['Reads the student’s own performance_record and prediction_record'], rules: ['Student and parent see only this student.', 'Ranges are estimates, never promises.'], fr: ['FR-16'], tasks: ['T10', 'T11'] },
  'student/plan': { name: 'What To Do Next', icon: 'target', side: 'student', desc: 'Your priority topics, the practice your teacher assigned and when the short test is due.', render: pMyPlan,
    api: [API.pred, 'GET /students/{id}/interventions' + PROPOSED], db: ['recommendation, intervention'], rules: ['Only teachers assign interventions.'], fr: ['FR-14', 'FR-16'], tasks: ['T8', 'T11'] },
  'student/progress': { name: 'My Progress', icon: 'trend', side: 'student', desc: 'Your score in each assessment and the trend line the prediction uses.', render: pMyProgress,
    api: [API.perf], db: ['Reads score and performance_record history'], rules: ['History is replayed from append-only records.'], fr: ['FR-08', 'FR-16'], tasks: ['T5', 'T11'] },
  'student/what-if': { name: 'What If', icon: 'sliders', side: 'student', chip: 'Phase 1.5', desc: 'Slide a topic up and see how your estimated range would move.', render: () => pWhatIf(true),
    api: [API.whatif], db: ['Writes nothing'], rules: ['Estimates only, never stored.'], fr: ['FR-17'], tasks: ['Phase 1.5'] },
  'student/help': { name: 'Ask For Help', icon: 'help', side: 'student', desc: 'Ask your teacher for help on a topic or for a short topic test.', render: pHelp,
    api: ['POST /student-requests' + PROPOSED, 'GET /student-requests?student={id}' + PROPOSED], db: ['Student requests: table not in the PRD'], rules: ['Only the class teacher can assign practice.'], fr: ['FR-14', 'FR-15'], tasks: ['T8', 'T11'] }
};
const PATHS = {};
Object.keys(PAGES).forEach(p => { PATHS[p] = p.indexOf('student/') === 0 ? '/student/academic-intelligence/' + p.split('/')[1] : '/school/academic-intelligence/' + p; });
const STAFF_TREE = { id: 'ai', name: 'Academic Intelligence', icon: 'brain', children: [
  { id: 'overview', name: 'Overview', page: 'overview/dashboard', children: ['dashboard', 'risk-queue', 'heatmap', 'student-report', 'interventions', 'reassessments', 'what-if', 'reports', 'school'].map(x => 'overview/' + x) },
  { id: 'setup', name: 'Setup', page: 'setup/structure', children: ['structure', 'assessments', 'types', 'thresholds', 'rec-rules', 'students', 'sync'].map(x => 'setup/' + x) }] };
const STUDENT_TREE = { id: 'ai', name: 'My Academics', icon: 'brain', children: [
  { id: 'student', name: 'Student A', page: 'student/report', children: ['report', 'plan', 'progress', 'what-if', 'help'].map(x => 'student/' + x) }] };
const ROLES = {
  staff: { home: 'overview/dashboard', avatar: 'KR', who: 'Signed in as Kavita Rao, teacher and admin', badge: '<b>Teacher / Admin side</b>Kavita Rao · {CLASS}', foot: 'Academic Intelligence · analytics service' },
  student: { home: 'student/report', avatar: 'SA', who: 'Signed in as Student A (parent view is the same)', badge: '<b>Student / Parent side</b>Student A · {CLASS}', foot: 'Student and parent app' }
};

/* ========== shell state ========== */
const shell = document.getElementById('shell');
const store = { get(k, d) { try { const v = localStorage.getItem('ainav2.' + k); return v === null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('ainav2.' + k, v); } catch (e) { } } };
let current = store.get('page', 'overview/dashboard'); if (!PAGES[current]) current = 'overview/dashboard';
const sideOf = p => PAGES[p] && PAGES[p].side === 'student' ? 'student' : 'staff';
let role = sideOf(current);
let openBranch = 'ai', openSub = current.split('/')[0];
shell.dataset.color = store.get('color', 'blue'); shell.dataset.mode = store.get('mode', 'light'); shell.dataset.collapsed = store.get('collapsed', 'false'); shell.dataset.density = store.get('density', 'comfortable');

function applyRole() {
  const r = ROLES[role];
  shell.dataset.role = role;
  const av = document.getElementById('avatar'); av.textContent = r.avatar; av.title = r.who;
  document.getElementById('sideBadge').innerHTML = r.badge.replace('{CLASS}', CLASS_NAME);
  paintClassSelect();
  document.getElementById('sideFoot').textContent = r.foot;
  document.querySelectorAll('#roleSwitch button').forEach(b => b.setAttribute('aria-pressed', b.dataset.role === role ? 'true' : 'false'));
}
function navBtn(cls, label, icon, extra, tag) {
  return '<button type="button" class="nav-btn ' + cls + '" ' + (extra || '') + '>' + (icon ? '<span class="ico">' + svg(icon) + '</span>' : '<span class="dot"></span>') + '<span class="label">' + esc(label) + '</span>' + (tag ? '<span class="tagm">' + esc(tag) + '</span>' : '') + '</button>';
}
function renderNav() {
  const m = role === 'student' ? STUDENT_TREE : STAFF_TREE;
  const mOpen = openBranch === m.id;
  let h = '<ul><li class="nav-item">' + navBtn('has-sub' + (mOpen ? ' open' : ' branch-active'), m.name, m.icon, 'data-branch="' + m.id + '" aria-expanded="' + mOpen + '"') + '<div class="sub-wrap' + (mOpen ? ' open' : '') + '"><ul>';
  m.children.forEach(sub => {
    const so = mOpen && openSub === sub.id, inSub = current.split('/')[0] === sub.id;
    h += '<li class="nav-item">' + navBtn('has-sub' + (so ? ' open' : '') + (inSub ? ' branch-active' : ''), sub.name, null, 'data-sub="' + sub.id + '" data-page="' + sub.page + '" aria-expanded="' + so + '"') +
      '<div class="sub-wrap' + (so ? ' open' : '') + '"><ul>' + sub.children.map(p => '<li class="nav-item">' + navBtn(current === p ? 'current' : '', PAGES[p].name, null, 'data-page="' + p + '"', PAGES[p].chip) + '</li>').join('') + '</ul></div></li>';
  });
  document.getElementById('sideNav').innerHTML = h + '</ul></div></li></ul>';
}
function bellItems() {
  const items = [];
  if (role === 'staff') {
    pendingReqs().forEach(r => items.push(['help', '#7859fc', stuById(r.stu).name + ' asked for help on ' + r.topic, SUBJ(r.sid).name + ' · ' + r.at, 'overview/reassessments']));
    STATE.interventions.filter(i => i.status === 'Completed').forEach(i => items.push(['file', '#f67000', 'Enter marks: ' + i.topic + ' · ' + stuById(i.stu).name, 'Reassessment ' + i.reassess, 'overview/reassessments']));
    const hi = STUDENTS.filter(s => overallReport(s).risk === 'High');
    if (hi.length) items.push(['alert', '#e02424', hi.length + ' student' + (hi.length === 1 ? '' : 's') + ' at High risk', hi.slice(0, 3).map(s => s.name).join(', ') + (hi.length > 3 ? ' and ' + (hi.length - 3) + ' more' : ''), 'overview/risk-queue']);
  } else {
    STATE.requests.filter(r => r.stu === ME && r.status !== 'Pending').forEach(r => items.push([r.status === 'Approved' ? 'check' : 'alert', r.status === 'Approved' ? '#16a34a' : '#e02424', 'Your request ' + r.id + ' was ' + r.status.toLowerCase(), r.topic + (r.reason ? ' · ' + r.reason : ''), r.status === 'Approved' ? 'student/plan' : 'student/help']));
    STATE.interventions.filter(i => i.stu === ME && /Assigned|In progress/.test(i.status)).forEach(i => items.push(['clock', '#2563eb', 'Practice due ' + i.due, i.topic + ' · ' + SUBJ(i.sid).name, 'student/plan']));
  }
  return items;
}
function paintBell() { const n = bellItems().length, b = document.getElementById('bellN'); b.textContent = n; b.hidden = n === 0; }
function renderPage() {
  const p = PAGES[current], seg = current.split('/')[0];
  const section = seg === 'overview' ? 'Overview' : seg === 'setup' ? 'Setup' : 'My Academics';
  const crumb = '<nav class="bc"><span>' + (role === 'student' ? 'Academics' : 'Academic Intelligence') + '</span><span class="sep">/</span><span>' + section + '</span><span class="sep">/</span><span class="here">' + esc(p.name) + '</span></nav>';
  const head = '<div class="pagehead"><div><h1>' + esc(p.name) + '</h1><p>' + esc(p.desc) + '</p></div><div class="right">' +
    (p.chip ? '<span class="chip phase">' + esc(p.chip) + '</span>' : '') +
    (seg === 'overview' ? '<span class="lbl"><b style="color:var(--fg)">' + CLASS_NAME + '</b> · ' + (BUNDLE ? BUNDLE.class.academic_year : '') + '</span>' : '') +
    '<span class="chip">as_of ' + STATE.asOf + ' · config v' + CFG.version + '</span>' +
    '<span class="chip sample" title="Seeded demo data. Student A reproduces the PRD worked example; classmates are generated">Demo data</span></div></div>';
  const foot = '<p class="footnote">' + (p.key ? 'Permission key <span class="mono">' + esc(p.key) + '</span> (proposed) · ' : '') + p.fr.map(esc).join(' · ') + ' · route <span class="mono">' + esc(PATHS[current]) + '</span> · open <b>Spec</b> for the endpoints, tables and rules behind this page · press <span class="kbd">/</span> to search a table</p>';
  document.getElementById('page').innerHTML = crumb + head + p.render() + foot;
  document.getElementById('tbTitle').textContent = p.name;
  document.getElementById('tbPath').textContent = PATHS[current];
  applyTables(); paintBell(); renderSpec();
}
function renderSpec() {
  const p = PAGES[current];
  document.getElementById('specTitle').textContent = p.name;
  const sec = (t, inner) => '<div class="spec-s"><h3>' + t + '</h3>' + inner + '</div>';
  const eps = p.api.map(a => { const prop = a.indexOf(PROPOSED) > 0; a = a.replace(PROPOSED, ''); const i = a.indexOf(' '); return '<div class="ep"><b>' + esc(a.slice(0, i)) + '</b> ' + esc(a.slice(i + 1)) + (prop ? '<em>proposed, not in the PRD</em>' : '') + '</div>'; }).join('');
  const access = p.side === 'student'
    ? '<ul><li>Student or parent login. The token carries school_id and student_id; only this student’s records come back.</li></ul>'
    : '<div class="ep">' + esc(p.key || '') + '<em>proposed</em></div><ul><li>Teacher sees their classes; admin and principal see the school. Setup pages are admin only.</li><li>The Node.js backend checks the role and school_id, then proxies /analytics/* to the Python service with a JWT carrying school_id.</li></ul>';
  document.getElementById('specBody').innerHTML =
    sec('Route', '<div class="ep">' + esc(PATHS[current]) + '</div>') + sec('Access', access) + sec('Analytics API (FastAPI)', eps) +
    sec('Tables', '<ul>' + p.db.map(d => '<li>' + esc(d) + '</li>').join('') + '</ul>') + sec('Rules', '<ul>' + p.rules.map(r => '<li>' + esc(r) + '</li>').join('') + '</ul>') +
    sec('Requirements', '<div class="tasktags">' + p.fr.map(f => '<span>' + esc(f) + '</span>').join('') + '</div>') +
    sec('Build plan tasks', '<div class="tasktags">' + p.tasks.map(t => '<span>' + esc(t) + '</span>').join('') + '</div>') +
    sec('Data source', '<ul><li>Every figure on this page comes from the analytics API (Python engines). The browser only formats it.</li><li>Open /docs on this server for the interactive API reference.</li></ul>');
}
function go(page) {
  if (!PAGES[page]) return;
  current = page; role = sideOf(page); openBranch = 'ai'; openSub = page.split('/')[0];
  store.set('page', page); store.set('page.' + role, page);
  if (window.innerWidth <= 760) shell.dataset.drawer = 'false';
  applyRole(); renderNav(); renderPage();
  document.getElementById('work').scrollTop = 0;
}

/* ========== toast and modal ========== */
let toastTimer = null;
function toast(msg, bad) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.toggle('bad', !!bad); t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 4600); }
let MODAL = null;
function openModal(o) {
  MODAL = o;
  const f = document.getElementById('mForm');
  f.className = 'modal' + (o.wide ? ' wide' : '');
  f.innerHTML = '<div class="modal-h"><b id="mTitle">' + esc(o.title) + '</b><button type="button" class="btn ghost sm" data-mclose style="margin-left:auto">Close</button></div><div class="modal-b">' + o.body + '</div><div class="modal-f">' +
    (o.actions || []).map((a, i) => '<button type="' + (a.submit ? 'submit' : 'button') + '" class="btn' + (a.ghost ? ' ghost' : '') + '" data-mi="' + i + '">' + esc(a.label) + '</button>').join('') + '<button type="button" class="btn ghost" data-mclose>' + ((o.actions || []).length ? 'Cancel' : 'Done') + '</button></div>';
  document.getElementById('modalBd').hidden = false;
  const first = f.querySelector('.modal-b input, .modal-b select'); (first || f.querySelector('[data-mclose]')).focus();
}
function closeModal() { document.getElementById('modalBd').hidden = true; MODAL = null; }
function runModal(i) {
  const a = MODAL && MODAL.actions[i];
  if (!a) return;
  const r = a.run(document.getElementById('mForm'));
  if (r && typeof r.then === 'function') {                 /* a save that talks to the API */
    const btns = document.querySelectorAll('#mForm .modal-f button'); btns.forEach(b => { b.disabled = true; });
    r.then(res => { if (res !== false) closeModal(); else btns.forEach(b => { b.disabled = false; }); })
      .catch(e => { toast(e.message, 1); btns.forEach(b => { b.disabled = false; }); });
    return;
  }
  if (r !== false) closeModal();
}
document.getElementById('mForm').addEventListener('submit', e => { e.preventDefault(); if (MODAL) { const i = MODAL.actions.findIndex(a => a.submit); if (i >= 0) runModal(i); } });
document.getElementById('mForm').addEventListener('click', e => {
  if (e.target.closest('[data-mclose]')) { closeModal(); return; }
  const g = e.target.closest('[data-mgo]'); if (g) { closeModal(); go(g.dataset.mgo); return; }
  const c = e.target.closest('[data-cmd]'); if (c) { closeModal(); runCmd(c.dataset.cmd); return; }
  const b = e.target.closest('[data-mi]'); if (b && b.type !== 'submit') runModal(+b.dataset.mi);
});
document.getElementById('mForm').addEventListener('input', e => { if (e.target.id === 'cmdq') renderCmd(e.target.value); });
document.getElementById('mForm').addEventListener('change', e => {
  if (e.target.name === 'asub') { const sid = e.target.value; document.querySelectorAll('#mForm select[name^="tp"]').forEach(sel => { sel.innerHTML = topicOptions(sid); }); }
});
document.getElementById('modalBd').addEventListener('click', e => { if (e.target.id === 'modalBd') closeModal(); });
const fv = (f, n) => { const el = f.elements[n]; return el ? String(el.value || '').trim() : ''; };
const field = (label, control, hint, wide) => '<label class="fl' + (wide ? ' wide' : '') + '"><span>' + label + '</span>' + control + (hint ? '<small>' + esc(hint) + '</small>' : '') + '</label>';
const topicOptions = sid => '<option value="">None</option>' + topicsOf(sid).map(t => '<option>' + esc(t.name) + '</option>').join('');

/* ----- command palette (Ctrl or Cmd + K) ----- */
function cmdItems() {
  const out = [];
  const tree = role === 'student' ? STUDENT_TREE : STAFF_TREE;
  tree.children.forEach(sub => sub.children.forEach(p => out.push({ id: 'page|' + p, label: PAGES[p].name, sub: sub.name, ico: PAGES[p].icon })));
  if (role === 'staff') STUDENTS.forEach(s => out.push({ id: 'stu|' + s.id, label: s.name, sub: 'Student report · ' + s.adm, ico: 'users' }));
  return out;
}
function renderCmd(q) {
  const needle = (q || '').trim().toLowerCase();
  const list = cmdItems().filter(x => !needle || (x.label + ' ' + x.sub).toLowerCase().indexOf(needle) >= 0).slice(0, 14);
  document.getElementById('cmdlist').innerHTML = list.length ? list.map(x => '<button type="button" data-cmd="' + esc(x.id) + '"><span class="cico">' + svg(x.ico) + '</span>' + esc(x.label) + '<small>' + esc(x.sub) + '</small></button>').join('') : '<small style="color:var(--muted);padding:8px">Nothing matches.</small>';
  MODAL && (MODAL.first = list[0] ? list[0].id : null);
}
function runCmd(id) { const p = id.split('|'); if (p[0] === 'page') go(p[1]); else { UI.stu = p[1]; go('overview/student-report'); } }
function openCmd() {
  openModal({ title: 'Jump to', body: '<input id="cmdq" type="search" placeholder="Type a page or a student name" style="width:100%;font:inherit;border:1px solid #b7b7b7;border-radius:8px;padding:9px 11px" autocomplete="off" aria-label="Jump to"><div class="cmdlist" id="cmdlist"></div>',
    actions: [{ label: 'Open', submit: true, run: () => { if (MODAL && MODAL.first) { const id = MODAL.first; closeModal(); runCmd(id); return false; } return false; } }] });
  renderCmd('');
}
function openBell() {
  const items = bellItems();
  openModal({ title: 'Alerts', body: items.length ? '<div class="cmdlist">' + items.map(x => '<button type="button" data-mgo="' + x[4] + '"><span class="cico" style="background:' + x[1] + '18;color:' + x[1] + '">' + svg(x[0]) + '</span><span><b style="display:block">' + esc(x[2]) + '</b><small style="margin-left:0">' + esc(x[3]) + '</small></span></button>').join('') + '</div>' : '<div class="okbox">Nothing needs you right now.</div>', actions: [] });
}

/* "i" source modals: the assessments behind a number */
function sourceModal(spec) {
  const p = spec.split('|'), kind = p[0], stu = stuById(p[1]);
  if (kind === 'topic') {
    const sid = p[2], name = p[3], st = topicStats(stu, sid, name);
    const rows = st.pts.map(x => tr([x.a.date, esc(x.a.title), esc(typeById(x.a.type).short), '<span class="num">' + x.w + '</span>', x.v + '%', '<span class="num">' + fmt1(x.w * x.v) + '</span>']));
    if (st.ov) rows.push(tr(['—', 'Reassessment', 'Reassessment', '1', fmt1(st.ov.pct) + '%', 'Measured by the reassessment']));
    openModal({ title: name + ' · ' + stu.name, wide: true, body: table(['Date', 'Assessment', 'Type', 'Weight w', 'Topic %', 'w × %'], rows, { minw: 560 }) +
      '<div class="formula">Topic % = Σ (w × %) ÷ Σ w = ' + fmt1(st.pct) + '%' + (st.ov ? ' (blended with its reassessment: before it ' + fmt1(st.ov.before) + '%, measured ' + fmt1(st.ov.pct) + '%)' : '') + '\nBand ' + st.band + ' · label ' + st.label + ' · trend ' + st.trend + ' · n = ' + st.n + (st.priority != null ? '\nPriority = (' + CFG.priority.target + ' − ' + fmt1(st.pct) + ') × ' + st.w.toFixed(2) + ' × ' + trendFactor(st.trend) + ' = ' + fmt1(st.priority) : '') + '</div>' + note('Marks per topic are equal across this sample’s papers, so the weighted marks sum reduces to a weighted mean of topic percentages.'), actions: [] });
    return;
  }
  if (kind === 'subject' || kind === 'pred') {
    const sid = p[2], r = subjectReport(stu, sid), f = r.f, pr = r.pr;
    const recentIds = f.rec.map(x => x.a.id);
    const rows = f.pts.map(x => tr([x.a.date, esc(x.a.title), esc(typeById(x.a.type).short), '<span class="num">' + x.w + '</span>', '<span class="num">' + fmt1(x.m) + ' / ' + x.M + '</span>', x.pct + '%', recentIds.indexOf(x.a.id) >= 0 ? pill('In R', 'p-info') : '']));
    const body = table(['Date', 'Assessment', 'Type', 'Weight w', 'Marks m / M', '%', ''], rows, { minw: 600 }) +
      '<div class="formula">H = Σ w·m ÷ Σ w·M = ' + fmt1(f.H) + '%   (all ' + f.n + ' assessments)\nR = same over the latest ' + f.rec.length + ' = ' + fmt1(f.R) + '%\nslope ' + fmt1(f.slopeRaw) + ' per assessment · residual SD ' + fmt1(f.sd) + ' · trend ' + f.trend + '\ncoverage ' + Math.round(f.cov) + '% of the final paper assessed' +
      (kind === 'pred' ? '\n\nP = ' + CFG.pred.wH + '×H + ' + CFG.pred.wR + '×R + clamp(slope, −' + CFG.pred.clamp + ', +' + CFG.pred.clamp + ') = ' + fmt1(pr.base) + (pr.shift ? ' → + reassessment shift ' + fmt1(pr.shift) + ' = ' + fmt1(pr.P) : '') +
        '\nh = ' + pr.hParts.map(x => fmt1(x[1]) + ' (' + x[0] + ')').join(' + ') + ' = ' + fmt1(pr.hRaw) + ' ≈ ' + pr.h + '\nrange ' + pr.low + '–' + pr.high + '% · confidence ' + pr.conf + ' · risk ' + pr.risk + (pr.escalated ? ' (raised from ' + pr.baseRisk + ')' : '') : '') + '</div>' +
      (kind === 'pred' ? '<dl class="kv"><dt>Top factors</dt><dd>' + r.factors.map(esc).join('<br>') + '</dd><dt>Model</dt><dd>rule-v1 · config v' + CFG.version + ' · as_of ' + STATE.asOf + '</dd></dl>' : '');
    openModal({ title: (kind === 'pred' ? 'Prediction · ' : '') + r.name + ' · ' + stu.name, wide: true, body: body, actions: [] });
    return;
  }
  if (kind === 'overall') {
    const o = overallReport(stu);
    openModal({ title: 'Overall · ' + stu.name, wide: true, body: table(['Subject', 'Final max marks', 'Current', 'Predicted P', 'Range'], o.subs.map(s => tr([esc(s.name), s.final, fmt1(s.f.Hraw) + '%', fmt1(s.pr.P) + '%', s.pr.low + '–' + s.pr.high + '%'])), { minw: 520 }) +
      '<div class="formula">Overall % averages subject percentages weighted by final-exam max marks = ' + fmt1(o.current) + '%\nOverall P = ' + fmt1(o.P) + '% · range = weighted average of subject range ends = ' + o.low + '–' + o.high + '%</div>' + note('The PRD defines the overall prediction as subject predictions averaged by final-exam marks. Averaging the range ends and taking the lowest subject confidence are this prototype’s reading of it.'), actions: [] });
  }
}

/* intervention actions: every change goes through the API, then the screens reload */
function assignModal(stuId, sid, topic) {
  const stu = stuById(stuId);
  if (activeInterventions(stuId).length >= CFG.rec.maxActive) { toast(stu.name + ' already has ' + CFG.rec.maxActive + ' active topics. Finish one first.', 1); return; }
  const rec = recommendations(stu).topicRecs.find(r => r.sid === sid && r.topic === topic);
  const st = topicStats(stu, sid, topic), rule = rec ? rec.rule : ruleFor(st);
  const start = dToIso(fmtDate(STATE.today)), due = dToIso(fmtDate(addDays(STATE.today, CFG.rec.cycleDays)));
  openModal({ title: 'Assign practice · ' + topic, body: '<div class="form">' +
    field('Student', '<input value="' + esc(stu.name) + '" readonly>') + field('Topic', '<input value="' + esc(topic) + ' · ' + Math.round(st.pct) + '%" readonly>') +
    field('Action', '<input value="' + esc(rule.action) + '" readonly>', 'From the rule table: ' + rule.cond, true) +
    field('Practice set', '<select name="set"><option>Question bank · ' + esc(topic) + ' (15 mixed)</option><option>Teacher worksheet upload</option></select>') +
    field('Start', '<input name="start" type="date" value="' + start + '">') + field('Due', '<input name="due" type="date" value="' + due + '">', CFG.rec.cycleDays + '-day cycle') + '</div>',
    actions: [{ label: 'Assign', submit: true, run: async f => {
      const s = fv(f, 'start'), d = fv(f, 'due');
      if (!s || !d || d < s) { toast('The due date must be on or after the start date.', 1); return false; }
      if (!rec || !rec.rec_id) { toast('This recommendation is out of date. Recompute from ERP Sync & Recompute, then try again.', 1); return false; }
      try { await api('POST', '/interventions', { rec_id: rec.rec_id, start_date: s, due_date: d }); } catch (e) { toast(e.message, 1); return false; }
      addActivity('Practice assigned', stu.name + ' · ' + topic + ' · due ' + isoToD(d), 'clock', '#2563eb', 'Assigned');
      await refresh(); toast(topic + ' assigned to ' + stu.name + '. Due ' + isoToD(d) + '.');
    } }] });
}
async function ivAction(kind, id) {
  const i = STATE.interventions.find(x => x.id === id); if (!i) return;
  const stu = stuById(i.stu);
  try {
    if (kind === 'start') {
      await api('PATCH', '/interventions/' + i.iid, { action: 'start' });
      addActivity('Practice started', stu.name + ' · ' + i.topic, 'clock', '#f67000', 'In progress'); await refresh(); toast(i.topic + ' practice started for ' + stu.name + '.'); return;
    }
    if (kind === 'complete') {
      const r = await api('PATCH', '/interventions/' + i.iid, { action: 'complete', on: dToIso(fmtDate(STATE.today)) });
      addActivity('Practice completed', stu.name + ' · ' + i.topic + ' · reassessment created', 'check', '#2563eb', 'Completed'); await refresh();
      toast('Completed. A reassessment (RA-' + r.reassessment_id + ') was created: a short test on ' + i.topic + ', weight 1.0.'); return;
    }
  } catch (e) { toast(e.message, 1); return; }
  if (kind === 'marks') {
    const st = topicStats(stu, i.sid, i.topic);
    openModal({ title: 'Reassessment result · ' + i.topic, body: '<div class="form">' + field('Student', '<input value="' + esc(stu.name) + '" readonly>') + field('Topic % before', '<input value="' + fmt1(st.ov ? st.ov.before : st.pct) + '%" readonly>') +
      field('Marks obtained <span class="req">*</span>', '<input name="mo" type="number" min="0" step="0.5" value="10" required>') + field('Out of <span class="req">*</span>', '<input name="mm" type="number" min="1" step="0.5" value="15" required>', 'A 10 to 15 question topic test') + '</div>' +
      note('The new topic % is marks ÷ out of. The subject prediction then moves by (new − old) × exam weight ' + topicInfo(i.sid, i.topic).w.toFixed(2) + ', computed by the analytics service.'),
      actions: [{ label: 'Save and recompute', submit: true, run: async f => {
        const mo = +fv(f, 'mo'), mm = +fv(f, 'mm');
        if (!(mm > 0) || !(mo >= 0 && mo <= mm)) { toast('Marks must be between 0 and the maximum.', 1); return false; }
        let r;
        try { r = await api('PATCH', '/interventions/' + i.iid, { action: 'result', marks_obtained: mo, max_marks: mm, on: dToIso(fmtDate(STATE.today)) }); } catch (e) { toast(e.message, 1); return false; }
        addActivity('Reassessment saved', stu.name + ' · ' + i.topic + ' · ' + r.before.low + '–' + r.before.high + '% → ' + r.after.low + '–' + r.after.high + '%', 'file', '#16a34a', 'Reassessed');
        await refresh();
        toast(SUBJ(i.sid).name + ' for ' + stu.name + ': ' + r.before.low + '–' + r.before.high + '% → ' + r.after.low + '–' + r.after.high + '%, risk ' + r.after.risk + '.');
      } }] });
  }
}

function plannedForm(p, subjSel) {
  const sid = p ? p.sid : subjSel;
  const ti = p ? p.type : 'ct';
  const tRow = i => '<label class="fl"><span>Topic ' + (i + 1) + (i === 0 ? ' <span class="req">*</span>' : '') + '</span><select name="tp' + i + '">' + topicOptions(sid) + '</select></label><label class="fl"><span>Marks ' + (i + 1) + '</span><input name="tm' + i + '" type="number" min="0" step="0.5" placeholder="0"></label>';
  return '<div class="form">' + field('Subject', '<select name="asub">' + subjOpts(sid) + '</select>') +
    field('Type', '<select name="atype">' + TYPES.filter(t => !t.final).map(t => '<option value="' + t.id + '"' + (t.id === ti ? ' selected' : '') + '>' + esc(t.name) + ' · ' + t.w + '</option>').join('') + '</select>') +
    field('Title <span class="req">*</span>', '<input name="atitle" value="' + esc(p ? p.title : '') + '" required>') + field('Date <span class="req">*</span>', '<input name="adate" type="date" value="' + (p ? dToIso(p.date) : '2027-01-25') + '" required>') +
    (p ? '' : field('Max marks <span class="req">*</span>', '<input name="amax" type="number" min="1" value="40" required>', 'Must equal the sum of the marks per topic') + '<span></span>' + tRow(0) + tRow(1) + tRow(2)) + '</div>';
}
function act(kind, ctx) {
  const parts = ctx.split('|');
  const fail = e => { toast(e.message, 1); return false; };
  const sumNote = sid => { const sum = topicsOf(sid).reduce((a, x) => a + x.w, 0); return [Math.abs(sum - 1) < 1e-9, sum]; };
  switch (kind) {
    case 'asm-lock': toast('Synced assessments are read-only here. Marks come from myMschool Exam Management.', 1); return;
    case 'asm-view': {
      const t = parts[0];
      if (t === 'asm') { const id = parts[1]; let sid, a, i; STRUCT.forEach(s => ASM[s.id].forEach((x, k) => { if (x.id === id) { sid = s.id; a = x; i = k; } }));
        const tags = topicsOf(sid).filter(tp => TAGS[sid][tp.name] && TAGS[sid][tp.name].indexOf(i) >= 0);
        openModal({ title: a.title + ' · ' + SUBJ(sid).name, body: '<dl class="kv"><dt>ID</dt><dd>' + a.id + '</dd><dt>Type</dt><dd>' + esc(typeById(a.type).name) + ' · weight ' + typeById(a.type).w + '</dd><dt>Date</dt><dd>' + a.date + '</dd><dt>Max marks</dt><dd>' + a.max + '</dd><dt>Topics tagged</dt><dd>' + tags.map(x => esc(x.name) + ' (' + x.w.toFixed(2) + ')').join(', ') + '</dd><dt>Students with marks</dt><dd>' + STUDENTS.filter(s => s.scores[sid][i] !== null).length + ' of ' + STUDENTS.length + '</dd><dt>Source</dt><dd>myMschool Exam Management</dd></dl>', actions: [] }); }
      else if (t === 'plan') { const p = PLANNED.find(x => x.id === parts[1]); openModal({ title: p.title + ' · ' + SUBJ(p.sid).name, body: '<dl class="kv"><dt>ID</dt><dd>' + p.id + '</dd><dt>Type</dt><dd>' + esc(typeById(p.type).name) + ' · weight ' + typeById(p.type).w + '</dd><dt>Date</dt><dd>' + p.date + '</dd><dt>Max marks</dt><dd>' + p.max + '</dd><dt>Topics and marks</dt><dd>' + p.topics.map(x => esc(x[0]) + ' ' + x[1]).join(', ') + '</dd><dt>Status</dt><dd>Scheduled. It counts toward coverage once marks are published.</dd></dl>', actions: [] }); }
      else { const i = STATE.interventions.find(x => x.id === parts[1]); openModal({ title: 'Reassessment ' + i.reassess, body: '<dl class="kv"><dt>Student</dt><dd>' + esc(stuById(i.stu).name) + '</dd><dt>Topic</dt><dd>' + esc(i.topic) + ' · ' + esc(SUBJ(i.sid).name) + '</dd><dt>Type</dt><dd>Reassessment · weight 1.0 · 10–15 questions</dd><dt>Created</dt><dd>' + i.completed + '</dd><dt>Status</dt><dd>' + (i.status === 'Reassessed' ? 'Marked: ' + Math.round(i.before) + '% → ' + Math.round(i.after) + '%' : 'Waiting for marks') + '</dd></dl>', actions: [] }); }
      return; }
    case 'asm-new': case 'plan-edit': {
      const p = kind === 'plan-edit' ? PLANNED.find(x => x.id === ctx) : null;
      openModal({ title: p ? 'Edit ' + p.title : 'Create assessment', wide: true, body: plannedForm(p, STRUCT[0].id) + (p ? note('Topics and marks stay as scheduled. Delete and create again to change them.') : ''), actions: [{ label: p ? 'Save changes' : 'Create', submit: true, run: async f => {
        const title = fv(f, 'atitle'), date = fv(f, 'adate'), type = fv(f, 'atype');
        if (!title || !date) { toast('Title and date are required.', 1); return false; }
        try {
          if (p) { await api('PUT', '/assessments/' + p.aid, { title: title, date: date, type_id: Number(type) }); addActivity('Assessment edited', title + ' · ' + SUBJ(p.sid).name, 'edit', '#2563eb', 'Saved'); await refresh(); toast('Changes saved.'); return; }
          const sid = fv(f, 'asub'), max = +fv(f, 'amax'), tp = [];
          for (let k = 0; k < 3; k++) { const n = fv(f, 'tp' + k), m = parseFloat(fv(f, 'tm' + k)); if (n) tp.push({ topic_id: topicId(sid, n), marks: isNaN(m) ? 0 : m }); else if (fv(f, 'tm' + k)) { toast('Marks given without a topic in row ' + (k + 1) + '.', 1); return false; } }
          const r = await api('POST', '/assessments', { subject_id: SUBJ(sid).sid, type_id: Number(type), title: title, date: date, max_marks: max, topics: tp });
          addActivity('Assessment scheduled', title + ' · ' + SUBJ(sid).name + ' · ' + isoToD(date), 'tag', '#7859fc', 'Saved'); await refresh(); toast(title + ' scheduled for ' + isoToD(date) + '. It counts toward coverage once marks are published.');
        } catch (e) { return fail(e); }
      } }] }); return; }
    case 'plan-del': {
      const p = PLANNED.find(x => x.id === ctx);
      openModal({ title: 'Delete ' + p.title + '?', body: '<p style="margin:0">This removes the scheduled assessment <b>' + esc(p.title) + '</b> (' + esc(SUBJ(p.sid).name) + ', ' + p.date + '). No marks exist for it yet.</p>', actions: [{ label: 'Delete', run: async () => {
        try { await api('DELETE', '/assessments/' + p.aid); } catch (e) { return fail(e); }
        addActivity('Assessment deleted', p.title, 'trash', '#e02424', 'Done'); await refresh(); toast(p.title + ' deleted.'); } }] }); return; }
    case 'type-view': { const t = typeById(ctx); openModal({ title: t.name, body: '<dl class="kv"><dt>Weight</dt><dd>' + (t.final ? '— (final exam)' : t.w) + '</dd><dt>myMschool term</dt><dd>' + esc(t.erp) + '</dd><dt>Used by</dt><dd>' + (t.used ? 'Assessments in this class' : 'Nothing yet') + '</dd><dt>Role</dt><dd>' + (t.final ? 'Prediction target, never an input' : 'Input to every level %') + '</dd></dl>', actions: [] }); return; }
    case 'type-add': case 'type-edit': {
      const t = kind === 'type-edit' ? typeById(ctx) : null;
      openModal({ title: t ? 'Edit · ' + t.name : 'Add assessment type', body: '<div class="form">' + field('Name <span class="req">*</span>', '<input name="n" value="' + esc(t ? t.name : '') + '" required>') + field('Weight <span class="req">*</span>', '<input name="w" type="number" min="0.05" step="0.05" value="' + (t ? t.w : 1) + '" required>', t ? 'Saved as a new config version and recomputed' : 'Greater than 0') + '</div>', actions: [{ label: 'Save', submit: true, run: async f => {
        const n = fv(f, 'n'), w = parseFloat(fv(f, 'w'));
        if (!n) { toast('A name is required.', 1); return false; } if (!(w > 0)) { toast('The weight must be above 0.', 1); return false; }
        try {
          if (t) { const r = await api('PUT', '/assessment-types/' + t.id, { name: n, weight: w }); addActivity('Assessment type edited', n + ' · weight ' + w, 'scale', '#2563eb', 'Saved'); await afterWrite(r); toast(n + ' saved. Config v' + r.config_version + ', results recomputed.'); }
          else { const r = await api('POST', '/assessment-types', { name: n, weight: w }); addActivity('Assessment type added', n + ' · weight ' + w, 'plus', '#16a34a', 'Saved'); await refresh(); toast(n + ' added with weight ' + w + '. Config v' + r.config_version + '.'); }
        } catch (e) { return fail(e); }
      } }] }); return; }
    case 'type-del': {
      const t = typeById(ctx);
      if (t.used) { toast(t.name + ' is used by assessments, so it cannot be deleted. Past results must stay replayable.', 1); return; }
      openModal({ title: 'Delete ' + t.name + '?', body: '<p style="margin:0">No assessment uses <b>' + esc(t.name) + '</b>. Deleting saves a new config version.</p>', actions: [{ label: 'Delete', run: async () => {
        try { await api('DELETE', '/assessment-types/' + t.id); } catch (e) { return fail(e); }
        addActivity('Assessment type deleted', t.name, 'trash', '#e02424', 'Done'); await refresh(); toast(t.name + ' deleted.'); } }] }); return; }
    case 'topic-view': { const sid = parts[0], tp = topicInfo(sid, parts[1]), tags = TAGS[sid][parts[1]] || []; openModal({ title: parts[1], body: '<dl class="kv"><dt>Subject</dt><dd>' + esc(SUBJ(sid).name) + '</dd><dt>Domain</dt><dd>' + esc(tp.domain) + '</dd><dt>Exam weight</dt><dd>' + tp.w.toFixed(2) + '</dd><dt>Assessed in</dt><dd>' + (tags.length ? tags.map(i => esc(ASM[sid][i].title)).join(', ') : 'Not assessed yet') + '</dd></dl>', actions: [] }); return; }
    case 'topic-edit': {
      const sid = parts[0], name = parts[1], tp = topicInfo(sid, name);
      openModal({ title: 'Exam weight · ' + name, body: '<div class="form">' + field('Share of the final paper (0–1)', '<input name="w" type="number" min="0" max="1" step="0.01" value="' + tp.w + '" required>', 'Weights in ' + SUBJ(sid).name + ' should sum to 1.00. Saved as a new config version and recomputed.') + '</div>', actions: [{ label: 'Save', submit: true, run: async f => {
        const w = parseFloat(fv(f, 'w')); if (!(w >= 0 && w <= 1)) { toast('Use a value from 0 to 1.', 1); return false; }
        try { const r = await api('PUT', '/topics/' + tp.id, { exam_weight: w }); addActivity('Exam weight edited', name + ' · ' + w.toFixed(2), 'list', '#2563eb', 'Saved'); await afterWrite(r); }
        catch (e) { return fail(e); }
        const sn = sumNote(sid); toast(sn[0] ? 'Saved. ' + SUBJ(sid).name + ' weights sum to 1.00.' : 'Saved, but ' + SUBJ(sid).name + ' weights now sum to ' + sn[1].toFixed(2) + '. Adjust another topic.', !sn[0]);
      } }] }); return; }
    case 'topic-del': {
      const sid = parts[0], name = parts[1];
      if (TAGS[sid][name] && TAGS[sid][name].length) { toast(name + ' already has marks, so it cannot be deleted. Its history must stay replayable.', 1); return; }
      openModal({ title: 'Delete ' + name + '?', body: '<p style="margin:0"><b>' + esc(name) + '</b> has no marks yet. It will be removed from ' + esc(SUBJ(sid).name) + ' and the exam weights should be rebalanced to 1.00.</p>', actions: [{ label: 'Delete', run: async () => {
        try { await api('DELETE', '/topics/' + topicId(sid, name)); } catch (e) { return fail(e); }
        addActivity('Topic deleted', name + ' · ' + SUBJ(sid).name, 'trash', '#e02424', 'Done'); await refresh(); toast(name + ' deleted. Check that the weights still sum to 1.00.'); } }] }); return; }
    case 'topic-add': {
      openModal({ title: 'Add topic', body: '<div class="form">' + field('Subject <span class="req">*</span>', '<select name="s" id="tsub">' + subjOpts(STRUCT.length > 1 ? STRUCT[1].id : STRUCT[0].id) + '</select>') + field('Domain <span class="req">*</span>', '<select name="d" id="tdom"></select>') + field('Topic name <span class="req">*</span>', '<input name="n" required>') + field('Exam weight (0–1) <span class="req">*</span>', '<input name="w" type="number" min="0" max="1" step="0.01" value="0.05" required>') + '</div>', actions: [{ label: 'Add topic', submit: true, run: async f => {
        const sid = fv(f, 's'), dn = fv(f, 'd'), n = fv(f, 'n'), w = parseFloat(fv(f, 'w'));
        if (!dn) { toast('Choose a domain.', 1); return false; } if (!n) { toast('A topic name is required.', 1); return false; } if (!(w >= 0 && w <= 1)) { toast('Use a weight from 0 to 1.', 1); return false; }
        try { await api('POST', '/topics', { domain_id: SUBJ(sid).domains.find(d => d.name === dn).id, name: n, exam_weight: w }); } catch (e) { return fail(e); }
        addActivity('Topic added', n + ' · ' + SUBJ(sid).name, 'plus', '#16a34a', 'Saved'); await refresh();
        const sn = sumNote(sid); toast(sn[0] ? n + ' added. Weights sum to 1.00.' : n + ' added. ' + SUBJ(sid).name + ' weights now sum to ' + sn[1].toFixed(2) + '; rebalance them to 1.00.', !sn[0]);
      } }] });
      const fillDom = () => { const sid = document.getElementById('tsub').value; document.getElementById('tdom').innerHTML = SUBJ(sid).domains.map(d => '<option>' + esc(d.name) + '</option>').join(''); };
      fillDom(); document.getElementById('tsub').addEventListener('change', fillDom); return; }
    case 'dom-add': {
      openModal({ title: 'Add domain', body: '<div class="form">' + field('Subject <span class="req">*</span>', '<select name="s">' + subjOpts(STRUCT.length > 1 ? STRUCT[1].id : STRUCT[0].id) + '</select>') + field('Domain name <span class="req">*</span>', '<input name="n" required>') + '</div>', actions: [{ label: 'Add domain', submit: true, run: async f => {
        const sid = fv(f, 's'), n = fv(f, 'n'); if (!n) { toast('A domain name is required.', 1); return false; }
        try { await api('POST', '/domains', { subject_id: SUBJ(sid).sid, name: n }); } catch (e) { return fail(e); }
        addActivity('Domain added', n + ' · ' + SUBJ(sid).name, 'plus', '#16a34a', 'Saved'); await refresh(); toast(n + ' added. Add topics to it next.');
      } }] }); return; }
    case 'dom-del': {
      const sid = parts[0], dn = parts[1], d = SUBJ(sid).domains.find(x => x.name === dn);
      if (d.topics.length) { toast('Remove its topics first.', 1); return; }
      openModal({ title: 'Delete ' + dn + '?', body: '<p style="margin:0">The domain <b>' + esc(dn) + '</b> has no topics.</p>', actions: [{ label: 'Delete', run: async () => {
        try { await api('DELETE', '/domains/' + d.id); } catch (e) { return fail(e); }
        addActivity('Domain deleted', dn, 'trash', '#e02424', 'Done'); await refresh(); toast(dn + ' deleted.'); } }] }); return; }
    case 'rule-toggle': {
      const r = REC_RULES.find(x => x.id === ctx);
      api('PUT', '/recommendation-rules/' + r.id, { on: !r.on }).then(async resp => { addActivity('Rule switched ' + (r.on ? 'off' : 'on'), r.cond, 'target', '#2563eb', 'Saved'); await afterWrite(resp); toast('Rule “' + r.cond + '” is now ' + (r.on ? 'Off' : 'On') + '. Recommendations updated.'); }).catch(e => toast(e.message, 1));
      return; }
    case 'rule-add': case 'rule-edit': {
      const r = kind === 'rule-edit' ? REC_RULES.find(x => x.id === ctx) : null;
      openModal({ title: r ? 'Edit rule' : 'Add rule', wide: true, body: '<div class="form">' + (r && !r.custom ? field('Condition', '<input value="' + esc(r.cond) + '" readonly>', 'Built-in conditions are fixed', true) : field('Condition <span class="req">*</span>', '<input name="c" value="' + esc(r ? r.cond : '') + '" required>', 'For example: Topic Weak and Declining', true)) + field('Action <span class="req">*</span>', '<input name="a" value="' + esc(r ? r.action : '') + '" required>', '', true) + field('Load <span class="req">*</span>', '<input name="l" value="' + esc(r ? r.load : '1 session / week') + '" required>') + '</div>', actions: [{ label: 'Save', submit: true, run: async f => {
        const a = fv(f, 'a'), l = fv(f, 'l'), c = r && !r.custom ? r.cond : fv(f, 'c');
        if (!c || !a || !l) { toast('Condition, action and load are required.', 1); return false; }
        try {
          if (r) { const resp = await api('PUT', '/recommendation-rules/' + r.id, { condition: c, action: a, load: l }); addActivity('Rule edited', c, 'edit', '#2563eb', 'Saved'); await afterWrite(resp); toast('Rule saved. New recommendations use it.'); }
          else { await api('POST', '/recommendation-rules', { condition: c, action: a, load: l }); addActivity('Rule added', c, 'plus', '#16a34a', 'Saved'); await refresh(); toast('Rule added as a manual note. The engine does not apply it on its own.'); }
        } catch (e) { return fail(e); }
      } }] }); return; }
    case 'rule-del': {
      const r = REC_RULES.find(x => x.id === ctx);
      if (!r.custom) { toast('Built-in rules cannot be deleted. Switch it Off instead.', 1); return; }
      openModal({ title: 'Delete rule?', body: '<p style="margin:0">Delete <b>' + esc(r.cond) + '</b>?</p>', actions: [{ label: 'Delete', run: async () => {
        try { await api('DELETE', '/recommendation-rules/' + r.id); } catch (e) { return fail(e); }
        addActivity('Rule deleted', r.cond, 'trash', '#e02424', 'Done'); await refresh(); toast('Rule deleted.'); } }] }); return; }
    case 'stu-view': UI.stu = ctx; go('overview/student-report'); return;
    case 'stu-target': {
      const s = stuById(ctx);
      openModal({ title: 'Student target · ' + s.name, body: '<div class="form">' + field('Target % (leave empty to use the pass mark)', '<input name="t" type="number" min="0" max="100" step="1" value="' + (s.target != null ? s.target : '') + '">', 'With a target, “low end below target” replaces the pass-mark rule (' + CFG.risk.passMark + '%). Saved as a new config version.', true) + '</div>', actions: [{ label: 'Save', submit: true, run: async f => {
        const v = fv(f, 't'); let t = null;
        if (v !== '') { t = +v; if (!(t >= 0 && t <= 100)) { toast('Use a value from 0 to 100.', 1); return false; } }
        try { const r = await api('PUT', '/students/' + s.sid + '/target', { target: t }); addActivity('Student target set', s.name + ' · ' + (t != null ? t + '%' : 'cleared'), 'target', '#7859fc', 'Saved'); await afterWrite(r); }
        catch (e) { return fail(e); }
        toast(t != null ? 'Target ' + t + '% saved for ' + s.name + '. Risk is now read against it.' : 'Target cleared. The pass mark applies to ' + s.name + '.');
      } }] }); return; }
    case 'req-ok': {
      const r = STATE.requests.find(x => x.id === ctx), stu = stuById(r.stu);
      api('PATCH', '/student-requests/' + r.rid, { action: 'approve' }).then(async () => { addActivity('Student request approved', stu.name + ' · ' + r.topic, 'check', '#16a34a', 'Approved'); await refresh(); toast('Approved. Practice on ' + r.topic + ' assigned to ' + stu.name + '.'); }).catch(e => toast(e.message, 1));
      return; }
    case 'req-no': {
      const r = STATE.requests.find(x => x.id === ctx);
      openModal({ title: 'Decline request ' + r.id, body: '<div class="form">' + field('Reason shown to the student <span class="req">*</span>', '<input name="r" value="Let’s cover this in class first" required>', '', true) + '</div>', actions: [{ label: 'Decline', submit: true, run: async f => {
        const why = fv(f, 'r'); if (!why) { toast('Give the student a reason.', 1); return false; }
        try { await api('PATCH', '/student-requests/' + r.rid, { action: 'decline', reason: why }); } catch (e) { return fail(e); }
        addActivity('Student request declined', stuById(r.stu).name + ' · ' + r.topic, 'x', '#e02424', 'Declined'); await refresh(); toast('Request declined. ' + stuById(r.stu).name + ' will see your reason.');
      } }] }); return; }
    case 'help-send': {
      const h = UI.help;
      if (!h.topic) { toast('Choose a topic you have been assessed on.', 1); return; }
      api('POST', '/student-requests', { topic_id: topicId(h.sid, h.topic), kind: h.kind, message: h.msg }).then(async r => { h.msg = ''; await refresh(); toast('Sent to your teacher as RQ-' + r.id + '. You will see the answer here.'); }).catch(e => toast(e.message, 1));
      return; }
    case 'report': reportModal(ctx); return;
  }
}

/* ========== page events ========== */
const page = document.getElementById('page');
page.addEventListener('click', e => {
  const b = e.target.closest('button, td[data-src], tr[data-toggle], tr[data-toggledom], tr[data-rowstu]');
  if (!b) return;
  if (b.disabled && !b.dataset.act) return;
  if (b.dataset.src) { e.stopPropagation(); sourceModal(b.dataset.src); return; }
  if (b.dataset.tp) { const a = b.dataset.tp.split('|'); const st = UI.tbl[a[0]]; st.p += +a[1]; applyTables(); return; }
  if (b.dataset.act) { e.stopPropagation(); act(b.dataset.act, b.dataset.ctx || ''); return; }
  if (b.matches('.tabs button')) {
    const g = b.closest('.tabs').dataset.group, i = +b.dataset.tabi;
    if (g === 'rq') UI.rqSubj = STRUCT.map(s => s.id).concat(['ALL'])[i];
    else if (g === 'hm') UI.hmSubj = STRUCT[i].id;
    else UI.tab[g] = i;
    renderPage(); return;
  }
  if (b.dataset.go) { if (b.dataset.stu) UI.stu = b.dataset.stu; if (b.dataset.subj) { UI.subj = b.dataset.subj; UI.open[key(UI.stu, b.dataset.subj)] = true; } go(b.dataset.go); return; }
  if (b.dataset.toggle) { UI.open[b.dataset.toggle] = !UI.open[b.dataset.toggle]; UI.subj = b.dataset.toggle.split('|')[1]; renderPage(); return; }
  if (b.dataset.toggledom) { UI.openDom[b.dataset.toggledom] = !UI.openDom[b.dataset.toggledom]; renderPage(); return; }
  if (b.dataset.rowstu) { UI.stu = b.dataset.rowstu; if (UI.rqSubj !== 'ALL') { UI.subj = UI.rqSubj; UI.open[key(UI.stu, UI.rqSubj)] = true; } go('overview/student-report'); return; }
  if (b.dataset.assign) { const a = b.dataset.assign.split('|'); assignModal(a[0], a[1], a[2]); return; }
  if (b.dataset.iv) { ivAction(b.dataset.iv, b.dataset.id); return; }
  if (b.dataset.scen) {
    const stu = stuById(role === 'student' ? ME : UI.wiStu), k = key(stu.id, UI.wiSubj);
    UI.whatif[k] = JSON.parse(b.dataset.scen);
    fetchCustom(stu, UI.wiSubj, k).then(() => { renderPage(); toast('Scenario loaded into the sliders. It is an estimate and is not stored.'); }).catch(e => toast(e.message, 1));
    return;
  }
  if (b.dataset.wireset) { const k = key(role === 'student' ? ME : UI.wiStu, UI.wiSubj); delete UI.whatif[k]; if (UI.wi[k]) UI.wi[k].custom = null; renderPage(); return; }
  if (b.dataset.recompute) {
    api('POST', '/recompute', { reason: 'manual recompute' }).then(async r => { await waitJob(r.job_id); addActivity('Recompute finished', 'Whole school · config v' + CFG.version, 'sync', '#16a34a', 'Done'); await refresh(); toast('Recompute finished. Results are stamped with the new as_of and config v' + CFG.version + '.'); }).catch(e => toast(e.message, 1));
    toast('Recomputing…'); return;
  }
  if (b.dataset.fullsync) {
    api('POST', '/sync', {}).then(async r => { const j = await waitJob(r.job_id); addActivity('Full sync finished', (j.result ? j.result.scores_added + ' new marks, ' + j.result.scores_updated + ' changed' : 'done'), 'sync', '#16a34a', 'Done'); await refresh(); toast('Full sync done. ' + (j.result ? j.result.scores_added + ' new marks read from the ERP, ' + j.result.errors.length + ' errors.' : '')); }).catch(e => toast(e.message, 1));
    toast('Syncing from the ERP…'); return;
  }
  if (b.dataset.savecfg) {
    const changes = []; let bad = '';
    page.querySelectorAll('[data-cfg]').forEach(inp => { const v = parseFloat(inp.value); if (isNaN(v)) { bad = 'Every setting needs a number.'; return; } if (v !== getP(inp.dataset.cfg)) changes.push([inp.dataset.cfg, getP(inp.dataset.cfg), v]); });
    if (bad) { toast(bad, 1); return; }
    const nv = changes.reduce((o, c) => { o[c[0]] = c[2]; return o; }, {});
    const g = k => nv[k] !== undefined ? nv[k] : getP(k);
    if (!(g('bands.strong') > g('bands.average') && g('bands.average') > g('bands.ni'))) { toast('Bands must go Strong > Average > Needs improvement.', 1); return; }
    if (!(g('risk.low') > g('risk.medium'))) { toast('Low risk must start above Medium risk.', 1); return; }
    if (Math.abs(g('pred.wH') + g('pred.wR') - 1) > 1e-9) { toast('w_H and w_R must add up to 1.', 1); return; }
    if (!changes.length) { toast('Nothing changed since v' + CFG.version + '.'); return; }
    const overrides = {}; changes.forEach(c => setPath(overrides, srvPathOf(c[0]), c[2]));
    toast('Saving and recomputing…');
    api('PUT', '/config', { overrides: overrides, recompute: true }).then(async r => { addActivity('Configuration saved', 'v' + r.version + ' · ' + changes.length + ' setting' + (changes.length === 1 ? '' : 's'), 'settings', '#2563eb', 'Saved'); await afterWrite(r); toast('Saved as config v' + r.version + '. Every number in the module is recomputed with it.'); }).catch(e => toast(e.message, 1));
    return;
  }
});
page.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.wi) t.nextElementSibling.textContent = t.value + '%';
  if (t.dataset.tq) { const st = UI.tbl[t.dataset.tq] || (UI.tbl[t.dataset.tq] = { q: '', f: {}, p: 0 }); st.q = t.value; st.p = 0; applyTables(); }
  if (t.id === 'hf-msg') UI.help.msg = t.value;
});
page.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.tf) { const a = t.dataset.tf.split('|'); const st = UI.tbl[a[0]] || (UI.tbl[a[0]] = { q: '', f: {}, p: 0 }); st.f[a[1]] = t.value; st.p = 0; applyTables(); return; }
  if (t.dataset.hf) { UI.help[t.dataset.hf] = t.value; if (t.dataset.hf === 'sid') UI.help.topic = ''; renderPage(); return; }
  if (t.dataset.pick === 'stu') { UI.stu = t.value; renderPage(); }
  if (t.dataset.pick === 'subj') { UI.subj = t.value; renderPage(); }
  if (t.dataset.pick === 'wistu') { UI.wiStu = t.value; renderPage(); }
  if (t.dataset.pick === 'wisubj') { UI.wiSubj = t.value; renderPage(); }
  if (t.dataset.pick === 'hmband') { UI.hmBand = t.value; renderPage(); }
  if (t.dataset.wi) { const stu = stuById(role === 'student' ? ME : UI.wiStu), k = key(stu.id, UI.wiSubj); UI.whatif[k] = Object.assign({}, UI.whatif[k] || {}, { [t.dataset.wi]: +t.value }); if (UI.wi[k]) fetchCustom(stu, UI.wiSubj, k).then(renderPage).catch(e => toast(e.message, 1)); }
});

/* ========== chrome ========== */
function paintClassSelect() {
  const sel = document.getElementById('classSel');
  if (!sel) return;
  sel.innerHTML = CLASSES.map(c => '<option value="' + c.class_id + '"' + (c.class_id === CLASS_ID ? ' selected' : '') + '>Class ' + c.grade + ' · ' + esc(c.academic_year) + '</option>').join('');
}
/* choosing another class loads that class's bundle; everything on screen belongs to the chosen class */
async function switchClass(id) {
  const prev = CLASS_ID;
  CLASS_ID = id; store.set('class', String(id));
  UI.stu = null; UI.wiStu = null; UI.open = {}; UI.openDom = {}; UI.tbl = {}; UI.whatif = {}; UI.wi = {};
  try { await loadBundle(); } catch (e) { CLASS_ID = prev; toast(e.message, 1); paintClassSelect(); return; }
  renderNav(); go(current);
  toast('Showing ' + CLASS_NAME + ' · ' + STUDENTS.length + ' students.');
}
document.getElementById('classSel').addEventListener('change', e => switchClass(Number(e.target.value)));
async function switchRole(next) {
  const last = store.get('page.' + next, ROLES[next].home);
  role = next;
  try { await loadBundle(); } catch (e) { toast(e.message, 1); role = next === 'student' ? 'staff' : 'student'; return; }
  go(PAGES[last] && sideOf(last) === next ? last : ROLES[next].home);
}
document.getElementById('roleSwitch').addEventListener('click', e => { const b = e.target.closest('button[data-role]'); if (!b || b.dataset.role === role) return; switchRole(b.dataset.role); });
document.getElementById('sideNav').addEventListener('click', e => {
  const b = e.target.closest('.nav-btn'); if (!b) return;
  if (b.dataset.branch) { openBranch = openBranch === b.dataset.branch ? null : b.dataset.branch; renderNav(); return; }
  if (b.dataset.sub) { const was = openSub === b.dataset.sub; openSub = was ? null : b.dataset.sub; if (!was && b.dataset.page) { go(b.dataset.page); openSub = b.dataset.sub; } renderNav(); return; }
  if (b.dataset.page) go(b.dataset.page);
});
function toggleSidebar() { if (window.innerWidth <= 760) shell.dataset.drawer = shell.dataset.drawer === 'true' ? 'false' : 'true'; else { shell.dataset.collapsed = shell.dataset.collapsed === 'true' ? 'false' : 'true'; store.set('collapsed', shell.dataset.collapsed); } }
document.getElementById('burger').addEventListener('click', toggleSidebar);
document.getElementById('logoBar').addEventListener('click', toggleSidebar);
const COLORS = [['blue', '#21263C'], ['green', '#16A34A'], ['red', '#E02424'], ['orange', '#F75820'], ['lightblue', '#7859FC']];
document.getElementById('swatches').innerHTML = COLORS.map(c => '<button type="button" class="sw" data-color="' + c[0] + '" style="background:' + c[1] + '" aria-pressed="false" aria-label="' + c[0] + ' theme" title="' + c[0] + '"></button>').join('');
function paintSwatches() {
  document.querySelectorAll('#swatches .sw').forEach(b => b.setAttribute('aria-pressed', b.dataset.color === shell.dataset.color ? 'true' : 'false'));
  const dark = shell.dataset.mode === 'dark'; const mb = document.getElementById('modeBtn'); mb.textContent = dark ? 'Light sidebar' : 'Dark sidebar'; mb.setAttribute('aria-pressed', dark ? 'true' : 'false');
  const comp = shell.dataset.density === 'compact', db = document.getElementById('densBtn'); db.setAttribute('aria-pressed', comp ? 'true' : 'false'); db.querySelector('.denstxt').textContent = comp ? 'Comfortable rows' : 'Compact rows';
}
document.getElementById('swatches').addEventListener('click', e => { const b = e.target.closest('.sw'); if (!b) return; shell.dataset.color = b.dataset.color; store.set('color', b.dataset.color); paintSwatches(); });
document.getElementById('modeBtn').addEventListener('click', () => { shell.dataset.mode = shell.dataset.mode === 'dark' ? 'light' : 'dark'; store.set('mode', shell.dataset.mode); paintSwatches(); });
document.getElementById('densBtn').addEventListener('click', () => { shell.dataset.density = shell.dataset.density === 'compact' ? 'comfortable' : 'compact'; store.set('density', shell.dataset.density); paintSwatches(); });
document.getElementById('cmdBtn').addEventListener('click', openCmd);
document.getElementById('bellBtn').addEventListener('click', openBell);
const specEl = document.getElementById('spec'), bd = document.getElementById('backdrop'), specBtn = document.getElementById('specBtn');
function setSpec(on) { specEl.classList.toggle('open', on); bd.classList.toggle('on', on); specBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); }
specBtn.addEventListener('click', () => setSpec(!specEl.classList.contains('open')));
document.getElementById('specClose').addEventListener('click', () => setSpec(false));
bd.addEventListener('click', () => setSpec(false));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (MODAL) closeModal(); else setSpec(false); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!MODAL) openCmd(); return; }
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  if (e.key === '/' && !MODAL && !/INPUT|TEXTAREA|SELECT/.test(tag)) { const q = document.querySelector('#page [data-tq]'); if (q) { e.preventDefault(); q.focus(); } }
});

async function boot() {
  const stored = role;                                  /* the side the user last used */
  try {
    role = 'staff'; await loadBundle();                 /* the class bundle also tells us which student is Student A */
    if (stored === 'student') { role = 'student'; await loadBundle(); }
    paintSwatches(); applyRole(); renderNav(); renderPage();
  } catch (e) {
    document.getElementById('page').innerHTML = '<div class="warnbox" style="margin:20px">' + esc(e.message) + '<br>Start the service with <span class="mono">make api</span> and seed it with <span class="mono">make seed</span>, then reload.</div>';
    paintSwatches(); applyRole(); renderNav();
  }
}
boot();

