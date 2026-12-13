import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    ...(process.platform === "win32" && { testTimeout: 30000 }),
  },
});
