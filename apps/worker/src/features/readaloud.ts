// «🗣 Прочитать вслух» (docs/ES-PLAN.md, read-aloud step): a Spanish course text goes to the bot chat; the learner's next
// voice message (within an hour, until 90% is understood) is transcribed (Whisper, Spanish) and compared with the text word by word: how much was
// understood, and which words weren't. Neither the recording nor the transcript is stored or logged.
import { readAloudCheck } from "@el/core";
import { Hono } from "hono";
import { TEXT_BY_ID } from "../content";
import { Db } from "../db";
import { onEsBasics } from "../es-course";
import type { BotContext, Feature } from "../feature";
import { resolveOwner } from "../owner";
import { Telegram, type TgVoice } from "../telegram";
import { esc } from "./ai/format";
import { llmRouter } from "./ai/llm";
import { AiStore } from "./ai/store";

const PENDING_KEY = "read_aloud_pending";
const PENDING_MS = 3600_000;
const GOOD = 90; // % of words understood that ends the exercise
const MAX_VOICE_SECONDS = 300;
const MAX_MISSED = 15;

interface Pending { textId: string; at: number }

/** Spanish course texts (es-r-2001+), while the course is on. */
const aloudText = (id: string) => (onEsBasics() && /^es-r-2\d{3}$/.test(id) ? TEXT_BY_ID.get(id) ?? null : null);

const api = new Hono<{ Bindings: Env }>();

/** «🗣 Прочитать вслух»: sends the text to the bot chat and waits for a voice message (the Mini App then closes). */
api.post("/reading/:id/aloud", async (c) => {
  const t = aloudText(c.req.param("id"));
  if (!t) return c.json({ error: "unknown text" }, 404);
  const db = new Db(c.env.DB);
  await db.setSetting(PENDING_KEY, { textId: t.id, at: Date.now() } satisfies Pending).run();
  const tg = new Telegram(c.env.TELEGRAM_BOT_TOKEN, c.env.TELEGRAM_API_BASE);
  await tg.sendMessage(
    (await resolveOwner(c.env, db))!,
    `🗣 <b>Прочитай вслух: ${esc(t.title)}</b>\n\n${esc(t.text.trim())}\n\nЗапиши голосовое сообщение (в течение часа) — я сравню его с текстом и скажу, какие слова не распознались. Не торопись.`,
  );
  return c.json({ ok: true });
});

async function check(ctx: BotContext, v: TgVoice, textId: string) {
  const t = TEXT_BY_ID.get(textId);
  if (!t) return;
  await ctx.tg.sendChatAction(ctx.ownerId, "typing").catch(() => {});
  const store = new AiStore(ctx.env.DB);
  const file = await ctx.tg.getFile(v.file_id);
  if (!file.file_path) throw new Error("getFile returned no file_path");
  const audio = await ctx.tg.downloadFile(file.file_path);
  const tr = await llmRouter(ctx.env, store).transcribe("transcribe", { audio: new Blob([audio], { type: v.mime_type ?? "audio/ogg" }), filename: "voice.ogg", language: "es" });
  if (!tr.text) {
    await ctx.tg.sendMessage(ctx.ownerId, "🎙 Не расслышал ни слова. Попробуй ещё раз, поближе к микрофону.");
    return;
  }
  const r = readAloudCheck(t.text, tr.text);
  const pct = r.total ? Math.round((r.matched / r.total) * 100) : 0;
  console.log(`read aloud ${textId}: ${v.duration} s → ${tr.provider}/${tr.model}, ${pct}%`);
  const lines = [`🎙 Я услышал: <i>${esc(tr.text.slice(0, 1500))}</i>`, "", `🗣 <b>Распознано ${r.matched} из ${r.total} слов (${pct}%)</b>`];
  if (r.missed.length) {
    lines.push("", `Не распознались: ${r.missed.slice(0, MAX_MISSED).map((w) => `<b>${esc(w)}</b>`).join(", ")}${r.missed.length > MAX_MISSED ? " …" : ""}`);
    lines.push("Послушай их в тексте (🔊 в Mini App) и прочитай ещё раз — просто пришли новое голосовое.");
  } else {
    lines.push("", "Отлично — всё понятно! 🎉");
  }
  if (pct >= GOOD) await ctx.db.raw.prepare("DELETE FROM settings WHERE key = ?").bind(PENDING_KEY).run(); // done: voice goes to the tutor again
  await ctx.tg.sendMessage(ctx.ownerId, lines.join("\n"));
}

export const readAloud: Feature = {
  id: "readaloud",
  api,
  async onMessage(ctx, message) {
    if (!message.voice) return false;
    const pending = await ctx.db.getSetting<Pending>(PENDING_KEY);
    if (!pending || Date.now() - pending.at > PENDING_MS || !aloudText(pending.textId)) return false;
    if (message.voice.duration > MAX_VOICE_SECONDS) {
      await ctx.tg.sendMessage(ctx.ownerId, `🎙 Слишком длинно — до ${MAX_VOICE_SECONDS / 60} минут.`);
      return true;
    }
    const v = message.voice;
    // until it's read well (or an hour passes) a second try is just another voice message
    ctx.waitUntil(
      check(ctx, v, pending.textId).catch(async (err) => {
        console.error("read aloud failed:", err instanceof Error ? err.message.slice(0, 300) : "error");
        await ctx.tg.sendMessage(ctx.ownerId, "⚠️ Распознавание речи сейчас не отвечает. Пришли голосовое ещё раз через минуту.").catch(() => {});
      }),
    );
    return true;
  },
};
