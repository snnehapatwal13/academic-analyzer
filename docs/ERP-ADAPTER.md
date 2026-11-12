# Connecting a school's ERP

Academic Analyzer can pull students, class enrolments, exams and marks from the school's existing ERP. This page describes what the ERP must provide, how to connect it, and what the sync does and does not do.

**The sync is read-only.** It only ever reads from the ERP. Nothing is written back.

## 1. The contract: four tables

The ERP, however it stores things, must be able to present four tables. Column names must match exactly. Columns marked *optional* may be left out.

### `students`
| column | required | meaning |
|---|---|---|
| `erp_student_ref` | yes | The ERP's own stable id for the student. Never reused. |
| `name` | yes | Full name. |
| `admission_no` | optional | The school's admission number. Strongly recommended (see §4). |

### `enrolments`
| column | required | meaning |
|---|---|---|
| `erp_student_ref` | yes | Matches `students`. |
| `grade` | yes | Class number, 1 to 12. |
| `academic_year` | yes | Written like `2026-27`. Must match a year and class that already exist in the app. |
| `section` | optional | For example `A`. Created in the app if it does not exist yet. |
| `status` | optional | `active` (default) or `withdrawn`. |

### `exams`
| column | required | meaning |
|---|---|---|
| `erp_exam_ref` | yes | The ERP's id for the exam. Stable. |
| `grade`, `academic_year` | yes | The class the exam belongs to. |
| `subject` | yes | Must equal the name of a subject in that class in the app. |
| `type` | yes | Must equal the name of an assessment type in the app (for example `Unit test`, `Half Yearly`). |
| `title` | yes | Shown to teachers. |
| `date` | yes | `YYYY-MM-DD`. |
| `max_marks` | yes | Total marks of the exam. |
| `published` | optional | `true` (default) or `false`. Unpublished exams are skipped. |

### `marks`
| column | required | meaning |
|---|---|---|
| `erp_exam_ref`, `erp_student_ref` | yes | Match `exams` and `students`. |
| `topic` | yes | Must equal the name of a topic of that exam's subject. **One row per student per topic.** |
| `marks_obtained` | yes | Marks the student got in that topic. |
| `max_marks` | yes | Marks available in that topic. |
| `absent` | optional | `true` if the student was absent (marks are then ignored). |

Marks are topic-level only. The app does not yet use question-level marks.

## 2. Choosing the source

The source is chosen with environment variables on the API server.

| `ERP_SOURCE` | what it does |
|---|---|
| `csv` (default) | Reads `students.csv`, `enrolments.csv`, `exams.csv`, `marks.csv` from the folder `ERP_DIR` (default `data/erp`). Header row = the column names above. |
| `mysql` | Reads from a MySQL database using one SQL file per table (§3). |
| `none` | No ERP. The Sync button answers that none is connected. |

An admin can check the configuration at any time: `GET /api/v1/erp/status` returns `{"kind": "...", "ready": true|false, "detail": "..."}`. It reads no data.

## 3. Connecting a MySQL database

1. Install the driver on the API server: `pip install pymysql`.
2. Create a **read-only** MySQL user for the sync. Grant it `SELECT` only, on only the tables the queries need.
3. Write four files, `students.sql`, `enrolments.sql`, `exams.sql`, `marks.sql`, in one folder. Each is a single `SELECT` whose **column aliases are exactly the contract's names**. The app refuses anything that does not start with `SELECT` or `WITH`.
4. Set the environment variables:

```
ERP_SOURCE=mysql
MYSQL_HOST=erp.school.example
MYSQL_PORT=3306            # optional, default 3306
MYSQL_USER=analyzer_ro
MYSQL_PASSWORD=...
MYSQL_DATABASE=erp
ERP_SQL_DIR=/etc/academic-analyzer/erp-sql
```

An **example** `students.sql` (the table and column names on the right of `AS` are the school's own and will differ; only the aliases on the left matter):

```sql
SELECT s.id        AS erp_student_ref,
       s.full_name AS name,
       s.adm_no    AS admission_no
FROM   students s
WHERE  s.status = 'enrolled';
```

Dates and numbers may come back typed; the sync converts them to the text form it expects. Keep each query fast: the sync reads each table in full.

> **Status:** the database source is tested with SQLite standing in for MySQL. It has **not** been run against the real myMschool database, whose schema is not documented here. Expect to adjust the four SQL files the first time.

## 4. What the sync does

Run it from the admin screen, or `POST /api/v1/sync` (all exams) or with `{"exam_refs": ["E1", "E2"]}` (just those published exams). It runs in the background; poll `GET /api/v1/jobs/{job_id}`.

- **Idempotent.** Running it twice changes nothing the second time. Changed marks are updated; only the students whose marks changed are recomputed.
- **Students** are matched by `erp_student_ref`. If a student was added by hand or by CSV before the ERP was connected, and the ERP has the same **admission number**, the existing student is **linked** (given the ERP's reference) rather than duplicated. This is why `admission_no` is recommended.
- **Sections** found on enrolments are created in the app if missing.
- **Enrolments** are added when new. A student who moves section or class in the ERP is **not** moved by the sync today.
- **Exams and marks** are matched by `erp_exam_ref`. They arrive as **published** assessments and are read-only in the app.
- **A bad row never stops the sync.** A grade that is not a number, a date that is not `YYYY-MM-DD`, an unknown subject, an unknown topic, or a mark above the maximum is skipped and listed in the job result under `errors`. Every other row is still processed.
- **A broken source does stop it,** with a message that names the problem: a missing file, a missing column ("The ERP 'students' data is missing the column 'name'. It has: erp_student_ref, full_name."), or a database error.

## 5. Things to know

- **Exams entered in the app and also in the ERP.** The app does not try to recognise that an assessment created in the app is the same exam as one the ERP later sends. It would appear twice. Pick one place per exam: either teachers enter it in the app, or the ERP is the record and teachers do not create it here.
- **Subject and type names must match exactly** (not case-insensitively). Rename in the app, or alias in the SQL, to make them agree.
- **Topics** are matched by name within the subject. Archived topics still match, so historical marks can be re-synced.

## 6. Writing another adapter

Anything with these four methods, each returning a list of dicts with the columns of §1, is a valid source:

```python
class MySource:
    def students(self):   ...   # erp_student_ref, name, [admission_no]
    def enrolments(self): ...   # erp_student_ref, grade, academic_year, [section], [status]
    def exams(self):      ...   # erp_exam_ref, grade, academic_year, subject, type, title, date, max_marks, [published]
    def marks(self):      ...   # erp_exam_ref, erp_student_ref, topic, marks_obtained, max_marks, [absent]
```

Register it in `source_from_env()` in `apps/api/app/services/erp_sources.py`. The sync wraps every source in a checker, so a missing column or file is reported in plain words whatever the source is.

## 7. Troubleshooting

| message | meaning |
|---|---|
| `No ERP is connected to this installation` | `ERP_SOURCE=none`. |
| `ERP_SOURCE=csv, but the folder '...' does not exist` | Wrong `ERP_DIR`. |
| `ERP_SOURCE=mysql needs these environment variables: ...` | One of the `MYSQL_*` variables is missing. |
| `needs the 'pymysql' package` | Install `pymysql` on the API server. |
| `The ERP query for 'marks' must be a SELECT` | The SQL file must start with `SELECT` (or `WITH`). |
| `The ERP 'X' data was not found` | A CSV file is missing. |
| `The ERP 'X' data is missing the column 'Y'` | Alias the column in the SQL, or add it to the CSV. |
| `exam ... skipped: unknown subject/type` (in `errors`) | The exam's `subject` or `type` does not exist in the app with that exact name. |
| `enrolment skipped` (in `errors`) | The class (grade + academic year) or the student does not exist. Create the class first. |
