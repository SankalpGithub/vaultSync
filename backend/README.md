# VaultSync Backend

The backend is a TypeScript/Express 5 API backed by MongoDB and Mongoose. It
provides account authentication, organizations, projects, environments,
encrypted secrets, scoped RBAC authorization, and invitation-based sharing.

## Product documentation

Start with the [Backend Product Documentation](docs/product/README.md). It
links to the API reference, feature and workflow guides, MongoDB model
catalogue, authorization model, operations guide, and source-code reference.
These documents describe the implementation in this repository; planned or
currently unmounted features are identified as such.

## Quick start

Prerequisites: Node.js 22 (see `dockerfile`), pnpm 10.17.1, and a reachable
MongoDB instance.

```powershell
pnpm install
pnpm dev
```

Configure the required environment variables before starting the process. See
[Operations and Configuration](docs/product/operations.md) for the variable
list, startup lifecycle, email delivery, and deployment notes. The health
endpoint is `GET /api/v1/health`.

## Scripts

| Command | Behavior |
| --- | --- |
| `pnpm dev` | Runs `src/server.ts` through `tsx watch`. |
| `pnpm build` | Type-checks and emits JavaScript/declarations to `dist/`. |
| `pnpm start` | Runs the compiled `dist/server.js`. |
| `pnpm test` | Runs the configured Vitest unit tests. |
| `pnpm test:watch` | Runs Vitest in watch mode. |
| `pnpm test:coverage` | Runs tests and writes text, HTML, and JSON-summary coverage reports under `test/reports/coverage/`. |

## Scope and caveats

This documentation is backend-only. It does not describe the frontend UI.
Endpoint and security details are based on the checked-in code, including
limitations called out in the docs; do not interpret a permission constant or
unused model as proof that a feature is available through the API.

The current isolated test suite covers utility functions, authentication
service behavior, access-token middleware, and RBAC permission resolution.
See [the initial testing report](test/reports/initial-test-report.md) for
executed results and untested areas. MongoDB-backed API/integration coverage
is not yet configured.
