import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { getSgToday, shiftSgDate } from "../src/lib/date-sg";
import {
  getMealLogsByDate,
  getRecentTrends,
  insertMealLogs,
  updateMealLog,
} from "../src/lib/repository";

// Ensure repository tests run against isolated in-memory store, never live Supabase
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

describe("editing already logged meals across day and week", () => {
  const today = getSgToday();
  const twoDaysAgo = shiftSgDate(today, -2);
  let userId: string;

  beforeEach(() => {
    userId = `tg:test-${Math.random().toString(36).slice(2)}`;
  });

  it("edits calories, macros, portion multiplier, and meal type on a logged item", async () => {
    const [created] = await insertMealLogs({
      userId,
      loggedDate: today,
      mealType: "lunch",
      rawQuery: "boost berry blast",
      loggedVia: "mini_app",
      items: [
        {
          item_name: "Berry Blast, Medium",
          brand: "Boost Juice",
          category: "bubble_tea",
          serving_desc: "Medium 400ml cup",
          quantity: 1,
          calories: 198,
          protein_g: 5.2,
          carbs_g: 38.8,
          fat_g: 4.0,
          source_type: "brand_official",
          source_name: "Boost Juice Singapore",
          source_url: "https://www.boostjuicebars.com.sg/drinks/blueberry-burst",
          confidence: "high",
          notes: null,
        },
      ],
    });

    const updated = await updateMealLog(userId, created.id, {
      item_name: "Berry Blast, Medium (shared)",
      meal_type: "drink",
      quantity: 0.75,
      calories: 149,
      protein_g: 3.9,
      carbs_g: 29.1,
      fat_g: 3.0,
    });

    assert.ok(updated);
    assert.equal(updated.item_name, "Berry Blast, Medium (shared)");
    assert.equal(updated.meal_type, "drink");
    assert.equal(updated.quantity, 0.75);
    assert.equal(updated.calories, 149);
    assert.equal(updated.protein_g, 3.9);

    const todayLogs = await getMealLogsByDate(userId, today);
    assert.equal(todayLogs.length, 1);
    assert.equal(todayLogs[0].calories, 149);
  });

  it("moves a logged meal to another date in the week and updates 7-day trends", async () => {
    const [created] = await insertMealLogs({
      userId,
      loggedDate: today,
      mealType: "dinner",
      rawQuery: "filet o fish",
      loggedVia: "mini_app",
      items: [
        {
          item_name: "Filet-O-Fish",
          brand: "McDonald's SG",
          category: "fast_food",
          serving_desc: "1 burger",
          quantity: 1,
          calories: 332,
          protein_g: 15,
          carbs_g: 37,
          fat_g: 14,
          source_type: "brand_official",
          source_name: "McDonald's SG",
          source_url: null,
          confidence: "high",
          notes: null,
        },
      ],
    });

    await updateMealLog(userId, created.id, {
      logged_date: twoDaysAgo,
      calories: 400,
    });

    const todayLogs = await getMealLogsByDate(userId, today);
    const earlierLogs = await getMealLogsByDate(userId, twoDaysAgo);
    assert.equal(todayLogs.length, 0);
    assert.equal(earlierLogs.length, 1);
    assert.equal(earlierLogs[0].calories, 400);

    const { trends, weekLogs } = await getRecentTrends(userId, 7, today);
    assert.equal(weekLogs.length, 1);
    const earlierTrend = trends.find((d) => d.date === twoDaysAgo);
    assert.ok(earlierTrend);
    assert.equal(earlierTrend.calories, 400);
    assert.equal(earlierTrend.count, 1);
  });

  it("blocks another user from editing someone else's logged meal", async () => {
    const [created] = await insertMealLogs({
      userId,
      loggedDate: today,
      mealType: "snack",
      loggedVia: "mini_app",
      items: [
        {
          item_name: "Curry'O",
          brand: "Old Chang Kee",
          category: "cafe_bakery",
          serving_desc: "1 puff",
          quantity: 1,
          calories: 345,
          protein_g: 7.5,
          carbs_g: 36,
          fat_g: 19,
          source_type: "hpb_sg",
          source_name: "HPB SG FoodID",
          source_url: null,
          confidence: "high",
          notes: null,
        },
      ],
    });

    const intrusion = await updateMealLog("tg:other-user", created.id, {
      calories: 9999,
    });
    assert.equal(intrusion, null);

    const ownerLogs = await getMealLogsByDate(userId, today);
    assert.equal(ownerLogs[0].calories, 345);
  });
});
