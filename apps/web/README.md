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

## Translating the interface

All on-screen text is moving into one English catalogue, `src/lib/i18n/en.ts`, and screens read it with `t('some.key')`.

- **Moving a screen over:** add its strings to `en.ts` (`'area.thing': 'Text'`, with `{name}` placeholders for values), replace the text with `t(...)`, and keep anything the server stores or compares (such as request kinds) as a value, translating only the label. Then add the screen to `src/lib/i18n/pseudo.test.tsx`.
- **Proving a screen is finished:** `setLocale('pseudo')` wraps every catalogue string in ⟦ ⟧, and `pseudo.test.tsx` fails if a screen still shows any text, label or placeholder without the brackets.
- **Progress:** `npm run i18n:audit` counts the strings still written directly in the screens (`-- --list` prints them).
- **Adding a language:** add a file next to `en.ts` that translates some or all keys (anything missing falls back to English) and list it in `src/lib/i18n/index.ts`.
- **Not translated yet:** messages that come from the API (errors and validation) are still English, and there is no screen for choosing a language.
