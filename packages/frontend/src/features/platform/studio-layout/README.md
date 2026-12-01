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

Below `md`, the ProjectFlo Studio wordmark is hidden so the brand name stays visible in the header with the calendar control, notifications, and account avatar. Touch targets are ≥44px.

Main content padding is tighter on phone (`xs: 1.5`, `md: 3`) so shared StudioTable mobile cards use more horizontal width without going edge-flush.

No api/, hooks/, or types/ needed unless the layout gains data-fetching responsibilities (e.g., unread notification counts, dynamic menu items).

## Related modules

- `platform/auth` — `useAuth()` for user context and logout
- `platform/brand` — `useBrand()` for brand display in header
