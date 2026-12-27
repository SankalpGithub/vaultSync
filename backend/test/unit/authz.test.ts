import { describe, expect, it } from "vitest";
import {
  canRevealSecretValue,
  hasPermission,
  isBuiltInRbacRole,
  isRbacPermission,
  type RbacCheckContext,
  type RbacPrincipal,
} from "../../src/authz/rbac.js";

const projectContext: RbacCheckContext = {
  targetScope: { type: "project", id: "project-a" },
  scopePath: [
    { type: "organization", id: "organization-a" },
    { type: "project", id: "project-a" },
  ],
};

const environmentContext: RbacCheckContext = {
  targetScope: { type: "environment", id: "environment-a" },
  scopePath: [
    { type: "organization", id: "organization-a" },
    { type: "project", id: "project-a" },
    { type: "environment", id: "environment-a" },
  ],
};

describe("RBAC catalogue", () => {
  it("recognizes only declared built-in roles and permissions", () => {
    expect(isBuiltInRbacRole("viewer")).toBe(true);
    expect(isBuiltInRbacRole("superuser")).toBe(false);
    expect(isRbacPermission("secret:list")).toBe(true);
    expect(isRbacPermission("secret:read:anything")).toBe(false);
  });
});

describe("scoped permission resolution", () => {
  it("applies a project assignment to descendants only when inheritance is enabled", () => {
    const inheritingPrincipal: RbacPrincipal = {
      assignments: [
        {
          role: "projectAdmin",
          scope: { type: "project", id: "project-a" },
          inheritToDescendants: true,
        },
      ],
    };
    const nonInheritingPrincipal: RbacPrincipal = {
      assignments: [
        {
          role: "projectAdmin",
          scope: { type: "project", id: "project-a" },
        },
      ],
    };

    expect(
      hasPermission(inheritingPrincipal, "environment:read", environmentContext),
    ).toBe(true);
    expect(
      hasPermission(nonInheritingPrincipal, "environment:read", environmentContext),
    ).toBe(false);
  });

  it("does not apply an assignment to a different project", () => {
    const principal: RbacPrincipal = {
      assignments: [
        {
          role: "viewer",
          scope: { type: "project", id: "project-a" },
          inheritToDescendants: true,
        },
      ],
    };
    const otherProjectContext: RbacCheckContext = {
      targetScope: { type: "project", id: "project-b" },
      scopePath: [
        { type: "organization", id: "organization-a" },
        { type: "project", id: "project-b" },
      ],
    };

    expect(hasPermission(principal, "project:read", projectContext)).toBe(true);
    expect(
      hasPermission(principal, "project:read", otherProjectContext),
    ).toBe(false);
  });

  it("requires the extra production permission before revealing production values", () => {
    const projectAdmin: RbacPrincipal = {
      assignments: [
        {
          role: "projectAdmin",
          scope: { type: "project", id: "project-a" },
          inheritToDescendants: true,
        },
      ],
    };
    const owner: RbacPrincipal = {
      assignments: [
        {
          role: "owner",
          scope: { type: "organization", id: "organization-a" },
          inheritToDescendants: true,
        },
      ],
    };

    expect(
      canRevealSecretValue(projectAdmin, "development", environmentContext),
    ).toBe(true);
    expect(
      canRevealSecretValue(projectAdmin, "production", environmentContext),
    ).toBe(false);
    expect(
      canRevealSecretValue(owner, "production", environmentContext),
    ).toBe(true);
  });

  it("does not let metadata-only roles reveal secret values", () => {
    const viewer: RbacPrincipal = {
      assignments: [
        {
          role: "viewer",
          scope: { type: "project", id: "project-a" },
          inheritToDescendants: true,
        },
      ],
    };

    expect(hasPermission(viewer, "secret:list", projectContext)).toBe(true);
    expect(
      canRevealSecretValue(viewer, "development", environmentContext),
    ).toBe(false);
  });
});
