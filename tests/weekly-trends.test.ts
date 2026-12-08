import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getSgWeekDates, getSgWeekStartSunday } from "../src/lib/date-sg";
import {
  buildWeeklyAverages,
  computeDailyBarChartScale,
} from "../src/lib/trends";
import type { MealLog } from "../src/types/nutrition";

function makeLog(logged_date: string, calories: number, protein_g = 120): MealLog {
  return {
    id: `${logged_date}-${Math.random()}`,
    user_id: "tg:test",
    logged_date,
    meal_type: "lunch",
    raw_query: null,
    item_name: "Meal",
    brand: null,
    serving_desc: "1 serving",
    quantity: 1,
    calories,
    protein_g,
    carbs_g: 200,
    fat_g: 60,
    source_type: "estimate",
    source_name: null,
    source_url: null,
    confidence: "high",
    food_id: null,
    logged_via: "mini_app",
    created_at: `${logged_date}T04:00:00Z`,
  };
}

describe("Sunday-start week calendar helpers", () => {
  it("computes the correct Sunday start across weekdays and month boundaries", () => {
    // 2026-12-06 is Sunday, 2026-12-07 is Monday, 2026-12-12 is Saturday
    assert.equal(getSgWeekStartSunday("2026-12-06"), "2026-12-06");
    assert.equal(getSgWeekStartSunday("2026-12-07"), "2026-12-06");
    assert.equal(getSgWeekStartSunday("2026-12-09"), "2026-12-06");
    assert.equal(getSgWeekStartSunday("2026-12-12"), "2026-12-06");

    // 2026-12-05 is Saturday -> belongs to week starting Sunday 2026-11-29
    assert.equal(getSgWeekStartSunday("2026-12-05"), "2026-11-29");
  });

  it("returns 7 consecutive dates from Sunday to Saturday", () => {
    const dates = getSgWeekDates("2026-12-06");
    assert.deepEqual(dates, [
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ]);
  });
});

describe("buildWeeklyAverages — flexible dieting / cheat-day math", () => {
  it("averages cheat days cleanly across a full Sun–Sat week", () => {
    // Previous week: Sun 2026-11-29 .. Sat 2026-12-05
    // 6 normal days at 1,850 kcal + 1 cheat day (Sat) at 2,900 kcal => 14,000 / 7 = 2,000 kcal/day
    const prevWeekDates = getSgWeekDates("2026-11-29");
    const logs: MealLog[] = [
      ...prevWeekDates.slice(0, 6).map((d) => makeLog(d, 1850, 140)),
      makeLog(prevWeekDates[6], 2900, 140),
      // Current week (Sun 2026-12-06 .. Mon 2026-12-07): 2 days logged so far
      makeLog("2026-12-06", 2400, 130),
      makeLog("2026-12-07", 1800, 150),
    ];

    const weekly = buildWeeklyAverages(logs, "2026-12-07", 4);
    assert.equal(weekly.length, 4);

    // Empty earlier weeks do not divide by zero
    assert.equal(weekly[0].avgCalories, 0);
    assert.equal(weekly[0].loggedDays, 0);

    // Previous week with cheat day averages right on 2,000 kcal/day
    const prevWeek = weekly[2];
    assert.equal(prevWeek.weekStart, "2026-11-29");
    assert.equal(prevWeek.weekEnd, "2026-12-05");
    assert.equal(prevWeek.loggedDays, 7);
    assert.equal(prevWeek.totalCalories, 14000);
    assert.equal(prevWeek.avgCalories, 2000);
    assert.equal(prevWeek.isCurrentWeek, false);

    // Current partial week averages across logged days (2,400 + 1,800) / 2 = 2,100
    const curWeek = weekly[3];
    assert.equal(curWeek.weekStart, "2026-12-06");
    assert.equal(curWeek.loggedDays, 2);
    assert.equal(curWeek.avgCalories, 2100);
    assert.equal(curWeek.avgProteinG, 140);
    assert.equal(curWeek.isCurrentWeek, true);
  });
});

describe("computeDailyBarChartScale — bar height vs daily goal line alignment", () => {
  it("places bars strictly above the goal line when calories exceed goal and below when under", () => {
    const days = [
      { calories: 1800 },
      { calories: 2000 },
      { calories: 2250 },
      { calories: 2900 },
      { calories: 0 },
    ];
    const scale = computeDailyBarChartScale(days, 2000, 2238);

    assert.equal(scale.maxBarCal, 2900);
    assert.ok(scale.getBarHeightPct(1800) < scale.goalLinePct);
    assert.equal(scale.getBarHeightPct(2000), scale.goalLinePct);
    assert.ok(scale.getBarHeightPct(2250) > scale.goalLinePct);
    assert.equal(scale.getBarHeightPct(2900), 100);
    assert.ok(scale.avgLinePct !== null && scale.avgLinePct > scale.goalLinePct);
    assert.equal(scale.getBarHeightPct(0), 0);
  });
});
