# MongoDB Data Models

The backend uses Mongoose schemas. Unless noted otherwise, schema options
enable `createdAt` and `updatedAt` timestamps. ObjectId references are logical
relationships; this code does not rely on Mongoose `populate()` for the
documented API flows.

## Relationship diagram

```mermaid
erDiagram
    USER ||--o{ SESSION : has
    USER ||--o{ OTP : verifies
    USER ||--o{ ORGANIZATION : owns
    ORGANIZATION ||--o{ PROJECT : contains
    USER ||--o{ PROJECT : owns
    PROJECT ||--o{ ENVIRONMENT : embeds
    PROJECT ||--o{ SECRET : contains
    USER ||--o{ SECRET : creates
    USER ||--o{ SHARE_INVITATION : sends
    USER ||--o{ SHARE_INVITATION : receives
    ORGANIZATION ||--o{ SHARE_INVITATION : scopes
    SHARE_INVITATION ||--o{ ACCESS_GRANT : produces
    USER ||--o{ ACCESS_GRANT : receives
    USER ||--o{ ACCESS_GRANT : grants
    PROJECT o|--o{ ACCESS_GRANT : contextualizes
    ORGANIZATION ||--o{ ORG_COLLABORATOR : legacy_access
    PROJECT ||--o{ PROJECT_MEMBER : legacy_access
    SECRET ||--o{ SECRET_MEMBER : legacy_access
```

`AccessGrant.resourceId` is polymorphic: its model depends on `resourceType`.
`Environment` is an embedded project subdocument, not an independent collection.

## Model catalogue

### User — `User`

Fields: `name` (required), `username` (required), `email` (required, unique),
`passwordHash` (required), `hashResetPasswordToken` (nullable), 
`passwordResetExpires` (nullable date), `isEmailVerified` (default false),
timestamps.

Passwords are bcrypt hashes. Password-reset token material is a SHA-256 hash.
There is a unique email index from `unique: true`; username is not declared
unique in this schema even though signup checks for an existing username.

### OTP — `otps`

Fields: `userId` (User ref), `email`, `otpHash`, `purpose` (`email_verification`
or `password_reset`), `expiresAt`, `isUsed` (default false), timestamps.

The active signup flow stores bcrypt OTP hashes and deletes an OTP after
successful verification. The schema has no TTL index, and the password-reset
flow uses user fields rather than this OTP collection.

### Session — `sessions`

Fields: `userId` (User ref), `refreshTokenHash`, `ip`, `userAgent`, `revoke`
(default false), timestamps.

The session is checked during access-token authorization. Logout and
password-reset workflows set `revoke=true`; session cleanup/expiry is not
automated by a TTL index.

### Organization — `Organizations`

Fields: `name`, nullable `description`, `ownerId` (User ref), `members` (User
refs, default empty), `visibility` (`private` or `internal`, default private),
`lastModifiedBy` (nullable User ref), `isDeleted` (false by default),
`deletedAt` (nullable), timestamps.

Indexes: `{ ownerId, isDeleted }`, `{ visibility, isDeleted }`. Deletion in
the mounted API is soft deletion.

### Organization collaborator — `OrgCollaborators` (legacy)

Fields: `orgId`, `sharerId`, `recipientId` (refs), `role`, `permissions`,
`status` (`pending`, `active`, `revoked`), `invitationStatus` (`pending`,
`accept`, `reject`), `invitedAt`, `acceptedAt`, `expiresAt`, timestamps.

Indexes: `{ orgId, recipientId }`, `{ sharerId, recipientId }`,
`{ status, invitationStatus }`. This model/repository is not used by the
mounted share API.

### Project — `Projects`

Fields: `name`, nullable `description`, `ownerId` (User ref), `orgId`
(Organization ref), `status` (`active` or `archived`, default active),
`members` (User refs), `visibility`, embedded `environments`, `lastModifiedBy`,
`isDeleted`, `deletedAt`, timestamps.

Each environment has `_id`, lowercase/trimmed `name`, and `isDefault`.
New projects receive default `development`, `staging`, and `production`
environments, each marked default.

Indexes: `{ orgId, isDeleted }`, `{ ownerId, isDeleted }`,
`{ status, isDeleted }`.

### Project member — `ProjectMembers` (legacy)

Fields: `projectId`, `sharerId`, `recipientId` (refs), `role`, `permissions`,
an `environment` array of `{ envId, permissions }`, `status` (`pending`,
`active`, `revoked`), `invitedAt`, `acceptedAt`, `expiresAt`, timestamps.

Indexes: `{ projectId, recipientId }`, `{ sharerId, recipientId }`,
`{ status }`. Not used by the active invitation/grant path.

### Secret — `Secrets`

Fields: `projectId` (Project ref), `key`, nullable `description`,
`encryptedValue` (required, `select: false`), `environment`, `version` (min 1,
default 1), `createdBy` (User ref), nullable `updatedBy` (User ref),
`isDeleted`, `deletedAt`, timestamps.

Indexes: unique `{ projectId, environment, key }` and `{ projectId, isDeleted }`.
Secret values use AES-256-GCM and are stored as three base64url components
separated by periods: IV, authentication tag, ciphertext. The unique index
also covers soft-deleted documents.

### Secret member — `SecretMembers` (legacy)

Fields: `secretId`, `sharerId`, `recipientId` (refs), `permissions`, `status`
(`pending`, `active`, `revoked`), `invitedAt`, `acceptedAt`, `expiresAt`,
timestamps.

Indexes: `{ secretId, recipientId }`, `{ sharerId, recipientId }`, `{ status }`.
Not used by the active share API.

### Share invitation — `ShareInvitations`

Fields: `sharerId`, `recipientId` (User refs), normalized `recipientEmail`,
`tokenHash` (excluded by default from reads), status (`pending`, `accepted`,
`rejected`, `revoked`, `expired`, `cancelled`), `respondedAt`, `revokedAt`,
`orgId`, `orgPermissions`, `projectId[]`, `projectPermissions`, embedded
`environment[]` entries (`envId`, `permissions`), `secretId[]`,
`secretPermission`, `role`, `message`, `expiresAt`, timestamps.

The raw random invitation token appears only in the email URL; a SHA-256 hash
is stored. The schema does not define an expiry TTL index.

### Access grant — `AccessGrants`

Fields: `invitationId`, `userId` (grantee), `grantedBy` (User refs),
`resourceType` (`organization`, `project`, `environment`, `secret`),
polymorphic `resourceId`, optional `projectId`, `role`, `permissions`,
`status` (`active`, `revoked`), `acceptedAt`, `expiresAt`, `revokedAt`,
`revokedBy`, timestamps.

Indexes: unique `{ invitationId, userId, resourceType, resourceId }`,
`{ userId, status, resourceType }`, `{ grantedBy, status }`. Authorization
queries consider active grants whose expiry is null or in the future.

## Model lineage and active usage

```mermaid
flowchart LR
    U[User] -->|owns| O[Organization]
    O -->|contains| P[Project]
    P -->|embeds| E[Environment]
    P -->|contains| S[Secret]
    U -->|sends / receives| I[ShareInvitation]
    I -->|acceptance creates| G[AccessGrant]
    G -->|scoped role and permissions| Resource[Organization / Project / Environment / Secret]
    Legacy[OrgCollaborator / ProjectMember / SecretMember] -. declared but not active .-> Access[Mounted sharing authorization]
```

`OrgCollaborators`, `ProjectMembers`, and `SecretMembers` remain in the
codebase with repositories, but active permission resolution reads
`AccessGrants`. No public CRUD route currently exposes those legacy models.

## Soft deletion and consistency behavior

- Organizations, projects, and secrets are marked deleted instead of removed.
- Project/environment deletion does not cascade through secrets.
- Renaming an environment updates secret environment strings separately from
  updating the project document; the two writes are not transactional.
- Accepting an invitation changes invitation status and then inserts grants;
  those writes are not transactional.
- Unique secret key index includes deleted rows, so a deleted key can prevent
  creating a replacement with the same project/environment/key.
