import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import type { AppEnv } from "../env";

/**
 * 単一デモユーザー向けの簡易認証。
 * - 環境変数 DEMO_PASSCODE と照合し、合っていれば署名付き HttpOnly Cookie を発行する
 * - 会員登録やマルチテナントは意図的に持たない（ショーケース用途のため）
 */
const COOKIE_NAME = "sekipita_session";
const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7日

/** 長さや内容によって比較時間が変わらないよう、ハッシュ同士を固定長で比較する */
export async function passcodeMatches(input: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(input)),
    crypto.subtle.digest("SHA-256", enc.encode(expected)),
  ]);
  const av = new Uint8Array(a);
  const bv = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < av.length; i++) diff |= av[i]! ^ bv[i]!;
  return diff === 0;
}

const isHttps = (c: Context) => new URL(c.req.url).protocol === "https:";

export async function issueSession(c: Context<AppEnv>) {
  const issuedAt = Date.now().toString();
  await setSignedCookie(c, COOKIE_NAME, issuedAt, c.env.SESSION_SECRET, {
    httpOnly: true,
    secure: isHttps(c),
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

export function clearSession(c: Context<AppEnv>) {
  deleteCookie(c, COOKIE_NAME, { path: "/", secure: isHttps(c) });
}

/**
 * 有効なセッションの識別子（発行時刻）。無効なら null。
 * レート制限のキーにも使う。本番は Web(Vercel) から転送されて届くため、接続元 IP は利用者を区別できない。
 */
export async function sessionId(c: Context<AppEnv>): Promise<string | null> {
  const value = await getSignedCookie(c, c.env.SESSION_SECRET, COOKIE_NAME);
  if (!value) return null;
  const issuedAt = Number(value);
  return Number.isFinite(issuedAt) && Date.now() - issuedAt < SESSION_MAX_AGE * 1000 ? value : null;
}

export async function hasValidSession(c: Context<AppEnv>): Promise<boolean> {
  return (await sessionId(c)) !== null;
}

export const requireSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!(await hasValidSession(c))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  await next();
};
