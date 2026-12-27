import { afterEach, describe, expect, it } from "vitest";
import {
  compareHash,
  createHash,
  hashToken,
} from "../../src/utils/hash.js";
import {
  decryptSecret,
  encryptSecret,
} from "../../src/utils/encryption.js";
import { generateOtp } from "../../src/utils/generateOtp.js";
import { env } from "../../src/configs/env.config.js";

const TEST_ENCRYPTION_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

afterEach(() => {
  process.env.SECRET_ENCRYPTION_KEY = TEST_ENCRYPTION_KEY;
  env.SECRET_ENCRYPTION_KEY = TEST_ENCRYPTION_KEY;
});

describe("password and token hashing", () => {
  it("hashes passwords with a one-way hash that can be compared", async () => {
    const hash = await createHash("correct horse battery staple");

    await expect(compareHash("correct horse battery staple", hash)).resolves.toBe(
      true,
    );
    await expect(compareHash("wrong password", hash)).resolves.toBe(false);
  });

  it("creates deterministic SHA-256 token hashes without returning the token", () => {
    const first = hashToken("reset-token");

    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(hashToken("reset-token")).toBe(first);
    expect(hashToken("another-token")).not.toBe(first);
  });
});

describe("secret encryption", () => {
  it("round-trips UTF-8 plaintext and uses a fresh IV for each encryption", () => {
    const plaintext = "api-key-秘密";
    const firstCiphertext = encryptSecret(plaintext);
    const secondCiphertext = encryptSecret(plaintext);

    expect(decryptSecret(firstCiphertext)).toBe(plaintext);
    expect(secondCiphertext).not.toBe(firstCiphertext);
  });

  it("rejects malformed or tampered ciphertext", () => {
    expect(() => decryptSecret("not-an-encrypted-value")).toThrow(
      "Invalid encrypted secret format",
    );

    const [iv, authTag, ciphertext] = encryptSecret("sensitive").split(".");
    const changedTag =
      (authTag?.[0] === "A" ? "B" : "A") + (authTag?.slice(1) ?? "");

    expect(() =>
      decryptSecret(`${iv}.${changedTag}.${ciphertext}`),
    ).toThrow();
  });

  it("rejects decryption with a different configured key", () => {
    const ciphertext = encryptSecret("sensitive");
    env.SECRET_ENCRYPTION_KEY =
      "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";

    expect(() => decryptSecret(ciphertext)).toThrow();
  });
});

describe("OTP generation", () => {
  it("generates six numeric digits by default", () => {
    const otp = generateOtp();

    expect(otp).toMatch(/^\d{6}$/);
    expect(Number(otp)).toBeGreaterThanOrEqual(100000);
    expect(Number(otp)).toBeLessThanOrEqual(999999);
  });
});
