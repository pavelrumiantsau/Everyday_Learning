// End-to-end check of the Worker on this Mac: real Worker + local D1, fake Telegram API.
// Usage: pnpm smoke     (no accounts or secrets needed)
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { signInitData } from "../packages/core/src/index.ts";
import { COPY_CLAIM, type Smoke } from "./smoke/context.ts";
import { CHECKS, COPY_CHECKS } from "./smoke/index.ts";
import { createFakeLlm, fakeLlmVars } from "./smoke/fake-llm.ts";

const workerDir = fileURLToPath(new URL("../apps/worker", import.meta.url));
// Windows: pnpm is pnpm.cmd, which Node only starts through a shell (arguments unescaped), so wrangler runs with node
// directly; the Worker's process tree is stopped with taskkill, and the first start is slower.
const WIN = process.platform === "win32";
const wrangler = (args: string[]): [string, string[]] =>
  WIN ? [process.execPath, [join(workerDir, "node_modules/wrangler/bin/wrangler.js"), ...args]] : ["pnpm", ["exec", "wrangler", ...args]];
const OWNER = "42", SECRET = "smoke-secret", PORT = 8788, TG_PORT = 8799;
const COPY_OWNER = "77";

// --- fake Telegram ---
const calls: { method: string; body: any }[] = [];
let pollSeq = 0;
const fakeResults: Record<string, unknown> = {}; // checks can set custom Telegram responses (e.g. getFile)
const { handle: fakeLlm, state: llm } = createFakeLlm(calls);
const tg = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    if (fakeLlm(req.url!, raw, res)) return; // fake AI providers + Telegram file downloads (scripts/smoke/fake-llm.ts)
    const method = req.url!.split("/").pop()!;
    const result =
      method in fakeResults ? fakeResults[method] : method === "sendPoll" ? { message_id: 1, poll: { id: `poll-${++pollSeq}` } } : { message_id: 1 };
    calls.push({ method, body: JSON.parse(raw || "{}"), result });
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: true, result }));
  });
}).listen(TG_PORT);

let failures = 0;
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? "✓" : "✗"} ${label}`);
  if (!ok) failures++;
};

let devLog = "";

/** Runs `run` against a fresh local D1 + `wrangler dev` with these vars, then stops the Worker. */
async function withWorker(port: number, vars: Record<string, string>, run: (base: string) => Promise<void>) {
  const persist = mkdtempSync(join(tmpdir(), "el-smoke-"));
  execFileSync(...wrangler(["d1", "migrations", "apply", "everyday-learning", "--local", "--persist-to", persist]), {
    cwd: workerDir,
    stdio: "ignore",
    env: { ...process.env, CI: "1" },
  });
  const dev = spawn(
    ...wrangler(["dev", "--port", String(port), "--persist-to", persist, "--test-scheduled",
     ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])]),
    { cwd: workerDir, stdio: ["ignore", "pipe", "pipe"] },
  );
  dev.stdout.on("data", (d) => (devLog += d));
  dev.stderr.on("data", (d) => (devLog += d));
  const base = `http://127.0.0.1:${port}`;
  try {
    for (let i = 0; ; i++) {
      try { if ((await fetch(`${base}/health`)).ok) break; } catch {}
      if (i > (WIN ? 120 : 60) || dev.exitCode !== null) throw new Error("wrangler dev did not start:\n" + devLog.slice(-3000));
      await new Promise((r) => setTimeout(r, 500));
    }
    await run(base);
  } catch (e) {
    console.error(`A check threw. Worker log:\n${devLog.slice(-4000)}`);
    throw e;
  } finally {
    // A Worker that died at startup has already exited: waiting for "exit" again would hang the run.
    if (dev.exitCode === null && dev.signalCode === null) {
      if (WIN) execFileSync("taskkill", ["/pid", String(dev.pid), "/T", "/F"], { stdio: "ignore" });
      else dev.kill();
      await new Promise((r) => dev.once("exit", r));
    }
    // Windows keeps the database files locked a moment after taskkill: retry, and never hide the run's own error.
    try {
      rmSync(persist, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    } catch (e) {
      console.warn(`could not remove ${persist}: ${String(e)}`);
    }
  }
}

const common = { TELEGRAM_BOT_TOKEN: "test", TELEGRAM_WEBHOOK_SECRET: SECRET, TELEGRAM_API_BASE: `http://127.0.0.1:${TG_PORT}`, ...fakeLlmVars(TG_PORT) };
const initData = async (userId: number, token = "test") =>
  signInitData({ user: JSON.stringify({ id: userId, first_name: "T" }), auth_date: String(Math.floor(Date.now() / 1000)) }, token);
function context(base: string, owner: string): Omit<Smoke, "me"> {
  const post = (update: object, secret = SECRET) =>
    fetch(`${base}/tg/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret },
      body: JSON.stringify(update),
    });
  const msg = (text: string, from = Number(owner)) => ({ update_id: Date.now(), message: { message_id: 1, from: { id: from }, chat: { id: from, type: "private" }, text } });
  const api = async (path: string, auth: string | null, init: RequestInit = {}) =>
    fetch(`${base}/api${path}`, { ...init, headers: { "content-type": "application/json", ...(auth !== null && { authorization: `tma ${auth}` }) } });
  return { OWNER: owner, base, calls, check, post, msg, initData, api, state: {}, fakeResults, llm };
}

try {
  // The owner's deployment: TELEGRAM_USER_ID set (all feature checks).
  await withWorker(PORT, { ...common, TELEGRAM_USER_ID: OWNER }, async (base) => {
    const t: Smoke = { ...context(base, OWNER), me: await initData(Number(OWNER)) };
    // The owner's deployment switches the Spanish course on by itself (apps/worker/src/es-course.ts); the checks before
    // 22-es-course.ts test the plan without it, so it is switched off first.
    const off = await t.api("/es-course", t.me, { method: "PUT", body: JSON.stringify({ on: false }) });
    check(off.ok, "owner: Spanish course switched off for the checks before 22-es-course");
    for (const c of CHECKS) {
      console.log(`— ${c.name}`);
      await c.run(t);
    }
    const cron = await fetch(`${base}/__scheduled?cron=*/15+*+*+*+*`);
    check(cron.ok, "cron handler runs");
  });

  // A colleague's personal copy: no TELEGRAM_USER_ID, owner bound by the claim code (docs/EXTENSION-PLAN.md §3.1).
  // TELEGRAM_USER_ID is set empty: wrangler dev would otherwise take it from a local apps/worker/.dev.vars.
  await withWorker(PORT + 2, { ...common, TELEGRAM_USER_ID: "", CLAIM_CODE: COPY_CLAIM }, async (base) => {
    for (const c of COPY_CHECKS) {
      console.log(`— ${c.name}`);
      await c.run({ ...context(base, COPY_OWNER), me: await initData(Number(COPY_OWNER)) });
    }
  });
} finally {
  tg.close();
}
if (failures) {
  console.error(`\n${failures} check(s) failed. Worker log:\n${devLog.slice(-3000)}`);
  process.exit(1);
}
console.log("\nAll smoke checks passed.");
process.exit(0);
