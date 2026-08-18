import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      "postgres://feedbackbox:feedbackbox@localhost:5432/feedbackbox",
  },
  strict: true,
  verbose: true,
});
