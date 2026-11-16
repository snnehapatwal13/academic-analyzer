# School Admin Guide

For the person who sets up and runs Academic Analyzer for a school. Teachers, students and parents have their own guides: [Teacher guide](./TEACHER-GUIDE.md), [Student and parent guide](./STUDENT-PARENT-GUIDE.md).

## 1. Signing in

You receive an invitation email from the platform owner when your school is created. Open the link (valid 7 days), choose a password of at least 10 characters, and you land on `/admin`.

**Platform owners:** sign in at the same page and you land on `/platform`, the list of schools. Press **Open** on a school to work inside it as its admin (you can set it up, invite people and publish marks); press **Back to all schools** in the top bar to return. Opening a school is recorded in the audit log.

- Five wrong passwords lock the account for 15 minutes. An admin can unlock it earlier under **Users and access**.
- **Forgot password** on the login page emails a single-use link valid for 1 hour. Using it signs you out of every device.
- If you belong to several schools, a school switcher appears in the header.

## 2. First-time setup

The admin home lists five steps. Do them in order. Teachers cannot enter marks, and predictions cannot run, until they are done.

| Step | Page | What to do |
|---|---|---|
| 1 | `/admin/academics` | Create the current academic year, add classes (for example Class 10) and their sections (A, B, C). |
| 2 | `/admin/curriculum` | Add subjects, then domains inside each subject, then topics inside each domain. Give each topic an **exam weight**. |
| 3 | `/admin/students` | Add students one by one, or import a CSV. Each student is enrolled in a class and section. |
| 4 | `/admin/teachers` | Assign each teacher to classes, sections and subjects. A teacher only sees students they are assigned to. |
| 5 | `/admin/assessments` | Create assessments and tag topics with marks. |

### Topic weights must total 100%

For each subject, the topic weights must add up to exactly 100%. Saving is refused otherwise, and the curriculum page shows a "weights" status for each subject. The weights describe how much of the final paper each topic is expected to carry, so they drive every prediction.

### CSV import of students

On `/admin/students`, download the template, fill it in, and use **Preview** first. Preview checks every row and saves nothing. **Commit** saves valid rows and skips invalid ones, and the report lists which rows were skipped and why.

## 3. Inviting people

- **Teachers and administrators:** the "Invite a teacher or administrator" form on the admin home.
- **Students and parents, in bulk:** `/admin/invitations`. Upload a CSV, preview, then send. A parent who already exists in your school is linked to the new child without a second invitation.
- **One student:** open the student on `/admin/students` to invite them or link a parent.

Invitations are single-use and expire after 7 days. Pending ones can be cancelled. If email is not configured, the link is written to the API log; see the [runbooks](./RUNBOOKS.md).

## 4. Users and access (`/admin/users`)

Lists every member of the school with status and last login. For each user you can:
- **Deactivate / Activate:** takes effect on the person's next request.
- **Unlock:** clears a lockout after failed logins.
- **Force reset:** creates a password-reset link. You can share it directly if email is not working.

## 5. Prediction settings (`/admin/settings`)

Settings are saved as **versions**. Saving never edits the old version; it creates a new one and recomputes results, and every result names the version it used. The history tab shows who changed what, old value to new value.

| Group | Setting | Default | Meaning |
|---|---|---|---|
| Performance bands | strong / average / needs improvement | see the page | Percentage cut-offs for a topic or subject band. |
| Targets and risk | `risk.low_min` | 75 | Predicted score at or above this is Low risk. |
| | `risk.medium_min` | 55 | At or above this (and below low) is Medium risk; below is High. |
| | `risk.pass_mark` | 33 | Pass mark used in risk escalation. |
| | `priority.target` | see the page | Target percentage used to rank priority topics. |
| Recommendations | `recommendation.max_active_topics` | 3 | Most practice topics a student can have active at once. |
| | `recommendation.cycle_days` | 14 | Length of a practice cycle before reassessment. |
| | `recommendation.exit_pct` | 60 | A topic leaves the loop at this percentage on two assessments. |
| | `recommendation.coverage_trigger` | 70 | Coverage at which recommendations start. |

Also on this page: **assessment type weights** (for example class test, mid-term, final), **recommendation rules** (custom rules are notes for teachers; the engine never applies them on its own), and **per-student targets** (a school-set target replaces the pass-mark rule for that student).

## 6. Assessments and marks (`/admin/assessments`)

An assessment is created as a **draft** and counts for nothing until its marks are **published**. Publishing locks the sheet, writes the marks as scores and queues a recompute for the students on it. Marks can be typed into the grid (it autosaves) or imported from a CSV; as with students, preview first.

An admin can enter marks for any class. Teachers only see their own assignments.

## 7. Jobs, sync and audit (`/admin/jobs`)

- **Recent jobs:** recomputes started by publishing marks, imports or settings changes. A job shows queued, running, done or failed.
- **ERP sync:** a read-only pull from the school's ERP, then a recompute for only the students whose marks changed. Setup is described in [ERP-ADAPTER.md](./ERP-ADAPTER.md).
- **Audit log:** every state-changing request (who, what, status) and every sign-in event. Request bodies are never stored.

## 8. School analytics (`/admin/analytics`)

Risk distribution by class and the weakest topics across the school.

## 9. Student data: export and deletion

- **Export:** `GET /api/v1/people/students/{id}/export` returns a JSON dump of everything held for a student (admin only).
- **GDPR delete:** `DELETE /api/v1/people/students/{id}/gdpr-delete` anonymises the name, admission number and ERP reference in place, and disables the login if the person has no other school. Marks, scores and aggregate analytics are kept so class results stay consistent. This cannot be undone.

## 10. Notifications

The bell in the header shows in-app notifications: marks published, student requests, and a high-risk early warning when a student's official overall prediction becomes High.

## 11. Student requests (`/admin/requests`)

Students and parents ask for help with a topic or a short topic test. Admins see every request in the school; teachers see their own students'. **Approve** assigns the practice through the normal rules (at most three active topics per student); **Decline** needs a reason that the family can read.
