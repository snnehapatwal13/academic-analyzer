# Upgrade Notes

How to move an existing installation to a newer version, and what changed that needs action. Newest first. Full history: [CHANGELOG.md](./CHANGELOG.md).

## Every upgrade

1. Back up the database ([Runbooks](./RUNBOOKS.md#backups-and-restore)).
2. Pull the new code.
3. Update dependencies: `make setup` (API) and `make web-install` (web).
4. Apply migrations: `make migrate`.
5. Restart the API and web app.
6. Check `GET /api/v1/health`, then sign in and open one student report.

Migrations only move forward; there are no down-migrations. To roll back, restore the backup and the previous code.

## Migration history

| Migration | Adds |
|---|---|
| 0001 | Initial schema (PRD tables) |
| 0002 | Users, memberships, guardians, refresh tokens, invitations, password resets, audit log |
| 0003 | Academic years and sections |
| 0004 | `is_active` on topics |
| 0005 | Teacher assignments |
| 0006 | Invitation relationship |
| 0007 | Assessment status and sections |
| 0008 | Mark drafts |
| 0009 | Reassessment sheets are per student |
| 0010 | Notifications |
| 0011 | Row-level security on the student-data tables (PostgreSQL only; does nothing on SQLite) |

## From the v1 prototype to the product

The prototype used an `X-Role` header instead of logins. Real accounts now exist, so:
- Each school needs its users created or invited; the header login works only with `AUTH_ALLOW_HEADER_STUB=1` and must never be enabled in a deployed environment.
- The API moved to `apps/api`; the old prototype page is kept in `apps/api/legacy_web` and is served only while the stub is enabled.
- The API is available under `/api/v1`; legacy root paths remain for the prototype page.
- The database should move from SQLite to PostgreSQL for any real use.

## Behaviour to be aware of

- **Settings are versioned.** Saving settings creates a new version and recomputes; old results keep naming the version they used.
- **Publishing marks locks the sheet.**
- **Sessions:** changing a password or "logout everywhere" ends every session.
- **`JWT_SECRET`:** if unset, the API falls back to a built-in development secret and logs a warning. Set it on every real installation; changing it signs everyone out.
