import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { me, renderWithClient, respond } from '@/test-utils';
import ClassSubjectsPage from './page';

afterEach(() => vi.restoreAllMocks());

it('adds a ready-made subject to the chosen class, and shows no topics', async () => {
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/auth/me')) return respond(200, me('school_admin'));
    if (url.includes('/academics/classes')) return respond(200, { items: [{ id: 5, grade: 9, academic_year: '2026-27' }], total: 1 });
    if (url.endsWith('/curriculum/common-subjects')) return respond(200, ['Maths', 'Science']);
    if (init?.method === 'POST' && url.endsWith('/curriculum/classes/5/subjects/common')) return respond(201, { added: ['Science'], skipped: [] });
    if (url.includes('/curriculum/classes/5')) return respond(200, [{ id: 1, name: 'Maths', final_max_marks: 100, topics: 3, domains: [] }]);
    return respond(200, {});
  });
  renderWithClient(<ClassSubjectsPage />);
  const pick = await screen.findByLabelText('Add a subject');
  expect(screen.getByText('Maths')).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Maths' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText(/Weight of/)).not.toBeInTheDocument();
  await userEvent.selectOptions(pick, 'Science');
  await userEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(spy.mock.calls.some((c) => String(c[0]).endsWith('/subjects/common') && (c[1] as RequestInit | undefined)?.method === 'POST')).toBe(true));
});
