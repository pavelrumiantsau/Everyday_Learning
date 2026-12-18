// Shared helpers for smoke checks. Each feature adds scripts/smoke/NN-<feature>.ts and lists it in index.ts.
export interface TgCall { method: string; body: any; result?: any }

export interface Smoke {
  OWNER: string;
  base: string;
  /** Every call the Worker made to the (fake) Telegram API; clear with `calls.length = 0`. */
  calls: TgCall[];
  check(ok: boolean, label: string): void;
  /** POST a Telegram update to the webhook. */
  post(update: object, secret?: string): Promise<Response>;
  /** A text message update from `from` (default: the owner). */
  msg(text: string, from?: number): object;
  /** Signed Mini App launch data for a user. */
  initData(userId: number, token?: string): Promise<string>;
  /** Owner's launch data. */
  me: string;
  /** Mini App API call; `auth` null = no Authorization header. */
  api(path: string, auth: string | null, init?: RequestInit): Promise<Response>;
  /** Values earlier checks leave for later ones. */
  state: Record<string, unknown>;
  /** Set by the fake Telegram server: the next response for a method (e.g. getFile). */
  fakeResults: Record<string, unknown>;
  /** Fake AI providers (scripts/smoke/fake-llm.ts): requests seen, and forced 503s per provider. */
  llm: FakeLlmState;
}

export interface FakeLlmState {
  requests: { provider: "groq" | "google"; path: string; body: string }[];
  /** Number of upcoming requests to a provider that get HTTP 503. */
  fail: Partial<Record<"groq" | "google", number>>;
}

/** Message text without Lithuanian stress marks (cards show e.g. skubė́ti once content/lt/stress.yaml has it). */
export const plain = (s: string) => s.normalize("NFD").replace(/[\u0300\u0301\u0303\u0332]/g, "").normalize("NFC");

/** CLAIM_CODE of the personal-copy Worker in the smoke run (scripts/smoke/14-copy-owner.ts). */
export const COPY_CLAIM = "smoke-claim-code";
