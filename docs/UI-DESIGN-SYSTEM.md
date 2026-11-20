# UI design system

The look follows the myMschool admin UI handover (Inter 14px, `#f8f8f9` page, white 8px boxes with a soft shadow, 33px-style grey fields, 60px header, 240px sidebar,
one theme colour). It is adapted to this stack (Next.js 15, Tailwind 4) instead of Bootstrap, and is not a copy of the original CSS.

| Piece | Where |
|---|---|
| Colour tokens, five themes, light/dark sidebar, base element styles, shell CSS | `apps/web/src/app/globals.css` |
| Theme choice (saved in the browser, set as `theme-<colour> theme-<mode>` on `<body>`) | `apps/web/src/lib/theme.ts`, `components/ThemePicker.tsx` |
| Header, sidebar frame, role menus | `components/RoleShell.tsx`, `components/AppFrame.tsx` |
| Sign-in two-panel card | `components/AuthCard.tsx` |

How it reaches every page without rewriting them: Tailwind's `neutral-900` (the existing primary-button colour) is mapped to the theme colour, greys and radii
(`rounded-lg` 4px, `rounded-2xl` 8px) are mapped to the design-system values, and form controls get the grey field style from the base layer.

Choices that differ from the handover, on purpose:
- Muted text is `#6b6b6b`, not `#838383`: it keeps the 4.5:1 contrast of WCAG AA on the page background.
- "Sign out" stays a visible button in the header rather than inside an avatar menu.
- The sidebar does not collapse to an icon strip on desktop; on phones it slides over the page.
- All new words go through the translation catalogue (`lib/i18n/en.ts`).

Not done yet: restyling every table to the `#f7f6f5` header and 12px cells, right-hand drawers for forms, and the toolbar pattern (search, filter chips, pager, Add button) on the
listing pages. Those need per-page changes.
