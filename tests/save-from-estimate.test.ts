import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildSaveFoodPayloadFromParsedItem,
  getSaveFoodFingerprint,
} from "../src/lib/save-food";
import {
  insertMealLogs,
  listSgFoods,
  saveParsedItemsToUserFoods,
} from "../src/lib/repository";
import type { ParsedMealItem } from "../src/types/nutrition";

// Ensure repository tests run against isolated in-memory store, never live Supabase
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

function makeEstimateItem(overrides?: Partial<ParsedMealItem>): ParsedMealItem {
  return {
    item_name: "Roasted Chicken Rice (Breast, No Skin, Less Rice)",
    brand: null,
    category: "hawker",
    serving_desc: "1 plate (~320g)",
    quantity: 1,
    calories: 465,
    protein_g: 36.5,
    carbs_g: 52.0,
    fat_g: 11.5,
    source_type: "estimate",
    source_name: "HPB SG FoodID + AI Adjustment",
    source_url: null,
    confidence: "medium",
    certainty_pct: 75,
    notes: "Adjusted for breast meat without skin and 25% less rice.",
    can_cache_to_db: false,
    ...overrides,
  };
}

describe("saving directly from AI / web search estimate results", () => {
  it("normalizes scaled portion quantities back to a 1x serving and preserves source metadata", () => {
    const scaledItem = makeEstimateItem({
      item_name: "Bo Ya Jue Xian (Large, 30% Sugar)",
      brand: "CHAGEE",
      category: "bubble_tea",
      serving_desc: "1 large cup (700ml)",
      quantity: 1.5,
      calories: 360,
      protein_g: 6.0,
      carbs_g: 69.0,
      fat_g: 6.6,
      source_type: "web_grounded",
      source_name: "CHAGEE SG Menu",
      source_url: "https://chagee.com.sg/menu",
      can_cache_to_db: true,
    });

    const payload = buildSaveFoodPayloadFromParsedItem(scaledItem, {
      rawQuery: "large chagee bo ya 30%",
      isSingleItemResult: true,
      engineMode: "tavily_gemini",
    });

    assert.equal(payload.calories, 240);
    assert.equal(payload.protein_g, 4);
    assert.equal(payload.carbs_g, 46);
    assert.equal(payload.fat_g, 4.4);
    assert.equal(payload.source_type, "web_grounded");
    assert.equal(payload.source_url, "https://chagee.com.sg/menu");
    assert.ok(payload.aliases.includes("large chagee bo ya 30%"));
    assert.ok(payload.aliases.includes("bo ya jue xian (large, 30% sugar)"));
  });

  it("does not attach a multi-item combined query as an alias on individual items", () => {
    const item = makeEstimateItem({ item_name: "Kopi C Siew Dai" });
    const payload = buildSaveFoodPayloadFromParsedItem(item, {
      rawQuery: "kopi c siew dai + kaya toast + 2 eggs",
      isSingleItemResult: false,
      engineMode: "gemini_llm",
    });

    assert.equal(
      payload.aliases.includes("kopi c siew dai + kaya toast + 2 eggs"),
      false
    );
    assert.ok(payload.aliases.includes("kopi c siew dai"));
  });

  it("changes fingerprint when user tweaks macros or picks a different estimate tier", () => {
    const baseItem = makeEstimateItem();
    const typical = buildSaveFoodPayloadFromParsedItem(baseItem);
    const lighter = buildSaveFoodPayloadFromParsedItem(baseItem, {
      basePerUnit: {
        calories: 410,
        protein_g: 35,
        carbs_g: 46,
        fat_g: 9.5,
      },
    });

    assert.notEqual(
      getSaveFoodFingerprint(typical),
      getSaveFoodFingerprint(lighter)
    );
  });

  it("saves AI estimate items directly to user's private My Saved Foods without logging", async () => {
    const userId = `tg:save-direct-${Math.random().toString(36).slice(2)}`;
    const otherUserId = `tg:other-${Math.random().toString(36).slice(2)}`;
    const item = makeEstimateItem();

    const saved = await saveParsedItemsToUserFoods({
      userId,
      items: [item],
      rawQuery: "chicken rice breast no skin less rice",
    });

    assert.equal(saved.length, 1);
    assert.equal(saved[0].owner_user_id, userId);
    assert.equal(saved[0].calories, 465);
    assert.equal(saved[0].source_type, "estimate");

    const mine = await listSgFoods({ userId, scope: "mine" });
    const otherMine = await listSgFoods({ userId: otherUserId, scope: "mine" });
    const sgRepo = await listSgFoods({ userId, scope: "sg" });

    assert.equal(mine.length, 1);
    assert.equal(mine[0].name, item.item_name);
    assert.equal(otherMine.length, 0);
    assert.equal(
      sgRepo.some((f) => f.name === item.item_name),
      false
    );

    // Updating the same saved food overwrites cleanly rather than duplicating
    await saveParsedItemsToUserFoods({
      userId,
      items: [makeEstimateItem({ calories: 430, fat_g: 9.0 })],
    });
    const mineAfterUpdate = await listSgFoods({ userId, scope: "mine" });
    assert.equal(mineAfterUpdate.length, 1);
    assert.equal(mineAfterUpdate[0].calories, 430);
    assert.equal(mineAfterUpdate[0].fat_g, 9);
  });

  it("saves non-verified AI estimates when logging with save_to_my_foods=true and links food_id", async () => {
    const userId = `tg:log-and-save-${Math.random().toString(36).slice(2)}`;
    const item = makeEstimateItem({
      item_name: "Thunder Tea Rice (Extra Tofu)",
      calories: 520,
      protein_g: 24,
      carbs_g: 62,
      fat_g: 18,
      can_cache_to_db: false,
      save_to_my_foods: true,
    });

    const logs = await insertMealLogs({
      userId,
      loggedDate: "2026-12-08",
      mealType: "lunch",
      rawQuery: "thunder tea rice extra tofu",
      loggedVia: "web",
      items: [item],
      cacheVerifiedToDb: false,
    });

    assert.equal(logs.length, 1);
    assert.ok(logs[0].food_id, "meal log should link to the newly saved food");

    const mine = await listSgFoods({ userId, scope: "mine" });
    assert.equal(mine.length, 1);
    assert.equal(mine[0].id, logs[0].food_id);
    assert.equal(mine[0].calories, 520);
  });
});
