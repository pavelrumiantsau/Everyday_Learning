import type { Smoke } from "./context.ts";

// Spanish from the basics (docs/ES-PLAN.md) on the owner's Worker. smoke.ts switches the course off before the other
// checks (the owner's deployment switches it on by itself); here it is switched on: new words ES 8 / LT 0, Spanish cards
// outside the reached units parked («отложено»), new Spanish words only from the course, Lithuanian rule days → Spanish.
// Switching off brings everything back.
export default async function (t: Smoke) {
  const { check, api, me } = t;
  const put = (path: string, body: object) => api(path, me, { method: "PUT", body: JSON.stringify(body) });
  const post = (path: string, body: object) => api(path, me, { method: "POST", body: JSON.stringify(body) });
  const get = async <T>(path: string) => (await (await api(path, me)).json()) as T;
  type Words = { words: { id: string; due: number | null }[] };
  type Prefs = { prefs: { new_per_day: Record<string, number> } };

  const before = await get<Words>("/words?lang=es");
  const perDay = (await get<Prefs>("/settings")).prefs.new_per_day;
  check(before.words.length > 0 && before.words.every((w) => w.due !== null), `earlier checks left ${before.words.length} Spanish cards, none parked`);
  check((await get<{ on: boolean }>("/es-course")).on === false, "the course is off for the earlier checks");
  check((await api("/course?lang=es", me)).status === 404, "course off → GET /api/course?lang=es is 404");
  check((await put("/es-course", { on: "yes" })).status === 400, "PUT /api/es-course needs on: true|false");

  const on = (await (await put("/es-course", { on: true })).json()) as { on: boolean; since: number };
  check(on.on && on.since > 0, "PUT /api/es-course {on: true} switches the course on");
  const prefs = (await get<Prefs>("/settings")).prefs.new_per_day;
  check(prefs.es === 8 && prefs.lt === 0, `new words per day while the course runs: ES 8, LT 0 (got ES ${prefs.es}, LT ${prefs.lt})`);
  check((await get<{ esCourse: boolean }>("/session")).esCourse, "session: esCourse");

  const course = await get<{ lang: string; units: { id: string; stage: string }[]; current: string }>("/course?lang=es");
  check(course.lang === "es" && course.units[0]!.id === "es-s01" && course.units.every((u) => u.id.startsWith("es-")), `GET /api/course?lang=es: ${course.units.length} units, sounds first`);
  check((await api("/course?lang=lt", me)).status === 404, "the owner has no Lithuanian course (404)");
  const firstUnit = await get<{ words: { id: string; meaning: string }[] }>(`/course/units/${course.current}`);
  check(firstUnit.words.every((w) => /[а-яё]/i.test(w.meaning)), `unit ${course.current}: every word has a Russian meaning`);

  // Old Spanish cards outside the course are parked; the review queue has no Spanish word outside the reached units.
  const parked = (await get<Words>("/words?lang=es")).words;
  const courseIds = new Set<string>();
  for (const u of course.units) for (const w of (await get<{ words: { id: string }[] }>(`/course/units/${u.id}`)).words) courseIds.add(w.id);
  const outside = parked.filter((w) => !courseIds.has(w.id));
  check(outside.length > 0 && outside.every((w) => w.due === null), `${outside.length} Spanish cards outside the course are «отложено»`);
  const queue = await get<{ cards: { cardId: string; lang?: string }[] }>("/queue?limit=200");
  check(!queue.cards.some((c) => c.cardId.startsWith("es-") && !courseIds.has(c.cardId.split(":")[0]!) && !c.cardId.startsWith("es-g-")), "no parked Spanish card in the review queue");

  // New Spanish words come from the course, in unit order.
  const more = (await (await post("/more", { lang: "es", n: 3 })).json()) as { items: { id: string }[] };
  check(more.items.length === 3 && more.items.every((i) => courseIds.has(i.id)), `POST /api/more es → course words: ${more.items.map((i) => i.id).join(", ")}`);
  const learn = await get<{ cards: { cardId: string }[] }>("/learn?limit=100");
  check(more.items.every((i) => learn.cards.some((c) => c.cardId === `${i.id}:recog`)), "the new course words are in «Учить новые слова»");
  check(!learn.cards.some((c) => c.cardId.startsWith("es-") && !courseIds.has(c.cardId.split(":")[0]!)), "«Учить новые слова» has no parked Spanish word");

  // Spot-check (ES-PLAN P5): a word skipped with «Уже знаю» comes back in «Повторить» the same day, marked as a check.
  const skipped = more.items[0]!.id;
  await post("/reviews", { reviews: [{ id: `smoke-known-${Date.now()}`, cardId: `${skipped}:recog`, rating: 4, reviewedAt: Date.now() }] });
  const spot = (await get<{ cards: { cardId: string; check?: boolean }[] }>("/queue?limit=200")).cards.find((c) => c.cardId === `${skipped}:recog`);
  check(spot?.check === true, `«Уже знаю» word ${skipped} → spot-check in «Повторить» (${spot ? "check: " + spot.check : "not in the queue"})`);
  await post("/reviews", { reviews: [{ id: `smoke-known-ok-${Date.now()}`, cardId: `${skipped}:recog`, rating: 3, reviewedAt: Date.now() }] });
  const again = (await get<{ cards: { cardId: string }[] }>("/queue?limit=200")).cards.some((c) => c.cardId === `${skipped}:recog`);
  check(!again, "after «Помню» the spot-checked word leaves the queue, and no second check comes the same day");
  // «🎧 Напиши, что слышишь»: a course phrase whose meaning is known gets a dictation card (Mini App only).
  if (skipped.startsWith("es-p-")) {
    const dict = (await get<{ cards: { cardId: string; kind: string }[] }>("/queue?limit=200")).cards.find((c) => c.cardId === `${skipped}:dict`);
    check(dict?.kind === "dict", `known phrase ${skipped} → «🎧 Напиши, что слышишь» card (${dict?.cardId ?? "none"})`);
  }

  // Unit practice (ES-PLAN P6): «✍️ Напиши 3–5 предложений» → AI feedback (fake AI here), mistakes saved, unit words found.
  check((await post("/course/units/es-u01/practice", { text: "Hola" })).status === 400, "unit practice: a too short text → 400");
  const practice = (await (await post("/course/units/es-u01/practice", { text: "Hola, me llamo Ana. Soy de Lituania. ¿Y tú?" })).json()) as {
    feedback?: { mistakes: unknown[] }; used?: string[];
  };
  check((practice.feedback?.mistakes.length ?? 0) > 0 && (practice.used?.length ?? 0) > 0, `unit practice es-u01 → feedback, unit words used: ${practice.used?.join(", ") ?? "none"}`);

  // «🗣 Прочитать вслух» (read-aloud step): the text goes to the chat; the next voice message is compared with it.
  t.calls.length = 0;
  t.llm.requests.length = 0;
  check((await post("/reading/es-r-2001/aloud", {})).ok && t.calls.some((c) => c.method === "sendMessage" && String(c.body.text).includes("Прочитай вслух")), "«🗣 Прочитать вслух»: the text is sent to the chat");
  check((await post("/reading/lt-r-0001/aloud", {})).status === 404, "read aloud: only Spanish course texts");
  t.fakeResults.getFile = { file_id: "aloud-1", file_path: "voice/aloud_1.oga" };
  await t.post({ update_id: Date.now(), message: { message_id: 900, from: { id: Number(t.OWNER) }, chat: { id: Number(t.OWNER), type: "private" }, voice: { file_id: "aloud-1", duration: 20, mime_type: "audio/ogg" } } });
  let aloud = "";
  for (let k = 0; k < 100 && !aloud; k++) {
    aloud = t.calls.map((c) => String(c.body?.text ?? "")).find((s) => s.includes("Распознано")) ?? "";
    if (!aloud) await new Promise((r) => setTimeout(r, 100));
  }
  const stt = t.llm.requests.find((r) => r.path.endsWith("/audio/transcriptions"));
  check(/Распознано \d+ из \d+ слов/.test(aloud) && !!stt && /name="language"\r\n\r\nes/.test(stt.body), `a voice message → Spanish transcription compared with the text (${aloud.split("\n").find((l) => l.includes("Распознано")) ?? "no answer"})`);
  delete t.fakeResults.getFile;

  // «⚖️ Трудные пары»: only contrasts of reached units (ser/estar comes with es-u05).
  const contrasts = await api("/es-course/contrasts", me);
  const cs = contrasts.ok ? ((await contrasts.json()) as { contrasts: { id: string; unit: string }[] }).contrasts : null;
  const reachedNow = new Set(course.units.slice(0, course.units.findIndex((u) => u.id === course.current) + 1).map((u) => u.id));
  check(!!cs && cs.every((x) => x.unit.startsWith("es-u")) && !cs.some((x) => x.unit === "es-u20" && !reachedNow.has("es-u20")), `GET /api/es-course/contrasts: ${cs?.map((x) => x.id).join(", ") || "none unlocked yet"}`);

  // Rules keep pace with the units: the next Spanish rule is a lesson of a reached unit, never an old (English) one.
  const reachedLessons = new Set<string>();
  for (const u of course.units) {
    reachedLessons.add(u.id);
    if (u.id === course.current) break;
  }
  const unitLessons = new Map<string, string[]>();
  for (const id of reachedLessons) unitLessons.set(id, (await get<{ lessons: { id: string }[] }>(`/course/units/${id}`)).lessons.map((l) => l.id));
  const allowed = new Set([...unitLessons.values()].flat());
  const next = (await get<{ lesson: { id: string } | null }>("/grammar/next?lang=es")).lesson;
  check(next === null || allowed.has(next.id), `next Spanish rule is from a reached unit (${next?.id ?? "none"}; allowed: ${[...allowed].join(", ")})`);

  // Conjugation drill: a course verb whose meaning card is past the learning steps gets a «conj-presente» card.
  await post("/course/units/es-u01/known", {});
  await post("/reviews", { reviews: [{ id: `smoke-conj-${Date.now()}`, cardId: "es-w-1131:recog", rating: 4, reviewedAt: Date.now() }] });
  type ConjQueue = { cards: { cardId: string; kind: string; item?: { conj?: Record<string, string[]> } }[] };
  const conj = (await get<ConjQueue>("/queue?limit=200")).cards.find((c) => c.cardId === "es-w-1131:conj-presente");
  check(conj?.kind === "conj-presente" && conj.item?.conj?.presente?.join(" ") === "soy eres es somos sois son", `ser (known) → conjugation card in reviews (${conj?.cardId ?? "none"})`);

  // «Слово в предложении»: a second right answer makes the meaning known (2 answers, as for «Обратная») → a ctx card.
  await post("/reviews", { reviews: [{ id: `smoke-ctx-${Date.now()}`, cardId: "es-w-1131:recog", rating: 4, reviewedAt: Date.now() }] });
  const ctx = (await get<ConjQueue>("/queue?limit=200")).cards.find((c) => c.cardId === "es-w-1131:ctx");
  const serCards = (await get<ConjQueue>("/queue?limit=200")).cards.filter((c) => c.cardId.startsWith("es-w-1131")).map((c) => c.cardId);
  check(ctx?.kind === "ctx", `ser (meaning known) → «Слово в предложении» card (${ctx?.cardId ?? "none"}; ser cards: ${serCards.join(", ")})`);

  const drill = await get<{ verbs: { id: string; conj: Record<string, string[]> }[] }>("/es-course/conj");
  check(drill.verbs.some((v) => v.id === "es-w-1131") && drill.verbs.every((v) => v.conj.presente?.length === 6), `«🔁 Спряжение» verbs: ${drill.verbs.map((v) => v.id).join(", ")}`);

  // Course texts: «Чтение» lists only those of reached units (later ones open from their unit page).
  const unitTexts = new Map<string, string[]>();
  for (const u of course.units) unitTexts.set(u.id, (await get<{ texts: { id: string }[] }>(`/course/units/${u.id}`)).texts.map((x) => x.id));
  const allCourseTexts = [...unitTexts.values()].flat();
  // Reached = up to the current unit or the furthest unit with a word already met (ser above is a unit 1 word), so the
  // listed course texts must be those of a prefix of units, and the last unit's text stays hidden.
  const listed = new Set((await get<{ texts: { id: string }[] }>("/reading")).texts.map((x) => x.id));
  const shown = allCourseTexts.filter((id) => listed.has(id));
  const lastText = unitTexts.get(course.units[course.units.length - 1]!.id) ?? [];
  check(
    shown.every((id, i) => id === allCourseTexts[i]) && lastText.length > 0 && lastText.every((id) => !listed.has(id)),
    `«Чтение» lists only texts of reached units (${shown.length} of ${allCourseTexts.length} course texts: ${shown.join(", ") || "none"})`,
  );

  // Off: everything back as it was.
  const off = (await (await put("/es-course", { on: false })).json()) as { on: boolean };
  const back = (await get<Words>("/words?lang=es")).words;
  const listedOff = new Set((await get<{ texts: { id: string }[] }>("/reading")).texts.map((x) => x.id));
  check(allCourseTexts.every((id) => !listedOff.has(id)), "course off → no course text in «Чтение»");
  const restored = (await get<Prefs>("/settings")).prefs.new_per_day;
  check(!off.on && back.every((w) => w.due !== null), "switching off puts every parked card back into reviews");
  check(restored.es === perDay.es && restored.lt === perDay.lt, `switching off restores new words per day (ES ${restored.es}, LT ${restored.lt})`);
  check((await api("/course?lang=es", me)).status === 404, "course off again → 404");
  check((await api("/es-course/contrasts", me)).status === 404, "course off → no «⚖️ Трудные пары»");
}
