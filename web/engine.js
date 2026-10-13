/* Data layer of the web UI. Nothing here computes a prediction: every number comes from the analytics API (the
   Python engines). This file loads the class bundle, keeps it in memory and exposes it through small accessors
   (subjectReport, topicStats, priorities ...) that the screens in app.js read. */
"use strict";

/* ========== API client ========== */
let AUTH = { role: 'admin', studentId: null, user: 'Kavita Rao' };   /* the teacher/admin side acts as the school admin */
async function api(method, path, body) {
  const h = { 'X-School-Id': '1', 'X-Role': AUTH.role, 'X-User': AUTH.user };
  if (AUTH.studentId) h['X-Student-Id'] = String(AUTH.studentId);
  if (body !== undefined) h['Content-Type'] = 'application/json';
  let res;
  try { res = await fetch(path, { method: method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch (e) { throw new Error('Cannot reach the analytics service. Is it running on this address?'); }
  let data = null;
  try { data = await res.json(); } catch (e) { /* empty body */ }
  if (!res.ok) {
    const d = data && data.detail;
    const msg = typeof d === 'string' ? d : Array.isArray(d) ? d.map(x => x.msg).join('; ') : 'Request failed (' + res.status + ')';
    const err = new Error(msg); err.status = res.status; throw err;
  }
  return data;
}
async function waitJob(id) {
  for (let i = 0; i < 120; i++) {
    const j = await api('GET', '/jobs/' + id);
    if (j.status === 'done') return j;
    if (j.status === 'failed') throw new Error('Recompute failed: ' + j.error);
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('The recompute is taking longer than expected. Refresh in a moment.');
}

/* ========== settings: the UI names (left) and the service names (right) ========== */
const CFG_MAP = [
  ['bands.strong', 'bands.strong'], ['bands.average', 'bands.average'], ['bands.ni', 'bands.needs_improvement'], ['provisionalMin', 'strength.min_assessments'],
  ['strength.pct', 'strength.strength_pct'], ['strength.latest', 'strength.strength_latest'], ['strength.weak', 'strength.weakness_pct'], ['strength.inconsistentSd', 'strength.inconsistent_sd'],
  ['trend.minN', 'trend.min_assessments'], ['trend.strongMean', 'trend.strong_mean'], ['trend.strongMin', 'trend.strong_min'], ['trend.weakMean', 'trend.weak_mean'], ['trend.weakMax', 'trend.weak_max'],
  ['trend.fluctSd', 'trend.fluctuating_sd'], ['trend.slope', 'trend.slope_threshold'],
  ['priority.target', 'priority.target'], ['priority.topN', 'priority.top_n_per_subject'], ['priority.fDeclining', 'trend.factor_declining'], ['priority.fFlat', 'trend.factor_flat'], ['priority.fImproving', 'trend.factor_improving'],
  ['pred.wH', 'prediction.w_h'], ['pred.wR', 'prediction.w_r'], ['pred.recentN', 'prediction.recent_n'], ['pred.clamp', 'prediction.trend_clamp'],
  ['range.base', 'prediction.range_base'], ['range.covBelow', 'prediction.low_coverage_pct'], ['range.covAdd', 'prediction.low_coverage_add'], ['range.nBelow', 'prediction.few_assessments'],
  ['range.nAdd', 'prediction.few_assessments_add'], ['range.cap', 'prediction.range_cap'],
  ['conf.highN', 'prediction.high_conf_n'], ['conf.highCov', 'prediction.high_conf_coverage'], ['conf.highSd', 'prediction.high_conf_sd'],
  ['conf.lowN', 'prediction.low_conf_n'], ['conf.lowCov', 'prediction.low_conf_coverage'], ['conf.lowSd', 'prediction.low_conf_sd'],
  ['risk.low', 'risk.low_min'], ['risk.medium', 'risk.medium_min'], ['risk.passMark', 'risk.pass_mark'],
  ['rec.maxActive', 'recommendation.max_active_topics'], ['rec.cycleDays', 'recommendation.cycle_days'], ['rec.exitPct', 'recommendation.exit_pct'],
  ['whatif.rho', 'what_if.rho'], ['whatif.gainUnder50', 'what_if.gain_under_50'], ['whatif.gain50to59', 'what_if.gain_50_to_59']
];
const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function setPath(o, p, v) { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] = a[k] || {}), o)[last] = v; }
const srvPathOf = js => { const m = CFG_MAP.find(x => x[0] === js); return m ? m[1] : null; };

/* ========== data held in memory (rebuilt from the bundle after every change) ========== */
let CFG = { version: 1 };
let CFG_HISTORY = [];
let TYPES = [], STRUCT = [], ASM = {}, TAGS = {}, PLANNED = [], REC_RULES = [], STUDENTS = [];
let STUDENT_A = null, ME = null, ME_ID = null, CLASS_ID = null, BUNDLE = null;
let CLASSES = [], CLASS_SUMMARIES = {}, CLASS_NAME = 'Class';
const TNAME = {};                                  /* topic id -> name */
const STATE = { asOf: '', today: new Date(), interventions: [], requests: [], syncLog: [] };
const key = (...a) => a.join('|');
const r1 = x => Math.round(x * 10) / 10;
const fmt1 = x => (Math.round(x * 10) / 10).toFixed(1);
const RISK_ORDER = { High: 0, Medium: 1, Low: 2 };
const cap1 = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const STATUS = { assigned: 'Assigned', in_progress: 'In progress', completed: 'Completed', reassessed: 'Reassessed', pending: 'Pending', approved: 'Approved', declined: 'Declined' };

/* display helpers (a band label for a class average is formatting, not a prediction) */
function band(p) { const B = CFG.bands; return p >= B.strong ? 'Strong' : p >= B.average ? 'Average' : p >= B.ni ? 'Needs improvement' : 'Weak'; }
function trendFactor(t) { const P = CFG.priority; return t === 'Declining' ? P.fDeclining : t === 'Improving' ? P.fImproving : P.fFlat; }
/* least-squares line, used only to draw the dashed trend line on the progress chart */
function lsq(ys) {
  const n = ys.length;
  if (n === 0) return { slope: 0, sd: 0, mean: 0, intercept: 0 };
  const xbar = (n - 1) / 2, mean = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0;
  ys.forEach((y, x) => { sxy += (x - xbar) * (y - mean); sxx += (x - xbar) * (x - xbar); });
  const slope = sxx ? sxy / sxx : 0;
  const ss = ys.reduce((a, y, x) => { const r = y - (mean + slope * (x - xbar)); return a + r * r; }, 0);
  return { slope: slope, sd: Math.sqrt(ss / n), mean: mean, intercept: mean - slope * xbar };
}

const SUBJ = id => STRUCT.find(s => s.id === id);
const topicsOf = sid => SUBJ(sid).domains.flatMap(d => d.topics.map(t => ({ name: t[0], w: t[1], domain: d.name, id: t[2] })));
const topicInfo = (sid, name) => topicsOf(sid).find(t => t.name === name);
const topicId = (sid, name) => { const t = topicInfo(sid, name); return t ? t.id : null; };
const typeById = id => TYPES.find(t => t.id === id);
const typeIdByName = n => { const t = TYPES.find(x => x.name === n); return t ? t.id : ''; };
const stuById = id => STUDENTS.find(s => s.id === id);
const ruleBy = id => REC_RULES.find(r => r.id === id) || { id: id, cond: id, action: '', load: '', on: true };

function fmtDT(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}:\d{2})/.exec(iso || '');
  return m ? m[3] + ' ' + MONS[+m[2] - 1] + ' ' + m[1] + ' ' + m[4] : '—';
}

function applyBundle(b) {
  BUNDLE = b; CLASS_NAME = 'Class ' + b.class.grade;
  CFG = {};
  CFG_MAP.forEach(m => setPath(CFG, m[0], getPath(b.config.settings, m[1])));
  CFG.version = b.config.version;
  CFG_HISTORY = b.config.history.map(h => ({ v: h.version, at: h.saved ? isoToD(h.saved.slice(0, 10)) : '—', by: h.by || 'System', change: h.note || 'Created from the board template defaults' }));
  REC_RULES = b.config.settings.rules.map(r => ({ id: r.id, cond: r.condition, action: r.action, load: r.load, on: r.on, custom: r.custom }));
  TYPES = b.types.map(t => ({ id: String(t.id), name: t.name, short: t.name, w: t.is_final ? null : t.weight, final: t.is_final, erp: t.erp, custom: t.custom, used: t.used }));
  STRUCT = b.structure.map(s => ({ id: String(s.id), sid: s.id, name: s.name, final: s.final_max_marks,
    domains: s.domains.map(d => ({ id: d.id, name: d.name, topics: d.topics.map(t => [t.name, t.exam_weight, t.id]) })) }));
  Object.keys(TNAME).forEach(k => delete TNAME[k]);
  STRUCT.forEach(s => s.domains.forEach(d => d.topics.forEach(t => { TNAME[t[2]] = t[0]; })));

  ASM = {}; TAGS = {}; PLANNED = [];
  STRUCT.forEach(s => { ASM[s.id] = []; TAGS[s.id] = {}; topicsOf(s.id).forEach(t => { TAGS[s.id][t.name] = []; }); });
  b.assessments.filter(a => a.kind === 'synced').forEach(a => {
    const sid = String(a.subject_id);
    if (ASM[sid]) ASM[sid].push({ id: 'A' + a.id, aid: a.id, title: a.title, type: String(a.type_id), date: isoToD(a.date), max: a.max_marks, topicIds: a.topics });
  });
  STRUCT.forEach(s => { ASM[s.id].forEach((a, i) => a.topicIds.forEach(tid => { if (TNAME[tid] && TAGS[s.id][TNAME[tid]]) TAGS[s.id][TNAME[tid]].push(i); })); });
  b.assessments.filter(a => a.kind === 'planned').forEach(a => PLANNED.push({ id: 'P' + a.id, aid: a.id, sid: String(a.subject_id), title: a.title, type: String(a.type_id), date: isoToD(a.date), max: a.max_marks,
    topics: (a.plan || []).map(p => [TNAME[p[0]], p[1]]) }));

  STUDENTS = b.students.map(makeStu);
  const sa = STUDENTS.find(s => s.name === 'Student A');
  STUDENT_A = sa || STUDENTS[0];                      /* a representative student for class-level views */
  if (sa && role !== 'student') { ME = sa.id; ME_ID = sa.sid; }       /* the student side is always Student A, whichever class is open */
  else if (ME_ID === null) { ME = STUDENT_A.id; ME_ID = STUDENT_A.sid; }

  const t = b.today.split('-');
  STATE.today = new Date(+t[0], +t[1] - 1, +t[2]);
  STATE.asOf = fmtDT(b.last_recompute);
  STATE.interventions = b.interventions.map(mapIntervention);
  STATE.requests = b.requests.map(r => ({ id: 'RQ-' + r.id, rid: r.id, stu: String(r.student_id), sid: String(r.subject_id), topic: r.topic, kind: r.kind, msg: r.message || '', status: STATUS[r.status] || r.status, at: isoToD(r.created), reason: r.reason }));
  STATE.syncLog = b.jobs.map(j => ({ at: fmtDT(j.queued_at), kind: j.name, what: j.result ? JSON.stringify(j.result).slice(0, 90) : j.error || '', rows: j.result ? (j.result.students || j.result.scores_added || 0) : 0, recompute: j.seconds != null ? j.seconds + ' s' : '—', ok: j.status === 'done' }))
    .concat([{ at: STATE.asOf, kind: 'Seed run (make seed)', what: 'Students, enrolments, assessments and marks · ' + CLASS_NAME, rows: b.students.length, recompute: '—', ok: true }]);
  UI.wi = {};                                      /* what-if answers belong to the previous numbers */
  initUiDefaults();
  rebuildActivity();
}

function makeStu(d) {
  const s = { id: String(d.student.id), sid: d.student.id, name: d.student.name, adm: d.student.admission_no, section: (BUNDLE ? BUNDLE.class.grade : '') + '-' + (d.student.section || 'A'), target: d.student.target, rep: d, scores: {} };
  STRUCT.forEach(sub => {
    const rs = d.subjects.find(x => x.id === sub.sid);
    s.scores[sub.id] = ASM[sub.id].map(a => { const p = rs && rs.points.find(x => x.assessment_id === a.aid); return p ? p.pct : null; });
  });
  return s;
}

function mapIntervention(i) {
  const stu = stuById(String(i.student_id));
  const st = stu && i.subject_id != null ? topicStats(stu, String(i.subject_id), i.topic) : null;
  const res = i.result;
  const pj = p => p ? { low: p.low, high: p.high, risk: p.risk, P: p.predicted, conf: p.confidence, escalated: false } : undefined;
  return { id: 'IV-' + i.id, iid: i.id, stu: String(i.student_id), sid: String(i.subject_id), topic: i.topic, rule: i.rule_id, status: STATUS[i.status] || i.status, start: isoToD(i.start), due: isoToD(i.due), by: i.assigned_by,
    before: res && res.topic_before != null ? res.topic_before : (st ? (st.ov ? st.ov.before : st.pct) : 0), after: res && res.topic_after != null ? res.topic_after : undefined,
    completed: i.completed ? isoToD(i.completed) : undefined, reassess: i.reassessment_id ? 'RA-' + i.reassessment_id : undefined,
    predBefore: res ? pj(res.before) : undefined, predAfter: res ? pj(res.after) : undefined, delta: res ? res.shift : undefined };
}

/* ========== accessors over the service's student report ========== */
const repSub = (stu, sid) => stu.rep.subjects.find(s => String(s.id) === sid) || null;
const asmOf = p => ({ id: p.assessment_id, title: p.title, date: isoToD(p.date), type: typeIdByName(p.type) });

function subjectReport(stu, sid) {
  const s = repSub(stu, sid); if (!s) return null;
  const pts = s.points.map(p => ({ a: asmOf(p), pct: p.pct, m: p.m, M: p.M, w: p.weight, recent: p.in_recent }));
  const f = { pts: pts, rec: pts.filter(p => p.recent), Hraw: s.current, H: s.H, R: s.R, slope: s.slope, slopeRaw: s.slope, sd: s.residual_sd, n: s.n, cov: s.coverage, trend: s.trend, series: s.series,
    mean: s.series.reduce((a, b) => a + b, 0) / Math.max(1, s.series.length) };
  const p = s.prediction;
  const pr = { P: p.P, base: p.base, shift: p.shift, T: p.trend_adjustment, hParts: p.range_parts, hRaw: Math.min(CFG.range.cap, p.range_parts.reduce((a, x) => a + x[1], 0)), h: p.h, low: p.low, high: p.high,
    conf: p.confidence, confWhy: p.confidence_reason, baseRisk: p.base_risk, risk: p.risk, escalated: p.escalated, reasons: p.escalation };
  return { sid: sid, name: s.name, final: s.final_max_marks, f: f, pr: pr, factors: p.factors };
}
function overallReport(stu) {
  const subs = STRUCT.map(s => subjectReport(stu, s.id)).filter(Boolean);
  const o = stu.rep.overall || { P: 0, low: 0, high: 0, current: 0, confidence: 'Low', risk: 'High', trend: 'Stable' };
  return { subs: subs, P: o.P, low: o.low, high: o.high, current: o.current, conf: o.confidence, risk: o.risk, trend: o.trend };
}
function mapTopic(t, dname) {
  const reg = t.points.filter(p => !p.reassessment);
  return { name: t.name, domain: dname, w: t.exam_weight, pct: t.pct, n: t.n, band: t.band, trend: t.trend, sd: t.residual_sd, label: t.label, priority: t.priority,
    pts: reg.map(p => ({ v: p.pct, w: p.weight, a: { id: p.assessment_id, title: p.title, date: isoToD(p.date), type: typeIdByName(p.type) } })),
    ov: t.reassessed_pct != null ? { pct: t.reassessed_pct, before: t.pct_before_reassessment, n: t.points.length - reg.length } : null, fluctuating: t.trend === 'Fluctuating', series: reg.map(p => p.pct) };
}
function topicStats(stu, sid, name) {
  const s = repSub(stu, sid); if (!s) return null;
  for (const d of s.domains) for (const t of d.topics) if (t.name === name) return t.assessed ? mapTopic(t, d.name) : null;
  return null;
}
function domainStats(stu, sid, dname) {
  const s = repSub(stu, sid), d = s && s.domains.find(x => x.name === dname);
  if (!d || !d.assessed) return null;
  const topics = d.topics.filter(t => t.assessed).map(t => mapTopic(t, d.name));
  return { name: d.name, pct: d.pct, band: d.band, risk: d.risk, trend: d.trend, topics: topics, n: Math.max.apply(null, topics.map(t => t.n).concat([0])) };
}
const features = (stu, sid) => { const r = subjectReport(stu, sid); return r ? r.f : null; };
const coverage = (stu, sid) => { const f = features(stu, sid); return f ? f.cov : 0; };
function priorities(stu) {
  return stu.rep.priorities.map(p => ({ sid: String(p.subject_id), subject: p.subject, name: p.topic, pct: p.pct, w: p.exam_weight, trend: p.trend, priority: p.score, rank: p.rank, label: 'Weakness' }));
}
function recommendations(stu) {
  const r = stu.rep.recommendations;
  return {
    topicRecs: r.topics.map(x => ({ kind: 'topic', sid: String(x.subject_id), subject: x.subject, topic: x.topic, pct: x.pct, priority: x.priority_score, rec_id: x.rec_id, rule: ruleBy(x.rule_id) })),
    extra: r.extras.map(e => ({ kind: e.kind, sid: String(e.subject_id), subject: e.subject, rule: ruleBy(e.rule_id), why: e.why,
      topics: e.topics.map(n => ({ name: n, w: (topicInfo(String(e.subject_id), n) || { w: 0 }).w })) })),
    blocked: r.blocked_by_limit };
}
const ruleFor = st => REC_RULES.find(r => r.id === (st.pct < CFG.bands.ni ? 'weak' : 'ni'));
const activeInterventions = stuId => STATE.interventions.filter(i => i.stu === stuId && /Assigned|In progress|Completed/.test(i.status));

/* ========== loading ========== */
async function loadBundle() {
  let b;
  if (role === 'student') {
    AUTH = { role: 'student', studentId: ME_ID, user: 'Student A' };
    b = await api('GET', '/students/' + ME_ID + '/bundle');
  } else {
    AUTH = { role: 'admin', studentId: null, user: TEACHER.name };
    CLASSES = await api('GET', '/classes');
    const saved = Number(store.get('class', '0'));
    if (!CLASSES.some(c => c.class_id === CLASS_ID)) CLASS_ID = (CLASSES.find(c => c.class_id === saved) || CLASSES[CLASSES.length - 1]).class_id;   /* default: the highest grade */
    const res = await Promise.all([api('GET', '/classes/' + CLASS_ID + '/bundle')].concat(CLASSES.map(c => api('GET', '/classes/' + c.class_id + '/summary'))));
    b = res[0]; CLASS_SUMMARIES = {}; CLASSES.forEach((c, i) => { CLASS_SUMMARIES[c.class_id] = res[i + 1]; });
  }
  applyBundle(b);
}
async function refresh() { await loadBundle(); renderNav(); renderPage(); }
/* after a write that triggers a recompute: wait for it, reload, repaint */
async function afterWrite(resp) { if (resp && resp.job_id) await waitJob(resp.job_id); await refresh(); }
