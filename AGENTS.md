<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Lnkcnt

## About this project

This project is a URL shortener with URL click counter feature.

## RULES

- You shouldn't delete a file without user's explicit permission.
- You shouldn't use git's force push and hard reset feature.
- After each code change, run `pnpm lint`.

## Skills

This project includes project skills in `.claude/skills/` (linked to `.agents/skills/`). Load the matching skill before doing that kind of work.

| Skill                 | Load when                                               |
| --------------------- | ------------------------------------------------------- |
| `lnkcnt-typescript`   | Writing or editing TypeScript code                      |
| `lnkcnt-database`     | Database schema, queries, PostgreSQL setup              |
| `lnkcnt-http`         | Writing HTTP requests                                   |
| `lnkcnt-ui`           | Building UI components or styling                       |
| `lnkcnt-testing`      | Writing or running tests                                |
| `lnkcnt-dev-commands` | Running, formatting, linting, or setting up the project |
| `lnkcnt-git`          | Git work, creating branches, starting a feature         |

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
