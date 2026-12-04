import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderWithClient, respond } from '@/test-utils';
import StudentReport, { chartLabel, shortLabel } from './StudentReport';
import type { Report } from './types';

// Recharts needs real layout; here we only check that it is handed the right points.
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  LineChart: ({ data }: { data: { date: string; score?: number; predicted?: number }[] }) => <div data-testid="chart">{JSON.stringify(data)}</div>,
  Line: () => null, XAxis: () => null, YAxis: () => null, Tooltip: () => null, CartesianGrid: () => null, Legend: () => null,
}));
afterEach(() => vi.restoreAllMocks());

const topic = (id: number, name: string, extra = {}) => ({
  id, name, exam_weight: 0.1, assessed: true, pct: 84, band: 'Strong', trend: 'Improving', n: 3, label: 'Strength', latest: 90, priority: null, pct_before_reassessment: 84, reassessed_pct: null,
  points: [{ assessment_id: 1, title: 'Class Test 1', date: '2026-07-15', type: 'Class test', weight: 1, pct: 58.2, reassessment: false }], ...extra,
});
const maths = {
  id: 5, name: 'Mathematics', final_max_marks: 100, current: 65.37, H: 65.4, R: 68.8, slope: 5.1, n: 3, coverage: 85, trend: 'Improving',
  points: [
    { assessment_id: 1, title: 'Class Test 1', type: 'Class test', date: '2026-07-15', weight: 1, m: 29.12, M: 56, pct: 52, in_recent: false },
    { assessment_id: 2, title: 'Half Yearly', type: 'Half Yearly', date: '2026-09-01', weight: 2, m: 40, M: 56, pct: 71.4, in_recent: true },
  ],
  prediction: {
    P: 72.4, base: 72.4, shift: 0, trend_adjustment: 5, range_parts: [['Base', 3], ['Residual SD', 0.88]], low: 68, high: 76, confidence: 'Moderate',
    confidence_reason: 'Not High because n = 5 (< 6)', base_risk: 'Medium', risk: 'Medium', escalated: false, escalation: [],
    factors: ['Maths Pre-board 72% at weight 3 lifts the recent average', 'Weak Probability score: 42% (exam weight 0.10)'],
  },
  history: [
    { kind: 'assessment', assessment_id: 3, event: 'After Maths Class Test 2', date: '2026-08-12', P: 60, low: 55, high: 65, confidence: 'Low', risk: 'High', escalated: true },
    { kind: 'reassessment', assessment_id: 9, event: 'After reassessment: Circles', date: '2026-09-20', P: 66, low: 62, high: 70, confidence: 'Moderate', risk: 'Medium', escalated: false },
  ],
  domains: [
    { id: 16, name: 'Algebra', assessed: true, pct: 84, band: 'Strong', trend: 'Improving', risk: 'Low', topics: [topic(37, 'Polynomials'), topic(38, 'Quadratics', { pct: 42, band: 'Needs improvement', priority: 1, label: 'Weakness' })] },
    { id: 17, name: 'Geometry', assessed: true, pct: 55, band: 'Needs improvement', trend: 'Stable', risk: 'Medium', topics: [topic(39, 'Circles', { pct: 70, band: 'Average', pct_before_reassessment: 48.5, reassessed_pct: 70, points: [{ assessment_id: 9, title: 'Reassessment · Circles', date: '2026-09-20', type: 'Reassessment', weight: 1, pct: 70, reassessment: true }] }), ({ id: 40, name: 'Triangles', exam_weight: 0.1, assessed: false } as unknown as ReturnType<typeof topic>)] },
  ],
};
const science = { ...maths, id: 6, name: 'Science', prediction: null, points: [], history: [], domains: [], current: null, n: 0 };
const base = (extra: Partial<Report> = {}): Report => ({
  student: { id: 1, name: 'Asha Verma', admission_no: 'A1', section: 'A', target: 85 },
  as_of: '2026-10-22T10:00:00', config_version: 3,
  overall: { current: 69.07, P: 72.6, low: 67, high: 78, confidence: 'Moderate', risk: 'Medium', trend: 'Gradually improving' },
  subjects: [maths, science] as unknown as Report['subjects'],
  priorities: [{ topic_id: 38, topic: 'Quadratics', subject_id: 5, subject: 'Mathematics', pct: 42, exam_weight: 0.1, trend: 'Stable', score: 3.6, rank: 1 }],
  recommendations: {
    topics: [{ topic_id: 38, topic: 'Quadratics', subject_id: 5, subject: 'Mathematics', pct: 42, priority_score: 3.6, rank: 1, rec_id: 4, rule_id: 'ni', action: 'Targeted practice set of 15 mixed questions', load: '2 sessions / week' }],
    extras: [{ kind: 'coverage', subject_id: 6, subject: 'Science', rule_id: 'cov', action: 'Schedule an assessment on untested high-weight topics', load: 'Once', why: 'Coverage 69%', topics: ['Carbon Compounds', 'Heredity'] }],
    blocked_by_limit: false,
  },
  interventions: [{ id: 1, rec_id: 4, topic: 'Quadratics', subject: 'Mathematics', status: 'in_progress', start: '2026-10-01', due: '2026-10-15', reassessment_id: null, result: null }],
  ...extra,
});
const view = (r: Report | Response = base(), canManage = false) => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(r instanceof Response ? r : respond(200, r));
  return renderWithClient(<StudentReport studentId={1} canManage={canManage} />);
};
const manage = (r: Report | Response = base(), extra?: (url: string, init?: RequestInit) => Response | undefined) => {
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const custom = extra?.(String(input), init);
    if (custom) return custom;
    return r instanceof Response ? r : respond(200, r);
  });
  renderWithClient(<StudentReport studentId={1} canManage />);
  return spy;
};
const calls = (spy: ReturnType<typeof manage>, method: string) => spy.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === method);

it('shows who the student is and the overall prediction as a range, with their own target', async () => {
  view();
  expect(await screen.findByRole('heading', { name: 'Asha Verma' })).toBeInTheDocument();
  expect(screen.getByLabelText('Class and roll number')).toHaveTextContent('Section A');
  expect(screen.getByLabelText('Class and roll number')).toHaveTextContent('Admission no A1');
  expect(screen.getByText(/rules v3/)).toBeInTheDocument();
  expect(screen.getByText(/target 85%/)).toBeInTheDocument();
  const overall = screen.getByLabelText('Overall prediction');
  expect(overall).toHaveTextContent('67–78%');
  expect(overall).toHaveTextContent('Medium risk');
  expect(overall).toHaveTextContent('best estimate 72.6% · Moderate confidence · Gradually improving');
  expect(within(overall).getByRole('img')).toHaveAccessibleName(/range 67 to 78, target 85/);
});

it('says so when the student has no results yet', async () => {
  view(base({ overall: null, subjects: [], priorities: [] }));
  expect(await screen.findByText(/No results yet/)).toBeInTheDocument();
});

it('lets you move between subjects, and explains when a subject cannot be predicted', async () => {
  view();
  expect(await screen.findByRole('tabpanel', { name: 'Mathematics' })).toHaveTextContent('68–76%');
  expect(screen.getByRole('tab', { name: /Mathematics/ })).toHaveAttribute('aria-selected', 'true');
  await userEvent.click(screen.getByRole('tab', { name: /Science/ }));
  expect(screen.getByRole('tabpanel', { name: 'Science' })).toHaveTextContent('Not enough evidence to predict this subject yet');
});

it('explains why the range is what it is', async () => {
  view();
  await userEvent.click(await screen.findByText('Why this range?'));
  const panel = screen.getByRole('tabpanel', { name: 'Mathematics' });
  expect(panel).toHaveTextContent('Historical avg');
  expect(panel).toHaveTextContent('65.4%');
  expect(panel).toHaveTextContent('Recent avg');
  expect(panel).toHaveTextContent('68.8%');
  expect(panel).toHaveTextContent('Base estimate 72.4%, trend adj. +5');
  expect(panel).toHaveTextContent('Base 3 + Residual SD 0.88');
  expect(panel).toHaveTextContent('Not High because n = 5 (< 6)');
  expect(screen.getByText('Weak Probability score: 42% (exam weight 0.10)')).toBeInTheDocument();
  expect(panel).not.toHaveTextContent('Risk was raised');
});

it('says when risk was raised by a rule, and why', async () => {
  const escalated = { ...maths, prediction: { ...maths.prediction, escalated: true, base_risk: 'Medium', risk: 'High', escalation: ['low end 52 is below the pass mark 55'] } };
  view(base({ subjects: [escalated, science] as unknown as Report['subjects'] }));
  await userEvent.click(await screen.findByText('Why this range?'));
  expect(screen.getByText(/Risk raised from Medium to High: low end 52 is below the pass mark 55/)).toBeInTheDocument();
});

it('shows the assessments behind the subject number in a pop-up that closes with Escape', async () => {
  view();
  await userEvent.click(await screen.findByRole('button', { name: 'Assessment sources' }));
  const dialog = screen.getByRole('dialog', { name: 'Mathematics: the assessments behind this' });
  expect(dialog).toHaveTextContent('Class Test 1');
  expect(dialog).toHaveTextContent('29.12 / 56');
  expect(dialog).toHaveTextContent('71.4%');
  expect(within(dialog.querySelectorAll('tbody tr')[1] as HTMLElement).getByText('recent')).toBeInTheDocument();
  expect(within(dialog.querySelectorAll('tbody tr')[0] as HTMLElement).queryByText('recent')).not.toBeInTheDocument();
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('shows the prediction history, marking reassessments', async () => {
  view();
  await userEvent.click(await screen.findByRole('button', { name: 'Show prediction history' }));
  const panel = screen.getByRole('tabpanel', { name: 'Mathematics' });
  expect(panel).toHaveTextContent('After Maths Class Test 2');
  expect(panel).toHaveTextContent('55–65%');
  expect(panel).toHaveTextContent('After reassessment: Circles');
  expect(within(panel).getByText('reassessment')).toBeInTheDocument();
});

it('draws progress from the scores and the predictions on their dates; with too little it says when it will appear', async () => {
  const { unmount } = view();
  const chart = await screen.findByTestId('chart');
  const data = JSON.parse(chart.textContent!);
  expect(data.map((d: { date: string }) => d.date)).toEqual(['2026-07-15', '2026-08-12', '2026-09-01', '2026-09-20']);
  expect(data[0]).toMatchObject({ date: '2026-07-15', score: 52 });
  expect(data[1]).toMatchObject({ date: '2026-08-12', predicted: 60 });
  unmount();
  view(base({ subjects: [{ ...maths, points: [maths.points[0]], history: [] }, science] as unknown as Report['subjects'] }));
  expect(await screen.findByText(/Chart appears after two assessments/)).toBeInTheDocument();
});

it('picks a topic from a drop-down grouped by domain and shows its domain and numbers', async () => {
  view();
  const panel = await screen.findByRole('tabpanel', { name: 'Mathematics' });
  const pick = within(panel).getByRole('combobox', { name: 'Choose a topic' });
  expect(within(pick).getByRole('group', { name: 'Algebra' })).toBeInTheDocument();
  expect(within(pick).getByRole('group', { name: 'Geometry' })).toBeInTheDocument();
  const detail = within(panel).getByLabelText('Topic detail');
  expect(detail).toHaveTextContent('Quadratics');             // the work-on-first topic is open by default
  expect(detail).toHaveTextContent('Algebra');
  expect(detail).toHaveTextContent('#1');
  await userEvent.selectOptions(pick, 'Polynomials – 84%');
  expect(detail).toHaveTextContent('84%');
  expect(detail).toHaveTextContent('Strong');
  expect(detail).toHaveTextContent('10%');
  await userEvent.selectOptions(pick, 'Triangles – not assessed yet');
  expect(detail).toHaveTextContent('Not assessed yet');
  expect(detail).toHaveTextContent('Geometry');
});

it('shows the before and after of a reassessed topic and its sources', async () => {
  view();
  const panel = await screen.findByRole('tabpanel', { name: 'Mathematics' });
  await userEvent.selectOptions(within(panel).getByRole('combobox', { name: 'Choose a topic' }), 'Circles – 70%');
  expect(within(panel).getByLabelText('Topic detail')).toHaveTextContent('48.5% → 70% after reassessment');
  await userEvent.click(within(panel).getByRole('button', { name: 'Sources for Circles' }));
  const dialog = screen.getByRole('dialog', { name: 'Circles: the assessments behind this' });
  expect(dialog).toHaveTextContent('Reassessment · Circles');
  expect(within(dialog).getByText('reassessment')).toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('labels the chart axis with the test in words, never the subject name', () => {
  expect(chartLabel('Unit Test 1 - Mathematics', 'Mathematics')).toBe('Unit Test 1');
  expect(chartLabel('Mathematics Weekly Test 2', 'Mathematics')).toBe('Weekly Test 2');
  expect(chartLabel('After Half-Yearly Exam - Science', 'Science')).toBe('Half-Yearly');
  expect(chartLabel('Reassessment · Circles', 'Mathematics')).toBe('Reassessment · Circles');
});

it('lists what to work on with the recommended action, extras and the practice so far', async () => {
  view();
  const work = await screen.findByLabelText('What to work on next');
  expect(work).toHaveTextContent('Quadratics');
  expect(work).toHaveTextContent('Targeted practice set of 15 mixed questions (2 sessions / week)');
  expect(work).toHaveTextContent('Science: Schedule an assessment on untested high-weight topics');
  expect(work).toHaveTextContent('Coverage 69%; e.g. Carbon Compounds, Heredity');
  expect(screen.getByLabelText('Practice tasks')).toHaveTextContent('Quadratics');
  expect(screen.getByLabelText('Practice tasks')).toHaveTextContent('In progress');
});

it('explains that only the top topics are shown when there are more to work on', async () => {
  const r = base();
  r.recommendations.blocked_by_limit = true;
  view(r);
  expect(await screen.findByText(/just the top ones are shown/)).toBeInTheDocument();
});

it('shows the server message when the report cannot be opened', async () => {
  view(respond(403, { detail: 'This student is not in one of your classes.' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('This student is not in one of your classes.');
});

// ------------------------------------------------------------------------ practice (6.5)
const withPractice = (status: string, extra: Record<string, unknown> = {}) => {
  const r = base();
  r.interventions = [{ id: 1, rec_id: 4, topic: 'Quadratics', subject: 'Mathematics', status, start: '2026-10-01', due: '2026-10-15', reassessment_id: null, result: null, ...extra }];
  return r;
};

it('offers to assign practice for a recommended topic, with a start date and an optional due date', async () => {
  const spy = manage(base(), (url, init) => (init?.method === 'POST' && url.endsWith('/interventions') ? respond(201, { id: 9 }) : undefined));
  await userEvent.click(await screen.findByRole('button', { name: 'Assign practice for Quadratics' }));
  const form = screen.getByRole('form', { name: 'Assign practice for Quadratics' });
  await userEvent.type(within(form).getByLabelText('Due (optional)'), '2026-12-20');
  await userEvent.click(within(form).getByRole('button', { name: 'Assign' }));
  await vi.waitFor(() => expect(calls(spy, 'POST')).toHaveLength(1));
  const body = JSON.parse((calls(spy, 'POST')[0][1] as RequestInit).body as string);
  expect(body).toMatchObject({ rec_id: 4, due_date: '2026-12-20' });
  expect(body.start_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await vi.waitFor(() => expect(screen.queryByRole('form', { name: 'Assign practice for Quadratics' })).not.toBeInTheDocument());
});

it('a blank due date is not sent, so the school’s cycle length applies', async () => {
  const spy = manage(base(), (url, init) => (init?.method === 'POST' ? respond(201, { id: 9 }) : undefined));
  await userEvent.click(await screen.findByRole('button', { name: 'Assign practice for Quadratics' }));
  await userEvent.click(screen.getByRole('button', { name: 'Assign' }));
  await vi.waitFor(() => expect(calls(spy, 'POST')).toHaveLength(1));
  expect(JSON.parse((calls(spy, 'POST')[0][1] as RequestInit).body as string)).not.toHaveProperty('due_date');
});

it('shows why assigning was refused, such as the limit of three topics', async () => {
  manage(base(), (url, init) => (init?.method === 'POST' ? respond(409, { detail: 'The student already has 3 active topics. Finish one first.' }) : undefined));
  await userEvent.click(await screen.findByRole('button', { name: 'Assign practice for Quadratics' }));
  await userEvent.click(screen.getByRole('button', { name: 'Assign' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('The student already has 3 active topics. Finish one first.');
});

it('still allows assigning when more topics are waiting: only the server enforces the limit of active topics', async () => {
  const blocked = base();
  blocked.recommendations.blocked_by_limit = true;
  manage(blocked);
  expect(await screen.findByRole('button', { name: 'Assign practice for Quadratics' })).toBeEnabled();
  expect(screen.getByText(/just the top ones are shown/)).toBeInTheDocument();
});

it('a read-only viewer sees the practice but no buttons', async () => {
  view(withPractice('in_progress'));
  expect(await screen.findByLabelText('Practice tasks')).toHaveTextContent('Quadratics');
  expect(screen.queryByRole('button', { name: /Assign practice/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Mark practice completed' })).not.toBeInTheDocument();
});

it('moves a practice cycle forward: start, then complete, then go to the reassessment sheet', async () => {
  let status = 'assigned';
  const spy = manage(withPractice('assigned'), (url, init) => {
    if (init?.method === 'PATCH') {
      const action = JSON.parse(init.body as string).action;
      status = action === 'start' ? 'in_progress' : 'completed';
      return respond(200, action === 'complete' ? { id: 1, status, reassessment_id: 33 } : { id: 1, status });
    }
    return undefined;
  });
  await userEvent.click(await screen.findByRole('button', { name: 'Start practice' }));
  await vi.waitFor(() => expect(JSON.parse((calls(spy, 'PATCH')[0][1] as RequestInit).body as string)).toEqual({ action: 'start' }));
  expect(status).toBe('in_progress');
});

it('completing practice offers the reassessment sheet', async () => {
  const spy = manage(withPractice('in_progress'), (url, init) => (init?.method === 'PATCH' ? respond(200, { id: 1, status: 'completed', reassessment_id: 33 }) : undefined));
  await userEvent.click(await screen.findByRole('button', { name: 'Mark practice completed' }));
  await vi.waitFor(() => expect(calls(spy, 'PATCH')).toHaveLength(1));
  expect(await screen.findByRole('link', { name: 'Enter reassessment marks' })).toHaveAttribute('href', '/teacher/assessments/33');
});

it('a completed practice links straight to its reassessment sheet', async () => {
  manage(withPractice('completed', { reassessment_id: 41 }));
  expect(await screen.findByRole('link', { name: 'Enter reassessment marks' })).toHaveAttribute('href', '/teacher/assessments/41');
  expect(screen.getByLabelText('Stage: To reassess (3 of 4)')).toBeInTheDocument();
});

it('a reassessed practice shows the topic and the prediction before and after, and no more buttons', async () => {
  manage(withPractice('reassessed', { reassessment_id: 41, result: { topic_before: 48.5, topic_after: 70, before: { predicted: 62, low: 58, high: 66, risk: 'Medium' }, after: { predicted: 67, low: 63, high: 71, risk: 'Low' } } }));
  const practice = await screen.findByLabelText('Practice tasks');
  expect(practice).toHaveTextContent('Topic 48.5% → 70%');
  expect(practice).toHaveTextContent('Mathematics 58–66% Medium → 63–71% Low');
  expect(within(practice).queryByRole('button')).not.toBeInTheDocument();
  expect(within(practice).queryByRole('link')).not.toBeInTheDocument();
});

it('shows the server message when a step is refused', async () => {
  manage(withPractice('assigned'), (url, init) => (init?.method === 'PATCH' ? respond(409, { detail: 'Cannot move an intervention from assigned to completed' }) : undefined));
  await userEvent.click(await screen.findByRole('button', { name: 'Start practice' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot move an intervention');
});

it('chart axis labels are short enough to fit', () => {
  expect(shortLabel('Maths Pre-board')).toBe('Maths PB');
  expect(shortLabel('Maths Class Test 1')).toBe('Maths CT 1');
  expect(shortLabel('Periodic Test 2')).toBe('PT 2');
  expect(shortLabel('After Half Yearly')).toBe('HY');
});
