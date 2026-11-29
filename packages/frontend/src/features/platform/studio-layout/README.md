# platform/studio-layout

Application shell layout — header bar and sidebar navigation for the studio workspace.

## Key files

| File | Purpose |
|------|---------|
| `components/StudioHeader.tsx` | AppBar with logo, mobile nav toggle, brand selector, notifications, calendar, user menu |
| `components/StudioSidebar.tsx` | Permanent rail on `md+`; temporary overlay drawer below `md` |
| `StudioNavContext.tsx` | Mobile drawer open state; closes on route change |

## Current status

**Presentation-only.** No backend API, no data fetching. The layout renders static navigation and user context from `useAuth()`.

Below `md`, the sidebar is hidden by default. The header hamburger opens it as an overlay; backdrop tap or navigation closes it. Main content uses full width. Desktop (`md+`) keeps the fixed 280px rail.

Below `md`, the header collapses: ProjectFlo wordmark and calendar toolbar button are hidden; brand selector is avatar-only; Calendar is available from the account menu. Touch targets are ≥44px.

No api/, hooks/, or types/ needed unless the layout gains data-fetching responsibilities (e.g., unread notification counts, dynamic menu items).

## Related modules

- `platform/auth` — `useAuth()` for user context and logout
- `platform/brand` — `useBrand()` for brand display in header
