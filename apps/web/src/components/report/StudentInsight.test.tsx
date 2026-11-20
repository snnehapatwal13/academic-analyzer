import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import StudentInsight, { buildInsight } from './StudentInsight';
import type { Report } from './types';

const sub = (id: number, name: string, current: number) => ({ id, name, final_max_marks: 100, current, H: null, R: null, slope: null, n: 4, coverage: 1, trend: null, points: [], prediction: null, history: [], domains: [] });
const report = (over: Partial<Report> = {}): Report => ({
  student: { id: 1, name: 'Rohan Joshi', admission_no: 'ADM', section: 'A', target: null, grade: 8, roll_no: '23' }, as_of: null, config_version: 1,
  overall: { current: 62.4, P: 55, low: 48, high: 62, confidence: 'Medium', risk: 'Medium', trend: 'Declining' },
  subjects: [sub(1, 'Maths', 80), sub(2, 'Hindi', 41)],
  priorities: [{ topic_id: 9, topic: 'Fractions', subject_id: 1, subject: 'Maths', pct: 30, exam_weight: 0.2, trend: 'Declining', score: 1, rank: 1 }],
  recommendations: { topics: [], extras: [], blocked_by_limit: false }, interventions: [], ...over });

describe('student insight', () => {
  it('says it in plain words and names the strongest and weakest subject', () => {
    const i = buildInsight(report())!;
    const text = i.summary.join(' ');
    expect(text).toContain('Rohan is doing reasonably overall');
    expect(text).toContain('Maths is the strongest subject');
    expect(text).toContain('Hindi needs the most help');
    expect(text).toContain('going down');
    expect(text).toContain('between 48% and 62%');
  });
  it('shows nothing before any result exists', () => {
    expect(buildInsight(report({ overall: null }))).toBeNull();
  });
  it('renders the cards', () => {
    render(<StudentInsight report={report()} />);
    expect(screen.getByText('Final exam forecast')).toBeTruthy();
    expect(screen.getByText('48–62%')).toBeTruthy();
    expect(screen.getByText('Fractions')).toBeTruthy();
  });
});
