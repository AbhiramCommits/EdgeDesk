import type { UserRole } from "shared";
import type { TextModel } from "./agent/llm";

export interface Env {
  DB: D1Database;
  SESSIONS: KVNamespace;
  AGENT_RUNS: DurableObjectNamespace;
  TRIAGE_MODE: string;
  AI?: TextModel;
  AI_MODEL?: string;
  AGENT_TRIGGER?: string;
  APP_VERSION: string;
  GIT_COMMIT?: string;
}

export interface AuthUser {
  userId: string;
  role: UserRole;
  email: string;
}

export type AppEnv = {
  Bindings: Env;
  Variables: {
    user: AuthUser;
  };
};
