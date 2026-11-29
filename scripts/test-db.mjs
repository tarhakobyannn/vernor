// Runs the database tests in an isolated Postgres schema ("vr_test") so the dev data is untouched.
// 1. points DATABASE_URL / DATABASE_URL_UNPOOLED at ?schema=vr_test, 2. applies the migrations to that schema (never wipes anything),
// 3. runs src/**/*.int.test.ts.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const env = { ...process.env };
try {
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_0-9]+)\s*=\s*"?(.*?)"?\s*$/);
    if (m && !env[m[1]]) env[m[1]] = m[2];
  }
} catch {}

const withSchema = (url) => {
  if (!url) throw new Error("DATABASE_URL / DATABASE_URL_UNPOOLED are empty. Fill in .env first.");
  const u = new URL(url);
  u.searchParams.set("schema", "vr_test");
  return u.toString();
};
// Use the DIRECT connection for both: the pooler can't set search_path, and the tests' raw
// "try to break it" SQL must hit the vr_test tables, not the real ones.
const direct = withSchema(env.DATABASE_URL_UNPOOLED || env.DATABASE_URL);
env.DATABASE_URL = direct;
env.DATABASE_URL_UNPOOLED = direct;
env.RUN_DB_TESTS = "1";

const run = (cmd) => execSync(cmd, { stdio: "inherit", env });
// Non-destructive: applies any missing migrations to the test schema. Tests use fresh random
// phone numbers, so earlier test rows never interfere and nothing is ever wiped.
run("npx prisma migrate deploy");
run("npx vitest run --config vitest.db.config.ts");
