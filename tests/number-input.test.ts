import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clampMultiplier,
  computeBasePerUnit,
  formatCleanNumber,
  parseManualLogCommand,
  parseNumericInput,
  sanitizeNumericInput,
  scaleMacrosFromBase,
} from "../src/lib/number-input";

describe("sanitizeNumericInput — fixes leading-zero (017) bug", () => {
  it("strips leading zeros when typing onto a default 0 (017 -> 17)", () => {
    assert.equal(sanitizeNumericInput("01", { allowDecimal: false }), "1");
    assert.equal(sanitizeNumericInput("017", { allowDecimal: false }), "17");
    assert.equal(sanitizeNumericInput("00017", { allowDecimal: false }), "17");
    assert.equal(sanitizeNumericInput("017", { allowDecimal: true }), "17");
  });

  it("allows clearing the input completely without forcing 0", () => {
    assert.equal(sanitizeNumericInput("", { allowDecimal: false }), "");
    assert.equal(sanitizeNumericInput("", { allowDecimal: true }), "");
  });

  it("handles zero and decimal inputs cleanly", () => {
    assert.equal(sanitizeNumericInput("0", { allowDecimal: false }), "0");
    assert.equal(sanitizeNumericInput("00", { allowDecimal: false }), "0");
    assert.equal(sanitizeNumericInput("0.", { allowDecimal: true }), "0.");
    assert.equal(sanitizeNumericInput("0.5", { allowDecimal: true }), "0.5");
    assert.equal(sanitizeNumericInput("00.5", { allowDecimal: true }), "0.5");
    assert.equal(sanitizeNumericInput(".25", { allowDecimal: true }), "0.25");
    assert.equal(sanitizeNumericInput(".", { allowDecimal: true }), "0.");
  });

  it("rejects invalid characters and decimals in integer-only fields", () => {
    assert.equal(sanitizeNumericInput("17a", { allowDecimal: true }), null);
    assert.equal(sanitizeNumericInput("-5", { allowDecimal: true }), null);
    assert.equal(sanitizeNumericInput("1.2.3", { allowDecimal: true }), null);
    assert.equal(sanitizeNumericInput("17.5", { allowDecimal: false }), null);
  });

  it("parses and formats clean numeric values", () => {
    assert.equal(parseNumericInput("17"), 17);
    assert.equal(parseNumericInput("", 0), 0);
    assert.equal(parseNumericInput("0.75"), 0.75);
    assert.equal(formatCleanNumber(1.2500001, 2), "1.25");
    assert.equal(formatCleanNumber(17, 0), "17");
  });
});

describe("custom portion multiplier scaling", () => {
  it("scales macros accurately for arbitrary custom multipliers", () => {
    const base = computeBasePerUnit(
      { calories: 332, protein_g: 15, carbs_g: 37, fat_g: 14 },
      1
    );

    const quarter = scaleMacrosFromBase(base, 0.25);
    assert.deepEqual(quarter, {
      quantity: 0.25,
      calories: 83,
      protein_g: 3.8,
      carbs_g: 9.3,
      fat_g: 3.5,
    });

    const custom = scaleMacrosFromBase(base, 1.35);
    assert.deepEqual(custom, {
      quantity: 1.35,
      calories: 448,
      protein_g: 20.3,
      carbs_g: 50,
      fat_g: 18.9,
    });
  });

  it("does not drift when scaling repeatedly from base unit", () => {
    const original = { calories: 198, protein_g: 5.2, carbs_g: 38.8, fat_g: 4 };
    const base = computeBasePerUnit(original, 1);

    // Scale through several non-trivial fractions, then back to 1x
    scaleMacrosFromBase(base, 0.33);
    scaleMacrosFromBase(base, 1.75);
    const backToOne = scaleMacrosFromBase(base, 1);

    assert.deepEqual(backToOne, {
      quantity: 1,
      calories: 198,
      protein_g: 5.2,
      carbs_g: 38.8,
      fat_g: 4,
    });
  });

  it("clamps extreme multipliers safely", () => {
    assert.equal(clampMultiplier(0.001), 0.05);
    assert.equal(clampMultiplier(999), 50);
    assert.equal(clampMultiplier(-2), 1);
  });
});

describe("parseManualLogCommand — Telegram /log custom meal entry", () => {
  it("parses multi-word meal name with kcal, protein, carbs, and fat", () => {
    assert.deepEqual(
      parseManualLogCommand("/log Home Protein Oats 420 35.5 45 10.2"),
      {
        item_name: "Home Protein Oats",
        calories: 420,
        protein_g: 35.5,
        carbs_g: 45,
        fat_g: 10.2,
      }
    );
  });

  it("parses calories-only custom meal command", () => {
    assert.deepEqual(
      parseManualLogCommand("/log Chicken Salad 350"),
      {
        item_name: "Chicken Salad",
        calories: 350,
        protein_g: 0,
        carbs_g: 0,
        fat_g: 0,
      }
    );
  });

  it("returns null for invalid or incomplete /log commands", () => {
    assert.equal(parseManualLogCommand("/log"), null);
    assert.equal(parseManualLogCommand("/log Chicken Salad"), null);
  });
});
