# Web application

The Next.js App Router frontend for Academic Analyzer. The current app includes login, invitation acceptance, password reset, role-based route guards and landing pages, and an admin invitation form. Broader admin, teacher, student, and parent workflows are tracked in the repository's [product plan](../../PLAN.md).

## Development

From the repository root:

```bash
make web-install
make web
```

Or run the app directly from this directory:

```bash
npm install
npm run dev
```

The development server runs on [http://localhost:3000](http://localhost:3000). Start the FastAPI service on port `8000` as well; the Next.js rewrite forwards `/api/*` requests to the API's `/api/v1/*` routes. Set `API_URL` if the API is hosted at a different address.

## Authentication and API requests

The browser sends requests to the same-origin `/api/*` path. Next.js forwards them to FastAPI, so authentication cookies remain first-party. Authentication pages are `/login`, `/forgot-password`, `/reset-password/[token]`, and `/invite/[token]`. After login, users are directed to the landing page for their active role.

## Checks

From the repository root:

```bash
make web-test
make lint
```

Or, from this directory:

```bash
npm test
npm run lint
npm run typecheck
npm run build
```
