# Shared UI

Reusable UI primitives. Structural rules and naming conventions in `frontend-architecture.instructions.md` § "Shared layer rules".

## Components
| Component | Purpose | Consumers |
|-----------|---------|-----------|
| `AddressAutocomplete/` | Location search with Nominatim autocomplete | workflow, content, portal |
| `EmptyState/` | Centered placeholder card with icon + CTA | content, workflow |
| `ErrorBoundary/` | React error boundary + `useErrorHandler()` + fallback | app (global) |
| `FormDialog/` | Modal wrapper for forms | content, workflow |
| `Loading/` | Spinner loading indicator | platform/auth, workflow |
| `PageHeader/` | Page title + breadcrumb wrapper | multiple screens |
| `StatusChip/` | Status badge auto-colored from `statusColors` | content, workflow |
| `StudioTable/` | Shared studio list table; mobile cards (name + status, quiet inline meta in a 2-col grid, trailing actions) below `md`, grid table on `md+`. Phone page padding + card inset stay modest so cards use more width without going edge-flush. Null status cell renders are skipped. | workflow (clients, inquiries, projects, crew, locations, equipment) |
| `VenueMap/` | Map display component | workflow/locations |

All components re-exported from `index.ts`. Import as `import { ComponentName } from '@/shared/ui'`.
