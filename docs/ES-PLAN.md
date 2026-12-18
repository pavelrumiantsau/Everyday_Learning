# Spanish from the basics — plan (started 2026-12-16)

The learner passed the Lithuanian exam and makes **Spanish the priority**. The app had already introduced many A2–B1 Spanish
words, but the learner rates their real level as **about zero** ("still struggling with basic things"). This plan replaces
"more Spanish flashcards" with a **Spanish A0 → A2 course** built on the «Курс» machinery of the Lithuanian foundation course
(`packages/core/src/course.ts`, Mini App «Курс»), plus practice features that make words stick.

Work on `feat/es-basics` (engine) and `content/es-basics-*` (content) branches. Smoke file numbers from **22**, migrations from **0016**.

## 1. Why the current flow doesn't work (analysis, 2026-12-16)
1. **One example per word.** All 2,350 Spanish items have exactly one Tatoeba sentence; every review shows the same one.
2. **Recognition only.** Review = «Показать ответ» + self-rating; no typed production for vocabulary (only grammar cloze is typed).
3. **Few pictures.** 129 of 2,350 items have one; ~330 scenes in `scripts/images/` were never generated (needs
   `CLOUDFLARE_API_TOKEN`); B1 files have no scenes. Pictures appear only after the answer is revealed.
4. **Basics are too fast and too late.** Grammar: present tense in lesson 1, subjunctive by lesson 25; articles (73), question
   words (74), numbers (77), noun gender (78) come last. No pronunciation lesson. Words follow frequency, not topics.
5. **Words and grammar never meet**; **2 Spanish reading texts** (A1); new audio paused (file limit).
6. **"Known" words are never re-checked** (placement / «Уже знаю»), and **leeches** (words missed again and again) get no special help.

## 2. Decisions (learner, 2026-12-16)
- **Park the existing Spanish cards** that are not in the course yet (reversible): they come back when their unit is reached,
  or in the B1 phase after the course. FSRS state is kept.
- **Explanations in Russian** for the course (rules, notes **and** word meanings: `meaning.ru` is added next to the existing `en`).
  Older Spanish content stays in English. Example translations: Russian when Tatoeba has an es→ru translation, else English.
- **~20 minutes a day**: ~8 new words + one short step (sound, rule or drill) + reviews. On days with more time:
  **one obvious «➕ Ещё» button** (next 5 words of the unit + the next drill/exercise set), not several hidden commands.
- Lithuanian: **reviews only** (no new words) while the course runs — a setting, not deleted content.

## 3. Course map — `content/es/course/basics.yaml` (id `es-basics`)
Pronunciation first, then 12 A1 and 8 A2 topic units. Each unit: 40–60 words (with pictures where concrete), 5–8 phrases,
1–2 short Russian grammar steps, a conjugation drill for its verbs, 1 short text (+ questions), a writing/speaking task, «Я могу…».

| Unit | Topic | Grammar steps |
|---|---|---|
| p01 | Буквы и звуки | vowels; c/z, ll/y, j/g, r/rr, ñ, silent h, qu/gu, ch, soft d, s ≠ «з» |
| p02 | Ударение и знаки | stress rules, written accent, ¿ ¡ |
| u01 | Привет! Знакомство | subject pronouns; *ser*; *me llamo*; chunks *¿Cómo estás?*, *no entiendo*, *más despacio* |
| u02 | Страны, языки, профессии | *ser de*; *de / en / a*; nationality/job gender; present of -ar verbs + *vivir* |
| u03 | Числа 0–100, возраст, телефон | *tener* + plural of nouns; question words (*cuál, cuándo, por qué*) |
| u04 | Семья | el/la/un/una; noun gender; *mi/tu/su*; chunks *¿Tienes hermanos?*, *Estoy casado* |
| u05 | Люди, внешность, характер | adjective agreement; *ser* vs *estar* (basic); *muy / mucho*; colours |
| u06 | Дом и квартира | *hay* vs *está*; prepositions of place; ordinals (floors); *esto / eso* |
| u07 | Еда и кафе | present of -er/-ir verbs; *querer*; *me gusta(n)*, *también / tampoco* |
| u08 | Мой день, время | reflexive verbs; stem-changing e→ie, o→ue, u→ue; time; days |
| u09 | Свободное время | irregular *yo* (hago, salgo, pongo); *poder / saber* + infinitive; how often |
| u10 | Город и дорога | *ir*, *a/al*; *usted* imperative (understand: *siga, gire*); comparing places |
| u11 | Покупки и одежда | demonstratives; *lo/la/los/las*; comparatives (*más … que, mejor*); numbers to 1,000 |
| u12 | Погода, месяцы, даты | *hace / está / hay*; dates and years |
| u13 | Планы и приглашения | *ir a* + infinitive; inviting, accepting, refusing (*¿Te apetece…?*) |
| u14 | Работа и учёба сейчас | *estar* + gerund; work and studies; phone basics |
| u15 | Здоровье и тело | *doler*; *tener que / hay que*; *tú* imperative for advice |
| u16 | Путешествия | *pretérito perfecto*; *ya / todavía no*; postcard / short email |
| u17 | Прошлые выходные | *indefinido* regular + *fui, hice, estuve, tuve*; *hoy he comido* vs *ayer comí* |
| u18 | История жизни | other irregular *indefinido*; *hace* + time |
| u19 | Когда я был ребёнком | *imperfecto*; *antes / ahora* |
| u20 | Услуги, звонки, проблемы | *le/les*; polite requests (*quería, podría*); *imperfecto* vs *indefinido* (basic) |

Words come first from existing items (A1 core `a1-0000-core-1129`, topic batches `a2-0000-basics-*`, A1 frequency files);
gaps become new items `es-w-6001+` / `es-p-6001+` (same rules: Tatoeba examples only, verified meanings).
Course grammar steps are **new Russian lessons `es-g-2001+`** (short: one idea, 3–5 examples, 6–8 exercises); the old English
lessons `es-g-0001…0108` stay for later (B1 phase) and in «Пройденные правила».

## 4. Engine work (branch `feat/es-basics`)
Owner's default behaviour stays as it is until the switch is turned on, so `legacy-baseline` keeps passing with default prefs.
- **E1 Course per language:** generalise `course.ts` (course id + id regexes per language; Spanish course file); Worker loads
  both; «Курс» shows a language switch when both exist.
- **E2 Switch:** pref `es.course: basics` (Mini App ⚙️ «Испанский: курс с нуля»; owner = D1 pref override, copies = profile).
  When on: new Spanish items and Spanish rule days follow the course; Lithuanian new words → 0 (optional, separate pref).
- **E3 Parking:** with the switch on, the review queue hides Spanish cards of items outside the units reached so far
  (FSRS state untouched; a card of a reached unit comes back as it is). «Мои слова» shows them as «отложено».
- **E4 Russian meanings:** cards and Learn use `meaning.ru` / `note.ru` when present (already `ru ?? en`); add `translation_ru`
  for examples if the schema needs it.
- **E5 Pictures earlier:** on the meaning → word card the picture is shown before the answer; Learn intro already shows it.
- **E6 Audio without files:** when the manifest has no mp3, 🔊 uses the device voice (`speechSynthesis`, es-ES), so every
  word and sentence can be heard. No new files.
- **E7 «➕ Ещё»:** one button on the home screen and in «Курс»: next 5 words of the current unit, then the next drill /
  exercise set. Reuses `POST /api/more`.

## 5. Practice features
- **P1 Several examples:** 3–4 Tatoeba sentences per course word (`examples` already a list); each review shows the next one.
- **P2 «Слово в предложении»:** new card kind `ctx`: a Tatoeba sentence with the word blanked, typed answer, accents forgiven
  with a hint. Added after the meaning card is known (like `prod`).
- **P3 Conjugation drill:** card kind `conj` for course verbs: *tener · presente · nosotros → tenemos*; tenses unlock with the
  unit that teaches them. Tables from a conjugation dictionary, checked by hand for every course verb — never invented.
- **P4 «Трудные слова»:** cards with ≥ 3 lapses → own list + re-learn in the Learn drill, with all examples shown.
- **P5 Spot-check known words:** 2–3 placement/«Уже знаю» words per review session; a miss makes them normal cards.
- **P6 Unit practice:** «Напиши 3–5 предложений» with the unit's words and rule → existing AI feedback → mistakes become
  «✏️ Как правильно?» cards.
- **P7 Reading:** one short written text per unit (`es-r-0003+`, `source: generated`, checked line by line, mostly known words).

## 6. Work plan and status
| Step | What | Status |
|---|---|---|
| 0 | Analysis + this plan | ✅ 2026-12-16 |
| 1 | E1–E3 course per language, switch, parking (+ smoke `22-es-course.ts`) | ✅ 2026-12-17 (branch `feat/es-basics`) |
| 2 | Course map + content of es-s01, es-s02, es-u01…u04: 138 words (23 new `es-*-6001…6023`), Russian meanings in `content/es/ru.yaml`, 10 lessons `es-g-2001…2010`; units u05–u20 have titles and «Я могу…» only | ✅ 2026-12-17 |
| 2a | Independent review (accuracy + coverage, 2026-12-16): fixes in lessons/notes; u01–u04 + 18 items `es-*-6024…6041` (de/en/a, *¿Cómo estás?*, survival phrases, questions about the other person), workplaces and question words; map u05–u20 reordered (verbs earlier, comparatives, imperative, invitations, past contrasts); rules limited to reached units | ✅ 2026-12-16 |
| 3 | E4 Russian meanings ✅ (step 1); E5 picture before the answer on «Обратная» cards ✅; E6 device voice ✅ (🔊 speaks Spanish words, examples, lesson sentences and conjugation answers with speechSynthesis es-ES when there is no mp3; hidden if the device has no Spanish voice); E7 «Есть ещё время?» on the home screen while the course is on: «➕ Ещё 5 слов курса», «🔁 Спряжение», «📘 Следующее правило» ✅ | ✅ 2026-12-16 |
| 3a | **P3 conjugation drill before u05**: `conj-presente` review cards for the 9 course verbs of u01–u04 (once the meaning card is past the learning steps) + «🔁 Спряжение» free practice in «Курс»; stress underline on course words | ✅ 2026-12-16 |
| 4 | P1: 471 Russian-translated Tatoeba examples for 188 course words (`content/es/examples-ru.yaml`, picked by `scripts/es-examples.py`, ~40 wrong-sense/odd picks removed by hand); learning shows up to 3, each review one at random. P2: «🧩 Слово в предложении» card (`ctx`) | ✅ 2026-12-16 |
| 5 | Units u05–u08 ✅ 2026-12-16 (two sub-agents, reviewed by hand: 159 words/phrases, lessons es-g-2011…2018, examples, conjugation tables; reflexive tables built from the Wiktionary tables of the base verb + me/te/se…; gustar has no table on purpose); u09–u10 ✅ 2026-12-16 (78 words, 16 phrases, lessons es-g-2019…2022; rejected example picks are listed in `REJECTED` of scripts/es-examples.py); 26 pictures for u05–u08 ✅; u11–u12 ✅ 2026-12-16 (78 words, 14 phrases, lessons es-g-2023…2026; llover/nevar have no drill table on purpose). All 12 A1 units done; next ids for u13+: items es-*-6500+, lessons es-g-2027+ | ⏳ |
| 6 | P4 «Трудные слова» ✅ 2026-12-16: «Мои слова» marks words with ≥ 3 lapses 😣 and filters them; «💪 Потренировать трудные слова» runs the Learn drill on them with all examples (practice only, no FSRS answers; `GET /api/words/hard`, smoke `23-hard-words.ts`). P5 spot-check ✅ 2026-12-16: once a day, while the course is on, up to 3 Spanish words skipped with «Уже знаю» / placement come due in «Повторить», marked «🎯 Проверка»; a miss is an ordinary Again (`spotCheckKnown` in es-course.ts, setting `es_spot_check_day`). P6 ✅ 2026-12-16: «✍️ Напиши 3–5 предложений» on every Spanish unit page → the bot's writing check (Russian explanations, level set to the unit), mistakes saved as «✏️ Как правильно?» cards, unit words found in the text listed (`POST /api/course/units/:id/practice`; the text is not stored or logged) | ✅ |
| 7 | Units u13–u20 (A2) + reading texts: u13–u14 ✅ 2026-12-16 (67 words, 22 phrases, lessons es-g-2027…2030); u15–u16 ✅ 2026-12-16 (76 words, 15 phrases, lessons es-g-2031…2034: doler, tener que / hay que, tú imperative, pretérito perfecto); u17–u18 ✅ 2026-12-16 (69 words, 15 phrases, lessons es-g-2035…2038: indefinido regular + irregular, perfecto vs indefinido, hace / desde hace); u19–u20 ✅ 2026-12-16 (77 words, 14 phrases, lessons es-g-2039…2042: imperfecto, antes/ahora, le/les, polite requests, background vs event). **All 20 units are in** (next free ids: items es-*-6900+, lessons es-g-2043+). Reading texts ✅ 2026-12-16: one per unit (es-r-2001…2020), shown in the unit screen and in «Чтение» only once the unit is reached; next free reading id es-r-2021 | ✅ |
| 8 | After the course: unpark, B1 path (old lessons, tuned FSRS) | ⏳ |

**From the coverage review (to do with the steps above):**
- Listening: «🎧 Напиши, что слышишь» ✅ 2026-12-16 — review card `dict` for course phrases (≤ 8 words, no «…» templates) once their meaning is known; device voice, normal and 🐢 slow, checked like a cloze (`dictable` in core/ctx.ts, `DictReview.tsx`). «🔢 Числа на слух» ✅ 2026-12-16 in «Курс» from u03: the device voice says a number (0–100; prices to 1000 from u11; years from u12) or a Spanish mobile number (digit by digit or in pairs), typed in digits, then shown with its words (`esNumber` in core/numbers.ts); practice only. «🗣 Прочитать вслух» ✅ 2026-12-16: on every Spanish course text (es-r-2001…2020) — the text goes to the bot chat, the next voice message (within an hour, until 90% is understood) is transcribed in Spanish and compared word by word, with the words not recognised listed (`readAloudCheck` in core/aloud.ts, feature `readaloud.ts`; nothing stored).
- Every lesson gets 1–2 sentence-building exercises from Russian (*Я из Литвы* → *Soy de Lituania*), not only one-word cloze. ✅ 2026-12-16: 2 per course lesson (es-g-2001…2042, 84), a cloze whose text is just `___` typed whole from the Russian («Переведи»), with accepted variants in `also`; up to 2 on top of the 8 cloze exercises.
- Recycling: later units' exercises and texts reuse earlier words; a mixed check every 4 units (✅ 2026-12-16: «🔀 Смешанная проверка» after u04/u08/…/u20 in «Курс», 20 questions on words met in those 4 units, both directions, practice only, missed words listed); contrast drills (ser/estar,
  hay/está, perfecto/indefinido) ✅ 2026-12-16: «⚖️ Трудные пары» in «Курс» — ser/estar (u05), hay/está (u06), perfecto/indefinido (u17), imperfecto/indefinido (u20), 16 hand-written sentences each with a «почему» (`content/es/course/contrasts.yaml`, `Contrast` in core). Presente vs estar + gerundio left out on purpose: the simple present is also right for «now».
- Pace: ~90 hours at 20 min/day until Sep 2027 vs ~180–200 for a solid A2 (estimate) → plan 1 unit per 1.5–2 weeks with a
  review day; 10–15 min of outside listening a few times a week adds the missing hours.
- Duplicates: old phrasebook `es-p-0001/0003/0010` repeat course phrases; they stay parked while the course is on.

**As built (2026-12-17):**
- Switch: setting `es_course` {on, since, prev} — `apps/worker/src/es-course.ts`. The owner's deployment switches itself on at
  its first request (since 2026-12-17 00:00 Vilnius); new words ES 8 / LT 0; off restores `prev`. Mini App ⚙️ «🇪🇸 Испанский:
  курс с нуля»; `GET/PUT /api/es-course`. Smoke switches it off first and tests it in `22-es-course.ts`.
- Parking: due = 2101-01-01 (`ES_PARKED`) for Spanish word/phrase/lesson cards outside the reached units (`reachedUnits`:
  up to the current unit, or further if a word of a later unit was introduced since the start); reached → due now (a check
  of words met before); off → back to the FSRS due date. Runs before /queue, /learn, /session and the morning message.
- A unit counts a word as learned only if it was answered since the course start (`learnedSince`).
- Conjugation drill (P3): tables in `content/es/conjugations.yaml` (from Wiktionary via `python3 scripts/es-conj.py <verb ids>`,
  never typed by hand; build checks: course verb, 6 forms, known tense). `packages/core/src/conj.ts`: tenses (`CONJ_TENSES`,
  `unit` = the unit that unlocks a later tense — wire it in when u16+ get tables), persons, `conjExercise`. Card
  `es-w-0014:conj-presente` (`ensureCards`, course on, meaning card in state 2/3); review asks one random person, then the
  table (`ConjReview.tsx`). `GET /api/es-course/conj` → «🔁 Спряжение» in «Курс»: 10 questions on met verbs, not scheduled.
- Examples (P1): `examples-ru.yaml` entries come first, the item's own Russian-translated examples after, English ones are
  dropped for course words; `ex_audio: false` when the first example changed (its mp3 says the old one → device voice).
  Mini App `Examples.tsx`: Learn shows up to 3 (Spanish only), reviews rotate (`exampleIndex`, Spanish only).
- Context card (P2): `packages/core/src/ctx.ts` (`ctxExercise`, `ctxExamples`: whole-word match of the word or any
  conjugated form, Russian translation, not phrases). Card `<id>:ctx` for course words once the meaning is known (like
  «Обратная»), `CtxReview.tsx`; a random usable example each time.
- Stress: course words get `stress` with the stressed vowel underlined (U+0332, `es-stress.ts`, RAE rules), not ´.
- Rule of the day: Lithuanian days become Spanish days while on; only lessons of the reached units (`esRuleLessonIds`), so
  rules keep pace with the words and never fall into the old English lessons; no lesson left → a review day.
- Russian everywhere for course content: `meaningOf` and cards prefer `meaning.ru`; quizzes take distractors with the same
  meaning language; grammar screen shows `explanation.ru` first; ids es-g/r-2001+ and es-w/p-6001+ are validated as Russian
  (`explanationLangOf`). Tatoeba Spanish–Russian pairs: `python3 scripts/tatoeba.py es-ru 'regex'`.
- Pictures: 233 more hand-drawn SVGs for A1 words (sub-agent, 2026-12-17); 80 A1 words skipped on purpose (function words,
  abstract). A2 words in progress.

Pictures: run `python3 scripts/images.py` once `CLOUDFLARE_API_TOKEN` (Workers AI) is in `apps/worker/.dev.vars`; write
scenes for each unit's concrete words; abstract words get `~`.
