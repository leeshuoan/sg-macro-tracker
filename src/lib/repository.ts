import crypto from "node:crypto";
import { SG_FOODS_SEED } from "@/data/sg-foods-seed";
import {
  formatShortWeekday,
  getLastNDaysSg,
  getSgToday,
} from "@/lib/date-sg";
import {
  buildSaveFoodPayloadFromParsedItem,
  toSgFoodRecord,
} from "@/lib/save-food";
import { getSupabaseAdmin } from "@/lib/supabase";
import type {
  DailyTrendPoint,
  FoodCategory,
  FoodScope,
  LoggedVia,
  MacroTotals,
  MealLog,
  MealType,
  ParsedMealItem,
  SgFood,
  UserProfile,
} from "@/types/nutrition";

/**
 * In-memory fallback store used ONLY when Supabase env vars are not configured yet.
 * Lets developers test the entire UI & logging loop immediately on `npm run dev`.
 */
export interface TelegramWhitelistEntry {
  identifier: string;
  added_by: string | null;
  created_at: string;
}

interface LocalMemoryStore {
  profiles: Map<string, UserProfile>;
  foods: SgFood[];
  logs: MealLog[];
  whitelist: Map<string, TelegramWhitelistEntry>;
  pendingBotLogs: Map<
    string,
    {
      id: string;
      user_id: string;
      chat_id: number;
      raw_query: string;
      meal_type: MealType;
      items: ParsedMealItem[];
      status: "pending" | "confirmed" | "cancelled";
      created_at: string;
    }
  >;
}

const globalForStore = globalThis as unknown as {
  __sgMacroLocalStore?: LocalMemoryStore;
};

function getLocalStore(): LocalMemoryStore {
  if (!globalForStore.__sgMacroLocalStore) {
    globalForStore.__sgMacroLocalStore = {
      profiles: new Map(),
      foods: SG_FOODS_SEED.map((f) => ({
        ...f,
        owner_user_id: null,
        id: f.id ?? crypto.randomUUID(),
      })),
      logs: [],
      whitelist: new Map(),
      pendingBotLogs: new Map(),
    };
  }
  return globalForStore.__sgMacroLocalStore;
}

export function sumMacros(
  items: Array<{
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
  }>
): MacroTotals {
  const totals = items.reduce(
    (acc, item) => ({
      calories: acc.calories + Number(item.calories || 0),
      protein_g: acc.protein_g + Number(item.protein_g || 0),
      carbs_g: acc.carbs_g + Number(item.carbs_g || 0),
      fat_g: acc.fat_g + Number(item.fat_g || 0),
    }),
    { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }
  );

  return {
    calories: Math.round(totals.calories),
    protein_g: Math.round(totals.protein_g * 10) / 10,
    carbs_g: Math.round(totals.carbs_g * 10) / 10,
    fat_g: Math.round(totals.fat_g * 10) / 10,
  };
}

export async function getOrCreateProfile(
  userId: string,
  defaults?: { telegramId?: number | null; displayName?: string }
): Promise<UserProfile> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const store = getLocalStore();
    const existing = store.profiles.get(userId);
    if (existing) return existing;
    const created: UserProfile = {
      user_id: userId,
      telegram_id: defaults?.telegramId ?? null,
      display_name: defaults?.displayName ?? "SG Tracker",
      daily_calories: 2000,
      daily_protein_g: 140,
      daily_carbs_g: 210,
      daily_fat_g: 65,
    };
    store.profiles.set(userId, created);
    return created;
  }

  const { data: existing } = await supabase
    .from("user_profiles")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (existing) {
    return existing as UserProfile;
  }

  const { data: inserted, error } = await supabase
    .from("user_profiles")
    .upsert(
      {
        user_id: userId,
        telegram_id: defaults?.telegramId ?? null,
        display_name: defaults?.displayName ?? "SG Tracker",
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to create user profile: ${error.message}`);
  }
  return inserted as UserProfile;
}

export async function updateProfileGoals(
  userId: string,
  updates: Partial<
    Pick<
      UserProfile,
      | "display_name"
      | "daily_calories"
      | "daily_protein_g"
      | "daily_carbs_g"
      | "daily_fat_g"
    >
  >
): Promise<UserProfile> {
  await getOrCreateProfile(userId);
  const supabase = getSupabaseAdmin();

  if (!supabase) {
    const store = getLocalStore();
    const current = store.profiles.get(userId)!;
    const next: UserProfile = { ...current, ...updates };
    store.profiles.set(userId, next);
    return next;
  }

  const { data, error } = await supabase
    .from("user_profiles")
    .update(updates)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to update goals: ${error.message}`);
  }
  return data as UserProfile;
}

export async function listSgFoods(options?: {
  query?: string;
  category?: FoodCategory | "all";
  limit?: number;
  userId?: string | null;
  scope?: FoodScope;
}): Promise<SgFood[]> {
  const limit = options?.limit ?? 60;
  const query = options?.query?.trim().toLowerCase() ?? "";
  const category =
    options?.category && options.category !== "all" ? options.category : null;
  const scope: FoodScope = options?.scope ?? "all";
  const userId = options?.userId ?? null;

  if (scope === "mine" && !userId) {
    return [];
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const store = getLocalStore();
    let results = store.foods.filter((f) => {
      const owner = f.owner_user_id ?? null;
      if (scope === "sg") return owner === null;
      if (scope === "mine") return owner === userId;
      return owner === null || (userId !== null && owner === userId);
    });
    if (category) {
      results = results.filter((f) => f.category === category);
    }
    if (query) {
      results = scoreAndFilterFoods(results, query);
    }
    return results.slice(0, limit);
  }

  let qb = supabase
    .from("sg_foods")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(250);

  if (category) {
    qb = qb.eq("category", category);
  }

  if (scope === "sg") {
    qb = qb.is("owner_user_id", null);
  } else if (scope === "mine" && userId) {
    qb = qb.eq("owner_user_id", userId);
  } else if (userId) {
    qb = qb.or(`owner_user_id.is.null,owner_user_id.eq.${userId}`);
  } else {
    qb = qb.is("owner_user_id", null);
  }

  const { data, error } = await qb;
  if (error) {
    // Graceful fallback if 002_sg_foods_owner_user_id.sql hasn't been applied yet
    if (/owner_user_id/i.test(error.message)) {
      if (scope === "mine") return [];
      let fallbackQb = supabase
        .from("sg_foods")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(200);
      if (category) fallbackQb = fallbackQb.eq("category", category);
      const { data: fbData, error: fbErr } = await fallbackQb;
      if (fbErr) throw new Error(`Failed to load foods: ${fbErr.message}`);
      let fbFoods = (fbData ?? []) as SgFood[];
      if (query) fbFoods = scoreAndFilterFoods(fbFoods, query);
      return fbFoods.slice(0, limit);
    }
    throw new Error(`Failed to load SG foods: ${error.message}`);
  }

  let foods = (data ?? []) as SgFood[];
  if (foods.length === 0 && !category && scope !== "mine") {
    foods = SG_FOODS_SEED.map((f) => ({ ...f, owner_user_id: null }));
  }

  if (query) {
    foods = scoreAndFilterFoods(foods, query);
  }

  return foods.slice(0, limit);
}

/**
 * Scores SG food entries against a natural language query (handles aliases, brands, Singlish).
 */
export function scoreAndFilterFoods(foods: SgFood[], rawQuery: string): SgFood[] {
  const q = rawQuery.toLowerCase().trim();
  const tokens = q
    .replace(/[^a-z0-9%\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const scored = foods
    .map((food) => {
      const name = food.name.toLowerCase();
      const brand = (food.brand ?? "").toLowerCase();
      const aliases = (food.aliases ?? []).map((a) => a.toLowerCase());
      const haystack = `${name} ${brand} ${aliases.join(" ")}`;

      let score = 0;
      if (name === q || aliases.includes(q)) score += 100;
      if (q.includes(name) || aliases.some((a) => a.length >= 3 && q.includes(a))) {
        score += 55;
      }
      if (name.includes(q) || brand.includes(q)) score += 40;

      for (const tok of tokens) {
        if (name.includes(tok)) score += 12;
        else if (brand.includes(tok)) score += 10;
        else if (aliases.some((a) => a.includes(tok))) score += 10;
        else if (haystack.includes(tok)) score += 4;
      }

      return { food, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.map((s) => s.food);
}

export async function upsertSgFood(food: Omit<SgFood, "id">): Promise<SgFood> {
  const ownerId = food.owner_user_id ?? null;
  const scopedSlug = ownerId
    ? slugifyFood(`u-${ownerId}-${food.slug}`)
    : food.slug;
  const payload: Omit<SgFood, "id"> = {
    ...food,
    slug: scopedSlug,
    owner_user_id: ownerId,
  };

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const store = getLocalStore();
    const idx = store.foods.findIndex((f) => f.slug === payload.slug);
    const record: SgFood = {
      ...payload,
      id: idx >= 0 ? store.foods[idx].id : crypto.randomUUID(),
    };
    if (idx >= 0) {
      store.foods[idx] = record;
    } else {
      store.foods.unshift(record);
    }
    return record;
  }

  if (ownerId) {
    await getOrCreateProfile(ownerId);
  }

  const { data, error } = await supabase
    .from("sg_foods")
    .upsert(payload, { onConflict: "slug" })
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to save food: ${error.message}`);
  }
  return data as SgFood;
}

export async function deleteUserSgFood(
  userId: string,
  foodId: string
): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const store = getLocalStore();
    const before = store.foods.length;
    store.foods = store.foods.filter(
      (f) => !(f.id === foodId && f.owner_user_id === userId)
    );
    return store.foods.length < before;
  }

  const { error, count } = await supabase
    .from("sg_foods")
    .delete({ count: "exact" })
    .eq("id", foodId)
    .eq("owner_user_id", userId);

  if (error) {
    throw new Error(`Failed to delete saved food: ${error.message}`);
  }
  return (count ?? 0) > 0;
}

export async function getMealLogsByDate(
  userId: string,
  loggedDate: string
): Promise<MealLog[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const store = getLocalStore();
    return store.logs
      .filter((l) => l.user_id === userId && l.logged_date === loggedDate)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  const { data, error } = await supabase
    .from("meal_logs")
    .select("*")
    .eq("user_id", userId)
    .eq("logged_date", loggedDate)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to fetch meal logs: ${error.message}`);
  }
  return (data ?? []).map(normalizeMealLogRow);
}

export async function getMealLogsByDateRange(
  userId: string,
  startDate: string,
  endDate: string
): Promise<MealLog[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const store = getLocalStore();
    return store.logs
      .filter(
        (l) =>
          l.user_id === userId &&
          l.logged_date >= startDate &&
          l.logged_date <= endDate
      )
      .sort((a, b) => {
        const d = b.logged_date.localeCompare(a.logged_date);
        return d !== 0 ? d : b.created_at.localeCompare(a.created_at);
      });
  }

  const { data, error } = await supabase
    .from("meal_logs")
    .select("*")
    .eq("user_id", userId)
    .gte("logged_date", startDate)
    .lte("logged_date", endDate)
    .order("logged_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to fetch meal logs: ${error.message}`);
  }
  return (data ?? []).map(normalizeMealLogRow);
}

export async function getRecentTrends(
  userId: string,
  days = 7,
  endDate: string = getSgToday()
): Promise<{ trends: DailyTrendPoint[]; weekLogs: MealLog[] }> {
  const dates = getLastNDaysSg(days, endDate);
  const startDate = dates[0];
  const logs = await getMealLogsByDateRange(userId, startDate, endDate);

  const trends = dates.map((date) => {
    const dayLogs = logs.filter((l) => l.logged_date === date);
    const totals = sumMacros(dayLogs);
    return {
      date,
      label: formatShortWeekday(date),
      ...totals,
      count: dayLogs.length,
    };
  });

  return { trends, weekLogs: logs };
}

export async function saveParsedItemsToUserFoods(params: {
  userId: string;
  items: ParsedMealItem[];
  rawQuery?: string | null;
  profileDefaults?: { telegramId?: number | null; displayName?: string };
}): Promise<SgFood[]> {
  await getOrCreateProfile(params.userId, params.profileDefaults);
  const savedFoods: SgFood[] = [];
  const isSingleItemResult = params.items.length === 1;

  for (const item of params.items) {
    const payload = buildSaveFoodPayloadFromParsedItem(item, {
      rawQuery: params.rawQuery,
      isSingleItemResult,
    });
    const slug = slugifyFood(
      `${payload.brand ?? "custom"}-${payload.name}-${payload.serving_desc}`
    );
    const saved = await upsertSgFood(
      toSgFoodRecord(payload, slug, params.userId)
    );
    savedFoods.push(saved);
  }

  return savedFoods;
}

export async function insertMealLogs(params: {
  userId: string;
  loggedDate: string;
  mealType: MealType;
  rawQuery?: string | null;
  loggedVia: LoggedVia;
  items: ParsedMealItem[];
  cacheVerifiedToDb?: boolean;
  saveToMyFoods?: boolean;
  profileDefaults?: { telegramId?: number | null; displayName?: string };
}): Promise<MealLog[]> {
  await getOrCreateProfile(params.userId, params.profileDefaults);

  // Save items to the user's private My Saved Foods either when explicitly requested
  // (for any AI estimate, hawker dish, or web result) or when auto-caching newly
  // discovered web-grounded brand items.
  const cachedIds = new Map<number, string>();
  const isSingleItemResult = params.items.length === 1;
  for (let i = 0; i < params.items.length; i++) {
    const item = params.items[i];
    const explicitSave = Boolean(params.saveToMyFoods || item.save_to_my_foods);
    const autoCacheVerified = Boolean(
      params.cacheVerifiedToDb &&
        item.can_cache_to_db &&
        !item.matched_food_id &&
        (item.source_type === "web_grounded" ||
          item.source_type === "brand_official")
    );

    if (explicitSave || autoCacheVerified) {
      const payload = buildSaveFoodPayloadFromParsedItem(item, {
        rawQuery: params.rawQuery,
        isSingleItemResult,
      });
      const slug = slugifyFood(
        `${payload.brand ?? (explicitSave ? "custom" : "sg")}-${payload.name}-${payload.serving_desc}`
      );
      try {
        const saved = await upsertSgFood(
          toSgFoodRecord(payload, slug, params.userId)
        );
        if (saved.id) cachedIds.set(i, saved.id);
      } catch {
        // Non-fatal: still save the user's meal log
      }
    }
  }

  const rows = params.items.map((item, idx) => ({
    user_id: params.userId,
    logged_date: params.loggedDate,
    meal_type: params.mealType,
    raw_query: params.rawQuery ?? null,
    item_name: item.item_name,
    brand: item.brand ?? null,
    serving_desc: item.serving_desc,
    quantity: item.quantity || 1,
    calories: Math.round(item.calories),
    protein_g: Math.round(item.protein_g * 10) / 10,
    carbs_g: Math.round(item.carbs_g * 10) / 10,
    fat_g: Math.round(item.fat_g * 10) / 10,
    source_type: item.source_type ?? "estimate",
    source_name: item.source_name ?? null,
    source_url: item.source_url ?? null,
    confidence: item.confidence ?? "medium",
    food_id: cachedIds.get(idx) ?? item.matched_food_id ?? null,
    logged_via: params.loggedVia,
  }));

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const store = getLocalStore();
    const nowIso = new Date().toISOString();
    const inserted: MealLog[] = rows.map((r) => ({
      ...r,
      id: crypto.randomUUID(),
      created_at: nowIso,
    }));
    store.logs.unshift(...inserted);
    return inserted;
  }

  const { data, error } = await supabase
    .from("meal_logs")
    .insert(rows)
    .select("*");

  if (error) {
    throw new Error(`Failed to save meal logs: ${error.message}`);
  }
  return (data ?? []).map(normalizeMealLogRow);
}

export interface MealLogUpdateInput {
  item_name?: string;
  serving_desc?: string;
  meal_type?: MealType;
  logged_date?: string;
  quantity?: number;
  calories?: number;
  protein_g?: number;
  carbs_g?: number;
  fat_g?: number;
}

export async function updateMealLog(
  userId: string,
  logId: string,
  updates: MealLogUpdateInput
): Promise<MealLog | null> {
  const patch: Record<string, unknown> = {};
  if (updates.item_name !== undefined) patch.item_name = updates.item_name.trim();
  if (updates.serving_desc !== undefined)
    patch.serving_desc = updates.serving_desc.trim();
  if (updates.meal_type !== undefined) patch.meal_type = updates.meal_type;
  if (updates.logged_date !== undefined) patch.logged_date = updates.logged_date;
  if (updates.quantity !== undefined)
    patch.quantity = Math.round(updates.quantity * 100) / 100;
  if (updates.calories !== undefined) patch.calories = Math.round(updates.calories);
  if (updates.protein_g !== undefined)
    patch.protein_g = Math.round(updates.protein_g * 10) / 10;
  if (updates.carbs_g !== undefined)
    patch.carbs_g = Math.round(updates.carbs_g * 10) / 10;
  if (updates.fat_g !== undefined)
    patch.fat_g = Math.round(updates.fat_g * 10) / 10;

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const store = getLocalStore();
    const idx = store.logs.findIndex(
      (l) => l.id === logId && l.user_id === userId
    );
    if (idx === -1) return null;
    const updated: MealLog = {
      ...store.logs[idx],
      ...(patch as Partial<MealLog>),
    };
    store.logs[idx] = updated;
    return updated;
  }

  const { data, error } = await supabase
    .from("meal_logs")
    .update(patch)
    .eq("id", logId)
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to update meal log: ${error.message}`);
  }
  return data ? normalizeMealLogRow(data) : null;
}

export async function deleteMealLog(
  userId: string,
  logId: string
): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const store = getLocalStore();
    const before = store.logs.length;
    store.logs = store.logs.filter(
      (l) => !(l.id === logId && l.user_id === userId)
    );
    return store.logs.length < before;
  }

  const { error, count } = await supabase
    .from("meal_logs")
    .delete({ count: "exact" })
    .eq("id", logId)
    .eq("user_id", userId);

  if (error) {
    throw new Error(`Failed to delete meal log: ${error.message}`);
  }
  return (count ?? 0) > 0;
}

// --- Pending Telegram Bot Log Helpers ---

export async function createPendingBotLog(params: {
  userId: string;
  chatId: number;
  rawQuery: string;
  mealType: MealType;
  items: ParsedMealItem[];
  displayName?: string;
  telegramId?: number;
}): Promise<string> {
  await getOrCreateProfile(params.userId, {
    telegramId: params.telegramId,
    displayName: params.displayName,
  });

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const store = getLocalStore();
    const id = crypto.randomUUID();
    store.pendingBotLogs.set(id, {
      id,
      user_id: params.userId,
      chat_id: params.chatId,
      raw_query: params.rawQuery,
      meal_type: params.mealType,
      items: params.items,
      status: "pending",
      created_at: new Date().toISOString(),
    });
    return id;
  }

  const { data, error } = await supabase
    .from("pending_bot_logs")
    .insert({
      user_id: params.userId,
      chat_id: params.chatId,
      raw_query: params.rawQuery,
      meal_type: params.mealType,
      items: params.items,
      status: "pending",
    })
    .select("id")
    .single();

  if (error) {
    throw new Error(`Failed to store pending bot log: ${error.message}`);
  }
  return data.id as string;
}

export async function getPendingBotLog(pendingId: string) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return getLocalStore().pendingBotLogs.get(pendingId) ?? null;
  }

  const { data, error } = await supabase
    .from("pending_bot_logs")
    .select("*")
    .eq("id", pendingId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load pending bot log: ${error.message}`);
  }
  return data as {
    id: string;
    user_id: string;
    chat_id: number;
    raw_query: string;
    meal_type: MealType;
    items: ParsedMealItem[];
    status: "pending" | "confirmed" | "cancelled";
  } | null;
}

export async function markPendingBotLogStatus(
  pendingId: string,
  status: "confirmed" | "cancelled"
) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const entry = getLocalStore().pendingBotLogs.get(pendingId);
    if (entry) entry.status = status;
    return;
  }

  await supabase
    .from("pending_bot_logs")
    .update({ status })
    .eq("id", pendingId);
}

// --- Bot-Managed Telegram Whitelist Helpers ---

function isMissingWhitelistTableError(message: string): boolean {
  return /telegram_whitelist/i.test(message) && /does not exist|schema cache|not find/i.test(message);
}

export async function listWhitelistedTelegramIdentifiers(): Promise<
  TelegramWhitelistEntry[]
> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return Array.from(getLocalStore().whitelist.values()).sort((a, b) =>
      a.identifier.localeCompare(b.identifier)
    );
  }

  const { data, error } = await supabase
    .from("telegram_whitelist")
    .select("identifier, added_by, created_at")
    .order("identifier", { ascending: true });

  if (error) {
    if (isMissingWhitelistTableError(error.message)) {
      throw new Error(
        "Whitelist table missing. Run supabase/migrations/003_telegram_whitelist.sql in Supabase SQL Editor."
      );
    }
    throw new Error(`Failed to load whitelist: ${error.message}`);
  }
  return (data ?? []) as TelegramWhitelistEntry[];
}

export async function isTelegramIdentifierWhitelisted(
  identifiers: string[]
): Promise<boolean> {
  const clean = Array.from(
    new Set(
      identifiers
        .map((s) => s.trim().replace(/^@/, "").toLowerCase())
        .filter(Boolean)
    )
  );
  if (clean.length === 0) return false;

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const store = getLocalStore();
    return clean.some((id) => store.whitelist.has(id));
  }

  const { data, error } = await supabase
    .from("telegram_whitelist")
    .select("identifier")
    .in("identifier", clean)
    .limit(1);

  if (error) {
    if (isMissingWhitelistTableError(error.message)) {
      console.warn(
        "[whitelist] telegram_whitelist table not found; run supabase/migrations/003_telegram_whitelist.sql"
      );
      return false;
    }
    throw new Error(`Failed to check whitelist: ${error.message}`);
  }
  return (data?.length ?? 0) > 0;
}

export async function addWhitelistedTelegramIdentifiers(
  identifiers: string[],
  addedBy: string
): Promise<TelegramWhitelistEntry[]> {
  const clean = Array.from(
    new Set(
      identifiers
        .map((s) => s.trim().replace(/^@/, "").toLowerCase())
        .filter(Boolean)
    )
  );
  if (clean.length === 0) return [];

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const store = getLocalStore();
    const nowIso = new Date().toISOString();
    const saved: TelegramWhitelistEntry[] = [];
    for (const identifier of clean) {
      const existing = store.whitelist.get(identifier);
      const entry: TelegramWhitelistEntry = existing ?? {
        identifier,
        added_by: addedBy,
        created_at: nowIso,
      };
      store.whitelist.set(identifier, entry);
      saved.push(entry);
    }
    return saved;
  }

  const rows = clean.map((identifier) => ({
    identifier,
    added_by: addedBy,
  }));

  const { data, error } = await supabase
    .from("telegram_whitelist")
    .upsert(rows, { onConflict: "identifier" })
    .select("identifier, added_by, created_at");

  if (error) {
    if (isMissingWhitelistTableError(error.message)) {
      throw new Error(
        "Whitelist table missing. Run supabase/migrations/003_telegram_whitelist.sql in Supabase SQL Editor."
      );
    }
    throw new Error(`Failed to add to whitelist: ${error.message}`);
  }
  return (data ?? []) as TelegramWhitelistEntry[];
}

export async function removeWhitelistedTelegramIdentifiers(
  identifiers: string[]
): Promise<string[]> {
  const clean = Array.from(
    new Set(
      identifiers
        .map((s) => s.trim().replace(/^@/, "").toLowerCase())
        .filter(Boolean)
    )
  );
  if (clean.length === 0) return [];

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const store = getLocalStore();
    const removed: string[] = [];
    for (const identifier of clean) {
      if (store.whitelist.delete(identifier)) {
        removed.push(identifier);
      }
    }
    return removed;
  }

  const { data, error } = await supabase
    .from("telegram_whitelist")
    .delete()
    .in("identifier", clean)
    .select("identifier");

  if (error) {
    if (isMissingWhitelistTableError(error.message)) {
      throw new Error(
        "Whitelist table missing. Run supabase/migrations/003_telegram_whitelist.sql in Supabase SQL Editor."
      );
    }
    throw new Error(`Failed to remove from whitelist: ${error.message}`);
  }
  return (data ?? []).map((row) => String(row.identifier));
}

function normalizeMealLogRow(row: Record<string, unknown>): MealLog {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    logged_date: String(row.logged_date),
    meal_type: (row.meal_type as MealType) ?? "snack",
    raw_query: row.raw_query ? String(row.raw_query) : null,
    item_name: String(row.item_name),
    brand: row.brand ? String(row.brand) : null,
    serving_desc: String(row.serving_desc),
    quantity: Number(row.quantity ?? 1),
    calories: Number(row.calories ?? 0),
    protein_g: Number(row.protein_g ?? 0),
    carbs_g: Number(row.carbs_g ?? 0),
    fat_g: Number(row.fat_g ?? 0),
    source_type: (row.source_type as MealLog["source_type"]) ?? "estimate",
    source_name: row.source_name ? String(row.source_name) : null,
    source_url: row.source_url ? String(row.source_url) : null,
    confidence: (row.confidence as MealLog["confidence"]) ?? "medium",
    food_id: row.food_id ? String(row.food_id) : null,
    logged_via: (row.logged_via as LoggedVia) ?? "web",
    created_at: String(row.created_at),
  };
}

export function slugifyFood(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
}
