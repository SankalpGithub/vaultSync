import type { Response } from "express";
import jwt from "jsonwebtoken";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthRequest } from "../../src/types/reqRes.js";
import type { ItokenPayload } from "../../src/types/tokenPayload.js";

const mocks = vi.hoisted(() => ({
  findSession: vi.fn(),
}));

vi.mock("../../src/models/session.model.js", () => ({
  sessionModel: {
    findById: mocks.findSession,
  },
}));

import { verifyAccessToken } from "../../src/middlewares/auth.middleware.js";
import { AppError } from "../../src/utils/appError.js";
import { env } from "../../src/configs/env.config.js";

beforeEach(() => {
  vi.clearAllMocks();
});

const runMiddleware = async (authorization?: string) => {
  const req = {
    headers: authorization ? { authorization } : {},
  } as AuthRequest;

  const error = await new Promise<unknown>((resolve) => {
    verifyAccessToken(req, {} as Response, (nextError?: unknown) => {
      resolve(nextError);
    });
  });

  return { req, error };
};

const accessToken = (
  userId: string,
  sessionId: string,
  type: "access" | "refresh" = "access",
) =>
  jwt.sign(
    { userId, sessionId, type } satisfies ItokenPayload,
    env.JWT_SECRET,
    { expiresIn: "5m" },
  );

describe("verifyAccessToken middleware", () => {
  it("rejects a request without a Bearer token", async () => {
    const { error } = await runMiddleware();

    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ statusCode: 401, message: "Access token is required" });
    expect(mocks.findSession).not.toHaveBeenCalled();
  });

  it("rejects a refresh token presented as an access token", async () => {
    const token = accessToken("user-a", "session-a", "refresh");

    const { error } = await runMiddleware(`Bearer ${token}`);

    expect(error).toMatchObject({
      statusCode: 401,
      message: "Invalid token type. Expected access token",
    });
    expect(mocks.findSession).not.toHaveBeenCalled();
  });

  it("rejects an expired access token before loading its session", async () => {
    const token = jwt.sign(
      {
        userId: "user-a",
        sessionId: "session-a",
        type: "access",
      } satisfies ItokenPayload,
      env.JWT_SECRET,
      { expiresIn: "-1s" },
    );

    const { error } = await runMiddleware(`Bearer ${token}`);

    expect(error).toMatchObject({ statusCode: 401 });
    expect(mocks.findSession).not.toHaveBeenCalled();
  });

  it("rejects a revoked session", async () => {
    const token = accessToken("user-a", "session-a");
    mocks.findSession.mockResolvedValue({ revoke: true });

    const { error } = await runMiddleware(`Bearer ${token}`);

    expect(error).toMatchObject({
      statusCode: 401,
      message: "Session has been revoked",
    });
  });

  it("rejects a session owned by a different user", async () => {
    const token = accessToken("user-a", "session-a");
    mocks.findSession.mockResolvedValue({
      revoke: false,
      userId: { toString: () => "user-b" },
    });

    const { error } = await runMiddleware(`Bearer ${token}`);

    expect(error).toMatchObject({
      statusCode: 401,
      message: "Session does not belong to this user",
    });
  });

  it("attaches the authenticated user and session for a valid active session", async () => {
    const token = accessToken("user-a", "session-a");
    mocks.findSession.mockResolvedValue({
      revoke: false,
      userId: { toString: () => "user-a" },
    });

    const { req, error } = await runMiddleware(`Bearer ${token}`);

    expect(error).toBeUndefined();
    expect(req.userId).toBe("user-a");
    expect(req.sessionId).toBe("session-a");
  });
});
