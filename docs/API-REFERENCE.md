# API Reference

Generated from the running app's OpenAPI schema by `make docs-api`; do not edit by hand. The full machine-readable contract is [api/openapi.json](./api/openapi.json); a live, interactive version is at `/docs` on the API (port 8000 locally).

## Conventions

- **Base path:** `/api/v1`. The web app proxies `/api/*` to it, so browsers use `/api/...` on the web origin.
- **Auth:** `POST /auth/login` sets httpOnly `access_token` (15 min) and `refresh_token` (14 days) cookies. Writes made with cookies must send the CSRF header the web client sends. `POST /auth/refresh` rotates the refresh token; reusing an old one revokes the whole session.
- **Roles:** school_admin, teacher, student, parent, and the platform owner (super admin). Membership is re-checked on every request. Teachers see assigned classes only; parents see linked children only.
- **Errors:** JSON `{"detail": ...}` with 400/401/403/404/422 as appropriate. Login and forgot-password are rate limited (429 with `Retry-After`).
- **Request ID:** every response carries `X-Request-ID`; quote it when reporting a problem.
- **Computed numbers** name the `as_of` time and `config_version` they were computed with.

## academics

| Method | Path | What it does |
|---|---|---|
| GET | `/academics/classes` | Classes |
| POST | `/academics/classes` | Add Class |
| DELETE | `/academics/classes/{class_id}` | Remove Class |
| GET | `/academics/classes/{class_id}/sections` | Sections |
| POST | `/academics/classes/{class_id}/sections` | Add Section |
| DELETE | `/academics/sections/{section_id}` | Remove Section |
| GET | `/academics/years` | Years |
| POST | `/academics/years` | Add Year |
| PATCH | `/academics/years/{year_id}` | Edit Year |
| DELETE | `/academics/years/{year_id}` | Remove Year |

## assessment-types

| Method | Path | What it does |
|---|---|---|
| GET | `/assessment-types` | Types |
| POST | `/assessment-types` | Add Type |
| PUT | `/assessment-types/{type_id}` | Update Type |
| DELETE | `/assessment-types/{type_id}` | Delete Type |

## assessments

| Method | Path | What it does |
|---|---|---|
| GET | `/assessments` | Assessments |
| POST | `/assessments` | Create Assessment — Schedule an assessment. It counts toward coverage once its marks arrive from the ERP. |
| PUT | `/assessments/{assessment_id}` | Update Assessment |
| DELETE | `/assessments/{assessment_id}` | Delete Assessment |

## audit-log

| Method | Path | What it does |
|---|---|---|
| GET | `/audit-log` | Audit Log |

## auth

| Method | Path | What it does |
|---|---|---|
| POST | `/auth/accept-invitation` | Accept Invitation |
| POST | `/auth/change-password` | Change Password |
| POST | `/auth/forgot-password` | Forgot Password |
| GET | `/auth/invitation/{token}` | Invitation |
| POST | `/auth/invite` | Invite — A school admin invites a teacher, student or parent by email; the link lets them set a password. |
| POST | `/auth/login` | Login |
| POST | `/auth/logout` | Logout |
| POST | `/auth/logout-all` | Logout All |
| GET | `/auth/me` | Me |
| POST | `/auth/refresh` | Refresh |
| POST | `/auth/reset-password` | Reset Password |
| POST | `/auth/switch-school` | Switch School |

## classes

| Method | Path | What it does |
|---|---|---|
| GET | `/classes` | List Classes |
| GET | `/classes/{class_id}/bundle` | Class Bundle — Everything the teacher/admin screens need in one call: config, structure, assessments, every student's report, interventions, requests. |
| GET | `/classes/{class_id}/risk-queue` | Risk Queue — Students sorted High risk first, then by the gap between their predicted score and the target. |
| GET | `/classes/{class_id}/students` | Students |
| GET | `/classes/{class_id}/summary` | Summary |
| GET | `/classes/{class_id}/topic-heatmap` | Topic Heatmap |

## config

| Method | Path | What it does |
|---|---|---|
| GET | `/config` | Get Config |
| PUT | `/config` | Put Config — Saves a NEW version (old versions are never edited) and recomputes, so every result names the rules that made it. The version note lists each old -> new value; nothing is saved when nothing changed. |

## curriculum

| Method | Path | What it does |
|---|---|---|
| GET | `/curriculum/classes/{class_id}` | Class Tree — Every subject of the class with its domains, topics and a weights status (weights_ok / problem). |
| POST | `/curriculum/classes/{class_id}/subjects` | Add Subject |
| PATCH | `/curriculum/domains/{domain_id}` | Rename Domain |
| PATCH | `/curriculum/subjects/{subject_id}` | Edit Subject |
| DELETE | `/curriculum/subjects/{subject_id}` | Remove Subject |
| PUT | `/curriculum/subjects/{subject_id}/weights` | Save Weights — Saves all topic weights of a subject together. Refused unless they total exactly 100%. |
| PATCH | `/curriculum/topics/{topic_id}` | Edit Topic |

## domains

| Method | Path | What it does |
|---|---|---|
| POST | `/domains` | Add Domain |
| DELETE | `/domains/{domain_id}` | Delete Domain |

## erp

| Method | Path | What it does |
|---|---|---|
| GET | `/erp/status` | Erp Status — Which ERP source is configured (csv, mysql or none) and whether it looks usable. Reads no data. |

## health

| Method | Path | What it does |
|---|---|---|
| GET | `/health` | Health V1 |

## interventions

| Method | Path | What it does |
|---|---|---|
| GET | `/interventions` | List Interventions |
| POST | `/interventions` | Assign — Assign the practice a recommendation proposes. Refused when the student already has the maximum active topics. |
| PATCH | `/interventions/{intervention_id}` | Patch — start -> complete (creates the reassessment) -> result (enters its marks and recomputes the prediction). |

## jobs

| Method | Path | What it does |
|---|---|---|
| GET | `/jobs` | Jobs |
| GET | `/jobs/{job_id}` | Job |

## marks

| Method | Path | What it does |
|---|---|---|
| GET | `/marks/assessments` | Assessments |
| POST | `/marks/assessments` | Create — Creates a DRAFT assessment and tags its topics with marks. Nothing counts until it is published. |
| GET | `/marks/assessments/{assessment_id}` | Assessment |
| PATCH | `/marks/assessments/{assessment_id}` | Update |
| DELETE | `/marks/assessments/{assessment_id}` | Delete |
| POST | `/marks/assessments/{assessment_id}/import/commit` | Import Commit — Saves every valid row as draft marks; invalid rows are skipped and reported. Nothing is published. |
| POST | `/marks/assessments/{assessment_id}/import/preview` | Import Preview — Checks every row and saves nothing. |
| GET | `/marks/assessments/{assessment_id}/import/template` | Import Template — Your students and the topic columns, with the marks entered so far: edit it and import it back. |
| POST | `/marks/assessments/{assessment_id}/publish` | Publish — Locks the sheet, writes the marks as scores and queues a recompute for the students on it. Poll /jobs/{job_id} to see the predictions update. A reassessment sheet also closes the improvement loop at once and returns `loop` (the topic and prediction before and after); `job_id` is then null. |
| GET | `/marks/assessments/{assessment_id}/sheet` | Get Sheet — The grid: the tagged topics, the students the caller may enter marks for, and the draft marks so far. |
| PUT | `/marks/assessments/{assessment_id}/sheet` | Save Sheet — Autosave. Send only what changed. All or nothing: one invalid mark saves nothing and says why. |

## notifications

| Method | Path | What it does |
|---|---|---|
| GET | `/notifications` | List Notifications |
| POST | `/notifications/read-all` | Mark All Read |
| PATCH | `/notifications/{notification_id}/read` | Mark Read |

## people

| Method | Path | What it does |
|---|---|---|
| GET | `/people/assignments` | Assignments |
| POST | `/people/assignments` | Add Assignment |
| DELETE | `/people/assignments/{assignment_id}` | Remove Assignment |
| PATCH | `/people/enrolments/{enrolment_id}` | Edit Enrolment |
| DELETE | `/people/guardians/{guardian_id}` | Remove Guardian |
| POST | `/people/invitations/import/preview` | Invitations Preview — Checks every row and sends nothing. |
| POST | `/people/invitations/import/send` | Invitations Send — Sends an invitation (or links an existing parent) for every valid row; invalid rows are skipped and reported. |
| GET | `/people/invitations/template` | Invitations Template |
| DELETE | `/people/invitations/{invitation_id}` | Cancel Invitation |
| GET | `/people/my-assignments` | My Assignments — The signed-in teacher's own classes, sections and subjects. |
| GET | `/people/students` | Students |
| POST | `/people/students` | Add Student |
| POST | `/people/students/import/commit` | Import Commit — Saves every valid row and skips the invalid ones; the report says which. |
| POST | `/people/students/import/preview` | Import Preview — Checks every row and saves nothing. |
| GET | `/people/students/import/template` | Template |
| PATCH | `/people/students/{student_id}` | Edit Student |
| DELETE | `/people/students/{student_id}` | Remove Student |
| GET | `/people/students/{student_id}/access` | Student Access — The student's login status, linked parents, and invitations still waiting. |
| GET | `/people/students/{student_id}/export` | Export Student — Export all data held for a student as JSON (admin only). |
| DELETE | `/people/students/{student_id}/gdpr-delete` | Gdpr Delete — Anonymise all PII for a student (name, admission number, linked login). Marks, scores and analytics records are kept for aggregate statistics but carry no identifiable information after this call. |
| POST | `/people/students/{student_id}/guardians` | Add Guardian — Links a parent to the student. Someone who is already a parent in this school is linked at once; anyone else is invited. |
| POST | `/people/students/{student_id}/login` | Invite Student |
| GET | `/people/teachers` | Teachers — Active teachers with how many assignments each has, plus teacher invitations still waiting to be accepted. |
| GET | `/people/users` | List Users — All members of this school with their status and last-login. |
| POST | `/people/users/{user_id}/activate` | Activate User |
| POST | `/people/users/{user_id}/deactivate` | Deactivate User |
| POST | `/people/users/{user_id}/force-reset` | Force Reset — Create a password-reset link for this user. The admin can share it directly if email is not configured. |
| POST | `/people/users/{user_id}/unlock` | Unlock User |

## platform

| Method | Path | What it does |
|---|---|---|
| GET | `/platform/boards` | Boards |
| GET | `/platform/schools` | Schools |
| POST | `/platform/schools` | Create School — Creates the school, copies the board's subject/topic template into it and emails the first admin an invitation. |

## recommendation-rules

| Method | Path | What it does |
|---|---|---|
| GET | `/recommendation-rules` | Rules |
| POST | `/recommendation-rules` | Add Rule — A custom rule is a note for teachers; the engine never applies it on its own. |
| PUT | `/recommendation-rules/{rule_id}` | Update Rule |
| DELETE | `/recommendation-rules/{rule_id}` | Delete Rule |

## recompute

| Method | Path | What it does |
|---|---|---|
| POST | `/recompute` | Recompute — Internal: the scheduler calls this when marks are published. Returns at once; poll /jobs/{id}. A teacher may only name students from their own classes; recomputing the whole school is for admins. |

## school-analytics

| Method | Path | What it does |
|---|---|---|
| GET | `/school-analytics` | School Analytics — Risk distribution by class (from latest overall PredictionRecord per student), weakest topics school-wide. |

## settings

| Method | Path | What it does |
|---|---|---|
| GET | `/settings/history` | History |
| GET | `/settings/targets` | Targets |
| GET | `/settings/thresholds` | Thresholds |
| PUT | `/settings/thresholds` | Save Thresholds — Change any of the thresholds. Saved as a new version listing each old -> new value; nothing is saved if nothing changed. |

## structure

| Method | Path | What it does |
|---|---|---|
| GET | `/structure` | Structure |

## student-requests

| Method | Path | What it does |
|---|---|---|
| POST | `/student-requests` | Create Request |
| GET | `/student-requests` | List Requests |
| PATCH | `/student-requests/{request_id}` | Decide Request |

## students

| Method | Path | What it does |
|---|---|---|
| GET | `/students/{student_id}/bundle` | Student Bundle |
| GET | `/students/{student_id}/performance` | Performance |
| GET | `/students/{student_id}/predictions` | Predictions |
| GET | `/students/{student_id}/replay` | Replay — What the official prediction would have been with the evidence up to `as_of` and a given settings version.  Read-only: nothing is stored, so it never changes the official history. Stored results are append-only, so the same question can also be answered from the saved rows (see /predictions). |
| GET | `/students/{student_id}/report` | Report — Everything the student report screen shows, with the assessments behind each number. |
| PUT | `/students/{student_id}/target` | Student Target — A school-set target replaces the pass-mark rule for that student. Saved as a new config version. |
| POST | `/students/{student_id}/what-if` | What If Estimate — Scenario estimate for a set of topic changes. Never stored as the official prediction. |

## sync

| Method | Path | What it does |
|---|---|---|
| POST | `/sync` | Sync — Read-only pull from the configured ERP, then recompute only the students whose marks changed. |

## topics

| Method | Path | What it does |
|---|---|---|
| POST | `/topics` | Add Topic |
| PUT | `/topics/{topic_id}` | Update Topic |
| DELETE | `/topics/{topic_id}` | Delete Topic |

## workspace

| Method | Path | What it does |
|---|---|---|
| GET | `/workspace/classes/{class_id}/dashboard` | Dashboard — Cards, risk by subject, who needs attention, the schedule, recent activity, the class trend and the weakest topics, for one class (or one section of it). |
| GET | `/workspace/classes/{class_id}/reports/{report_id}` | Report — One report as columns and rows, for the students this person may see in the class (or one section of it). |
| GET | `/workspace/classes/{class_id}/reports/{report_id}/csv` | Report Csv — The same report as a CSV file that opens correctly in Excel. |
| GET | `/workspace/reports` | Report Catalogue — The ten reports a teacher can open or download for a class. |
