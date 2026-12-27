# Authorization and Sharing

Protected routes first authenticate an access JWT, then apply one or more
RBAC permission checks. Authentication establishes an account and session;
RBAC decides whether that principal may act on a resource.

## Authentication gate

The root router mounts `/org`, `/project`, `/secret`, and `/share` behind
`verifyAccessToken`. The middleware:

1. Reads `Authorization: Bearer <JWT>`.
2. Verifies the JWT using `JWT_SECRET`.
3. Requires payload fields `userId`, `sessionId`, and `type`, with type
   `access`.
4. Loads the session and rejects missing, revoked, or differently owned
   sessions.
5. Attaches `userId` and `sessionId` to the Express request.

Authentication failures use HTTP 401. Public `/auth/*` and `/health` routes
do not pass through this root mount guard; individual route comments do not
override actual router behavior.

## Scope hierarchy and permission resolution

Known scope types in the RBAC engine are `global`, `user`, `organization`,
`project`, and `environment`. A context contains a target scope and an ordered
scope path. Project and environment contexts include their owning organization.
Secret contexts resolve to the secret's project/environment and include
`secretId` for direct-secret grants.

```mermaid
flowchart TD
    Req[Protected request] --> Auth{Access token valid and session active?}
    Auth -->|No| E401[401]
    Auth -->|Yes| Context[Resolve resource and scope path]
    Context --> Owner[Add accountUser; add owner/projectAdmin if resource owner]
    Context --> Grants[Load active, unexpired AccessGrants along path]
    Owner --> Check{Role includes permission at applicable scope?}
    Grants --> Check
    Check -->|No| Direct{Direct secret grant includes permission?}
    Direct -->|No| E403[403]
    Check -->|Yes| Env{Secret value in production?}
    Direct -->|Yes| Env
    Env -->|Yes, but no production read permission| E403
    Env -->|No or allowed| Allow[Continue to controller]
```

An assignment applies at its exact scope, or below that scope when
`inheritToDescendants=true`. A permission must also be declared as valid for
the target scope in `RBAC_PERMISSION_SCOPES`. Organization ownership adds the
`owner` role; direct project ownership adds `projectAdmin`; every authenticated
user receives the `accountUser` assignment.

Share grants must be `active` and either have no expiry or expire in the
future. The authorization code loads grants for organization/project/
environment scopes in the path. Direct secret grants are handled separately
for a specific secret.

## Built-in roles

| Role | Intended capability in the RBAC catalogue |
| --- | --- |
| `accountUser` | Create/list organizations and list/respond/manage invitations and grants. |
| `owner` | Full customer-level access within an owned organization, including inherited project/environment capabilities. |
| `organizationAdmin` | Manage organization settings, members, roles, and projects, but is not the owner role. |
| `projectAdmin` | Full access to an owned project, its environments, and project-level features. |
| `secretManager` | Broad secret management without organization/project member administration. |
| `developer` | Work with explicitly granted non-production environments; lacks value-read permission in current catalogue. |
| `deployer` | Trigger and monitor scoped deployments. |
| `viewer` | Read project and secret metadata without revealing values. |
| `auditor` | Read scoped metadata and audit permissions. |
| `billingAdmin` | Read/update organization billing permissions. |
| `organizationCreator` | Create organizations at user scope. |

This list describes role definitions in `authz/rbac.ts`; the list does not
mean a corresponding endpoint exists. For example, there are no mounted
deployment, billing, audit, member-management, or role-management routes in
the current router.

## Route permission map

| Route operation | Permission and scope |
| --- | --- |
| List organizations | `organization:list` at user |
| Create organization | `organization:create` at user |
| Delete organization | `organization:delete` at organization |
| List projects | `project:list` at user |
| Create project | `project:create` at request `orgId` |
| Update/delete project | `project:update` / `project:delete` at project |
| Create environment | `environment:create` at project |
| Rename/delete environment | `environment:rename` / `environment:delete` at environment |
| Create secret | `secret:create` at selected environment |
| List secrets | `secret:list` at project or directly granted secrets |
| Read secret value | `secret:value:read` at secret environment; production also checks `secret:value:read:production` |
| Update secret fields | `secret:key:update` and/or `secret:value:update`, based on submitted fields |
| Delete secret | `secret:delete` at secret environment |
| Create share invitation | Invite and role-assignment checks on each organization/project/secret target |
| Invitation list/respond/manage | `share:invitation:list`, `share:invitation:respond`, `share:invitation:manage` at user |
| Grant list/manage | `share:grant:list`, `share:grant:manage` at user |

## Production-value rule

The standard `secret:value:read` permission is required for every reveal. When
the resolved environment name is `production` (case-insensitive), a second
permission `secret:value:read:production` is required. The `owner` role
contains both; `projectAdmin` and `secretManager` include ordinary value-read
but not the production-specific permission in the current role catalogue.

## Invitation authorization and grants

The `POST /share` middleware validates the organization, role, and resource
IDs. For organization-wide shares (no selected projects or secrets), the
sharer needs both `organization:members:invite` and
`organization:members:role:assign` and must be allowed to assign the selected
role. For each project they need `project:members:invite` and
`project:members:role:assign`; for each secret they need `secret:share`.

The service then:

1. Normalizes/deduplicates recipient email addresses and requires existing
   VaultSync accounts.
2. Confirms all selected resources belong to the supplied organization.
3. Derives the role's permissions, filtering according to organization,
   project/environment, or secret resource type.
4. Creates a pending invitation per recipient with a SHA-256 token hash and
   sends the raw token only in the email URL.
5. On recipient acceptance, creates grants for the invitation's organization,
   project, environment, and secret targets.

Grant updates can select another built-in role and can reduce permissions or
shorten/change expiry, but cannot add permissions beyond those already in the
grant. To expand access, create a new invitation. A grantor can revoke a
single grant; the current revoke operation also accepts an invitation ID and
revokes grants associated with it.

## Important authorization boundaries

- A route can be authenticated but still fail RBAC with HTTP 403.
- Resource-context resolution can fail before permission evaluation: invalid
  IDs yield 400; missing/deleted resources typically yield 404.
- Direct secret grants can authorize selected secret list/value operations
  without granting broad project access.
- The `secret:list` fallback checks direct grants and filters the returned
  records to authorized secret IDs.
- The permission catalogue has platform/global and future-feature entries,
  but there are no current platform-admin assignments or routes implementing
  those features.
- Invitation response endpoints check the current principal's user-level
  permission; service logic additionally matches the invitation recipient
  (or sharer for cancellation).
