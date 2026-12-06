import { config } from "dotenv";
import { createDb } from "../src/db/client";
import { resetDemoData } from "../src/db/reset";

config({ path: ".dev.vars", quiet: true });

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL が未設定です（apps/api/.dev.vars を確認）");

const result = await resetDemoData(createDb(url));
console.log(`Seeded: ${result.tables} tables, ${result.reservations} reservations (base date ${result.baseDate})`);
