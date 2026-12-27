# Product Features and Workflows

This guide explains the backend behavior as users and API clients experience
it. Endpoint schemas, exact routes, and response envelopes are in the
[API reference](api-reference.md); persistence fields are in
[Data models](data-models.md).

## Request processing

The Express application accepts JSON and cookies, applies CORS and Helmet,
logs completion, mounts the versioned router, and converts thrown errors into
the common JSON response.

```mermaid
flowchart LR
    A[HTTP request] --> C[CORS]
    C --> J[JSON parser]
    J --> K[Cookie parser]
    K --> H[Helmet]
    H --> L[HTTP completion logger]
    L --> R[/api/v1 router]
    R --> V[Optional Zod validation]
    V --> T[Access JWT check on protected mounts]
    T --> P[RBAC permission check on resource routes]
    P --> Ctl[Controller]
    Ctl --> Svc[Feature service]
    Svc --> Repo[Repository or Mongoose model]
    Repo --> DB[(MongoDB)]
    Ctl --> Resp[Response envelope]
    R -. rejected or thrown error .-> Err[Central error middleware]
    Err --> Resp
```

Not every route uses every stage. For example, `GET /api/v1/health` is public,
and several sharing endpoints do not attach a Zod schema. The router and
source modules determine the actual pipeline.

## Accounts and authentication

### Sign-up and email verification

1. The client submits name, username, email, and password.
2. The service looks for an existing email or username, bcrypt-hashes the
   password, creates an unverified user, generates a six-digit OTP, stores its
   bcrypt hash with a ten-minute expiry, and sends the OTP using Mailjet.
3. The client submits email and OTP.
4. The service loads the OTP by email, checks expiry and bcrypt comparison,
   marks the user verified, deletes the OTP, creates a session, and issues
   access and refresh JWTs.
5. The controller places the refresh token in an HTTP-only cookie and returns
   only the access token in JSON.

```mermaid
sequenceDiagram
    actor Client
    participant API as Auth API
    participant User as User collection
    participant OTP as OTP collection
    participant Mail as Mailjet
    participant Session as Session collection

    Client->>API: POST /auth/sign-up
    API->>User: Find by email or username
    API->>User: Create user with bcrypt password hash
    API->>OTP: Save bcrypt OTP hash and expiry
    API->>Mail: Send verification message
    API-->>Client: 201, verification pending
    Client->>API: POST /auth/verify-otp
    API->>OTP: Find OTP and compare hash
    API->>User: Set isEmailVerified=true
    API->>OTP: Delete consumed OTP
    API->>Session: Create session and save refresh-token hash
    API-->>Client: 200, accessToken + refreshToken cookie
```

Actual limits: signup uses a generated OTP, but resend currently uses the
literal `789012`. The resend repository updates the OTP hash but not its
expiry, even though the service passes a new expiry. Login does not currently
check `isEmailVerified`. See [Known implementation behavior](#known-implementation-behavior).

### Login, refresh, and logout

- Login verifies the bcrypt password, creates a session, issues a 15-minute
  access JWT and a seven-day refresh JWT, and sets the refresh cookie.
- Protected API mounts require `Authorization: Bearer <access-token>`. The
  middleware verifies JWT signature/type and checks that the referenced
  session exists, is active, and belongs to the same user.
- Refresh accepts the refresh cookie, verifies it, checks the session and
  revoke flag, rotates the refresh JWT/hash, and returns a fresh access JWT.
- Logout revokes the session identified by the refresh token. Logout-all
  revokes all active sessions of the token's user.
- Password reset also revokes all active sessions after changing the password.

```mermaid
stateDiagram-v2
    [*] --> Active: login or OTP verification
    Active --> Active: access JWT accepted while session active
    Active --> Active: refresh rotates cookie and access JWT
    Active --> Revoked: logout current session
    Active --> Revoked: logout-all
    Active --> Revoked: password reset
    Revoked --> [*]: protected calls fail with 401
```

Refresh tokens are signed JWTs and their SHA-256 hashes are written to the
session record. The current refresh path does not compare the presented
refresh token hash against that stored hash. It also does not verify the JWT
`type` before using its payload as a refresh token.

### Password reset

`POST /auth/forgot-password` creates a random token, stores only its SHA-256
hash and a 15-minute expiry, and sends a link based on `FRONTEND_URL`.
`POST /auth/reset-password` hashes the presented token, looks up the user,
checks expiry, bcrypt-hashes the new password, clears reset fields, and
revokes sessions. An expired token is rejected. Password-reset templates are
read from `src/templates/resetpassword.template.html` at runtime.

## Organizations and projects

- An account can create organizations. Names are checked against organizations
  owned by that account; visibility is `private` or `internal`.
- Organization listing combines owned organizations with resources reachable
  through active share grants.
- Organization deletion is a soft delete (`isDeleted` and `deletedAt`); the
  organization document and related documents are not hard-deleted here.
- Projects belong to an organization and have an owner, visibility, active
  state, and three default environments: `development`, `staging`, and
  `production`.
- Projects can be created, updated, listed, and soft-deleted. Listing also
  considers project-, organization-, and secret-level grants.
- Environment names are trimmed and stored lowercase. New environments are
  non-default; default environments cannot be renamed or removed.
- Renaming an environment updates the corresponding environment string on
  non-deleted secrets in that project. Deleting an environment removes only
  its embedded project entry; the service does not delete associated secret
  documents.

```mermaid
flowchart TD
    A[Authenticated account] --> OC{Has organization:create?}
    OC -->|No| D403[403 denied]
    OC -->|Yes| O[Create organization]
    O --> PC{Can create project in org?}
    PC -->|No| D403
    PC -->|Yes| P[Create project with default environments]
    P --> E{Environment operation}
    E -->|Create| EC[Normalize name and reject duplicate]
    E -->|Rename| ER{Default environment?}
    ER -->|Yes| EB[400 cannot rename default]
    ER -->|No| RU[Rename and update secret environment labels]
    E -->|Delete| ED{Default environment?}
    ED -->|Yes| DB[400 cannot delete default]
    ED -->|No| DU[Remove embedded environment]
```

## Secrets

### Create

The client sends `projectId`, `key`, `encryptedValue` (despite its name, this
request field is plaintext), and optionally `description` and `environment`.
The service checks the project and environment, checks for an existing
project/environment/key tuple, encrypts the plaintext using AES-256-GCM, then
persists the ciphertext. The default environment is `development`.

### List and reveal

- Listing requires `projectId` as a query parameter. A project/environment
  grant may authorize all project secrets; direct secret grants can instead
  restrict the response to the explicitly authorized secret IDs.
- Listing returns secret documents without the `encryptedValue` field, since
  the Mongoose field is excluded from normal queries.
- Revealing a value is a separate `GET /secret/:secretId`; the value is
  decrypted and returned as `{ "value": "..." }`.
- Revealing a production value additionally requires
  `secret:value:read:production`. `secret:value:read` alone is not sufficient.

### Update and delete

- `PATCH /secret/:secretId` accepts a non-empty `key`, a non-empty plaintext
  `value`, or both. The route checks only the matching key/value permissions.
  Value changes are encrypted before storage; every update increments
  `version` and records `updatedBy`.
- `DELETE /secret/:secretId` is a soft delete. It marks the record deleted and
  stores `deletedAt`/`updatedBy`; no restore route is currently mounted.
- Secret uniqueness is enforced by an index across project, environment, and
  key. Because the index includes soft-deleted records, re-creating a deleted
  key in the same project/environment can hit a MongoDB duplicate-key error.

```mermaid
sequenceDiagram
    actor Client
    participant API
    participant RBAC
    participant Service
    participant DB as MongoDB
    Client->>API: POST /secret/create with plaintext value
    API->>RBAC: Check secret:create at environment scope
    RBAC-->>API: Allow or 403
    API->>Service: Validate project/environment/key
    Service->>Service: AES-256-GCM encrypt
    Service->>DB: Store ciphertext, metadata, version=1
    API-->>Client: 201 secret document
    Client->>API: GET /secret/:id
    API->>RBAC: Check secret:value:read (+ production permission)
    API->>DB: Load ciphertext explicitly
    Service->>Service: Authenticate/decrypt GCM payload
    API-->>Client: 200 { value }
```

## Invitation-based sharing

An authenticated sharer selects existing recipient accounts by email, an
organization, optional projects and secrets, and a built-in role. The API
checks the sharer's invitation and role-assignment permissions, creates one
invitation per recipient, stores only a hash of a random invitation token, and
sends a link. The current request schema exposes organization, project, and
secret targets; it does not accept environment IDs. The invitation/grant
schemas can represent environment targets, and acceptance processes any
environment entries already present on a stored invitation, but the mounted
creation endpoint currently writes an empty environment list.

Recipients can list received invitations, accept/reject, and sharers can list
sent invitations and cancel pending invitations. Accepting creates scoped
access grants for the stored organization/project/secret targets (and stored
environment entries, if any). Grants can be listed, narrowed/updated, or
revoked. Revoking by grant ID also matches the invitation ID and can revoke
all grants created from that invitation.

```mermaid
sequenceDiagram
    actor Sharer
    actor Recipient
    participant API
    participant Authz as RBAC
    participant Inv as ShareInvitations
    participant Grant as AccessGrants
    participant Mail as Mailjet
    Sharer->>API: POST /share (emails, org, resources, role)
    API->>Authz: Check invite + role assignment permissions
    API->>Inv: Create pending invitation per recipient
    API->>Mail: Send invitation URL with raw token
    Recipient->>API: POST /share/invitations/:id/accept?token=...
    API->>Inv: Match recipient, pending status, optional token and expiry
    API->>Inv: Mark accepted
    API->>Grant: Create active grant(s) for scoped resources
    API-->>Recipient: Accepted + accessible project IDs
    Sharer->>API: POST /share/grants/:id/revoke
    API->>Grant: Mark matching grant(s) revoked
```

## Known implementation behavior

These are current code facts, not recommended product behavior:

1. Signup sends a generated OTP; resend uses the fixed OTP `789012`.
2. OTP resend's repository does not update `expiresAt`.
3. Refresh rotates/stores a refresh-token hash but does not compare the
   presented token's hash with the stored hash.
4. Login does not reject an unverified email.
5. Email delivery and database operations are not wrapped in a transaction.
   For example, accepting an invitation marks it accepted before bulk grant
   insertion; a later persistence failure can leave partial state.
6. API controllers return database/Mongoose documents directly in several
   features. Treat server output as implementation-specific; do not assume
   secrets' encrypted fields or internal model details are a stable public
   contract.
7. Some declared models, services, permissions, and repository methods are
   legacy or preparatory; they are not exposed as mounted endpoints.
