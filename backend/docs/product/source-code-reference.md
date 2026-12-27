# Backend Source-Code Reference

This guide maps the TypeScript modules to runtime responsibilities. All paths
are relative to `backend/`. Follow the request direction
**route → middleware → controller → service → repository/model → response**.
The implementation's actual route wiring is the source of truth when comments
or older docs disagree.

## Entry point and application

| File | Responsibility |
| --- | --- |
| `src/server.ts` | Parses configuration through imports, connects MongoDB, and starts Express listening on `PORT`. |
| `src/app.ts` | Creates Express app, installs CORS/JSON/cookie/Helmet/logging middleware, mounts `/api/v1`, then the error handler. |
| `src/constant.ts` | Defines the refresh-cookie name (`refreshToken`). |

## Routes and controllers

| File | Responsibility |
| --- | --- |
| `src/routes/root.routes.ts` | Public health endpoint; mounts auth publicly and organization/project/secret/share routers behind access-token verification. |
| `src/routes/auth.routes.ts` | Authentication route registration, selected Zod validation, and async wrapping. |
| `src/routes/org.routes.ts` | Organization list/create/delete routes and RBAC permissions. |
| `src/routes/project.routes.ts` | Project CRUD and environment operations with validation and RBAC. |
| `src/routes/secret.routes.ts` | Secret list/read/update/delete/create routes and field-sensitive permission checks. |
| `src/routes/share.routes.ts` | Invitation and access-grant routes. |
| `src/controllers/auth.controller.ts` | Reads request body/cookies, calls auth services, sets/clears refresh cookie, and shapes exposed token data. |
| `src/controllers/org.controller.ts` | Extracts user/resource IDs and organization data; forwards to organization service. |
| `src/controllers/project.controller.ts` | Extracts project/environment inputs and calls corresponding services. |
| `src/controllers/secret.controller.ts` | Converts request values and ObjectIds, passes authorized secret IDs, and invokes secret services. |
| `src/controllers/share.controller.ts` | Injects authenticated sharer/recipient identity into invitation, response, and grant operations. |

Controllers translate HTTP state into service calls. Business rules mostly
live in services; cookie handling is intentionally controller-specific.

## Middleware and authorization

| File | Responsibility |
| --- | --- |
| `src/middlewares/auth.middleware.ts` | Verifies bearer access JWT and active session; attaches `userId`/`sessionId`. |
| `src/middlewares/accessValidation.middleware.ts` | Resolves resource scope paths, loads owner/grant assignments, checks permissions, adds production secret-read gate, and filters direct secret list access. |
| `src/middlewares/reqValidator.middleware.ts` | Runs a Zod request schema against body/query/params/headers/cookies and passes validation failures to error handling. |
| `src/middlewares/asycHandler.middleware.ts` | Converts rejected async route handlers to Express `next(error)`. |
| `src/middlewares/errorHandler.middleware.ts` | Logs errors and returns the common error envelope; hides internal 500 messages. |
| `src/middlewares/reqLogger.middleware.ts` | Logs request method, URL, status, elapsed milliseconds, and IP at response completion. |
| `src/middlewares/shareValidation.middleware.ts` | Empty/comment-only legacy placeholder; not mounted. |
| `src/authz/rbac.ts` | Declares scope/permission/role catalogue and pure permission-resolution helpers. |

The full permission and role catalogues are source-defined. Only the
permissions called by mounted routes have active HTTP behavior.

## Feature services

| File | Responsibility |
| --- | --- |
| `src/services/auth/signup.service.ts` | Creates user, verification OTP/email, verifies OTP, activates account, creates session and JWTs. |
| `src/services/auth/login.service.ts` | Looks up user, compares password, creates session and issues tokens. |
| `src/services/auth/refreshToken.service.ts` | Verifies refresh JWT/session, creates new access/refresh JWTs, updates stored hash. |
| `src/services/auth/logout.service.ts` | Revokes one session or all sessions for token user. |
| `src/services/auth/resendOtp.service.ts` | Replaces OTP hash and sends another email (current OTP is fixed in source). |
| `src/services/auth/resetPassword.service.ts` | Issues a reset token/link, validates reset, updates password, clears reset fields, revokes sessions. |
| `src/services/organizations/createOrg.service.ts` | Creates, lists owned/shared organizations, and soft-deletes organizations. |
| `src/services/projects/createProject.service.ts` | Creates/lists/updates and soft-deletes projects; collects shared project visibility. |
| `src/services/projects/projectEnv.service.ts` | Creates/renames/deletes embedded environments and updates secret labels after rename. |
| `src/services/secrets/createSecret.service.ts` | Validates project/environment/key, encrypts values, lists/decrypts/updates/soft-deletes secrets. |
| `src/services/secrets/shareSecret.service.ts` | Present but empty; not used by routes. |
| `src/services/sharing/share.service.ts` | Creates invitations, sends email, accepts/rejects/cancels, lists invitations/grants, modifies/revokes grants. |
| `src/services/sharing/access.service.ts` | Builds active/unexpired grant filters and queries active resource grants. |
| `src/services/mailjet.service.ts` | Sends email through Mailjet, logs success/failure, throws `AppError` on provider failure. |
| `src/services/nodemailer.service.ts` | Entire old Gmail/Nodemailer implementation is commented out; not active. |

## Persistence

| File | Responsibility |
| --- | --- |
| `src/repository/user.repository.ts` | User lookup/create, lookup recipients, email verification, password/reset-field updates. |
| `src/repository/otp.repository.ts` | OTP create/read/delete/update. Current update method ignores its expiry argument. |
| `src/repository/session.repository.ts` | Session create/read/update and active-user session revocation. |
| `src/repository/organization.repository.ts` | Organization name check, create, owner list, soft delete. |
| `src/repository/orgCollaborator.repository.ts` | Legacy collaborator persistence; no active route uses it. |
| `src/repository/project.repository.ts` | Project create/read/list/update/soft-delete and atomic embedded-environment mutations. |
| `src/repository/projectMember.repository.ts` | Legacy project-member persistence; no active route uses it. |
| `src/repository/secret.repository.ts` | Secret uniqueness/read/create/update/soft-delete and environment label migration. |
| `src/repository/secretMember.repository.ts` | Legacy secret-member persistence; no active route uses it. |
| `src/repository/sendShareInvitation.repository.ts` | Creates ShareInvitation documents. |

| File | Mongoose model |
| --- | --- |
| `src/models/user.models.ts` | User |
| `src/models/otp.model.ts` | OTP |
| `src/models/session.model.ts` | Session |
| `src/models/organization.model.ts` | Organization |
| `src/models/orgCollaborator.model.ts` | Legacy organization collaborator |
| `src/models/project.model.ts` | Project with embedded environments |
| `src/models/projectMember.model.ts` | Legacy project member |
| `src/models/secret.model.ts` | Secret |
| `src/models/secretMember.model.ts` | Legacy secret member |
| `src/models/shareInvitation.model.ts` | ShareInvitation |
| `src/models/accessGrant.model.ts` | AccessGrant |

## Validation, configuration, and types

| File | Responsibility |
| --- | --- |
| `src/configs/env.config.ts` | Loads dotenv and parses environment via Zod. |
| `src/configs/db.config.ts` | Opens Mongoose connection and logs/fails process on connection error. |
| `src/validation/env.validation.ts` | Required environment-variable schema and bounds. |
| `src/validation/routes.validation.ts` | Route request schemas for auth, org, project, environment, secret, and invitation creation. |
| `src/validation/schemas.validation.ts` | Shared field validators and reusable pagination/response schemas. |
| `src/validation/requestSchema.ts` | Builds request schemas with strict empty defaults for unspecified body/query/params and loose headers/cookies. |
| `src/types/reqRes.ts` | Shared response envelope and authenticated Express request extension. |
| `src/types/auth.ts` | Zod-inferred registration/login/OTP body types. |
| `src/types/tokenPayload.ts` | Access/refresh JWT payload type. |
| `src/types/models/Iuser.ts` | User interfaces. |
| `src/types/models/Iotp.ts` | OTP interface. |
| `src/types/models/Isession.ts` | Session interface. |
| `src/types/models/Iorganization.ts` | Organization and creation interfaces. |
| `src/types/models/IorgCollaborator.ts` | Legacy organization collaborator interfaces. |
| `src/types/models/Iproject.ts` | Project and embedded-environment interfaces. |
| `src/types/models/IprojectMember.ts` | Legacy project member interfaces. |
| `src/types/models/Isecret.ts` | Secret and creation interfaces. |
| `src/types/models/IsecretMember.ts` | Legacy secret-member interfaces. |
| `src/types/models/IshareInvitation.ts` | Invitation and environment permission interfaces. |

The `ValidationSource` enum in `reqValidator.middleware.ts` is currently
declared but route middleware passes a whole request schema; it is not used to
select one source independently.

## Utilities and templates

| File | Responsibility |
| --- | --- |
| `src/utils/appError.ts` | Error with an HTTP status code. |
| `src/utils/responseHandler.ts` | Writes `{ success, message, data }` with the selected HTTP status. |
| `src/utils/hash.ts` | bcrypt hash/compare and SHA-256 token hashing. |
| `src/utils/encryption.ts` | AES-256-GCM encrypt/decrypt using `SECRET_ENCRYPTION_KEY`. |
| `src/utils/generateOtp.ts` | Generates a cryptographically random numeric OTP (default six digits). |
| `src/utils/logger.ts` | Winston console/file transports and log rotation. |
| `src/templates/otp.template.ts` | HTML verification OTP email template. |
| `src/templates/resetpassword.template.html` | Password-reset email body loaded by the reset service at runtime. |

## Request-to-code examples

### Read a secret value

```mermaid
sequenceDiagram
    participant R as secret.routes
    participant M as accessValidation
    participant C as secret.controller
    participant S as createSecret.service
    participant Repo as secret.repository
    participant DB as Secrets collection
    R->>M: Verify secret:value:read at secret scope
    M->>DB: Resolve secret/project/environment and roles/grants
    M->>C: Continue if permitted
    C->>S: handleGetSecretValue(secretId)
    S->>Repo: getSecretById
    Repo->>DB: Find active record, explicitly select encryptedValue
    S->>S: decryptSecret
    S-->>C: ResponseData with plaintext value
    C-->>R: sendResponse JSON envelope
```

### Create organization

```mermaid
flowchart LR
    Route[POST /org/create] --> Auth[Root access-token middleware]
    Auth --> Validate[Zod body validation]
    Validate --> RBAC[organization:create at user scope]
    RBAC --> Controller[org.controller extracts req.userId]
    Controller --> Service[createOrg service checks duplicate]
    Service --> Repository[organization.repository creates document]
    Repository --> Mongo[(MongoDB)]
    Service --> Response[Success envelope]
```

## Source of truth and extension pattern

When adding a feature, register its route in the appropriate router, apply
authentication and a scope-aware permission, define a Zod schema for every
input, keep HTTP-specific behavior in the controller, place business rules in
a service, and isolate MongoDB operations in a repository or model. Update the
relevant API, model, authorization, workflow, and source-reference docs.
