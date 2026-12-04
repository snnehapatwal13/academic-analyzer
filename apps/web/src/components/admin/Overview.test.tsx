import { screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderWithClient, respond } from '@/test-utils';
import Overview from './Overview';

afterEach(() => vi.restoreAllMocks());

it('lists the students who need help, High risk first, with their class and focus topic', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/school-analytics')) {
      return respond(200, {
        class_risk: [], weak_topics: [], assessments: [],
        needs_help: { counts: { High: 1, Medium: 1 }, students: [
          { student_id: 1, name: 'Myra Bose', grade: 11, risk: 'High', low: 23, high: 35, focus: 'Algebra' },
          { student_id: 2, name: 'Asha Rao', grade: 3, risk: 'Medium', low: 50, high: 60, focus: null },
        ] },
      });
    }
    if (url.includes('/academics/classes')) return respond(200, { items: [] });
    if (url.endsWith('/people/teachers')) return respond(200, { teachers: [], pending: [] });
    if (url.endsWith('/student-requests')) return respond(200, []);
    if (url.includes('/people/students')) return respond(200, { total: 0, items: [] });
    return respond(200, {});
  });
  renderWithClient(<Overview />);
  const list = await screen.findByRole('list', { name: 'Students who need help' });
  const rows = await within(list).findAllByRole('listitem');
  expect(rows[0]).toHaveTextContent('Myra Bose');
  expect(rows[0]).toHaveTextContent('Class XI');
  expect(rows[0]).toHaveTextContent('High');
  expect(rows[0]).toHaveTextContent('focus: Algebra');
  expect(rows[1]).toHaveTextContent('Asha Rao');
});
