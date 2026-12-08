import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getLastNDaysSg,
  getSgToday,
  getSgWeekDates,
  getSgWeekStartSunday,
  isValidIsoDate,
  shiftSgDate,
  suggestMealTypeBySgHour,
} from "@/lib/date-sg";
import {
  getMealLogsByDate,
  getMealLogsByDateRange,
  getOrCreateProfile,
  insertMealLogs,
  sumMacros,
} from "@/lib/repository";
import { authenticateApiRequest } from "@/lib/telegram-auth";
import { buildDailyTrendPoints, buildWeeklyAverages } from "@/lib/trends";

const SaveLogItemSchema = z.object({
  item_name: z.string().min(1).max(200),
  brand: z.string().nullable().optional().default(null),
  category: z
    .enum([
      "hawker",
      "fast_food",
      "bubble_tea",
      "kopitiam",
      "cafe_bakery",
      "supermarket",
      "protein_bowl",
      "other",
    ])
    .optional()
    .default("other"),
  serving_desc: z.string().min(1).max(160).default("1 serving"),
  quantity: z.number().positive().max(50).default(1),
  calories: z.number().nonnegative().max(15000),
  protein_g: z.number().nonnegative().max(1000),
  carbs_g: z.number().nonnegative().max(2000),
  fat_g: z.number().nonnegative().max(1000),
  source_type: z
    .enum(["hpb_sg", "brand_official", "web_grounded", "user_verified", "estimate"])
    .optional()
    .default("estimate"),
  source_name: z.string().nullable().optional().default(null),
  source_url: z.string().nullable().optional().default(null),
  confidence: z.enum(["high", "medium", "low"]).optional().default("medium"),
  notes: z.string().nullable().optional().default(null),
  matched_food_id: z.string().nullable().optional().default(null),
  can_cache_to_db: z.boolean().optional().default(false),
  save_to_my_foods: z.boolean().optional().default(false),
});

const CreateLogsRequestSchema = z.object({
  logged_date: z.string().optional(),
  meal_type: z
    .enum(["breakfast", "lunch", "dinner", "snack", "drink"])
    .optional(),
  raw_query: z.string().nullable().optional().default(null),
  cache_verified_to_db: z.boolean().optional().default(true),
  items: z.array(SaveLogItemSchema).min(1),
});

export async function GET(request: Request) {
  try {
    const auth = await authenticateApiRequest(request);
    if (!auth.ok) return auth.response;
    const user = auth.user;
    const { searchParams } = new URL(request.url);
    const sgToday = getSgToday();
    const requestedDate = searchParams.get("date");
    const date =
      requestedDate && isValidIsoDate(requestedDate)
        ? requestedDate
        : sgToday;
    const trendDays = Math.min(
      Math.max(Number(searchParams.get("trendDays") ?? "7") || 7, 1),
      30
    );

    const requestedWeekStart = searchParams.get("weekStart");
    const currentWeekStart = getSgWeekStartSunday(sgToday);
    const weekStart =
      requestedWeekStart && isValidIsoDate(requestedWeekStart)
        ? getSgWeekStartSunday(requestedWeekStart)
        : currentWeekStart;
    const weekEnd = shiftSgDate(weekStart, 6);

    // Fetch 6 Sun-Sat weeks (or further back if viewing an older week) in one range query
    const sixWeeksStart = shiftSgDate(currentWeekStart, -5 * 7);
    const lastNDates = getLastNDaysSg(trendDays, sgToday);
    const rangeStart = [sixWeeksStart, weekStart, lastNDates[0]].sort()[0];
    const rangeEnd = [shiftSgDate(currentWeekStart, 6), weekEnd, sgToday]
      .sort()
      .at(-1)!;

    const [profile, logs, rangeLogs] = await Promise.all([
      getOrCreateProfile(user.userId, {
        telegramId: user.telegramId,
        displayName: user.displayName,
      }),
      getMealLogsByDate(user.userId, date),
      getMealLogsByDateRange(user.userId, rangeStart, rangeEnd),
    ]);

    const trends = buildDailyTrendPoints(lastNDates, rangeLogs);
    const last7Set = new Set(lastNDates);
    const last7Logs = rangeLogs.filter((l) => last7Set.has(l.logged_date));

    const weekDates = getSgWeekDates(weekStart);
    const weekDays = buildDailyTrendPoints(weekDates, rangeLogs);
    const weekSet = new Set(weekDates);
    const weekLogs = rangeLogs.filter((l) => weekSet.has(l.logged_date));

    const weeklyAverages = buildWeeklyAverages(rangeLogs, sgToday, 6);

    return NextResponse.json({
      user: {
        userId: user.userId,
        displayName: profile.display_name,
        isVerifiedTelegram: user.isVerifiedTelegram,
        loggedVia: user.loggedVia,
      },
      profile,
      date,
      logs,
      totals: sumMacros(logs),
      trends,
      last7Logs,
      weekStart,
      weekEnd,
      weekDays,
      weekLogs,
      weeklyAverages,
    });
  } catch (err) {
    console.error("[api/logs GET] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load logs" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await authenticateApiRequest(request);
    if (!auth.ok) return auth.response;
    const user = auth.user;
    const body = await request.json();
    const parsed = CreateLogsRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid meal log payload" },
        { status: 400 }
      );
    }

    const loggedDate =
      parsed.data.logged_date && isValidIsoDate(parsed.data.logged_date)
        ? parsed.data.logged_date
        : getSgToday();

    const mealType = parsed.data.meal_type ?? suggestMealTypeBySgHour();

    const saved = await insertMealLogs({
      userId: user.userId,
      loggedDate,
      mealType,
      rawQuery: parsed.data.raw_query,
      loggedVia: user.loggedVia,
      items: parsed.data.items,
      cacheVerifiedToDb: parsed.data.cache_verified_to_db,
      profileDefaults: {
        telegramId: user.telegramId,
        displayName: user.displayName,
      },
    });

    const allTodayLogs = await getMealLogsByDate(user.userId, loggedDate);

    return NextResponse.json(
      {
        saved,
        totals: sumMacros(allTodayLogs),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[api/logs POST] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save meal" },
      { status: 500 }
    );
  }
}
