import path from "node:path";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

/** Live AI checks (`npm run eval`): slow, and they use the free allowance. */
export default defineConfig({
  test: {
    environment: "node",
    include: ["evals/**/*.eval.ts"],
    env: loadEnv("", process.cwd(), ""),
    fileParallelism: false,
  },
  resolve: { alias: { "@": path.resolve(__dirname) } },
});
