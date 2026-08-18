import path from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "server-only": path.resolve(import.meta.dirname, "tests/server-only.ts"),
      "@": path.resolve(import.meta.dirname, "src"),
      "@feedbackbox/core": path.resolve(
        import.meta.dirname,
        "packages/core/src/index.ts",
      ),
      "@feedbackbox/react": path.resolve(
        import.meta.dirname,
        "packages/react/src/index.tsx",
      ),
      "@feedbackbox/server": path.resolve(
        import.meta.dirname,
        "packages/server/src/index.ts",
      ),
    },
  },
  test: {
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    exclude: [...configDefaults.exclude, "e2e/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: ["src/lib/**/*.ts", "packages/server/src/**/*.ts"],
    },
  },
});
