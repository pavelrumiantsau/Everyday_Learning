// Spanish numbers in words, 0–2099 (docs/ES-PLAN.md, listening): «🔢 Числа на слух» says a number with the device voice
// from these words and shows them after the answer. Masculine forms (uno, veintiuno, doscientos), as when counting.

const UNITS = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince",
  "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis",
  "veintisiete", "veintiocho", "veintinueve"];
const TENS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const HUNDREDS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

function below100(n: number): string {
  if (n < 30) return UNITS[n]!;
  const t = Math.floor(n / 10), u = n % 10;
  return u ? `${TENS[t]} y ${UNITS[u]}` : TENS[t]!;
}

function below1000(n: number): string {
  if (n < 100) return below100(n);
  if (n === 100) return "cien";
  const h = Math.floor(n / 100), rest = n % 100;
  return rest ? `${HUNDREDS[h]} ${below100(rest)}` : HUNDREDS[h]!;
}

/** 0–2099 in words: 47 → "cuarenta y siete", 150 → "ciento cincuenta", 1991 → "mil novecientos noventa y uno". */
export function esNumber(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 2099) throw new RangeError(`esNumber: ${n} is outside 0–2099`);
  if (n < 1000) return below1000(n);
  const th = Math.floor(n / 1000), rest = n % 1000;
  const head = th === 1 ? "mil" : `${below1000(th)} mil`;
  return rest ? `${head} ${below1000(rest)}` : head;
}
