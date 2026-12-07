import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeBasePerUnit,
  HIGH_CERTAINTY_THRESHOLD,
  normalizeEstimateRange,
  scaleMacrosFromBase,
} from "../src/lib/number-input";

describe("normalizeEstimateRange — certainty >= 90% threshold", () => {
  it("hides estimate_range for published items at >= 90% certainty (e.g. McDonald's SG)", () => {
    const fof = { calories: 332, protein_g: 15, carbs_g: 37, fat_g: 14 };

    assert.equal(
      normalizeEstimateRange({
        certaintyPct: HIGH_CERTAINTY_THRESHOLD,
        mid: fof,
        candidateRange: {
          low: { calories: 300, protein_g: 14, carbs_g: 34, fat_g: 12 },
          high: { calories: 360, protein_g: 16, carbs_g: 40, fat_g: 16 },
        },
      }),
      null
    );

    assert.equal(
      normalizeEstimateRange({
        certaintyPct: 95,
        mid: fof,
      }),
      null
    );
  });

  it("preserves LLM low/mid/high range when certainty < 90% (e.g. Char Kway Teow)", () => {
    const range = normalizeEstimateRange({
      certaintyPct: 75,
      mid: { calories: 800, protein_g: 22, carbs_g: 80, fat_g: 42 },
      candidateRange: {
        low: { calories: 750, protein_g: 21, carbs_g: 76, fat_g: 38 },
        high: { calories: 850, protein_g: 23, carbs_g: 84, fat_g: 47 },
      },
    });

    assert.ok(range);
    assert.equal(range.low.calories, 750);
    assert.equal(range.mid.calories, 800);
    assert.equal(range.high.calories, 850);
  });

  it("falls back to clean ordered bounds if LLM omits or inverts a bound", () => {
    const range = normalizeEstimateRange({
      certaintyPct: 70,
      mid: { calories: 744, protein_g: 22, carbs_g: 78, fat_g: 38 },
      candidateRange: {
        low: { calories: 900, protein_g: 25, carbs_g: 90, fat_g: 45 }, // invalid: higher than mid
        high: null,
      },
    });

    assert.ok(range);
    assert.ok(range.low.calories < range.mid.calories);
    assert.ok(range.high.calories > range.mid.calories);
  });

  it("combines Lighter / Typical / Generous selection cleanly with custom portion multipliers", () => {
    const range = normalizeEstimateRange({
      certaintyPct: 75,
      mid: { calories: 800, protein_g: 22, carbs_g: 80, fat_g: 42 },
      candidateRange: {
        low: { calories: 720, protein_g: 20, carbs_g: 74, fat_g: 36 },
        high: { calories: 880, protein_g: 24, carbs_g: 86, fat_g: 48 },
      },
    })!;

    const lowBase = computeBasePerUnit(range.low, 1);
    const highBase = computeBasePerUnit(range.high, 1);

    // Half plate of Lighter vs Generous CKT
    assert.equal(scaleMacrosFromBase(lowBase, 0.5).calories, 360);
    assert.equal(scaleMacrosFromBase(highBase, 0.5).calories, 440);
    // 1.25x plate of Generous CKT
    assert.equal(scaleMacrosFromBase(highBase, 1.25).calories, 1100);
  });
});
