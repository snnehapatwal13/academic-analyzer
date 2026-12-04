import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { renderWithClient, respond } from '@/test-utils';
import PromoteStudents from './PromoteStudents';

afterEach(() => vi.restoreAllMocks());

it('moves a class into a class of the next year and says how many moved', async () => {
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes('/people/students/promote')) return respond(200, { moved: 4, skipped: 1 });
    if (url.endsWith('/academics/years')) return respond(200, [{ id: 1, label: '2026-27', is_current: false }, { id: 2, label: '2027-28', is_current: true }]);
    if (url.includes('/academics/classes')) return respond(200, { total: 2, items: [{ id: 1, grade: 9, academic_year: '2026-27' }, { id: 2, grade: 10, academic_year: '2027-28' }] });
    return respond(200, {});
  });
  renderWithClient(<PromoteStudents />);
  await screen.findByRole('option', { name: 'Class IX' });
  await userEvent.selectOptions(screen.getByLabelText('Move from'), '1');
  await userEvent.selectOptions(screen.getByLabelText('Move to'), '2');
  await userEvent.click(screen.getByRole('button', { name: 'Move students' }));
  expect(await screen.findByRole('status')).toHaveTextContent('4 moved, 1 already there');
  const call = spy.mock.calls.find((c) => String(c[0]).includes('promote'))!;
  expect(JSON.parse((call[1] as RequestInit).body as string)).toEqual({ from_class_id: 1, to_class_id: 2 });
});

it('asks for the next year to be added first when there is only one year', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => respond(200, { total: 1, items: [{ id: 1, grade: 9, academic_year: '2026-27' }] }));
  renderWithClient(<PromoteStudents />);
  expect(await screen.findByText(/no earlier year/)).toBeInTheDocument();
});
