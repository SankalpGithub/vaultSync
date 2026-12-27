# VaultSync Backend Product Documentation

This documentation describes the backend that is implemented in this
repository: its product features, HTTP interface, persistence model,
authorization rules, request workflows, operations, and source-code layers.
It is a description of current behavior, not a promise that every permission
or model declared in code has a public endpoint.

## Contents

| Guide | What it explains |
| --- | --- |
| [Product features and workflows](features-and-workflows.md) | Feature behavior, end-to-end flows, Mermaid sequences, decisions, and edge cases. |
| [HTTP API reference](api-reference.md) | Every mounted endpoint, inputs, access controls, success payloads, and common failures. |
| [Data models](data-models.md) | Every Mongoose model, fields, relationships, indexes, and Mermaid ER diagram. |
| [Authorization and sharing](authorization-and-sharing.md) | RBAC scopes, built-in roles, permission checks, invitation lifecycle, and access grants. |
| [Operations and configuration](operations.md) | Environment variables, middleware/startup lifecycle, local run, Docker, and operational caveats. |
| [Source-code reference](source-code-reference.md) | Responsibility and relationships for each backend source module. |

## Product at a glance

VaultSync organizes encrypted configuration values into a hierarchy:

```mermaid
flowchart TD
    U[Account] --> O[Organization]
    O --> P[Project]
    P --> E[Environment]
    E --> S[Secret metadata and encrypted value]
    U --> I[Share invitation]
    I --> G[Scoped access grant]
    G -. grants access to .-> O
    G -. grants access to .-> P
    G -. grants access to .-> E
    G -. grants access to .-> S
```

Users authenticate with a short-lived access JWT and a refresh JWT held in an
HTTP-only cookie. Organization/project ownership and accepted share grants
feed the RBAC checks on protected routes. Secret values are encrypted by the
API with AES-256-GCM before persistence and decrypted only by the value-read
operation.

## How to read these documents

- **Endpoint behavior** is authoritative in [HTTP API reference](api-reference.md).
- **Stored fields and links** are authoritative in [Data models](data-models.md).
- **Authorization** is split between route guards and the permission catalogue;
  see [Authorization and sharing](authorization-and-sharing.md).
- **Known gaps** are called out where they affect the described behavior. These
  docs do not silently paper over current limitations.

## Current feature boundary

Implemented, mounted features: health, sign-up and OTP verification, login and
session management, password reset, organization create/list/delete, project
create/list/update/delete, environment create/rename/delete, secret create,
list, read-value, update, delete, and invitation/grant sharing.

The RBAC catalogue includes additional permissions (for example audit,
integrations, deployments, billing, and custom roles) without corresponding
routes in the current router. Several collaborator/member Mongoose models and
repositories are also present but are not the active invitation mechanism;
the mounted sharing API uses `ShareInvitations` and `AccessGrants`.
