# lnkcnt

**English** | [한국어](README.md)

> [!CAUTION]
> This project was created for learning purposes.
> <br />It is not suitable for use in a real production environment.
>
> It may have security flaws, so do not deploy it on a public server.
>
> You are responsible for any deployment and use of this project.

> [!NOTE]
> This document was translated using AI.\
> The reason is that my English skills are terrible.
>
> Although some corrections have been made, there may still be some unnatural sentences.

A URL shortener that lets you shorten URLs without signing up and counts clicks for each short link.
Built with Next.js, PostgreSQL, and Valkey.

## Key features

- **Create short URLs**: Enter a URL without signing up, and you get a short link and a management page link.
- **Warning page**: Before moving to a target URL whose domain is not registered as a trusted domain, a warning page is shown. Trusted domains redirect immediately without a warning.
- **Management page**: Open the page at the address that includes the management token to view the click count and click history, and to delete the link. It is not tied to an account, so if you lose the management page address, you cannot find it again.
- **Report**: You can report each short link with a reason and a detailed message (300 characters or less).
- **Admin page**: View and delete reports, view and delete links, and add and remove blocked patterns (blacklist).

### Unsupported features

- Visitor analytics (referral sources, locations, etc.). Only click counts are collected.
    - Reason: I wanted to minimize the collection of personal information.
- Per-user link ownership and management
    - Reason: I wanted to minimize the collection of personal information.
- Link editing
    - Reason: To prevent confusion for visitors, all links are immutable.\
      If you really want to change it, delete it and create a new one instead.

<!-- - Custom aliases (custom short addresses)
    - Reason: This is a feature Claude suggested. It seems fine, so I will keep it in the plan.
- Link expiration period
    - Reason: This is a feature Claude suggested. It seems fine, so I will keep it in the plan. -->

## Tech stack

| Area                 | Technology                           | Reason for choosing                                                                                                                                                               |
| -------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework            | Next.js                              | I chose it to run the frontend and backend on a single server.                                                                                                                    |
| Database             | PostgreSQL, Drizzle ORM, drizzle-kit | I originally planned to use SQLite, but there was no suitable place to keep the DB file on AWS, so I chose PostgreSQL.<br />I chose Drizzle because its syntax is similar to SQL. |
| Cache and rate limit | Valkey (@valkey/valkey-glide)        | I chose it to cache frequently requested content to reduce DB queries,<br />and to use it as a global request rate-limit counter.                                                 |
| Admin authentication | Better Auth, @node-rs/argon2         | I used a library to implement the authentication logic quickly,<br />and I chose Argon2id to hash passwords securely.                                                             |
| Input validation     | Zod                                  | I chose it to conveniently validate user input at runtime.                                                                                                                        |
| UI                   | Tailwind CSS, shadcn/ui, Recharts    | I chose it to write a consistent UI quickly and easily.                                                                                                                           |
| Testing              | Vitest, Playwright                   | I chose them for unit tests and E2E tests.<br />I chose Vitest because it is fast, and Playwright because it is lightweight.                                                      |

## Structure

### System architecture

```mermaid
---
config:
    layout: elk
---

flowchart LR
    user["User"]
    admin["Admin"]
    subgraph app["Next.js (App Router)"]
        pages["Shorten URLs, redirects, management, reports"]
        adminpage["Links, blocking, report management"]
        auth["Better Auth<br/>Admin authentication"]
        orm["Drizzle"]
    end
    pg[("PostgreSQL")]
    valkey[("Valkey<br/>Cache and rate limit")]

    user --> pages
    pages --> valkey
    admin --> auth
    auth --> adminpage
    pages --> orm
    adminpage --> orm
    orm --> pg
```

### Redirect and click recording flow

```mermaid
sequenceDiagram
    autonumber
    actor U as Visitor
    participant N as Next.js redirect page
    participant V as Valkey
    participant D as PostgreSQL

    U->>N: Access short link
    N->>V: Look up rate-limit counter (rl:read)
    alt Limit exceeded
        N-->>U: Rate limit message
    else Allowed
        N->>V: Look up original URL cache (cache:url)
        opt Not in cache
            N->>D: Query links table
            N->>V: Save original URL to cache
        end
        N->>V: Look up blacklist (cache:blacklist, query DB if missing)
        N->>V: Look up trusted domains (cache:trust, query DB if missing)
        alt Link missing or blocked URL
            N-->>U: Blocked or not found response
        else Passed
            N->>D: Record click in linkClickCount (redirect continues even if this fails)
            alt Trusted domain
                N-->>U: Redirect to original URL
            else Other domain
                N-->>U: Warning page (5-second countdown)
            end
        end
    end
```

### Database relationships

```mermaid
---
config:
    layout: elk
---
erDiagram
    links ||--o{ linkClickCount : "click records"
    links ||--o{ urlManagePage : "management pages"
    links ||--o{ urlReport : "reports"

    links {
        varchar id PK "short ID"
        varchar redirect_url "original URL"
    }
    linkClickCount {
        serial clickId PK "click ID"
        varchar id FK "target URL"
        timestamp date "click time"
    }
    urlManagePage {
        varchar managePage PK "management token"
        varchar id FK "URL linked to the management page"
    }
    urlReport {
        serial reportId PK "report ID"
        varchar id FK "reported URL"
        varchar reason "report reason (category)"
        text message "report reason (details)"
        timestamp createdAt "report date"
    }
    urlBlacklist {
        serial blacklistId PK "block ID"
        varchar pattern UK "blocked URL pattern"
        varchar note "block reason"
        timestamp createdAt "block date"
    }
    trustedURL {
        serial id PK "trust ID"
        varchar url "trusted URL"
    }
```

## Getting started

### Requirements

- Node.js 26.15+
- pnpm 12.29+
- Docker (Podman) and Docker Compose (Podman Compose)

### 1. Clone the repository

```bash
git clone https://github.com/lnkcnt/lnkcnt.git
cd lnkcnt
```

### 2. Create the environment variable file

```bash
cp .env.example .env
```

If `.env` already exists, do not overwrite it. Enter the following values in `.env`. Fill in all the empty values in `.env.example`. If you leave them blank, startup may fail.

| Variable                             | Description                                                                                         |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `POSTGRES_PASSWORD`                  | Password for the PostgreSQL `postgres` account. Used by container initialization and `drizzle-kit`. |
| `DB_HOSTNAME`                        | Database host. Enter `localhost` to run locally.                                                    |
| `DB_USERNAME`, `DB_PASSWORD`         | Database account used by the application. Used by the scripts in `sql_init/`.                       |
| `VALKEY_HOST`, `VALKEY_PORT`         | Valkey address. Use `localhost` and `6379` locally.                                                 |
| `VALKEY_USERNAME`, `VALKEY_PASSWORD` | Must be the same as the account you set in `valkey/acl/user.acl` in the next step.                  |
| `BETTER_AUTH_URL`                    | Application address. Use `http://localhost:3000` locally.                                           |
| `BETTER_AUTH_SECRET`                 | Secret used to sign authentication sessions. You can generate it with `pnpx auth@latest secret`.    |
| `ADMIN_CREATION_SECRET`              | Password you enter when creating an admin account.                                                  |

### Rate limit settings (`lnkcnt.toml`)

Set the rate limit values in `lnkcnt.toml` in the project root. In the `[rate_limit.write]` and `[rate_limit.read]` sections, enter `max` (allowed count) and `window_seconds` (period in seconds).

- The values in the repository are 30 write requests per 3600 seconds and 100 read requests per 60 seconds.
- Changes take effect after restarting the server.
- If the file or a section is missing, the built-in default is used. The defaults are 30 write requests per 3600 seconds and 300 read requests per 60 seconds, so the read default differs from the repository value.
- If the file cannot be parsed or a value is invalid (not a positive integer, or `max` or `window_seconds` is missing in a section), the whole configuration falls back to the defaults.
- With Docker, this file is included in the image. To change it without rebuilding the image, mount your file at `/app/lnkcnt.toml` and restart the container.

### 3. Create the Valkey ACL file

```bash
cp valkey/acl/user.example.acl valkey/acl/user.acl
```

If `user.acl` already exists, do not overwrite it. Just edit its contents.
In `valkey/acl/user.acl`, replace `username` and `password` with the values of `VALKEY_USERNAME` and `VALKEY_PASSWORD` from `.env`.

### 4. Install dependencies

```bash
pnpm install
```

### 5. Run PostgreSQL and Valkey

```bash
podman compose -f ./compose.db.yml up -d
```

- The PostgreSQL (5432) and Valkey (6379) ports are opened on the host. Use them only in a local development environment.

### 6. Apply migrations

```bash
pnpm drizzle-kit migrate
```

The required tables are created.

### 7. Run the development server

```bash
pnpm dev
```

After it runs, open `http://localhost:3000` in your browser to see the page.

### 8. Create an admin account

Enter your email, password, and the `ADMIN_CREATION_SECRET` value at `http://localhost:3000/admin/create`.

After creating the account, go to `http://localhost:3000/admin` and log in to access the admin page.

## Scripts and tests

| Command                              | Description                                                     |
| ------------------------------------ | --------------------------------------------------------------- |
| `pnpm dev`                           | Runs the development server.                                    |
| `pnpm build`                         | Creates a production build.                                     |
| `pnpm start`                         | Runs the build output.                                          |
| `pnpm lint`                          | Runs ESLint and type checking.                                  |
| `pnpm lint:eslint`, `pnpm lint:type` | Runs only ESLint or only type checking.                         |
| `pnpm fmt`                           | Formats all files with Prettier.                                |
| `pnpm test:unit`                     | Runs Vitest unit tests. In the terminal, it runs in watch mode. |
| `pnpm test:e2e`                      | Runs Playwright E2E tests.                                      |
| `pnpm test`                          | Runs unit tests and E2E tests in order.                         |

## Known issues

### Rate limiting

- The rate limit works as a single counter for the whole server, not per IP. Across all users combined, write requests (shorten, report, delete) are limited to 30 per hour, and read requests (redirect, management, chart) to 100 per minute. When the limit is exceeded, all users' requests of the same type are blocked until that time window passes.
    - Reason: To accurately collect users' IP addresses, a reverse proxy would need to be set up, but that increases server costs, so I excluded it.

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.
