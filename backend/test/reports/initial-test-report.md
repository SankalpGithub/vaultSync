# Initial Backend Test Report

**Scope:** Approved first phase — utilities, authentication, and authorization.  
**Execution:** `pnpm test:coverage` from `backend/`.  
**Environment:** Vitest/Node, synthetic test configuration, mocked
repositories/session model/email; no database or real email provider used.

## Executive summary

| Result | Count |
| --- | ---: |
| Test files | 4 passed |
| Tests | 25 passed |
| Failed | 0 |
| Skipped | 0 |
| Overall | Passed for this phase |

This is not a full backend test certification. Integration tests, endpoint
tests, MongoDB behavior, load testing, deployment checks, and OWASP tooling
were not run.

## Test areas

| Module | Executed scenarios | Result |
| --- | --- | --- |
| Utility hashing | bcrypt match/mismatch; deterministic SHA-256 token digest | Passed |
| Secret encryption | UTF-8 round trip; randomized IV; malformed/tampered ciphertext; wrong key | Passed |
| OTP utility | Six-digit numeric output and bounds | Passed |
| Authentication services | Signup and hashed OTP email; duplicate registration; OTP verification/expiry; valid and invalid login; refresh rotation; revoked session | Passed |
| Access-token middleware | Missing bearer token; refresh token rejected as access; expired token; revoked session; session/user mismatch; valid identity attachment | Passed |
| RBAC | Role/permission validation; scope inheritance; cross-project denial; production reveal rule; viewer metadata/value boundary | Passed |

Auth persistence calls and email delivery are mocked. These tests exercise
service decisions and the values passed to persistence boundaries, but do not
verify actual Mongoose writes, HTTP cookie behavior, or outbound email.

## Coverage

Coverage was collected only for the four explicitly included modules. V8
coverage output from the JSON summary:

| Module | Statements | Branches | Functions | Lines |
| --- | ---: | ---: | ---: | ---: |
| `src/utils/encryption.ts` | 100% (18/18) | 100% (5/5) | 100% (4/4) | 100% (17/17) |
| `src/utils/generateOtp.ts` | 100% (4/4) | 100% (1/1) | 100% (1/1) | 100% (4/4) |
| `src/utils/hash.ts` | 100% (9/9) | 100% (0/0) | 100% (3/3) | 100% (9/9) |
| `src/authz/rbac.ts` | 78.04% (32/41) | 86.36% (19/22) | 58.82% (10/17) | 81.57% (31/38) |
| **Included-module aggregate** | **87.5% (63/72)** | **89.28% (25/28)** | **72% (18/25)** | **89.7% (61/68)** |

These are not whole-project coverage percentages. Most RBAC catalogue helpers,
custom-permission assignments, and exceptional scope/context branches remain
untested.

HTML details and machine-readable coverage are generated at
`test/reports/coverage/`; those generated reports are local build outputs and
are not part of this committed report.

## Failures and bugs

No application test failures remain in the final run. An early version of the
wrong-encryption-key test changed `process.env`, but the application reads the
already-parsed `env` object. The test setup was corrected to change the
configuration object used by the encryption utility; this was a test
assumption issue, not an application defect.

These tests do not establish that the current OTP resend behavior, refresh
token hash validation, email verification enforcement at login, or other
known caveats are correct. See
[feature workflows](../../docs/product/features-and-workflows.md#known-implementation-behavior).

## Priority next steps

1. **High — isolated integration/API setup:** add Supertest and MongoDB Memory
   Server; exercise route authentication, validation, status/envelope shapes,
   session persistence, resource scoping, and soft-delete/index behavior.
2. **High — authorization breadth:** test sharing acceptance/rejection/
   cancellation, grant expiry/revocation, direct secret grants, organization
   and project ownership, and cross-tenant access through actual routes.
3. **High — cookie and account boundaries:** verify refresh cookie flags,
   logout/logout-all behavior, password-reset session revocation, unverified
   login behavior, OTP reuse, and expired JWT behavior.
4. **Medium — external service failures:** test email provider failures and
   database failure handling without contacting real services.
5. **Medium — broader coverage:** exercise currently uncovered branches in
   RBAC role assignment and context resolution before using coverage as a
   regression gate.
6. **Separate approval — security/performance/deployment:** use isolated,
   non-production targets for ZAP, k6, dependency auditing, Docker/runtime,
   and shutdown/restart tests. None was run in this phase.
