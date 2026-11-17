# Pilot class (synthetic data)

Practice data for one class: CBSE Class 10-A, Mathematics and Science, 30 students (S01 to S30), five earlier assessments (A1 to A5) and a held-out final exam.
**It is made up. It shows that the data flow works, not that the predictions are accurate on real students.**

- `data/` holds the CSV files (setup, students, topic blueprint, maximum marks per topic, one marks sheet per assessment).
- `make pilot` loads it into its own database, `data/pilot.db`, never the demo database. Logins (password `Demo-Password-2026`): `admin@pilot.school`, `teacher@pilot.school`, and `student.sNN@pilot.school` / `parent.sNN@pilot.school` for S01, S10 and S19. To add the family logins to an already loaded pilot: `python -m scripts.load_pilot --logins-only` from `apps/api`.
- The loader publishes A1 to A5 through the same code the screens use, records the predictions, then loads the final the way the ERP sync delivers it and compares the two. The comparison is written to `results/prediction_vs_actual.csv`.
- To look at it in the app, start the API with `DB_URL=sqlite:///<repo>/data/pilot.db` on a spare port.

Blank cell with maximum marks 0 means the topic was not tested. Blank cell with `absent = YES` means the student was away. A 0 is a real zero only when the topic was tested and the student was present.
