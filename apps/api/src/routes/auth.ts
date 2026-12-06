import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { clearSession, hasValidSession, issueSession, passcodeMatches } from "../lib/auth";

export const authRoutes = new Hono<AppEnv>()
  .post("/login", zValidator("json", z.object({ passcode: z.string().min(1).max(200) })), async (c) => {
    const { passcode } = c.req.valid("json");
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
