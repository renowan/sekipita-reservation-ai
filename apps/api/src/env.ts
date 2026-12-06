export type Bindings = {
  DATABASE_URL: string;
  ANTHROPIC_API_KEY: string;
  ANTHROPIC_MODEL: string;
  DEMO_PASSCODE: string;
  SESSION_SECRET: string;
  /** AI: 接続元ごとの短時間レート制限 */
  AI_RATE_LIMITER: RateLimit;
  /** AI: アプリ全体の短時間レート制限（デモは共有アカウントのため） */
  AI_GLOBAL_RATE_LIMITER: RateLimit;
  /** AI: 1日あたりのリクエスト数の上限 */
  AI_DAILY_REQUEST_LIMIT: string;
  /** AI: 1日あたりのトークン数（入力+出力）の上限 */
  AI_DAILY_TOKEN_LIMIT: string;
};

export type AppEnv = { Bindings: Bindings };
