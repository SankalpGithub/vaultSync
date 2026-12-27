import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findUser: vi.fn(),
  createUser: vi.fn(),
  updateUserEmailverifyStatus: vi.fn(),
  insertOtp: vi.fn(),
  findOtp: vi.fn(),
  deleteOtp: vi.fn(),
  createSession: vi.fn(),
  findSession: vi.fn(),
  updateSession: vi.fn(),
  updateUserSessions: vi.fn(),
  sendEmail: vi.fn(),
}));

vi.mock("../../src/repository/user.repository.js", () => ({
  UserRepository: {
    findUser: mocks.findUser,
    createUser: mocks.createUser,
    updateUserEmailverifyStatus: mocks.updateUserEmailverifyStatus,
  },
}));

vi.mock("../../src/repository/otp.repository.js", () => ({
  otpRepository: {
    insertOtp: mocks.insertOtp,
    findOtp: mocks.findOtp,
    deleteOtp: mocks.deleteOtp,
  },
}));

vi.mock("../../src/repository/session.repository.js", () => ({
  sessionRepository: {
    createSession: mocks.createSession,
    findSession: mocks.findSession,
    updateSession: mocks.updateSession,
    updateUserSessions: mocks.updateUserSessions,
  },
}));

vi.mock("../../src/services/mailjet.service.js", () => ({
  sendEmail: mocks.sendEmail,
}));

import { handleLogin } from "../../src/services/auth/login.service.js";
import {
  handleVerifyOtp,
  register,
} from "../../src/services/auth/signup.service.js";
import { handleRefreshToken } from "../../src/services/auth/refreshToken.service.js";
import { compareHash, createHash } from "../../src/utils/hash.js";
import jwt from "jsonwebtoken";
import { env } from "../../src/configs/env.config.js";
import type { ItokenPayload } from "../../src/types/tokenPayload.js";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sendEmail.mockResolvedValue({ Messages: [{ Status: "success" }] });
  mocks.insertOtp.mockResolvedValue({});
  mocks.updateUserEmailverifyStatus.mockResolvedValue({});
  mocks.deleteOtp.mockResolvedValue({});
  mocks.updateSession.mockResolvedValue({});
});

describe("signup and OTP verification", () => {
  it("creates a user, stores only a hashed OTP, and emails the generated code", async () => {
    const userId = new Types.ObjectId();
    const startedAt = Date.now();
    mocks.findUser.mockResolvedValue(null);
    mocks.createUser.mockResolvedValue({ _id: userId });

    const result = await register({
      name: "Ada Lovelace",
      username: "ada",
      email: "ada@example.com",
      password: "correct-horse-battery",
    });

    expect(result).toMatchObject({
      success: true,
      message: "Verification Email Send Successfully",
      statusCode: 201,
      data: null,
    });
    expect(mocks.createUser).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Ada Lovelace",
        username: "ada",
        email: "ada@example.com",
      }),
    );

    const savedOtp = mocks.insertOtp.mock.calls[0]?.[0];
    expect(savedOtp).toMatchObject({
      userId,
      email: "ada@example.com",
      purpose: "email_verification",
    });
    expect(savedOtp.otpHash).not.toMatch(/^\d{6}$/);
    expect(savedOtp.expiresAt.getTime()).toBeGreaterThanOrEqual(
      startedAt + 9 * 60 * 1000,
    );
    expect(savedOtp.expiresAt.getTime()).toBeLessThanOrEqual(
      Date.now() + 10 * 60 * 1000,
    );

    const emailText = String(mocks.sendEmail.mock.calls[0]?.[2]);
    const otp = emailText.match(/\b\d{6}\b/)?.[0];
    expect(otp).toBeDefined();
    await expect(compareHash(otp!, savedOtp.otpHash)).resolves.toBe(true);
  });

  it("rejects duplicate users without creating an account or sending mail", async () => {
    mocks.findUser.mockResolvedValue({ _id: new Types.ObjectId() });

    const result = await register({
      name: "Ada Lovelace",
      username: "ada",
      email: "ada@example.com",
      password: "correct-horse-battery",
    });

    expect(result).toMatchObject({
      success: false,
      message: "User Already Exist",
      statusCode: 409,
    });
    expect(mocks.createUser).not.toHaveBeenCalled();
    expect(mocks.insertOtp).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("activates a verified account, consumes the OTP, and creates a session", async () => {
    const userId = new Types.ObjectId();
    const otpHash = await createHash("123456");
    mocks.findOtp.mockResolvedValue({
      id: "otp-id",
      userId,
      expiresAt: new Date(Date.now() + 60_000),
      otpHash,
    });
    mocks.createSession.mockResolvedValue({ id: "session-id" });

    const result = await handleVerifyOtp({
      email: "ada@example.com",
      otp: "123456",
      ip: "127.0.0.1",
      userAgent: "unit-test",
    });

    expect(result).toMatchObject({
      success: true,
      message: "OTP verify successfully",
      statusCode: 200,
      data: {
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
      },
    });
    expect(mocks.updateUserEmailverifyStatus).toHaveBeenCalledWith(
      userId.toString(),
      true,
    );
    expect(mocks.deleteOtp).toHaveBeenCalledWith("otp-id");
    expect(mocks.createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        userId,
        ip: "127.0.0.1",
        userAgent: "unit-test",
        revoke: false,
      }),
    );
  });

  it("rejects expired OTPs without activating the account", async () => {
    mocks.findOtp.mockResolvedValue({
      id: "otp-id",
      userId: new Types.ObjectId(),
      expiresAt: new Date(Date.now() - 1_000),
      otpHash: await createHash("123456"),
    });

    const result = await handleVerifyOtp({
      email: "ada@example.com",
      otp: "123456",
    });

    expect(result).toMatchObject({
      success: false,
      message: "OTP Expired",
      statusCode: 404,
    });
    expect(mocks.updateUserEmailverifyStatus).not.toHaveBeenCalled();
    expect(mocks.createSession).not.toHaveBeenCalled();
  });
});

describe("login and refresh", () => {
  it("creates a session and returns access and refresh tokens for valid credentials", async () => {
    const userId = new Types.ObjectId();
    const passwordHash = await createHash("correct-horse-battery");
    mocks.findUser.mockResolvedValue({
      id: userId.toString(),
      _id: userId,
      email: "ada@example.com",
      passwordHash,
    });
    mocks.createSession.mockResolvedValue({ id: "session-id" });

    const result = await handleLogin({
      email: "ada@example.com",
      password: "correct-horse-battery",
      ip: "127.0.0.1",
      userAgent: "unit-test",
    });

    expect(result).toMatchObject({
      success: true,
      statusCode: 200,
      data: {
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
      },
    });
    expect(mocks.createSession).toHaveBeenCalledWith(
      expect.objectContaining({ userId, revoke: false }),
    );
    expect(mocks.updateSession).toHaveBeenCalledWith(
      "session-id",
      expect.objectContaining({ refreshTokenHash: expect.any(String) }),
    );
  });

  it("rejects incorrect passwords without creating a session", async () => {
    mocks.findUser.mockResolvedValue({
      passwordHash: await createHash("correct-horse-battery"),
    });

    const result = await handleLogin({
      email: "ada@example.com",
      password: "wrong-password",
    });

    expect(result).toMatchObject({
      success: false,
      message: "Incorrect Password",
      statusCode: 401,
    });
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it("rotates tokens only for an active refresh-token session", async () => {
    const userId = new Types.ObjectId().toString();
    const sessionId = new Types.ObjectId().toString();
    const token = jwt.sign(
      { userId, sessionId, type: "refresh" } satisfies ItokenPayload,
      env.JWT_SECRET,
      { expiresIn: "5m" },
    );
    mocks.findSession.mockResolvedValue({ revoke: false });

    const result = await handleRefreshToken(token);

    expect(result).toMatchObject({
      success: true,
      statusCode: 200,
      data: {
        accessToken: expect.any(String),
        newRefreshToken: expect.any(String),
      },
    });
    expect(mocks.updateSession).toHaveBeenCalledWith(
      sessionId,
      expect.objectContaining({ refreshTokenHash: expect.any(String) }),
    );
  });

  it("rejects refresh when the referenced session has been revoked", async () => {
    const token = jwt.sign(
      {
        userId: new Types.ObjectId().toString(),
        sessionId: new Types.ObjectId().toString(),
        type: "refresh",
      } satisfies ItokenPayload,
      env.JWT_SECRET,
      { expiresIn: "5m" },
    );
    mocks.findSession.mockResolvedValue({ revoke: true });

    const result = await handleRefreshToken(token);

    expect(result).toMatchObject({
      success: false,
      message: "Session has been revoked. Please sign in again.",
      statusCode: 401,
    });
    expect(mocks.updateSession).not.toHaveBeenCalled();
  });
});
