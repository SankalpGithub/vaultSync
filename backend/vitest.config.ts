import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    setupFiles: ["./test/setup.ts"],
    clearMocks: true,
    restoreMocks: true,
    coverage: {
      provider: "v8",
      include: [
        "src/utils/encryption.ts",
        "src/utils/generateOtp.ts",
        "src/utils/hash.ts",
        "src/authz/rbac.ts",
      ],
      reporter: ["text", "html", "json-summary"],
      reportsDirectory: "test/reports/coverage",
    },
  },
});
