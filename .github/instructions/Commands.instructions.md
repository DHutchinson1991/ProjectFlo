---
description: "Use when running terminal commands, starting servers, managing databases, troubleshooting ports, running Prisma commands, or navigating between project directories."
---

# Project Flo — Command Reference

Cursor rules in `.cursor/rules/` win over this file. The 9 Nov 2026 copy, including the three-command cap and the instruction to kill every Node process, is archived at `docs/archive/Commands.instructions.md`. Those process limits do not apply.

## Navigation

Run commands from the repository root unless a command says otherwise.

| Alias | Path | Use When |
|-------|------|----------|
| **Root** | the Project Flo checkout | All day-to-day work |
| **Backend** | `packages/backend` | Backend-only scripts and tests |
| **Frontend** | `packages/frontend` | Rarely needed |

Avoid being in `packages/` itself — always go one level deeper.

## Git Safety

**Agent rules:**
- NEVER use `git stash` — it risks losing in-progress work and creates recovery headaches
- NEVER use `git reset --hard` — destructive and irreversible
- NEVER use `git push --force` without explicit user confirmation
- To check pre-existing build errors, use `git log` or ask the user — do NOT stash/checkout to test

## File Operations

**Agent rules:**
- Use `rm` / `mv` terminal commands for file deletion and moves — they are silent on success (clean output)
- NEVER use inline `node -e "require('fs')..."` scripts for file operations — they produce verbose noisy output even when successful
- For moves that update imports, verify with `file_search` immediately after, then fix imports in affected files

## Server Management

Agents may start the local stack with `pnpm dev` from the root when the task needs a running app. `pnpm dev` also starts Stripe listen and ComfyUI. Do not point it at the Render production database.

**Ports:** Frontend = 3001, Backend = 3002, Prisma Studio = 5555

**Stuck ports:** `pnpm dev:status` shows the owner of each port; `pnpm dev:stop` stops only this checkout's app servers, never the database. Tell the other agents first: they share the stack.

## Root Commands

Run everything from root. These cover 95% of agent tasks.

### Dev & Build
| Command | Purpose |
|---------|---------|
| `pnpm dev` | Start both frontend + backend concurrently |
| `pnpm build` | Build all packages |
| `pnpm test` | Run tests in all packages |
| `pnpm lint:fix` | Lint and auto-fix all packages |
| `pnpm format` | Format all code with Prettier |
| `pnpm check` | Typecheck + lint all packages |
| `pnpm check:frontend` | Typecheck + lint frontend only |
| `pnpm check:backend` | Typecheck + lint backend only |

### Database (no cd required)

Full list, ownership and procedures: `docs/database-operations.md`.

| Command | Purpose |
|---------|---------|
| `pnpm db:check` | Which database is live, identity, migrations, health (read-only) |
| `pnpm db:migrations:status` | Applied / pending migrations and drift (read-only) |
| `pnpm db:generate` | Generate the Prisma client; safe while the API runs |
| `pnpm db:migration:create <name>` | Write a migration folder from `schema.prisma` (does not apply) |
| `pnpm db:migrate:apply` | Apply pending migrations — **Agent 3 only** |
| `pnpm db:backup` / `db:restore:check` / `db:monitor` | Verified backup, restore check, monitoring pass |
| `pnpm db:studio` | Open database browser at port 5555 |
| `pnpm db:push`, `db:reset`, `db:migrate` | Blocked; they print the supported route |

### Auth Tokens
| Command | Purpose |
|---------|---------|
| `pnpm auth` | Get token (dev) |
| `pnpm auth:frontend` | Get token formatted for frontend paste |
| `pnpm auth:refresh` | Extend + force-refresh current token |
| `pnpm auth:interactive` | Guided token setup |
| `pnpm auth:help` | Show all auth options |

## Backend Commands (from `packages/backend`)

Only needed for operations not covered by root scripts.

| Command | Purpose |
|---------|---------|
| `npm run start:dev` | Dev server with watch |
| `npm run build` | Generate Prisma client + build NestJS |
| `npm test` | Run Jest tests |

## Database & Prisma

Use root `pnpm db:*` scripts for all DB work — no need to `cd packages/backend`. Do not run `prisma migrate dev`, `db push`, `migrate reset` or `migrate resolve`.

**Schema change workflow:**
1. Edit `prisma/schema.prisma`
2. `pnpm db:migration:create <short_snake_name>` and review the SQL
3. Ask Agent 3 to apply it (`pnpm db:migrate:apply` backs up, applies, generates)
4. Restart the API so it loads the new client
5. Run any data migration scripts
## Dependencies

```bash
pnpm install                              # Install all
pnpm --filter backend add <package>       # Add to backend
pnpm --filter frontend add <package>      # Add to frontend
```

## Search & CLI Tools

Three tools are available system-wide for fast codebase search and data processing. **Prefer VS Code tools** (`grep_search`, `file_search`, `read_file`, `get_errors`) over these when possible — they cost zero Node processes. Use these CLI tools when VS Code tools are insufficient (e.g., complex regex, JSON transformation, glob-based file discovery).

### ripgrep (`rg`) — fast text search
```bash
# Search for a pattern across backend and frontend
rg "CrewMember" packages/backend/src packages/frontend/src

# Case-insensitive, show only matching text
rg -o -i "crewmember" packages/

# Search specific file types only
rg "TODO" --type ts

# Count matches per file
rg -c "useState" packages/frontend/src/features/

# Fixed string (no regex interpretation)
rg -F "X-Brand-Context" packages/backend/src
```

### fd — fast file finder
```bash
# Find files by name pattern
fd "schema" packages/backend/

# Find all TypeScript files under a feature
fd -e ts -e tsx packages/frontend/src/features/catalog/

# Find directories only
fd -t d "hooks" packages/frontend/src/

# Find and delete (use with caution)
fd -e js.map packages/backend/dist --exec rm {}
```

### jq — JSON processor
```bash
# Pretty-print a JSON file
cat tsconfig.json | jq .

# Extract a specific field from package.json
jq '.scripts' packages/backend/package.json

# Filter an array from JSON output
jq '.dependencies | keys' packages/frontend/package.json
```

### bat — syntax-highlighted file preview (replaces `cat`)
```bash
# View a file with syntax highlighting and line numbers
bat packages/backend/src/main.ts

# Show only a range of lines
bat -r 10:30 packages/frontend/src/app/layout.tsx

# Plain output (no decorations) — useful when piping
bat -pp packages/backend/prisma/schema.prisma
```

### sd — find-and-replace (replaces `sed`)
```bash
# Simple string replacement in a file
sd 'oldName' 'newName' packages/backend/src/catalog/services/example.service.ts

# Regex replacement
sd 'CrewMember(\w+)' 'StaffMember$1' packages/frontend/src/features/catalog/packages/types.ts

# Preview changes without writing (pipe through sd)
cat file.ts | sd 'old' 'new'

# Bulk rename across files (combine with fd + xargs)
fd -e ts packages/backend/src/catalog/ --exec sd 'OldTerm' 'NewTerm' {}
```
**Agent rule:** Prefer `replace_string_in_file` / `multi_replace_string_in_file` tools over `sd` when editing <5 files. Use `sd` for bulk renames across many files where the VS Code tools would be too slow.

### delta — improved git diffs
Delta is configured as the git pager. It activates automatically with `git diff` and `git log -p`.
```bash
# View staged changes with syntax highlighting
git diff --staged

# View diff for a specific file
git diff -- packages/backend/src/main.ts

# Side-by-side diff
git -c delta.side-by-side=true diff
```
Do not change git config from an agent session.

### CLI tools
Prefer editor search and edit tools for a few files. Use `sd` only for a bulk rename across many files.

## Process

There is no command cap. Do not kill every Node process to satisfy a budget. That stops the dev servers. Run the feature's tests when behavior changes. Use editor diagnostics before a full typecheck, and run `pnpm typecheck:frontend` or `pnpm typecheck:backend` when types are at risk.

To free a stuck port, identify its owner with `pnpm dev:status` and use `pnpm dev:stop`. Do not use `kill-port` or `taskkill /F /IM node.exe`: other agents share these processes.
