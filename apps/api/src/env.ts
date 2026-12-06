export type Bindings = {
  DATABASE_URL: string;
  ANTHROPIC_API_KEY: string;
  ANTHROPIC_MODEL: string;
  DEMO_PASSCODE: string;
  SESSION_SECRET: string;
};

export type AppEnv = { Bindings: Bindings };
