# HTTP API Reference

All endpoints are mounted under `/api/v1`. JSON requests use
`Content-Type: application/json`. Successful and handled error responses use
the common envelope below. The HTTP status is set from `statusCode`, but that
field is not included in the JSON body.

```json
{
  "success": true,
  "message": "Result description",
  "data": {}
}
```

When no data is returned, `data` is `null`. Central unhandled errors return
`{ "success": false, "message": "Internal Server Error", "data": null }`.
Validation errors are HTTP 400 and expose the joined Zod issue messages in
`message`. Some service errors return their own status and message.

## Calling conventions

- Protected routes require `Authorization: Bearer <accessToken>`.
- Login, verification, and refresh set the HTTP-only `refreshToken` cookie.
  Use browser `credentials: "include"` (or equivalent) for cookie-based flows.
- Refresh and logout cookies are `SameSite=Strict`, `HttpOnly`, and `Secure`
  only in production; maximum age is seven days.
- The access token is returned in JSON; refresh tokens are not returned in
  JSON by controllers.
- Request fields validated by strict Zod objects reject unknown properties.
- Only the routes explicitly identified below have route-level Zod schemas.
  Other path/query/body handling is as implemented by their controller/service.

## Health

### `GET /health`

Public liveness response. No body.

```json
{
  "success": true,
  "message": "Service is healthy",
  "data": {
    "status": "ok",
    "timestamp": "2026-01-01T00:00:00.000Z"
  }
}
```

## Authentication — `/auth`

### `POST /auth/sign-up`

Public. Strict JSON body:

| Field | Type | Constraints |
| --- | --- | --- |
| `name` | string | 2–100 characters |
| `username` | string | 3–50 characters; letters, digits, `_`, `-` |
| `email` | string | Valid email |
| `password` | string | At least 8 characters |

Creates an unverified user, stores an OTP hash, sends the OTP email, and
returns HTTP 201:

```json
{ "success": true, "message": "Verification Email Send Successfully", "data": null }
```

Duplicate email/username returns 409. Validation or persistence/email errors
follow the common error behavior.

### `POST /auth/verify-otp`

Public. Strict JSON body: `email` (valid email), `otp` (exactly six digits).
Successful verification creates a session and returns HTTP 200; it also sets
the refresh cookie:

```json
{ "success": true, "message": "OTP verify successfully", "data": { "accessToken": "<jwt>" } }
```

Missing OTP, expired OTP, or mismatch returns 404 with `User otp not found`,
`OTP Expired`, or `Invalid OTP`. Client IP and User-Agent are stored on the
session.

### `POST /auth/resend-otp`

Public. Strict body: `{ "email": "<valid email>" }`. Returns HTTP 200:

```json
{ "success": true, "message": "Otp resend successfully", "data": {} }
```

No OTP record returns 404. Current implementation resends the literal OTP
`789012`; the reported new expiry is not persisted by the repository.

### `POST /auth/login`

Public. Strict body: `email` (valid email), `password` (string; no minimum
length at this endpoint). On success, sets refresh cookie and returns HTTP 200:

```json
{ "success": true, "message": "Login successfully", "data": { "accessToken": "<jwt>" } }
```

Unknown email returns 404; wrong password returns 401. The service does not
currently require `isEmailVerified=true`.

### `GET /auth/refresh-token`

Public route; reads `refreshToken` cookie. On success rotates the cookie and
returns HTTP 200:

```json
{ "success": true, "message": "access token generated successfully", "data": { "accessToken": "<jwt>" } }
```

Missing cookie returns HTTP 401 with `success: true` and message
`Unauthorize user (refresh token not found)` (this is the controller's current
response, despite being an error). Invalid, expired, inactive, or
unknown-session tokens return HTTP 401 with `success: false`.
The route does not attach the declared refresh-token validation middleware;
the controller performs a missing-cookie check itself.

### `GET /auth/logout`

Public route guarded by a cookie validation schema. Reads `refreshToken`,
revokes the identified session, clears the cookie, and returns HTTP 200:

```json
{ "success": true, "message": "Logout successfully", "data": null }
```

Because cookie validation runs before the controller, a missing cookie
returns HTTP 400 with a Zod validation message (not the controller's 401
fallback). Token verification failures flow to the central error middleware.

### `GET /auth/logout-all`

Public route in the router (no access-token middleware). Reads and verifies
the refresh cookie, revokes all active sessions for its user, clears the
cookie, and returns HTTP 200:

```json
{ "success": true, "message": "Logout successfully from all devices", "data": null }
```

Missing cookie returns HTTP 401 with `success: true` and message
`Unauthorize user (refresh token not found)`. Despite route comments, it does
not use a bearer access token.

### `POST /auth/forgot-password`

Public. Strict body: `{ "email": "<valid email>" }`. Creates a reset token
hash with 15-minute expiry and emails a frontend link. Success is HTTP 201:

```json
{ "success": true, "message": "Reset Password Email Send Successfully", "data": null }
```

Unknown user returns 404. The response currently distinguishes unknown
accounts.

### `POST /auth/reset-password`

Public. Strict body:

| Field | Type | Constraints |
| --- | --- | --- |
| `token` | string | Required |
| `newPassword` | string | At least 8 characters |

Success changes the password, clears reset fields, revokes active sessions,
and returns HTTP 201:

```json
{ "success": true, "message": "Password Reset Successfully", "data": null }
```

Unknown or expired token returns HTTP 404. The current service logs the
SHA-256 reset-token hash to stdout; avoid treating current logs as
credential-safe.

## Organizations — `/org`

All routes require an access token and a route-level RBAC permission.

### `GET /org/`

Requires `organization:list` at user scope. No request body. Returns HTTP 200
with owned organizations and organizations discoverable through active grants:

```json
{ "success": true, "message": "Organizations fetched successfully", "data": ["<organization document>", "..."] }
```

### `POST /org/create`

Requires `organization:create` at user scope. Strict body:

| Field | Type | Constraints |
| --- | --- | --- |
| `name` | string | 2–100 characters |
| `description` | string | Optional, max 500 characters |
| `visibility` | string | Optional `private` or `internal`; service default is `private` |

Success returns HTTP 200 with `data: null`. Duplicate owned name returns
HTTP 400.

### `DELETE /org/:organizationId`

Requires `organization:delete` at the target organization scope. No body.
Soft-deletes the organization and returns HTTP 200 with the updated organization
document. Missing/deleted organization returns 404. The path value is checked
as a MongoDB ObjectId by the authorization context.

## Projects and environments — `/project`

All routes require an access token and the route-specific permission shown.

### `GET /project/`

Requires `project:list` at user scope. Returns HTTP 200 with owned projects and
projects discoverable through active grants:

```json
{ "success": true, "message": "Projects fetched successfully", "data": ["<project document>", "..."] }
```

### `POST /project/create`

Requires `project:create` at the `orgId` organization scope. Strict body:
`name` (2–100 characters), `orgId` (24-hex ObjectId), optional `description`
(max 500), and optional `visibility` (`private` or `internal`).
Success returns HTTP 200 with `data: null`. Duplicate name in the owner's
organization returns 400.

### `PATCH /project/:projectId`

Requires `project:update` at project scope. Strict path ObjectId and body:
required `name`, optional `description` (max 500), required `visibility`
(`private` or `internal`). Returns HTTP 200 with the updated project document.
Unknown/deleted project returns 404; duplicate name returns 400.

### `DELETE /project/:projectId`

Requires `project:delete` at project scope. Soft-deletes the project. Returns
HTTP 200 with the updated project document; unknown/deleted project returns
404.

### `POST /project/:projectId/environments`

Requires `environment:create` at project scope. Strict body:
`{ "name": "<1–50 characters>" }`; route validates project ObjectId. Names are
lowercased. Success returns HTTP 201 with the embedded environment object.
Duplicate name returns 409; missing project returns 404.

### `PATCH /project/:projectId/environments/:environmentId`

Requires `environment:rename` at environment scope. Strict project and
environment ObjectIds; strict body `{ "name": "<1–50 characters>" }`. Returns
HTTP 200 with the updated environment. Default environment returns 400,
duplicate name 409, missing environment/project 404. Associated non-deleted
secret environment labels are updated.

### `DELETE /project/:projectId/environments/:environmentId`

Requires `environment:delete` at environment scope. Strict project and
environment ObjectIds; no body schema. Returns HTTP 200 with `data: null`.
Default environment returns 400; missing project/environment returns 404.
Secret documents are not deleted or relabeled by this operation.

## Secrets — `/secret`

All routes require a bearer access token and RBAC authorization.

### `GET /secret/?projectId=<ObjectId>`

Requires `secret:list` in the project or authorized direct secret scope.
`projectId` must be a non-empty string and valid ObjectId in authorization
middleware. Returns HTTP 200 with non-deleted secret documents sorted by key.
`encryptedValue` is excluded from normal Mongoose reads. A user with only
direct secret grants receives only the explicitly authorized records.

```json
{ "success": true, "message": "Secrets fetched successfully", "data": ["<secret metadata>", "..."] }
```

### `POST /secret/create`

Requires `secret:create` at the requested environment scope. Strict body:

| Field | Type | Constraints |
| --- | --- | --- |
| `projectId` | string | 24-hex ObjectId |
| `key` | string | Trimmed, non-empty |
| `description` | string | Optional, max 500 characters |
| `encryptedValue` | string | Required; send plaintext and the service encrypts it |
| `environment` | string | Optional, trimmed, 1–50 chars; defaults to `development` |

Success returns HTTP 201 with the created Mongoose document. A missing project
returns 404, unavailable environment 400, and duplicate active key 409. The
secret model has a unique index covering project/environment/key, including
soft-deleted records.

### `GET /secret/:secretId`

Requires `secret:value:read`; production additionally requires
`secret:value:read:production`. Returns HTTP 200:

```json
{ "success": true, "message": "Secret value fetched successfully", "data": { "value": "<decrypted plaintext>" } }
```

Missing/deleted secret returns 404.

### `PATCH /secret/:secretId`

Requires `secret:key:update` if `key` is present and
`secret:value:update` if `value` is present. Strict path ObjectId and body:
optional non-empty `key`, optional non-empty plaintext `value`; at least one
must be supplied. Returns HTTP 200 with the updated secret document (normally
without `encryptedValue`, due to query selection). Duplicate key returns 409;
missing/deleted secret returns 404.

### `DELETE /secret/:secretId`

Requires `secret:delete` at the secret's environment scope. No body. Soft
deletes and returns HTTP 200 with `data: null`; missing/deleted secret returns
404.

## Sharing — `/share`

All routes require an access token. Route permissions are in the table;
the invitation creation route additionally checks the sharer's ability to
invite and assign the selected role for each resource.

### `POST /share`

Requires invite and role-assignment permissions for selected organization,
project, and secret scopes. Body validation is strict:

| Field | Type | Constraints |
| --- | --- | --- |
| `recipientEmails` | string[] | At least one valid email; normalized and deduplicated |
| `orgId` | string | 24-hex ObjectId |
| `projectId` | string[] | ObjectIds; optional, defaults to `[]` |
| `secretId` | string[] | ObjectIds; optional, defaults to `[]` |
| `role` | string | Non-empty; service requires a built-in role |

All recipient accounts must already exist. Every selected project and secret
must belong to the supplied organization. One pending invitation is created
per distinct recipient; email contains a link to the frontend. Returns HTTP
201:

```json
{
  "success": true,
  "message": "Share invitation created and sent",
  "data": {
    "invitations": [
      { "invitationId": "<ObjectId>", "recipientEmail": "user@example.com", "status": "pending" }
    ]
  }
}
```

Unknown recipients return 404. Invalid resource relations return 400/404.
Email failure is surfaced as HTTP 500; invitations created before a later
failure may remain persisted.

The current request does not accept environment IDs; the invitation's
environment target array is empty for invitations created through this route.

### `GET /share/invitations/received?status=<status>`

Requires `share:invitation:list` at user scope. Optional `status` is passed to
MongoDB without route-level Zod validation. Returns HTTP 200 with invitations
for the current recipient, newest first. Available model statuses:
`pending`, `accepted`, `rejected`, `revoked`, `expired`, `cancelled`.

### `GET /share/invitations/sent?status=<status>`

Requires `share:invitation:list` at user scope. Optional status behavior is
the same as received. Returns current user's sent invitations newest first.

### `POST /share/invitations/:invitationId/accept?token=<token>`

Requires `share:invitation:respond` at user scope. Current user's pending
invitation is accepted; `token` is optional in the route implementation, but
if supplied it must match the stored SHA-256 hash. Expired invitation is
marked expired and returns 410. Success returns HTTP 200:

```json
{
  "success": true,
  "message": "Invitation accepted",
  "data": {
    "invitationId": "<ObjectId>",
    "projectIds": ["<ObjectId>"],
    "secretProjectIds": ["<ObjectId>"]
  }
}
```

Missing/already-responded invitation returns 404; invalid supplied token
returns 403.

### `POST /share/invitations/:invitationId/reject`

Requires `share:invitation:respond` at user scope. No body. Marks the current
user's pending invitation rejected. Returns HTTP 200 with
`{ "invitationId": "<ObjectId>" }`; missing or already-responded invitation
returns 404.

### `POST /share/invitations/:invitationId/cancel`

Requires `share:invitation:manage` at user scope. No body. Sharer cancels a
pending invitation. Returns HTTP 200 with `invitationId`; missing pending
invitation returns 404.

### `GET /share/grants?resourceType=<type>&resourceId=<ObjectId>`

Requires `share:grant:list` at user scope. Optional filters are not validated
by route-level Zod. Returns grants where the caller is either grantee or
grantor, newest first. Resource types are `organization`, `project`,
`environment`, `secret`.

### `PATCH /share/grants/:grantId`

Requires `share:grant:manage` at user scope. Body is checked manually by the
service (there is no route Zod schema):

| Field | Type | Behavior |
| --- | --- | --- |
| `role` | string | Optional built-in role; resulting grant permissions are narrowed to existing permissions |
| `permissions` | string[] | Optional subset of the existing allowed grant permissions; cannot add access |
| `expiresAt` | string or `null` | Optional valid date or no expiry |

Only the grantor can modify an active grant. Returns HTTP 200 with the updated
grant document. Invalid ID/input or attempt to add permissions returns 400;
missing/unmanageable grant returns 404.

### `POST /share/grants/:grantId/revoke`

Requires `share:grant:manage` at user scope. No body. Marks the grant revoked.
The implementation also matches grants by `invitationId`, so passing an
invitation ID revokes its grants. Returns HTTP 200 with `data: null`; unknown
or unmanageable value returns 404.

## Validation and authorization caveats

- RBAC middleware verifies object IDs and resource existence before checking
  most resource permissions. Failure statuses: 400 for malformed IDs, 404
  missing resource, 401 missing/invalid session, 403 insufficient permission.
- Not every request field has route-level validation. The share list/filter
  routes and several invitation action routes rely on downstream code.
- Service-returned errors and thrown errors both use the same outer envelope,
  but messages/status codes are not fully uniform.
- Some controller comments disagree with the actual HTTP verb; this table
  follows the route registrations.
