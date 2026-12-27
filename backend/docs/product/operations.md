# Operations and Configuration

## Runtime requirements

- Node.js 22 is the version used by the provided Dockerfile.
- pnpm 10.17.1 is pinned in `package.json` and used by Docker.
- A MongoDB instance reachable at `MONGO_URI`.
- Mailjet API credentials for email flows.

## Environment variables

`src/configs/env.config.ts` loads `.env` and validates all configured values
before the server imports the application. Missing or invalid required values
prevent startup.

| Variable | Required | Default / constraints | Use |
| --- | --- | --- | --- |
| `PORT` | No | Coerced number; defaults to `3000` | HTTP listener port. Docker exposes 5000 but the application listens to this value. |
| `FRONTEND_URL` | Yes | String | CORS origin and base URL for password/share links. |
| `MONGO_URI` | Yes | String | MongoDB connection string. |
| `JWT_SECRET` | Yes | String | Signs/verifies access and refresh JWTs. |
| `SECRET_ENCRYPTION_KEY` | Yes | Exactly 64 hex characters (32 bytes) | AES-256-GCM encryption key for stored secret values. |
| `NODE_ENV` | Yes | `development`, `production`, or `test` | Cookie security behavior and logger level. |
| `GOOGLE_USER` | Yes | String | From-address used by Mailjet message construction. |
| `MJ_APIKEY_PUBLIC` | Yes | String | Mailjet API key. |
| `MJ_APIKEY_PRIVATE` | Yes | String | Mailjet API secret. |

An example local `.env` (replace all values; never commit secrets):

```dotenv
PORT=5000
FRONTEND_URL=http://localhost:3000
MONGO_URI=mongodb://127.0.0.1:27017/vaultsync
JWT_SECRET=<long-random-secret>
SECRET_ENCRYPTION_KEY=<64-hex-character-32-byte-key>
NODE_ENV=development
GOOGLE_USER=<verified-sender@example.com>
MJ_APIKEY_PUBLIC=<mailjet-api-key>
MJ_APIKEY_PRIVATE=<mailjet-api-secret>
```

Production encryption-key rotation requires an explicit data re-encryption
plan; changing the key alone makes existing secret ciphertext unreadable.

## Local commands

```powershell
pnpm install
pnpm dev
```

`pnpm dev` runs `tsx watch src/server.ts`. Build and start compiled code with:

```powershell
pnpm build
pnpm start
```

`pnpm test` runs the configured Vitest unit suite; `pnpm test:watch` runs in
watch mode, and `pnpm test:coverage` writes text, HTML, and JSON-summary
coverage reports beneath `test/reports/coverage/`. The first test phase covers
utility behavior, authentication service logic (with persistence/email
mocked), access-token middleware, and RBAC decisions. It does not yet include
MongoDB-backed integration/API tests; see the
[initial testing report](../../test/reports/initial-test-report.md).

## Startup and shutdown behavior

```mermaid
sequenceDiagram
    participant Process
    participant Env as env.config
    participant DB as MongoDB
    participant App as Express
    Process->>Env: Load dotenv and parse schema
    Process->>DB: mongoose.connect(MONGO_URI)
    alt Connection succeeds
        DB-->>Process: Connected
        Process->>App: listen(PORT)
    else Connection fails
        DB-->>Process: Error
        Process->>Process: Log and exit(1)
    end
```

The server does not begin listening until MongoDB connects. `connectDB` logs a
connection failure and exits the process. There is no explicit graceful
shutdown handler in `server.ts`.

## HTTP middleware, CORS, and cookies

The application installs middleware in this order:

1. CORS with `origin: FRONTEND_URL` and `credentials: true`.
2. Express JSON body parser.
3. Cookie parser.
4. Helmet security headers.
5. Request completion logger.
6. `/api/v1` router.
7. Central error handler.

Refresh cookie name is `refreshToken`. It is HTTP-only, strict same-site,
seven-day max age, and secure only when `NODE_ENV=production`. Browser clients
must include credentials on cross-origin cookie requests. The server does
not configure proxy trust in the current app, so deployment topology can
affect `req.ip`.

## Email delivery

`services/mailjet.service.ts` creates a Mailjet client at module load and
sends OTP, reset-password, and share invitation messages. The sender email is
`GOOGLE_USER`, despite the provider being Mailjet. Provider errors are logged
and rethrown as a generic HTTP 500 `AppError`.

The old Nodemailer implementation is commented out and not used. Ensure the
sender/domain is configured and authorized with Mailjet.

## Logs and observability

Winston logs to console and `backend/logs/combined.log`; errors are also
written to `backend/logs/error.log`. Files rotate at 10 MB with up to five
files. `LOG_LEVEL` overrides the environment-dependent default. HTTP
completion records include method, URL, status, duration, and IP.

The current password-reset service writes the reset-token hash to stdout.
Avoid collecting/logging secrets, access tokens, refresh tokens, passwords,
OTPs, or token hashes; remove that debug output before production.

## Docker

The multi-stage `backend/dockerfile` builds with Node 22 and pnpm 10.17.1,
installs production dependencies in the runtime image, copies compiled `dist`,
creates a logs directory, runs as the non-root `node` user, exposes port 5000,
and starts `node dist/server.js`. Supply required variables at container
runtime. Since `PORT` defaults to 3000 while Docker exposes 5000, configure
`PORT=5000` or align the deployment's port mapping.

The Dockerfile copies only `dist` into the runtime stage. Password-reset email
currently reads its HTML template from `process.cwd()/src/templates`, so that
runtime path is not copied into the image; password reset email delivery may
fail in the built image unless the template is included or the service is
changed to load a compiled/copied asset.

## Operational readiness and constraints

- No rate limiter or OTP-attempt limit is mounted.
- No TTL cleanup indexes exist for OTPs, sessions, invitations, or grants.
- No graceful shutdown or health/readiness split is implemented; `/health`
  checks the HTTP process but does not query MongoDB on each request.
- No automated test command currently succeeds by design.
- Refresh-token hashes are stored, but not checked against the presented token
  during refresh; see the [workflow caveats](features-and-workflows.md).
- Keep `JWT_SECRET` and `SECRET_ENCRYPTION_KEY` stable, high-entropy, and
  outside source control. Back up encryption keys separately from MongoDB.
