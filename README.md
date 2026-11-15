<div align="center">

# Project Flo

### The Creative OS

**An all-in-one business management platform for creative agencies — purpose-built for wedding videography studios.**

[![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white)](https://nestjs.com/)
[![Next.js](https://img.shields.io/badge/Next.js-14-000000?logo=next.js&logoColor=white)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io/)
[![pnpm](https://img.shields.io/badge/pnpm-8-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![License](https://img.shields.io/badge/License-Private-red)](#license)

</div>

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Getting Started](#getting-started)
- [Project Structure](#project-structure)
- [Development](#development)
- [Database](#database)
- [API Reference](#api-reference)
- [Development maps](docs/README.md)
- [Contributing](#contributing)
- [License](#license)

---

## Overview

Project Flo is an events-videography operating system. Moonrise Films is the wedding brand used to prove it. A booking runs from the public inquiry form through package, estimate, quote, proposal, contract, and a booked project, and the same system holds the production tools (films, schedules, floor plans, and planning) behind that walk.

The map of what is implemented, what is verified, and which document is authoritative is in [docs/README.md](docs/README.md). The cross-system picture is [docs/PROJECT_FLO_SYSTEM_REVIEW.md](docs/PROJECT_FLO_SYSTEM_REVIEW.md). The feature list below is the product surface, not a completion record.

### Who is this for?

- **Events videography studios** managing bookings, crews, and deliverables
- **Wedding brands such as Moonrise Films**, the seeded brand the local walk uses
- **Studio owners** who want sales, production, and delivery in one system

---

## Features

### 📊 Sales & Lead Management
- **Inquiry pipeline** — Track leads from first contact through booking with guided workflow phases
- **Needs assessment** — Structured discovery questionnaires tailored to wedding types
- **Estimates & quotes** — Generate detailed cost breakdowns with configurable pricing tiers
- **Proposals** — Build and send client proposals with package selections
- **Contracts & invoices** — End-to-end deal closure with document management

### 🎬 Content & Film Production
- **Film designer** — Visual timeline editor for planning film structure (scenes, moments, beats)
- **Content builder** — Drag-and-drop interface for constructing film deliverables
- **Subject tracking** — Manage people, locations, and elements across film scenes
- **Music library** — Organize and assign music tracks to scenes
- **Coverage planning** — Map camera assignments and recording setups per scene

### 📅 Project & Schedule Management
- **Project dashboard** — Centralized view of all active projects with status tracking
- **Schedule system** — Event day planning with activity presets, timelines, and crew assignments
- **Instance scheduling** — Per-project schedule instances with snapshot versioning
- **Package management** — Service packages with tiers, event days, and activity templates

### 👥 Resource Management
- **Crew management** — Track team members, skills, roles, and availability
- **Equipment tracking** — Inventory management with assignment templates
- **Location library** — Venue database with address search and map integration
- **Operator assignments** — Map crew to equipment and film roles

### 🏢 Business Operations
- **Multi-brand support** — Run multiple brands from a single instance with full data isolation
- **Role-based access** — JWT authentication with configurable user roles per brand
- **Task library** — Reusable task templates with skill mapping and trigger-based generation
- **Workflow engine** — Customizable business workflows for different project types
- **Activity logging** — Full audit trail across all business operations
- **Calendar** — Integrated scheduling with event management

---

## Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Frontend** | [Next.js 14](https://nextjs.org/) (App Router) | React framework with SSR/SSG |
| **UI Library** | [Material UI 5](https://mui.com/) | Component library with custom dark theme |
| **State/Data** | [TanStack Query 5](https://tanstack.com/query) | Server state management & caching |
| **Drag & Drop** | [@dnd-kit](https://dndkit.com/) / [@hello-pangea/dnd](https://github.com/hello-pangea/dnd) | Sortable interfaces |
| **Maps** | [Leaflet](https://leafletjs.com/) + [React Leaflet](https://react-leaflet.js.org/) | Venue mapping & address search |
| **Canvas** | [Fabric.js](http://fabricjs.com/) / [SVG.js](https://svgjs.dev/) | Visual design tools |
| **Backend** | [NestJS 11](https://nestjs.com/) | Node.js API framework |
| **ORM** | [Prisma 6](https://www.prisma.io/) | Type-safe database client |
| **Database** | [PostgreSQL](https://www.postgresql.org/) | Relational database |
| **Auth** | [Passport.js](http://www.passportjs.org/) + JWT | Authentication & authorization |
| **Monorepo** | [pnpm Workspaces](https://pnpm.io/workspaces) | Package management |
| **Language** | [TypeScript 5](https://www.typescriptlang.org/) | End-to-end type safety |

---

## Architecture

Project Flo is a **pnpm monorepo**:

```
Project Flo/
├── packages/
│   ├── backend/     → NestJS REST API (port 3002)
│   ├── frontend/    → Next.js App Router (port 3001)
│   └── shared/      → Types shared by both packages
├── tools/           → Auth utilities and developer scripts
└── docs/            → Feature register, maps, and the recovery plan
```

### Backend (NestJS)

Domain-driven module architecture following the NestJS pattern: `Module → Controller → Service → Prisma`.

Modules are grouped into five domain buckets under `src/`:

| Bucket | Responsibilities |
|--------|-----------------|
| **`platform`** | Auth, users, brands, roles, audit, notifications |
| **`catalog`** | Service packages, pricing, workflow templates, presets |
| **`workflow`** | Inquiries, wizard, proposals, clients, projects, crew, equipment, locations, tasks, calendar |
| **`content`** | Films, scenes, moments, schedule, blueprints, planning |
| **`finance`** | Estimates, quotes, contracts, invoices, payment schedules, Stripe |
| **`ai`** | Gemma, ComfyUI, and blocking infrastructure used by content planning |

### Frontend (Next.js)

App Router with route groups. Feature code lives in `src/features/<bucket>/<feature>/`; cross-domain primitives in `src/shared/`; routes in `src/app/`.

| Route group | Purpose |
|-------------|---------|
| `(studio)/(platform)` | Dashboard, calendar, settings |
| `(studio)/(workflow)` | Inquiries, clients, projects, crew, equipment, locations, tasks |
| `(studio)/(content)` | Packages, films, instance films, templates |
| `(portal)` | Public wizard, proposal, contract signing, client portal |

The sidebar is Dashboard, Inquiries, Customers, Projects, Services, Tasks, Assets, and Settings. Films and the calendar are routes and are not sidebar items. Controllers are mounted at `api/*` (there is no global prefix). Brand scope uses `X-Brand-Context`. Server state uses TanStack Query.

### Key Design Decisions

- **Multi-tenant brand scoping** — Every request carries brand context (`X-Brand-Context` header); data is isolated per brand at the service layer
- **Feature-bucketed frontend** — API bindings, hooks, components, and types live in `features/<bucket>/<feature>/`. The HTTP client is `src/shared/api/`. Design tokens are `src/shared/theme/tokens.ts`.
- **React Query for server state** — Consistent cache invalidation with brand-aware query keys
- **Dark glassmorphism UI** — Custom design system with semi-transparent surfaces and backdrop blur

---

## Getting Started

### Prerequisites

| Requirement | Version |
|-------------|---------|
| **Node.js** | v20+ |
| **pnpm** | v8.15.9+ |
| **Database** | PostgreSQL via Prisma; locally native PostgreSQL 17 after the cutover (`pnpm db:check`, `docs/database-operations.md`) |

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/DHutchinson1991/ProjectFlo.git
cd ProjectFlo

# 2. Install dependencies
pnpm install
```

### Environment Setup

Create environment files in each package:

Copy the `env.example` files, or run `pnpm agent:ready` to create them:

**Backend** — `packages/backend/.env`
```env
DATABASE_URL="<written by agent:ready, or by Agent 3 at the PostgreSQL 17 cutover; see docs/database-operations.md>"
JWT_SECRET="projectflo-local-dev-jwt-secret"
JWT_REFRESH_SECRET="projectflo-local-dev-refresh-secret"
ADMIN_SEED_PASSWORD="ProjectFloDev!"
```

**Frontend** — `packages/frontend/.env.local`
```env
NEXT_PUBLIC_API_URL="http://localhost:3002"
NEXT_PUBLIC_DEV_LOGIN_EMAIL="info@dhutchinson.co.uk"
NEXT_PUBLIC_DEV_LOGIN_PASSWORD="ProjectFloDev!"
NEXT_PUBLIC_DEV_AUTO_LOGIN="true"
```

> **Production:** Backend is hosted on [Render](https://render.com) (web service + managed PostgreSQL). Frontend is deployed to [Vercel](https://vercel.com). See `render.yaml` and `packages/frontend/vercel.json` for deployment configuration.

### Database Setup

All database commands run from the **project root**:

```bash
# Which local database is live (native PostgreSQL 17 after the cutover), and is it healthy
pnpm db:check
# Env files, Moonrise seed if missing, login check (no Docker)
pnpm agent:ready
```

### Start Development Servers

```bash
# From project root — starts both frontend & backend concurrently
pnpm dev
```

| Service | URL |
|---------|-----|
| **Frontend** | http://localhost:3001 |
| **Backend API** | http://localhost:3002 |
| **Prisma Studio** | http://localhost:5555 (run `pnpm db:studio` from root) |

### Default Credentials

```
Email:    info@dhutchinson.co.uk
Password: ProjectFloDev!
Brand:    Moonrise Films (selected automatically)
```

In local development the login form prefills and submits those credentials. Add `?manual=1` to `/login` to type them yourself.

---

## Project Structure

```
Project Flo/
├── packages/
│   ├── backend/src/
│   │   ├── platform/    # Auth, brands, users, audit, notifications
│   │   ├── catalog/     # Packages, pricing, templates, presets
│   │   ├── workflow/    # Inquiries, proposals, clients, projects, crew, locations, tasks
│   │   ├── content/     # Films, schedule, blueprints, planning
│   │   ├── finance/     # Estimates, quotes, contracts, invoices, Stripe
│   │   └── ai/          # Gemma, ComfyUI, blocking
│   ├── frontend/src/
│   │   ├── app/         # Thin routes: (studio) and (portal)
│   │   ├── features/    # platform, catalog, workflow, content, finance
│   │   └── shared/      # API client, theme, shared UI
│   └── shared/          # Cross-package types
├── docs/                # Feature register, maps, recovery plan
└── tools/               # agent:ready, auth inject, dev launchers
```

---

## Development

### Commands

All commands run from the **project root**.

#### General

| Command | Description |
|---------|-------------|
| `pnpm dev` | Database watch, API, Next.js, Stripe listen, and ComfyUI. Checks LM Studio and falls back to `127.0.0.1:1234` |
| `pnpm build` | Build all packages |
| `pnpm test` | Run tests across all packages |
| `pnpm lint` | Lint all code |
| `pnpm lint:fix` | Lint and auto-fix |
| `pnpm format` | Format with Prettier |
| `pnpm check` | Typecheck + lint both packages |

#### Database

| Command | Description |
|---------|-------------|
| `pnpm db:check` | Which database is live, identity, migrations, health |
| `pnpm db:migrations:status` | Applied and pending migrations, drift |
| `pnpm db:generate` | Regenerate Prisma client after schema changes (safe while the API runs) |
| `pnpm db:migration:create <name>` | Write a migration from `schema.prisma` without applying it |
| `pnpm db:migrate:apply` | Apply pending migrations with backup and checks (Agent 3 only) |
| `pnpm db:backup` | Verified backup, copied to a second disk |
| `pnpm db:seed` | Seed an empty database only |
| `pnpm db:studio` | Open Prisma Studio at http://localhost:5555 |
| `pnpm agent:ready` | Env files, Moonrise seed if missing, verify login |

`pnpm db:push`, `db:reset` and `db:migrate` are blocked. See `docs/database-operations.md`.
| `pnpm agent:login` | Print a Moonrise browser auth snippet |

#### Auth (development tokens)

| Command | Description |
|---------|-------------|
| `pnpm auth` | Generate a Moonrise dev auth token |
| `pnpm auth:refresh` | Silent refresh of stored tokens |

### Code Conventions

- **Backend:** NestJS module pattern (`Module → Controller → Service → Prisma`). DTOs for all request validation. `PrismaService` for all database access — never raw queries.
- **Frontend:** New API bindings go in `features/<bucket>/<feature>/api/`. TanStack Query hooks for data fetching. The shared client is `src/shared/api/`. Do not add SWR.
- **Brand scoping:** Every data request must include brand context. Frontend injects via `BrandProvider`; backend filters at the service layer using `X-Brand-Context`.
- **TypeScript:** Strict mode with `noImplicitAny`. New types go in `features/<bucket>/<feature>/types/` or `shared/types/` — not `src/lib/types/` (legacy-frozen).

---

## Database

### Schema Overview

The Prisma schema (`packages/backend/prisma/schema.prisma`) defines the complete data model across all five domain buckets.

### Key Commands

All run from the **project root** via the `pnpm db:*` namespace:

```bash
pnpm db:check                     # Which database is live and whether it is healthy
pnpm db:generate                  # Regenerate Prisma client after schema changes
pnpm db:migration:create <name>   # Write a migration; Agent 3 applies it with db:migrate:apply
pnpm db:migrations:status         # Pending migrations and drift
pnpm db:studio                    # Open visual database browser at :5555
```

### Seed System

`packages/backend/prisma/seeds/index.ts` is the only orchestrator. It runs the `system-*` seeds, then the `moonrise-*` seeds, then `layer5-platform.seed.ts`. See `packages/backend/prisma/seeds/README.md`.

---

## API Reference

The API is `http://localhost:3002`. There is no global prefix. Controllers declare their own `api/...` path.

| Prefix | Owns |
|--------|------|
| `POST /api/auth/login` | JWT login. Refresh, logout, invites, and password reset are on the same controller |
| `/api/brands`, `/api/studio` | Brands and the studio summary |
| `/api/inquiries` | Inquiry pipeline |
| `/api/inquiry-wizard` | Studio and public wizard |
| `/api/inquiries/:id/estimates` | Estimates |
| `/api/inquiries/:id/quotes` | Quotes |
| `/api/inquiries/:id/proposals` | Proposals. Public accept is `/api/proposals/share` |
| `/api/inquiries/:id/contracts`, `/api/signing` | Contracts and signing |
| `/api/inquiries/:id/invoices` | Invoices |
| `/api/packages` | Service packages |
| `/api/clients`, `/api/projects`, `/api/crew`, `/api/equipment`, `/api/locations` | Studio operations |
| `/api/films`, `/api/schedule`, `/api/day-blueprints` | Production |
| `/api/stripe` | Stripe. Do not take a live payment from a local session |

Authenticated routes expect `Authorization: Bearer <token>`. Brand-scoped routes also expect `X-Brand-Context: <brandId>`.

---

## Roadmap

Completion is tracked in [docs/status.md](docs/status.md) and [docs/feature-register.md](docs/feature-register.md). A module is not complete because its screen exists.

The current priority is one Moonrise wedding that travels from the public wizard to a booked project with matching client, date, package, and totals. The remaining plan is [docs/recovery-plan.md](docs/recovery-plan.md). The previous "completed / in progress / planned" list is in [docs/archive/README-2026-11-09.md](docs/archive/README-2026-11-09.md).

---

## Contributing

Project Flo is currently a private project. If you have access to the repository:

1. Create a feature branch from `develop`
2. Follow the existing code conventions (see [Development](#development))
3. Ensure TypeScript compiles without errors
4. Test your changes locally with `pnpm dev`
5. Submit a pull request to `develop`

---

## License

This project is **private and proprietary**. All rights reserved.

---

<div align="center">

**Built with ❤️ for creative professionals**

[Report Bug](https://github.com/DHutchinson1991/ProjectFlo/issues) · [Request Feature](https://github.com/DHutchinson1991/ProjectFlo/issues)

</div>
