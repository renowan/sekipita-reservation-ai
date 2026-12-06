import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// Workers と同じ .dev.vars から接続文字列を読む
config({ path: ".dev.vars", quiet: true });

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL が未設定です（apps/api/.dev.vars を確認）");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL },
});
