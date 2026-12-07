import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { validate } from "../lib/validator";
import { clearSession, hasValidSession, issueSession, passcodeMatches } from "../lib/auth";

export const authRoutes = new Hono<AppEnv>()
  .post("/login", validate("json", z.object({ passcode: z.string().min(1).max(200) })), async (c) => {
    const { passcode } = c.req.valid("json");
    // 本番は Web から転送されて届き接続元 IP で区別できないので、全体で数える
    const { success } = await c.env.LOGIN_RATE_LIMITER.limit({ key: "login" });
    if (!success) {
      return c.json({ error: "rate_limited", message: "ログインの試行が多すぎます。1分ほど待ってからお試しください" }, 429);
    }
    if (!(await passcodeMatches(passcode, c.env.DEMO_PASSCODE))) {
      return c.json({ error: "invalid_passcode" }, 401);
    }
    await issueSession(c);
    return c.json({ ok: true });
  })
  .post("/logout", (c) => {
    clearSession(c);
    return c.json({ ok: true });
  })
  .get("/me", async (c) => c.json({ authenticated: await hasValidSession(c) }));
