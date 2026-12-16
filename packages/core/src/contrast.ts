// «⚖️ Трудные пары» (docs/ES-PLAN.md, contrast drills): ser / estar, hay / está, perfecto / indefinido… Each contrast is a
// set of sentences with one blank and 2–3 options; a short Russian «почему» after each answer. Unlocked with its unit.
// Content: content/es/course/contrasts.yaml (sentences written and checked by hand, like the lessons' exercises).
import { z } from "zod";

const CYRILLIC = /[а-яё]/i;

export const ContrastItem = z
  .object({
    /** Sentence with exactly one blank: "Mi hermano ___ médico." */
    text: z.string().min(1),
    /** 2–3 choices, e.g. ["es", "está"]. */
    options: z.array(z.string().trim().min(1)).min(2).max(3),
    /** Index of the right choice. */
    answer: z.number().int().min(0),
    /** Russian translation of the whole sentence. */
    translation: z.string().regex(CYRILLIC, "translation must be in Russian"),
    /** One short line in Russian: why this choice. */
    why: z.string().regex(CYRILLIC, "why must be in Russian"),
  })
  .superRefine((x, ctx) => {
    if (x.text.split("___").length !== 2) ctx.addIssue({ code: "custom", path: ["text"], message: "text needs exactly one ___" });
    if (x.answer >= x.options.length) ctx.addIssue({ code: "custom", path: ["answer"], message: "answer must be an index into options" });
    if (new Set(x.options).size !== x.options.length) ctx.addIssue({ code: "custom", path: ["options"], message: "options must differ" });
  });
export type ContrastItem = z.infer<typeof ContrastItem>;

export const Contrast = z.object({
  id: z.string().regex(/^es-c-\d{2}$/),
  /** «Ser или estar?» */
  title: z.string().min(1),
  /** The course unit that unlocks it (es-u05). */
  unit: z.string().regex(/^es-u\d{2}$/),
  /** The rule in one or two short Russian sentences, shown before the drill. */
  rule: z.string().regex(CYRILLIC, "rule must be in Russian"),
  items: z.array(ContrastItem).min(10),
});
export type Contrast = z.infer<typeof Contrast>;
export const ContrastFile = z.array(Contrast);
