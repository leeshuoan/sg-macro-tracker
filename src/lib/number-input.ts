/**
 * Utilities for clean numeric text inputs (no "017" leading-zero bug)
 * and drift-free portion multiplier scaling.
 */

export interface MacroValues {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

/**
 * Sanitizes raw user input for a non-negative numeric text field.
 * Returns `null` if the string has disallowed characters (caller should ignore).
 *
 * Key guarantees:
 * - Clearing the input returns `""` (never forces `"0"` while typing).
 * - Typing digits onto `"0"` strips the redundant leading zero: `"017"` -> `"17"`.
 * - Preserves `"0"`, `"0."`, `"0.5"`, and converts `".5"` -> `"0.5"`.
 */
export function sanitizeNumericInput(
  raw: string,
  options?: { allowDecimal?: boolean }
): string | null {
  const allowDecimal = options?.allowDecimal ?? true;
  if (raw === "") return "";

  const pattern = allowDecimal ? /^\d*\.?\d*$/ : /^\d*$/;
  if (!pattern.test(raw)) return null;

  if (allowDecimal) {
    if (raw === ".") return "0.";
    if (raw.startsWith(".")) return `0${raw}`;

    const dotIdx = raw.indexOf(".");
    if (dotIdx !== -1) {
      const intPart = raw.slice(0, dotIdx).replace(/^0+(?=\d)/, "") || "0";
      const fracPart = raw.slice(dotIdx + 1);
      return `${intPart}.${fracPart}`;
    }
  }

  return raw.replace(/^0+(?=\d)/, "");
}

export function parseNumericInput(text: string, fallback = 0): number {
  if (!text || text === ".") return fallback;
  const parsed = Number(text);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function formatCleanNumber(n: number, maxDecimals = 2): string {
  if (!Number.isFinite(n)) return "0";
  const factor = Math.pow(10, maxDecimals);
  return String(Math.round(n * factor) / factor);
}

export function clampMultiplier(n: number, min = 0.05, max = 50): number {
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.min(Math.max(n, min), max);
}

export function computeBasePerUnit(
  macros: MacroValues,
  quantity: number
): MacroValues {
  const qty = Math.max(quantity || 1, 0.01);
  return {
    calories: macros.calories / qty,
    protein_g: macros.protein_g / qty,
    carbs_g: macros.carbs_g / qty,
    fat_g: macros.fat_g / qty,
  };
}

export function scaleMacrosFromBase(
  base: MacroValues,
  newQuantity: number
): MacroValues & { quantity: number } {
  const qty = clampMultiplier(newQuantity);
  return {
    quantity: Math.round(qty * 100) / 100,
    calories: Math.round(base.calories * qty),
    protein_g: Math.round(base.protein_g * qty * 10) / 10,
    carbs_g: Math.round(base.carbs_g * qty * 10) / 10,
    fat_g: Math.round(base.fat_g * qty * 10) / 10,
  };
}

export const HIGH_CERTAINTY_THRESHOLD = 90;

export type EstimateTier = "low" | "mid" | "high";

export interface NormalizedEstimateRange {
  low: MacroValues;
  mid: MacroValues;
  high: MacroValues;
}

function roundMacros(m: MacroValues): MacroValues {
  return {
    calories: Math.max(0, Math.round(m.calories)),
    protein_g: Math.max(0, Math.round(m.protein_g * 10) / 10),
    carbs_g: Math.max(0, Math.round(m.carbs_g * 10) / 10),
    fat_g: Math.max(0, Math.round(m.fat_g * 10) / 10),
  };
}

/**
 * Normalizes an item's estimate range based on certainty:
 * - If certainty_pct >= 90 (e.g., published McDonald's SG / Boost Juice SG specs),
 *   returns null so the UI stays clean with the exact published value.
 * - If certainty_pct < 90, returns a strictly ordered { low, mid, high } range
 *   (falling back to a sensible +/-12% spread around `mid` if the LLM omitted a range).
 */
export function normalizeEstimateRange(params: {
  certaintyPct: number;
  mid: MacroValues;
  candidateRange?: {
    low?: MacroValues | null;
    high?: MacroValues | null;
  } | null;
}): NormalizedEstimateRange | null {
  if (params.certaintyPct >= HIGH_CERTAINTY_THRESHOLD) {
    return null;
  }

  const mid = roundMacros(params.mid);
  if (mid.calories <= 0) return null;

  const rawLow = params.candidateRange?.low
    ? roundMacros(params.candidateRange.low)
    : null;
  const rawHigh = params.candidateRange?.high
    ? roundMacros(params.candidateRange.high)
    : null;

  const validLow =
    rawLow && rawLow.calories > 0 && rawLow.calories < mid.calories
      ? rawLow
      : roundMacros({
          calories: mid.calories * 0.88,
          protein_g: mid.protein_g * 0.92,
          carbs_g: mid.carbs_g * 0.9,
          fat_g: mid.fat_g * 0.82,
        });

  const validHigh =
    rawHigh && rawHigh.calories > mid.calories
      ? rawHigh
      : roundMacros({
          calories: mid.calories * 1.14,
          protein_g: mid.protein_g * 1.08,
          carbs_g: mid.carbs_g * 1.12,
          fat_g: mid.fat_g * 1.2,
        });

  return {
    low: validLow,
    mid,
    high: validHigh,
  };
}

export interface ParsedManualCommand {
  item_name: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

/**
 * Parses `/log <name> <kcal> [protein] [carbs] [fat]` for instant manual logging
 * without AI or web lookup. Supports multi-word meal names.
 *
 * Examples:
 * - `/log Protein Oats 420 35 45 10`
 * - `/log Homemade Chicken Salad 350`
 */
export function parseManualLogCommand(text: string): ParsedManualCommand | null {
  const trimmed = text.trim();
  const match = trimmed.match(/^\/log(?:@\w+)?\s+(.+)$/i);
  if (!match) return null;

  const body = match[1].trim();
  // Match either 4 trailing numbers (kcal P C F) or 1 trailing number (kcal only)
  const fourNums = body.match(
    /^(.+?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)$/
  );
  if (fourNums) {
    const [, name, kcal, p, c, f] = fourNums;
    return {
      item_name: name.trim(),
      calories: Math.round(Number(kcal)),
      protein_g: Math.round(Number(p) * 10) / 10,
      carbs_g: Math.round(Number(c) * 10) / 10,
      fat_g: Math.round(Number(f) * 10) / 10,
    };
  }

  const oneNum = body.match(/^(.+?)\s+(\d+(?:\.\d+)?)$/);
  if (oneNum) {
    const [, name, kcal] = oneNum;
    return {
      item_name: name.trim(),
      calories: Math.round(Number(kcal)),
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
    };
  }

  return null;
}
