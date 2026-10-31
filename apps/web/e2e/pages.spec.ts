import { expect, test } from '@playwright/test';
import { as, watch } from './helpers';

// Every main screen of every role opens in a real browser with a real session and the browser reports nothing wrong.
const SCREENS: Record<'admin' | 'teacher' | 'student' | 'parent', [string, RegExp][]> = {
  admin: [
    ['/admin', /Getting started/], ['/admin/students', /Students \(20\)/], ['/admin/teachers', /Teachers/], ['/admin/academics', /Academic years/],
    ['/admin/curriculum', /Subjects, domains and topics/], ['/admin/assessments', /Assessments/], ['/admin/settings', /./], ['/admin/analytics', /School analytics/],
    ['/admin/users', /Users & roles/], ['/admin/invitations', /Invite students and parents/], ['/admin/jobs', /Jobs, sync/], ['/admin/requests', /Student requests/],
  ],
  teacher: [
    ['/teacher', /Risk by subject/], ['/teacher/risk-queue', /Risk queue/], ['/teacher/heatmap', /Topic heatmap/], ['/teacher/interventions', /Practice tracker/],
    ['/teacher/reports', /Reports/], ['/teacher/what-if', /What-if simulator/], ['/teacher/assessments', /Assessments/], ['/teacher/requests', /Student requests/],
  ],
  student: [['/student', /Overall prediction/], ['/student/plan', /What to do next/], ['/student/progress', /My progress/], ['/student/request', /Ask for help/], ['/student/what-if', /What-if simulator/], ['/student/help', /Help/]],
  parent: [['/parent', /Overall prediction/], ['/parent/plan', /should work on/], ['/parent/progress', /progress/], ['/parent/request', /Send a request/]],
};

for (const [role, screens] of Object.entries(SCREENS) as [keyof typeof SCREENS, [string, RegExp][]][]) {
  test.describe(role, () => {
    test.use(as(role));
    for (const [url, expected] of screens) {
      test(`${url} opens cleanly`, async ({ page }) => {
        const w = watch(page);
        await page.goto(url);
        await expect(page.getByText(expected).first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        w.expectNone();
      });
    }
  });
}
