# Changelog

A running record of what has changed in Academic Analyzer, newest first. It is built from the git history and the milestone tracker in [PLAN.md](../PLAN.md). Update it with every commit or milestone: add an entry under **Unreleased**, then move it under a dated heading when it lands.

Test counts are the totals reported at the time of each commit.

---

## Unreleased

### 2026-11-16: i18n, first stage

- Moved the text of the sign-in, forgot-password, reset-password and invitation pages, the shared header (including the school switcher and Back to all schools), the notification bell and list, the student and parent request form, the staff request inbox and the platform page into the English catalogue (about 130 strings). The screens read the same in English.
- Request kinds and statuses: the values the server stores are unchanged; only the label shown is translated (`src/lib/requestLabels.ts`).
- **`pseudo` locale and `src/lib/i18n/pseudo.test.tsx`**: every catalogue string wrapped in ⟦ ⟧; the test fails if a finished screen still shows text, a label or a placeholder that did not come from the catalogue. It already caught one miss ("All schools" in the header).
- **`npm run i18n:audit`** counts the text still written directly in the screens: 721 strings in 53 of 59 files before, 651 in 43 after. Moving the rest (admin, teacher, student and parent screens) continues.
- Not covered: messages that come from the API, role names in `lib/auth.ts`, and a screen for choosing a language.
- Tests: web 216 unit (6 new) and 47 browser.

### 2026-11-16: Platform owner can open a school

- **Owners can open any school as its admin.** The platform schools list has an **Open** button per school, and the top bar shows **Back to all schools** while inside one. API: `POST /auth/switch-school` now lets a platform owner open any school (and pass `school_id: null` to return); the session shows the role `school_admin` with a new `acting_as_owner: true` flag, stays in the school across token refreshes, and each entry is written to the audit log (`auth.owner_open_school`). Everyone else is unchanged: a school admin still cannot open another school (403).
- **Fixed: the notification bell asked for notifications at platform level**, where an owner has no school, and got a 403 on every owner login. The bell is now hidden there. Found by the new browser test.
- Tests: 3 API, 3 unit, 1 browser (each fails without the change). Totals: web 210 unit + 47 browser; API 389 passed + 8 skipped on SQLite, 397 on PostgreSQL.

### 2026-11-12: Stress test with a messy school

- **New `make stress`** (`apps/api/scripts/messy_school.py`): builds a throwaway school full of awkward data (students with no marks, only absences, one assessment, perfect or zero scores, withdrawn or unenrolled, long and non-Latin names, no section, a zero-mark part and marks above the maximum; a subject with no topics, a never-assessed topic, draft, future and planned assessments, an empty class and a one-student class), recomputes everyone, then calls every read endpoint as admin, teacher, student and parent (1,536 calls, including all ten reports for every class and section filter) and every write endpoint with empty and junk bodies (720 calls). It reports any server error and any NaN or infinite number.
- **Fixed: student data export crashed for every student** (`GET /api/v1/people/students/{id}/export`). It read fields the student record does not have (date of birth, gender) and misnamed the marks field. The export no longer lists date of birth or gender, because the app has never stored them.
- **Fixed: student data deletion crashed** (`DELETE .../gdpr-delete`, a missing import), so the right-to-erasure path never worked.
- **Fixed: `GET /students/{id}/bundle` crashed for a student with no enrolment**; it now returns a clean 404.
- **Fixed: the older `DELETE /assessments/{id}` crashed** on a draft with marks typed into its grid; it now clears them, and refuses reassessments that belong to a practice cycle.
- **`make stress-pg`**: the same run on PostgreSQL as an ordinary role after the real migrations, with row-level security on. It also adds a second school holding a marker student and fails if that student ever appears in a response for the first school (1,544 reads, 900 writes including 5,000-character text in every text field: no errors, no leaks). It checks itself that row-level security is really active, and fails if it is not. Note: row-level security covers the 8 tables that hold marks and results (score, performance, prediction, recommendation, intervention, request, draft marks, notification); the student, enrolment and structure tables are protected by the per-school filter in the application only.
- New tests in `tests/test_edge_cases.py` (5); each fails on the old code. API suite: 386 passed + 8 skipped on SQLite, 394 passed on PostgreSQL.

### M10: Hardening and operations

#### M10.1 Security middleware stack
- **Rate limiting**: sliding-window (10 req / 60 s per IP) on `POST /auth/login` and `POST /auth/forgot-password`; returns 429 with `Retry-After: 60`. Implemented as Starlette `BaseHTTPMiddleware` (no external deps).
- **Security headers**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-XSS-Protection: 0`, `Strict-Transport-Security` (HTTPS only).
- **Request ID**: `X-Request-ID` propagated from the client or generated as a hex UUID on every request and reflected in the response.
- **CORS**: configurable via `CORS_ORIGINS` env var; defaults to `http://localhost:3000`.
- **Middleware order** (outermost → innermost): CORS → RateLimit → SecurityHeaders → RequestID → Audit → CommitBeforeResponse.

#### M10.3 Observability
- **Enhanced `/health`**: returns `{ status, db: bool, jobs: { queued, running } }` with `status: "degraded"` when the DB is unreachable.

#### M10.5 Data lifecycle — GDPR
- **`GET /api/v1/people/students/{id}/export`**: returns a full JSON dump of the student's data (profile, enrolments, scores, predictions, interventions, requests, recommendations).
- **`DELETE /api/v1/people/students/{id}/gdpr-delete`**: anonymises PII in place (`[Removed]` name, null admission number, replaced ERP ref). Disables the user account if no other school memberships exist. Preserves aggregate rows for analytics continuity.

### M9: Email and notifications

#### M9.1 Notification hooks
- **Marks published** (`POST /marks/assessments/{id}/publish`): notifies the class's teachers + admins via an in-app notification after the sheet is locked.
- **Student request** (`POST /student-requests`): notifies the student's class teachers + admins with the request kind and message preview.
- **High-risk early warning** (recompute job): after every school recompute, students whose official overall prediction is `risk=high` receive an in-app `risk_high` notification, de-duplicated within a 7-day window.

#### M9.2 In-app notification API + bell
- **`Notification` model**: `school_id`, `user_id`, `kind`, `title`, `body`, `entity_type`, `entity_id`, `read`, `created_at`. Indexed on `(school_id, user_id)`.
- **`GET /api/v1/notifications`**: returns `{ total, unread, items[] }` with optional `unread_only`, `page`, `page_size`.
- **`PATCH /api/v1/notifications/{id}/read`**: marks one notification read; returns 404 for other users' notifications.
- **`POST /api/v1/notifications/read-all`**: bulk-marks all of the caller's notifications read.
- **`NotificationBell` component** (`apps/web/src/components/NotificationBell.tsx`): bell icon with red unread badge (9+), dropdown list of recent notifications with kind icon, title, body, timestamp, and blue dot for unread. Click marks read. "Mark all read" button. Polls every 30 s.
- **`RoleShell`** updated to render `<NotificationBell />` in the global header for all roles.

### M8: Admin console

#### M8.1 Users & roles (`/admin/users`)
- **User list**: all members in the school with role, active/disabled/locked status, last-login date, failed-login count. Filterable by role and searchable by name or email.
- **Deactivate / Activate**: sets membership status; cannot deactivate your own account; cross-school requests are rejected (404).
- **Unlock**: clears `locked_until` and resets `failed_logins` for a user locked out by repeated failed sign-ins.
- **Force password reset**: creates a `PasswordReset` token (60-minute, single-use) and returns the link so an admin can share it directly when email is not configured.
- **API** (`/api/v1/people/users`, `…/deactivate`, `…/activate`, `…/unlock`, `…/force-reset`): admin-only; all scoped to the caller's school.

#### M8.2 Settings — thresholds, rules, assessment types, student targets, config history
- Already shipped in earlier milestones; ticked here for tracking.

#### M8.3 Jobs, ERP sync & audit log (`/admin/jobs`)
- **Jobs tab**: list of recent background jobs (label, status badge, enqueued/finished times); auto-refreshes every 5 s. ERP status card shows the configured source and whether it looks usable. Buttons to trigger a full ERP sync and a manual whole-school recompute.
- **Audit log tab**: every state-changing request and auth event (who, what, when, HTTP status), newest first. Filterable by action string and actor email, paginated.
- **API** (`GET /api/v1/audit-log?action=&actor=&page=`): admin-only; scoped to the caller's school.

#### M8.4 School analytics (`/admin/analytics`)
- **Risk by class**: stacked bar per class showing High (red) / Medium (amber) / Low (green) student counts from the latest official overall `PredictionRecord` per student.
- **Weakest topics school-wide**: top 15 topics ordered by average percentage across all assessed students, minimum 3 students per topic (from `PerformanceRecord` at the topic level). Coloured red < 40%, amber < 60%, black otherwise.
- **Prediction accuracy**: placeholder — populates automatically once Final exam marks are published at year-end.
- **API** (`GET /api/v1/school-analytics`): admin-only; returns `class_risk` and `weak_topics`.
- **Tests**: 15 new API tests (`test_admin_m8.py`), 10 new web tests (`admin-m8.test.tsx`).
- **Test counts at this commit:** 184 web tests, 345 API tests.

### M7: Student app, parent app, PWA manifest

#### M7.1 Student app (`/student`)
- **Layout** (`/student/layout.tsx`): `RoleShell` guarding the student role; collapsible sidebar with five nav links.
- **My report** (`/student`): renders `StudentReport` with `canManage={false}` (read-only) using the logged-in student's own `student_id` from `/auth/me`. Shows "not linked yet" when `student_id` is absent.
- **What to do next** (`/student/plan`): numbered priority topics from `recommendations.topics` (topic, subject, action, load, current %), extras guidance, and the active practice list with stage/due date. Shows an "at the limit" warning when `blocked_by_limit` is true.
- **My progress** (`/student/progress`): subject tabs; current prediction card (range, risk, assessments, coverage); score chart from `points` when > 1 data point; prediction history chart from `history` when > 1 data point.
- **What-if** (`/student/what-if`): same three-mode simulator as the teacher version, but auto-selects the first subject and omits the student picker.
- **Help** (`/student/help`): glossary page rendered from `helpContent.ts`.
- **Tests** (`student-pages.test.tsx`, 10 tests): layout guard, report with/without student_id, plan page topics + practice, at-the-limit warning, progress tabs + prediction range, charts, what-if estimate, help glossary.

#### M7.2 Parent app (`/parent`)
- **ChildContext** (`components/parent/ChildContext.tsx`): `ChildProvider` and `useChild()` hook; stores the selected child ID in `localStorage` with key `parent.childId`; falls back to the first child; exposes `{ children, child, setChild }`.
- **Layout** (`/parent/layout.tsx`): `RoleShell` guarding the parent role; `ChildProvider` wrapping the sidebar + content; child-switcher dropdown and four nav links.
- **Child's report** (`/parent`): `StudentReport` with `canManage={false}` for the selected child.
- **What to do next** (`/parent/plan`): mirrors student plan page with heading "What {child.name} should work on".
- **Progress** (`/parent/progress`): mirrors student progress page with heading "{child.name}'s progress".
- **Send a request** (`/parent/request`): topic select (populated from report priorities, optional), kind select, message textarea; `POST /student-requests`; lists previous requests with status badges.
- **Tests** (`parent-pages.test.tsx`, 8 tests): child switcher presence, no-children message, child report, plan heading + topics, progress tab + range, progress chart, request page topic dropdown, topic options from report.

#### M7.3 PWA / mobile
- **`public/manifest.webmanifest`**: name "Academic Analyzer", `short_name` "Academic", `display: standalone`, theme `#171717`, background `#fafafa`, two placeholder icons (192 px and 512 px).
- **Root `layout.tsx` metadata**: `manifest`, `themeColor`, `appleWebApp`, `viewport` entries added so browsers recognise the app as installable.
- Title changed from "Academic Intelligence" to "Academic Analyzer" to match the manifest.
- **Test counts at this commit:** 174 web tests, 330 API tests.

### M6 step 7: what-if simulator
- **Page** `/teacher/what-if`, reached from the sidebar nav.
- **Flow:** pick a student from the class, pick a subject, then choose a scenario or set custom topic percentages.
- **Three modes:**
  - **Custom topics** — a table of every topic with its current percentage; the teacher edits the expected percentage for any topic; changed rows are highlighted in blue.
  - **+10 on weak topics** — the server raises every topic flagged as a weakness by 10 points.
  - **After recommended practice** — the server models the recommended practice topics as completed at the school's target.
- **Estimate display:** the current range and the "with changes" range side by side, the point-estimate delta (`+7 pts`), the risk badge, and the list of topics that were modelled (`Quadratic Equations: 42% → 60%`).
- **Nothing is stored.** The result carries `"stored": false` and the disclaimer from the API.
- The existing `POST /students/{id}/what-if` endpoint handles all three modes; no backend changes needed.
- **Tests** (`app/teacher/what-if/page.test.tsx`, 8 tests): page heading, student list, subject buttons after picking a student, topic table, scenario buttons, estimate display, delta, topics-modelled list, error alert, NAV presence.

### Fix found by a real-server run: "OK" was sent before the change was saved
- **The bug:** the installed FastAPI (0.128) runs the clean-up of the `get_session` dependency, which commits, **after** the response has been sent. A client was told "200 OK" for a change that was not saved yet. A second request a few milliseconds later could read the old data (a real run: *start practice* answered 200 and the next *mark completed* was refused with "cannot move from assigned to completed", in 3 of 4 runs), and if the final commit ever failed the user had already been told it worked. The test client hides this because it waits for everything to finish.
- **The fix** (`app/commit_middleware.py`): a small piece of middleware commits the request's session just before a **successful** response (status below 400) starts. Error responses are deliberately left alone, so their behaviour is unchanged (the dependency still rolls back on an exception, and the endpoints that return an error response themselves, such as a refused token refresh, still have their changes committed by the dependency). If the commit fails the response has not started, so the client gets a 500 instead of a false success. It works the same on older and newer FastAPI versions.
- **Tests** (`tests/test_commit_before_response.py`): the order of events (saved, then response started) for 200/201/204/302; error statuses not committed early; a failed save gives a 500 and keeps nothing; and a real-app test that fails without the fix (a second database connection sees 0 rows when the 201 starts) and passes with it. An earlier "real app" test I wrote passed with or without the fix, so it was replaced by this one.
- Checked: the back-to-back start/complete sequence passed on a real server 5 runs out of 5.

### M6 step 6: reports with CSV download
- **Ten reports** (`/teacher/reports`), built on the server from stored results (nothing is recomputed) for the students the caller may see in the chosen class or section: class performance summary, subject performance, risk distribution, topic weakness (weakest first), priority topics per student, trend, coverage (share of each final paper assessed and the untested topics), practice effectiveness (topic and prediction before/after), practice log, and the settings log.
- **API:** `GET /api/v1/workspace/reports` (the list), `GET /workspace/classes/{id}/reports/{report}?section=` (columns and rows), and `.../csv` (a download named like `class-10-A-perf.csv`).
- **CSV:** UTF-8 with a byte-order mark so Excel shows characters such as the en dash correctly; any cell that starts with `=`, `+`, `@` or a non-numeric `-` (a student's name, say) is prefixed with an apostrophe so a spreadsheet cannot run it as a formula, while genuine negative numbers stay numbers.
- **Screen:** the ten reports as cards, a preview table (first 50 rows, with a note that the file has all of them), a row and student count, empty cells shown as a dash, and a Download CSV button that carries the section.
- Next: M6 step 7 (what-if simulator) is done; M6 is complete.

### M6 step 5: interventions (the practice cycle)
- **Assign practice** from a student's report: each priority topic with an open recommendation gets an "Assign practice" button (start date, optional due date; blank = the school's cycle length). The server's rules are shown as they are: for example "The student already has 3 active topics. Finish one first." The button is disabled when the student is at the limit.
- **Move a cycle forward** with the next step for its stage (`PracticeActions`): Start practice -> Mark practice completed (creates the one-student reassessment sheet) -> Enter reassessment marks (link to the sheet). Publishing the sheet closes the loop (M4 step 6).
- **Practice card on the report**: every cycle with a four-step stage indicator, dates, the next step, and for finished cycles the topic before -> after and the subject prediction range and risk before -> after. Only teachers (`canManage`) see buttons; the same component will be read-only for students and parents in M7.
- **Practice tracker** (`/teacher/interventions`): the class's cycles with student, topic, stage, dates, an "overdue" flag, before -> after, and the next step. Ordered by what needs the teacher: reassessments to mark first, then overdue practice, then the rest, finished cycles last. Filter by stage (with counts), search by student or topic, ten per page.
- **API:** `GET /interventions` now also returns each cycle's `result` and takes a `section`; the report's practice list gains `result` and `subject`.
- Checked on a real server with the PRD's Student A: three cycles assigned, started, completed, reassessed in the grid and published; the tracker and report show the before/after and Mathematics lands on 72-80 Low.
- Next: M6 step 6, reports with CSV download.

### M6 step 4: the student report
- **Page** `/teacher/students/{id}` (names in the dashboard, risk queue and heatmap now link to it), built as a shared component (`components/report/StudentReport.tsx`) that the student and parent apps will reuse in M7. It uses the existing `GET /students/{id}/report`; no API change.
- **Overall prediction** as a range with a **range track** (a 0-100 bar with the range highlighted, a tick at the best estimate and a marker at the student's own target), risk, confidence and trend, with a plain "an estimate, not a promise" note.
- **Subject tabs**: average so far, number of assessments, syllabus coverage, the range, and **"Why this range?"** (weighted and recent averages, base estimate and adjustments, what makes the range as wide as it is, the confidence reason, the plain-language factors, and, when a rule raised the risk, from what to what and why).
- **"Show the assessments behind this"**: a pop-up listing every assessment behind the subject number with marks, score, weight and which ones count as "recent". Each topic has its own Sources pop-up (reassessments are marked).
- **Prediction history** (what the prediction was after each assessment or reassessment) and a **progress chart** (scores and predictions on their dates; with fewer than two points it says when it will appear).
- **Drill-down** subject -> domain -> topic: result, band, trend, strength/weakness label, number of tests, exam weight, priority rank, and the before -> after of a reassessed topic. Topics a student has not been assessed on say "not assessed yet" (the API omits their result fields entirely; the types and screen now reflect that).
- **What to work on next**: the priority topics with the recommended action and load, extra recommendations (coverage), the "already at the limit of topics" warning, and the practice so far.
- A shared pop-up component (Escape, Close button, click outside, focus on Close) and the band colours moved to `components/workspace/risk.ts`.
- Next: M6 step 5, interventions (assign, start, complete, reassess).

### M6 step 3: risk queue and topic heatmap
- **Risk queue** (`/teacher/risk-queue`): every student of the chosen class or section with risk badge, predicted range and confidence, trend, gap to target (and the student's own target if set), focus topic and, where a rule escalated the risk, a "Why" list. Subject switch (Overall or one subject), risk filter buttons showing counts, search by name or admission number, sort (highest risk first, biggest gap, lowest predicted, name), ten per page with "Showing 11-20 of 23".
- **Topic heatmap** (`/teacher/heatmap`): students against the topics of one subject, topics grouped under their domain, cells coloured by band (Strong, Average, Needs improvement, Weak), a dashed outline for provisional results, "-" where there is no result, tooltips with the percentage, band and number of assessments, a class average per topic and a legend. Each cell has a spoken label for screen readers.
- **API:** `risk-queue` and `topic-heatmap` take an optional `section`, combined with the teacher's own scope.
- The workspace now also carries the class's subject list; the menu gains "Risk queue" and "Topic heatmap".
- Known gap: students at High risk only because of their range (not a rule) show no "Why"; the student report (next step) explains the range.
- Next: M6 step 4, the student report.

### M6 steps 1-2: teacher workspace shell and dashboard
- **Shell** (`app/teacher/layout.tsx`): every teacher page now shares one frame: the sign-in guard and header (school switcher, sign out), a sidebar with the class and section choice, the page menu and a help drawer. The class and section are remembered between visits (and the app works when the browser blocks storage); a teacher is offered only the classes and sections they teach, and the section list narrows to their own. The help drawer explains predicted range, risk, confidence, gap to target, bands, provisional, priority topics, the practice cycle, draft versus published marks and sections.
- **Dashboard** (`/teacher`, replaces the placeholder home): cards (students, high/medium/low risk, predicted average, practice running, reassessments to mark), risk by subject, who needs attention (non-Low risk first: range, gap to target, focus topic), the schedule (upcoming assessments, marks overdue, practice due, reassessments to mark, linked to their sheets), recent activity, the class trend (Recharts line) and the weakest topics (class average, students under the "needs improvement" line).
- **API:** `GET /api/v1/workspace/classes/{id}/dashboard?section=` returns all of it in one call from stored results (nothing is recomputed). It follows the M3 scope rules: a teacher gets only their classes and sections; an unknown section is empty, not an error. A teacher's activity feed shows their own actions; an admin's shows the school's. Autosaves and refused requests are not shown as activity. The trend counts each student with their latest prediction up to each day.
- Next.js only allows a page file to export certain names; a shared constant was moved to `components/workspace/risk.ts` after the type check caught it.
- Tests that used the old teacher home to check the sign-in guard now test the layout.
- Next: M6 step 3, the risk queue and topic heatmap.

### M4 step 6: reassessment sheets reuse the grid (M4 complete)
- **Schema:** `assessment.for_student_id` (Alembic `0009`): a reassessment sheet belongs to one student.
- **Loop:** completing a practice now creates a proper **draft sheet**: type Reassessment, the one topic tagged (15 marks by default), only that student on the roster, in the student's section so the right teacher can reach it. The teacher enters the mark in the normal grid and publishes; publishing writes the score, **closes the loop** (practice reassessed, recommendation done), recomputes that student at once and stores the topic and prediction before and after. The response carries `loop` and `job_id: null`.
- **The golden test passes through the grid:** Student A's three practice cycles entered in the grid give the same predictions as the one-call path (Mathematics 72-80 Low, Science 58-72 Medium). The old one-call result endpoint still works and now leaves a consistent published sheet.
- **Rules:** a reassessment cannot be published with the student absent (it would lock with no marks and the practice could never be re-tested; leave the draft until they sit it); the sheet cannot be deleted or re-typed; marks are capped by the grid at the topic's maximum.
- **Web:** the grid header says who the reassessment is for; publishing shows "Reassessment recorded and the practice cycle closed. Circles: 48.5% -> 70%. Mathematics prediction 58-66 -> 63-70 (Low risk)."; the assessments list tags them "for <student>".
- Fix found on the way: the generated migration had an unnamed foreign key that could not be dropped on downgrade; it is now named.
- **M4 is complete:** assessments, marks grid, publish, CSV import, ERP adapter, reassessment sheets.

### M4 step 5: the ERP adapter interface
- **Contract:** the four tables an ERP source must supply (students, enrolments, exams, marks) with required and optional columns, written out in `docs/ERP-ADAPTER.md` (for whoever connects a school's ERP) and enforced in code (`CONTRACT` in `erp_sync.py`). Every source is wrapped so a missing file, a missing column or a database error becomes a plain-language `ErpContractError` ("The ERP 'students' data is missing the column 'name'. It has: erp_student_ref, full_name.") instead of a `KeyError` mid-sync; each table is read once.
- **Choice by environment** (`app/services/erp_sources.py`): `ERP_SOURCE=csv` (default, `ERP_DIR`), `mysql` (read-only SQL: `MYSQL_*` plus one `students/enrolments/exams/marks.sql` per table in `ERP_SQL_DIR`, SELECT only) or `none`. `GET /api/v1/erp/status` says which is configured and whether it looks usable; `POST /sync` now answers 409 with the reason when no ERP is connected, and a broken source fails the job with a readable message.
- **Database source:** `DbApiErpSource` works through any DB-API connection and is tested against SQLite standing in for MySQL, giving exactly the same result as the CSV source. It has **not** been run against the real myMschool database.
- **Sync fixes found on the way:** sections found on enrolments are now created as real sections (the ERP is the source of truth while connected); a student added by hand or by CSV is **linked** to the ERP's record by admission number instead of duplicated (`students_linked`); a bad grade, date or mark skips that row and is reported in `errors` instead of aborting the whole sync.
- Checked on a real server: 6 students CSV-imported before the ERP was connected, then a sync: 6 linked, 14 added, no duplicates, their names updated to the ERP's, 2,680 scores, a second sync changed nothing, and the ERP exams opened read-only in the grid.
- Limits: an exam entered in the app and also sent by the ERP appears twice (documented); a student moving section or class in the ERP is not moved by the sync; the status check cannot detect a bad column without reading data.
- Next: M4 step 6, reassessment sheets reuse the grid.

### M4 step 4: CSV import of marks
- **API** (`/api/v1/marks/assessments/{id}/import/...`): `GET template` (your students, the topic columns and the marks so far, so it can be edited and imported back), `POST preview` (checks every row, saves nothing), `POST commit` (saves the valid rows as draft marks, skips and reports the rest). Nothing is published by an import.
- **File:** one row per student: `admission_no`, one column per tagged topic (header = the topic's name, matched case-insensitively), optional `absent` (yes/no). `name`/`student`/`section` are accepted and ignored; other columns are listed as ignored; topics with no column are listed and left alone. Accepts Excel's byte-order mark, semicolon or tab separators, decimal commas, up to 5,000 rows or 2 MB.
- **Row rules:** a blank mark leaves the cell as it is; a non-number, negative, or above-the-topic-maximum mark rejects that whole row with the reason; a student that is not on the sheet, or not in the caller's sections, or repeated in the file, is rejected; `absent=yes` clears the student's marks and conflicts with marks given in the same row; marks for a currently absent student need `absent=no`; marks are rounded half up to two decimals; importing the same file twice changes nothing. A locked sheet refuses imports.
- **Web:** an Import from CSV panel on the grid: template link, upload, the column mapping, a row-by-row preview with a "show only errors" filter, an Apply button ("Apply 49 rows"), and the grid reloads with the imported marks.
- Checked against the plan: a 52-student file with 3 deliberate mistakes previews in milliseconds, commits the 49 good rows, skips the 3 bad ones, and refuses to publish until they are filled.
- Next: M4 step 5, the ERP adapter interface.

### M4 step 3: publish
- **API:** `POST /api/v1/marks/assessments/{id}/publish`. One transaction: writes a `score` row per student and topic (the same shape the ERP sync writes: an absent student is 0 marks with the absent flag, `max_marks` is the topic's maximum), sets the assessment to published with who and when, and writes an `assessment.published` audit row. Only after it commits is the recompute queued for the students on the sheet; the response carries a `job_id` to poll at `/jobs/{id}`.
- **Rules:** the whole sheet must be complete (every student has all topic marks or is absent). Otherwise nothing is written and the answer names who is missing ("Marks are missing for 2 students: Bela (1), Chitra (2)..."). Withdrawn students are ignored. Whoever publishes must be able to enter marks for every section of the assessment (or be an admin), so a teacher of one section cannot lock a sheet that includes others. Already published, ERP, empty, or stray-score sheets are refused. A published sheet is locked: no marks, edits or deletion.
- **Published and ERP sheets are now viewable in the grid:** their marks are read from the real scores (ERP assessments, which have no tagged plan, get their topics and maximums from the scores).
- **Web:** a Publish marks button (enabled only when the sheet is complete, with a confirmation that it cannot be undone), then "Marks published and locked. Updating predictions…" followed by "Predictions updated in N s", or the failure shown plainly.
- Checked against the plan: a class of 52 students (40 imported by CSV), a full sheet with 2 absent, published in 0.01 s with predictions recomputed in 1.6 s (limit 5 minutes).
- Not yet: correcting marks after publishing (a reopen/amend flow) is not built; it would need to replace scores and recompute.
- Next: M4 step 4, CSV import of marks.

### M4 step 2: the marks grid
- **Schema:** new table `mark_draft` (Alembic `0008`): one row per student, topic and draft assessment, with the marks, an absent flag and who last changed it. It is separate from `score`, so drafts can never reach the analytics.
- **API:** `GET /api/v1/marks/assessments/{id}/sheet` (the tagged topics with their maximums, the students the caller may enter marks for, their draft marks, a progress summary) and `PUT` on the same path (autosave: send only what changed; all or nothing).
- **Rules:** marks are 0 to the topic's maximum, rounded half-up to two decimals as typed (7.555 becomes 7.56); `null` clears a cell; marking a student absent clears their marks, and marks cannot be entered for an absent student until absent is unticked (both can happen in one save); only drafts accept marks, published and ERP sheets are locked; a teacher sees and edits only the students in the sections they teach for that subject; changing a draft's topics clears drafts for removed topics and marks above a lowered maximum, and reports how many (`cleared_marks`); deleting a draft deletes its marks.
- **Web:** `MarksGrid` at `/teacher/assessments/{id}` and `/admin/assessments/{id}`: students down, topics across, running totals, absent tick-boxes, Enter and arrow keys move between students (skipping absent ones), autosave 0.7 s after typing stops and on leaving a cell, impossible marks are never sent and show why, a save-status line with Retry, a read-only view once published. The assessments list links to it.
- Concurrency: last write wins per cell. 150 saves from two users at once ran with no errors on a file database.
- Next: M4 step 3, publish (lock the sheet, write the scores, recompute).

### M4 step 1: create assessments and tag topics with marks
- **Schema:** `assessment` gains `status` (draft / published), `sections`, `created_by`, `published_at`, `published_by` (Alembic `0007`). Everything that existed becomes published; scheduled assessments that never got marks become drafts.
- **API** (`/api/v1/marks/assessments`, teachers and admins): list (class, subject, status, search, paging), read, create, edit, delete.
- **Rules:** a draft writes no scores, so the analytics never see it. The tagged topics must belong to the subject, be active, be unique, have marks above zero, and add up exactly to the maximum marks. The final exam type and the loop's reassessments cannot be created here. Only drafts can be edited or deleted; ERP assessments are read-only. A teacher may create or edit only for a class, section and subject they are assigned to (a subject-less assignment covers every subject; a section-limited one covers only that section; a whole-class assessment needs a whole-class assignment), and sees only assessments that overlap what they teach.
- **Web:** `AssessmentsManager` at `/teacher/assessments` and `/admin/assessments`: list with filters and paging, a create/edit form with a live "tagged X of Y marks" counter, and options limited to what the teacher teaches.
- The old admin-only `/assessments` endpoint now also saves drafts, so the prototype UI keeps working.
- Next: M4 step 2, the marks grid.

### M3 step 1: students, enrolments and CSV import
- **API** (`/api/v1/people`, staff read, school admin write): list students (filter by class, section, year, status; search; paging), add, edit, withdraw/restore, delete; CSV `preview` (saves nothing) and `commit` (saves the good rows, skips and reports the bad ones); CSV template download. No schema change.
- **Rules:** admission number is unique per school and doubles as the ERP reference; a section must already exist for the class; a student is enrolled in one class per academic year; a student with marks, or with a student/parent login, cannot be deleted (withdraw instead); importing a known admission number updates rather than duplicates.
- **CSV:** columns `admission_no, name, class` (+ optional `section`, `academic_year`, default = current year); common header spellings and a leading Excel byte-order mark are accepted; every row gets a status (new / update / error) and a plain-language reason; up to 5,000 rows or 5 MB.
- **Web:** `/admin/students` with filters, search, paging, add form, inline edit, and an upload, preview, import wizard that can show only the error rows.
- Checked: 300 rows previewed in 0.1 s and committed in 0.3 s on a file-based SQLite database, with exactly the 3 planted bad rows reported.
- Not yet (M3 steps 2-4): teacher assignments, parent links and bulk invitations, and "a teacher sees only assigned classes".

### M3 step 2: teachers and assignments
- **Schema:** new table `teacher_assignment` (Alembic `0005`): a teacher, a class, optionally one section and/or one subject (empty = all), and a class-teacher flag.
- **API** (`/api/v1/people`, school admin; `my-assignments` for any teacher): `GET teachers` (with assignment counts and invitations still waiting), `GET/POST/DELETE assignments` (filter by teacher or class, search, paging), `GET my-assignments`. Teachers are invited with the existing `/auth/invite`.
- **Rules:** only an active teacher of this school can be assigned; the section and subject must belong to the class; no duplicates; a class teacher covers the whole class or section (no subject) and there is one per class or section; a section with assignments cannot be deleted; deleting a class or subject removes its assignments.
- **Web:** `/admin/teachers`: invite teachers, see pending invitations, assign teachers, filter and search assignments.
- Not yet: nothing restricts what a teacher can see by assignment. That comes in step 4 ("a teacher sees only assigned classes").
- Next: M3 step 3, parent links and bulk invitations.

### M3 step 3: student logins, parents and bulk invitations
- **Schema:** `invitation.relationship` (Alembic `0006`) so a parent link keeps "mother / father / guardian / other".
- **API** (`/api/v1/people`, school admin): `GET students/{id}/access` (student login status, linked parents, invitations waiting), `POST students/{id}/login`, `POST students/{id}/guardians`, `DELETE guardians/{id}`, `DELETE invitations/{id}`, and a CSV flow `invitations/import/preview` then `invitations/import/send` (template at `invitations/template`; up to 500 rows).
- **Rules:** a student has at most one login or one waiting invitation. A parent already in the school is linked at once with no email, otherwise invited. Unlinking never deletes the account. Preview sends nothing; send skips and reports bad rows.
- **Invitation fixes (found while designing this):** a parent can now be invited for a second child (it used to answer "already has the parent role"); a second invitation for another child no longer cancels the first (only the same person, role and student are replaced); the email says "parent of <child>"; accepting keeps the relationship.
- **Web:** an Access panel on every row of the Students page; `/admin/invitations` for the bulk CSV flow; the admin home invite form is now for teachers and administrators only (students and parents are handled per student, no more typing raw student IDs).
- Not yet: nothing restricts what a teacher sees by assignment (step 4).

### M3 step 4: who may see what (M3 complete in code)
- **New `app/scope.py`:** one place that answers "which classes and students may this person see?". Admins (and the legacy header stub) are unrestricted. A teacher sees the classes they are assigned to; if every assignment they hold in a class is limited to certain sections they see only those sections' students; a teacher with no assignments sees nothing. Subject narrowing applies to marks entry (M4), not to viewing.
- **Applied to:** class list and summary, risk queue, heatmap, class and student bundles, student report, performance and predictions, what-if, student targets, interventions (list, assign, update), student requests (list, decide), class structure, assessments, curriculum tree, sections, settings targets, the people list, and recompute (a teacher may recompute only named students of theirs; the whole school is for admins).
- **Privacy bug fixed:** a parent with two or more children and no child selected received every student request in the school. Parents now get only their own children's requests.
- **Other school's student:** a teacher asking for one now gets 404 (not 403), so nothing hints that the student exists.
- **Web:** the teacher home now lists the teacher's assigned classes (with what they teach and which sections) and the students of each.
- **Seed:** the demo teacher is assigned to both classes. On an existing database a teacher with no assignments sees nothing until an admin assigns them on the Teachers page (or re-run `make seed`).
- Three older tests were updated on purpose: unassigned teachers can no longer open class data.

### Fix found by running the real app: write requests took 5 seconds
- With a file-based SQLite database, the audit middleware's write waited for the request's own commit, which could only happen after the middleware returned. Every write request stalled until SQLite's 5 s lock timeout and lost its audit row. The audit row is now written as a background task after the response is sent (6 ms per write). `tests/test_audit_file_db.py` reproduces it on a file database; the other tests write the row inline (`audit_middleware.INLINE`) because their in-memory database is a single shared connection.

### M2 step 1: create a school
- **API:** `GET /api/v1/platform/boards`, `GET /api/v1/platform/schools` (search + paging), `POST /api/v1/platform/schools`. Platform owner only (`platform_only` in `deps.py`); a school admin gets 403.
- **Create school** is one transaction: school row, a copy of every grade in the board template, default assessment types, config v1, an audit row and an invitation email to the first school admin. A bad board, bad email or duplicate name leaves nothing behind.
- **Web:** `/platform` has a create-school form and a searchable, paged school list.
- **Seed:** `owner@demo.platform` is the demo platform owner.

### M2 step 2: academic years, classes, sections
- **Schema:** new tables `academic_year` (one current per school) and `section` (Alembic `0003`, which also fills them in for existing schools from their classes and enrolments).
- **API** (`/api/v1/academics`, staff read, school admin write): years (add, rename while unused, make current, delete), classes (add empty or copied from the board template, search, filter by year, paging, delete) and sections (add, delete).
- **Rules:** one current year at all times; a year with classes cannot be deleted or renamed; a class with students or assessments cannot be deleted; a section with students cannot be deleted; duplicates are refused; all data is scoped to the caller's school.
- **Web:** `/admin/academics`, linked from the admin home.
- Classes created from a board template now register their academic year automatically.
- Not yet: the enrolment `section` is still free text. M3 will link students to a section record.

### M2 step 3: subjects, domains, topics and exam weights
- **Schema:** `topic.is_active` (Alembic `0004`). An archived topic keeps its marks and history but leaves the weights total and future mark entry.
- **API** (`/api/v1/curriculum`, staff read, school admin write): a class tree with a per-subject status (`weight_total`, `weights_ok`, `problem`); add, rename, delete subjects; rename domains and topics; archive and restore topics; save all weights of a subject at once. Adding and deleting domains and topics reuses the existing `/domains` and `/topics` endpoints.
- **Rules:** saving a subject's weights is refused unless every active topic is named and the total is exactly 100% (0.05 point tolerance). Single edits (adding a topic) may leave a subject incomplete; it is flagged until rebalanced. A topic with marks cannot be deleted, only archived. A subject with assessments or marks cannot be deleted. Names are unique within their class or subject. Weight changes and archiving save a new settings version naming who and what; every board template is tested to total 100%.
- **Web:** `/admin/curriculum`: class picker, a card per subject with editable percentages, a live total, Save enabled only at 100%, archive/restore, and "show archived".
- Not yet: nothing blocks mark entry for a subject whose weights are not 100% (M4 should). The v1 prototype's structure view still lists archived topics.

### M2 step 4: rules and settings
- **API** (`/api/v1/settings`, staff read, school admin write): `GET/PUT thresholds`, `GET history`, `GET targets` (by class, with search and paging). Assessment types, recommendation rules and per-student targets reuse the existing endpoints.
- **Versioning:** every change is a new settings version. The note now lists each old -> new value (for example "Weak below: 40 -> 45"), and the history is rebuilt by comparing each version with the one before, so nothing extra is stored. Saving identical values creates no version. Rule additions, edits and deletions and student targets appear in the same history.
- **Validation:** percentages 0 to 100; Strong > Average > Needs improvement; Low risk above Medium risk; 1 to 20 topics at a time; cycles of 1 to 90 days. The old `PUT /config` now uses the same checks, note and no-change rule.
- **Web:** `/admin/settings` with tabs: Thresholds, Assessment types, Recommendation rules, Student targets, History.
- **Tests:** recompute jobs now run inline in every test (an autouse fixture), because a background job sharing the in-memory test database could crash the interpreter intermittently.
- M2 is now complete in code. Still to do: the "new school set up in under 10 minutes" check in a real browser, and the known gaps above.

### Known gaps carried forward
- **Row-level security (task 1.9)** is not done. It needs a running PostgreSQL instance. Tenant isolation currently relies on `school_id` filters and tests.
- **Docker Compose stack** (postgres, redis, mailpit, api, web) is written but has never been run, because Docker Desktop is not installed on this Mac.
- **Not yet built:** super-admin "choose a school" (M2), TOTP for admins (later), IP rate limiting (M10), Playwright e2e tests (M6), the RQ worker service (M5).

---

## 2026-10-31 — Browser tests (Playwright), and a bug they found

- **`make e2e`** (`scripts/e2e.sh`, `apps/web/e2e/`): Playwright with the Chrome already installed, against a throwaway stack (own SQLite database seeded with the demo school, API on :8788, web on :3188). 46 tests: login, wrong password, sign-out and route guards; all 35 main screens of the four roles open with no browser errors and no failed requests; Student A's report shows the PRD's 67–78% / Medium risk / Electricity, Probability, Circles; the assessment sources open; a teacher opens a student from the risk queue and downloads a CSV; a parent's request is approved by a teacher and the parent sees the answer; and the PRD loop: a teacher creates a test, fills the marks grid, publishes, and the student's report names the new test within seconds.
- **Bug found and fixed:** after a teacher created a draft assessment it did not appear in the list. The list sorts by date, newest first, so a new draft usually landed on a later page and the teacher could not see what they had just made. The list now switches to Drafts after creating. Unit test added.
- **Two UI problems spotted in the screenshots, now fixed:**
  - The teacher dashboard opened on Class 9 (the API lists classes lowest grade first and the first was used). With no remembered choice it now starts on the highest grade the teacher teaches, the class nearest its final exam; a remembered choice still wins. 3 unit tests.
  - Long chart labels wrapped and their second line fell out of the bottom of the progress chart ("Maths Pre-board" showed as "Maths Pre-"). Labels are now shortened ("Maths CT 1", "Maths PB") and the first and last are anchored inside the chart. Unit test for the shortening, and a browser test that measures every axis label against the chart's visible area.
  - Lesson from the browser test: its first version matched no labels at all (this chart library names its classes differently) and passed on the old code. It now requires at least two labels, and was checked to fail on the original code, naming the clipped labels, and pass on the fix.
- Not wired into CI yet.

---

## 2026-10-31 — PostgreSQL, row-level security, Redis jobs, performance (PLAN 1.9, 5.2, 5.4, 5.5)

Installed PostgreSQL 16 and Redis with Homebrew (running as login services). Docker is not installed; see the next entries.

- **Tests on PostgreSQL (5.4):** `make test-pg` runs the whole API suite on PostgreSQL, each test in its own schema (`tests/conftest.py`, `TEST_DB_URL`). All 10 migrations apply cleanly. After two test-only fixes the suite passes on both databases.
- **Row-level security (1.9):** migration `0011`, `app/rls.py`. Eight student-data tables only show a request or job its own school; an unbound connection sees nothing. 8 tests (PostgreSQL only) that fail with the policy switched off.
- **Jobs on Redis + RQ (5.2):** `RqJobRunner` (chosen by `REDIS_URL`), `python -m app.worker`, `python -m app.scheduler` (nightly), retry on a 10 s / 60 s / 5 min back-off, failed list and `POST /jobs/{id}/retry`, `/health` job counts. Jobs are now importable functions (`recompute_job`, `sync_job`, `nightly_job`) instead of closures. 9 tests on a real Redis; verified live with separate API and worker processes. Compose gains `worker` and `scheduler`.
- **Docker Compose, run for the first time (0.3, 11.1):** installed Colima + the Docker CLI (no Docker Desktop). The first real start found two problems that SQLite and the Mac's own Python had hidden: `requirements.txt` lacked `PyJWT`, `argon2-cffi` and `email-validator` (the API container crashed on import), and the Postgres image's user is a superuser, which would have silently switched row-level security off. Fixed: requirements; a split between the owner role (migrations, `MIGRATE_DB_URL`) and `academic_app` (everything at runtime) plus `academic_backup`, created by `infra/postgres/init-roles.sh`; one shared API image for api/worker/scheduler; configurable ports. Verified end to end in containers (see RUNBOOKS, *Docker Compose*).
- **Production overlay (11.1):** `infra/docker-compose.prod.yml` and `infra/nginx/` (TLS, HTTP→HTTPS, HSTS, hardening headers, nothing else published, secure cookies, no Mailpit). Verified with a self-signed certificate; a real Let's Encrypt certificate and real SMTP are not verified.
- **Acceptance (11.2, 11.3):** `tests/test_acceptance.py` follows a blank school from the platform owner to a teacher reading a student's prediction, through the HTTP API with real sign-ins, and checks the PRD sentence (range, risk, top priority topics, the assessments behind each number, within 5 minutes of publishing). 3 tests, on SQLite and on PostgreSQL with RLS. It surfaced one onboarding rule worth knowing: students can only be added to a section that already exists.
- **First platform owner:** `python -m scripts.create_owner --email ... --name ...` (asks for the password; re-running resets it). Needed because a fresh production database has no owner and the demo one must not be used. 3 tests.
- **Backups (10.2):** `infra/backup/backup.sh` and `restore.sh`, rehearsed end to end. Found along the way: with row-level security a backup taken as the app role fails, so a dedicated `BYPASSRLS` read-only backup role is required (documented). S3 upload and a nightly timer are written but not exercised.
- **Performance (5.5):** 1,000 students × 5 subjects recomputes in 139.6 s (target 300 s). No index added: EXPLAIN shows the existing ones already serve every hot query. `scripts/load_test.py`.

---

## 2026-10-31 — 10.4 accessibility finished, 5.1 and 5.3 closed

### Accessibility (PLAN 10.4)
- **Measured with Lighthouse** (Chrome headless, a production build, real logins for each role): 27 pages across admin, teacher, student and parent. First pass: 24 at 100, three at 96, plus an unlabelled-header audit failing on three pages. After the fixes below, all audited pages score **100**.
- **Contrast:** `text-neutral-400` (2.5:1, used 43 times) replaced with neutral-500; neutral-500 itself darkened to `#6b6b6b` in `globals.css` (it was 4.46:1 on the page background, just under AA 4.5:1); amber-600/green-600 text darkened to 700; sidebar hints and heatmap empty cells use neutral-600; the notification count badge is red-600 (white on red-500 was 3.8:1).
- **Tables:** empty action-column headers now carry a screen-reader label ("Actions").
- `next.config.ts` accepts `NEXT_DIST_DIR` so an audit build can sit beside a running dev server (`.next-audit/` is gitignored).

### Analytics on the new platform (PLAN 5.1, 5.3)
- Both score loaders (`evidence.py`, `performance.py`) now count only **published** assessments, making "drafts never count" explicit.
- New read-only `GET /api/v1/students/{id}/replay?as_of=YYYY-MM-DD&config_version=N`: what the official prediction would have been with the evidence up to a date and a given settings version. Stores nothing.
- 6 new API tests (`tests/test_replay.py`): replay matches stored, earlier dates use fewer assessments, old settings versions, a draft zero changes nothing until published, recompute only appends, access control. Full API suite passed (364 before these fixes; new file 6/6 after).
- API reference regenerated (129 endpoints).

---

## 2026-10-31 — i18n scaffold

- New `apps/web/src/lib/i18n` (`t(key)`, `setLocale`, English catalogue in `en.ts`, fallback to English). The teacher, student and parent sidebar labels and hints now come from it. Other strings are still inline; PLAN 10.4 stays open for those and for a contrast check.
- 200 web tests pass; typecheck and lint clean.

---

## 2026-10-31 — Student request page, lint clean

- **New:** students can now ask for help at `/student/request` (sidebar: Ask for help). The form is shared with the parent page (`components/RequestForm.tsx`).
- **Fixed:** the 2 lint errors in `StudentReport.tsx` and the lint warning in `NotificationBell.test.tsx`; `npm run lint` is clean. 197 web tests pass.
- Guides updated; no known request gaps remain.

---

## 2026-10-31 — Student requests inbox

- **New:** staff can approve or decline student/parent requests. Teachers use `/teacher/requests` (new sidebar item); admins use `/admin/requests` (linked from the admin home). Approving assigns practice through the normal loop; declining needs a reason the family sees.
- **Fixed:** the parent "Send a request" form could never succeed. It sent kinds the API rejects (`extra_practice` etc.) and allowed no topic, while the API requires a topic and one of "Help with this topic" / "A short topic test". The form now sends valid values and requires a topic.
- Tests: 5 new web tests (inbox approve/decline/error, parent payload); 196 web tests pass. Also verified against a real API on a scratch database: parent request, teacher approve, repeat approve refused.
- Guides updated; the "no screen to decide requests" gap is closed. Still open: students cannot send requests.

---

## 2026-10-31 — Documentation (PLAN 11.4)

- Added [ADMIN-GUIDE](./ADMIN-GUIDE.md), [TEACHER-GUIDE](./TEACHER-GUIDE.md), [STUDENT-PARENT-GUIDE](./STUDENT-PARENT-GUIDE.md), [RUNBOOKS](./RUNBOOKS.md) and [UPGRADE-NOTES](./UPGRADE-NOTES.md).
- Added [API-REFERENCE](./API-REFERENCE.md) (128 endpoints) and `docs/api/openapi.json`, generated by the new `make docs-api` (`apps/api/scripts/export_openapi.py`).
- Gaps the guides record honestly: no screen yet for staff to decide student requests (closed above); student accounts cannot send requests; backup/restore and the Docker stack are untested; JWT_SECRET falls back to an insecure dev value if unset.

---

## 2026-10-29 — Accessibility pass, test sync, manual-testing help

### Accessibility (`347f1c7`)
- **RoleShell:** skip-to-content link, `id="main-content"` on `<main>`, labels on header and logo, decorative spinner hidden from screen readers.
- **NotificationBell:** `aria-expanded` and `aria-haspopup` on the trigger, Escape closes the panel, notifications are real buttons (keyboard focusable), panel is a modal dialog.
- **StudentReport:** loading state has `role="status"`, decorative risk dots hidden, range badge label includes the risk level, subject tabs and tab panel are linked with `aria-controls` / `aria-labelledby`, priority progress bar has `role="img"`.
- **TeacherDashboard:** loading states have `role="status"`, class trend chart has a text label.

### Tests synced to the rewritten UI (`3ad13f6`)
- Updated StudentReport, parent pages, TeacherWorkspace, what-if and admin-m8 tests to match current labels, button names and mock fields.
- StudentReport: added a "reassessment" badge to prediction history, "not assessed yet" for unassessed topics and "after reassessment" on the reassessment score diff.

### Manual testing: login returned "Request failed (500)"
- **Cause:** the web app (port 3000) was running but the API (port 8000) was not, so the `/api/*` proxy had nothing to reach. No code fault.
- **Check:** against a throwaway API on a spare port with a scratch database, `admin@demo.school` / `Demo-Password-2026` returned 200 with session cookies.
- **Fix:** start the API with `make api` (run `make seed` first if `analytics.db` has no demo users; it wipes and recreates demo data).
- No code changes were needed for this.

---

## 2026-10-13 — M1: Identity, sessions, tenancy (`4c2ee59`)

Real accounts replace the `X-Role` header stub. 129 API tests, 14 web tests.

### API
- **Schema:** new tables `user`, `membership`, `guardian`, `refresh_token`, `invitation`, `password_reset`, `audit_log` (Alembic migration `0002`).
- **Passwords:** argon2id, 10-character minimum, lockout after 5 failures for 15 minutes. Unknown email and wrong password return the same error.
- **Sessions:** 15-minute access JWT plus a 14-day rotating refresh token, both in httpOnly cookies. Reusing an already-rotated refresh token revokes the whole session family. Logout and logout-everywhere are supported.
- **CSRF:** cookie-authenticated writes require a CSRF header.
- **Invitations:** an admin invites by email, the invitee follows a single-use link (valid 7 days) and sets a password. An existing account just gains the new school.
- **Password reset:** by email, valid 1 hour, single use, signs out every device. Change-password endpoint added.
- **Authorization:** `get_ctx` reads the token and re-checks the membership on every request, so removing someone takes effect immediately. Roles are admin, teacher, student and parent. A parent sees linked children only.
- **School switcher:** `POST /auth/switch-school`.
- **Audit log:** every state-changing request (who, what, status) and every sign-in event is recorded. Request bodies are never stored.
- **Email:** new mailer service. Invitation and reset emails are logged unless SMTP is configured.
- **Seed data:** `make seed` creates demo logins for every role (password `Demo-Password-2026`, override with `DEMO_PASSWORD`). Not created when `APP_ENV=production`.
- **Header stub:** the old `X-Role` login now works only with `AUTH_ALLOW_HEADER_STUB=1` (set by `make api` for the legacy v1 UI). Never enable it in a deployed environment.

### Web (Next.js)
- Pages: `/login`, `/forgot-password`, `/reset-password/[token]`, `/invite/[token]`.
- Role home pages (`/admin`, `/teacher`, `/student`, `/parent`, `/platform`) with route guards and cookie middleware.
- API client does silent token refresh with a retry.
- Admin "Invite someone" form; shared `AuthCard` and `RoleShell` components; light theme.

### Verified
All four demo roles sign in through the Next.js proxy. A teacher gets 403 on admin routes. Students and parents are limited to their own records. Signed-out visitors are redirected to `/login`.

---

## 2026-10-13 — M0: Monorepo and tooling (`c6ef24d`)

Restructured into a monorepo with no change to analytics behaviour. 105 API tests.

- **Layout:** `app/`, `scripts/`, `tests/` moved to `apps/api/`. The v1 prototype UI moved to `apps/api/legacy_web`.
- **Web app:** new `apps/web` with Next.js 15, TypeScript, Tailwind, TanStack Query, Recharts, ESLint, Prettier and Vitest. `/api/*` is proxied to FastAPI so cookies stay same-origin.
- **API versioning:** the API is also served under `/api/v1`.
- **Migrations:** Alembic set up with initial migration `0001`. A test fails if the models and migrations drift apart.
- **Infra:** `infra/docker-compose.yml` (postgres, redis, mailpit, api, web), Dockerfiles for api and web, and `infra/.env.example`. Not yet run.
- **CI:** GitHub Actions workflow runs pytest on Python 3.12 and lint, typecheck, vitest and build for the web app, on `main`, `dev`, `uat` and pull requests.
- **Makefile:** `setup`, `seed`, `test`, `api`, `web`, `web-test`, `lint`, `up`, `down`, `migrate`, `revision`.

---

## 2026-10-13 — Product plan v2 (`2d0fa56`)

Added [PLAN.md](../PLAN.md): the move from prototype to a real product (Next.js, Python, PostgreSQL, real authentication, multi-school tenancy). The earlier plan is archived as [PLAN-v1-prototype.md](./PLAN-v1-prototype.md).

---

## Prototype (v1), 2026-10-12 to 2026-10-13

### Class dropdown and second class (`4d81f94`) — 102 tests
- Teacher/admin side gains a class selector; each class loads its own bundle (students, structure, assessments, interventions).
- Demo data seeds Class 9 and Class 10 through the same ERP sync.
- School Analytics shows real numbers for every class instead of sample rows.

### Docs (`308aa23`)
- README notes that the UI is served by the API on the same port.

### Web UI served by FastAPI (`9c69b3d`)
- `web/index.html`, `engine.js` (API data layer) and `app.js` (screens), built from the artifact design.
- Teacher/Admin and Student/Parent sides: dashboard, risk queue, heatmap, student report with source modals, interventions and the reassessment loop, what-if, reports, setup pages, student requests and a command palette.
- Bundle endpoints are 2.5x faster.

### Setup, student-request and bundle APIs (`60c7cf1`) — 98 tests
- English and Social Science added to the CBSE template and demo data, so Student A matches the PRD table (overall 67-78%).
- New endpoints: class and student bundles, structure, assessment types, scheduled assessments, recommendation rules, student targets and student requests.
- Config versions now record who changed what.

### Analytics service (`1082fd0`) — 89 tests
- Data layer with 17 tables scoped by `school_id`, versioned configuration and board templates, ERP sync.
- Engines: performance, trend, priority, prediction, risk, recommendation and reassessment.
- Event-driven pipeline, job runner and FastAPI endpoints.

### Initial commits (`0498ea0`, `f937f34`)
- Repository created on GitHub and merged.
