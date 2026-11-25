import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["lib/**/*.test.ts"],
    // Fakes Clerk for every file: no test may reach the network.
    setupFiles: ["lib/__tests__/helpers/clerk-mock.ts"],
  },
});
