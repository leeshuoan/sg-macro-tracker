import type {
  DailyTrendPoint,
  FoodCategory,
  FoodScope,
  MacroTotals,
  MealLog,
  MealType,
  NutritionLookupResult,
  ParsedMealItem,
  SgFood,
  SourceType,
  UserProfile,
  WeeklyAveragePoint,
} from "@/types/nutrition";

export interface TelegramWebAppGlobal {
  initData: string;
  initDataUnsafe?: {
    user?: {
      id: number;
      first_name: string;
      last_name?: string;
      username?: string;
    };
  };
  ready: () => void;
  expand: () => void;
  HapticFeedback?: {
    impactOccurred: (style: "light" | "medium" | "heavy") => void;
    notificationOccurred: (type: "error" | "success" | "warning") => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppGlobal;
    };
  }
}

const WEB_USER_ID_KEY = "makanmacros_web_user_id";
const WEB_USER_NAME_KEY = "makanmacros_web_display_name";

export function getTelegramWebApp(): TelegramWebAppGlobal | null {
  if (typeof window === "undefined") return null;
  const wa = window.Telegram?.WebApp;
  if (wa && wa.initData && wa.initData.length > 0) {
    return wa;
  }
  return null;
}

export function triggerHaptic(type: "light" | "success" | "error" = "light") {
  const wa = getTelegramWebApp();
  if (!wa?.HapticFeedback) return;
  if (type === "light") {
    wa.HapticFeedback.impactOccurred("light");
  } else {
    wa.HapticFeedback.notificationOccurred(type);
  }
}

export function getLocalWebIdentity(): { userId: string; displayName: string } {
  if (typeof window === "undefined") {
    return { userId: "personal", displayName: "Personal Tracker" };
  }
  let userId = window.localStorage.getItem(WEB_USER_ID_KEY);
  if (!userId) {
    userId = "personal";
    window.localStorage.setItem(WEB_USER_ID_KEY, userId);
  }
  const displayName =
    window.localStorage.getItem(WEB_USER_NAME_KEY) || "Personal Tracker";
  return { userId, displayName };
}

export function setLocalWebIdentity(userId: string, displayName: string) {
  if (typeof window === "undefined") return;
  const cleanId =
    userId
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "")
      .slice(0, 32) || "personal";
  window.localStorage.setItem(WEB_USER_ID_KEY, cleanId);
  window.localStorage.setItem(
    WEB_USER_NAME_KEY,
    displayName.trim() || "Personal Tracker"
  );
}

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const tg = getTelegramWebApp();
  if (tg?.initData) {
    headers["x-telegram-init-data"] = tg.initData;
  } else {
    const local = getLocalWebIdentity();
    headers["x-web-user-id"] = local.userId;
    headers["x-web-display-name"] = local.displayName;
  }
  return headers;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...buildAuthHeaders(),
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface RuntimeStatus {
  supabaseConfigured: boolean;
  geminiConfigured: boolean;
  tavilyConfigured: boolean;
  telegramConfigured: boolean;
  sgToday: string;
}

export interface DashboardResponse {
  user: {
    userId: string;
    displayName: string;
    isVerifiedTelegram: boolean;
    loggedVia: string;
  };
  profile: UserProfile;
  date: string;
  logs: MealLog[];
  totals: MacroTotals;
  trends: DailyTrendPoint[];
  last7Logs: MealLog[];
  weekStart: string;
  weekEnd: string;
  weekDays: DailyTrendPoint[];
  weekLogs: MealLog[];
  weeklyAverages: WeeklyAveragePoint[];
}

export const clientApi = {
  getStatus: () => apiJson<RuntimeStatus>("/api/status"),

  getDashboard: (date?: string, weekStart?: string) => {
    const params = new URLSearchParams();
    if (date) params.set("date", date);
    if (weekStart) params.set("weekStart", weekStart);
    const qs = params.toString() ? `?${params.toString()}` : "";
    return apiJson<DashboardResponse>(`/api/logs${qs}`);
  },

  lookupNutrition: (query: string, forceWebSearch = false) =>
    apiJson<NutritionLookupResult>("/api/lookup", {
      method: "POST",
      body: JSON.stringify({ query, forceWebSearch }),
    }),

  saveLogs: (payload: {
    logged_date: string;
    meal_type: MealType;
    raw_query?: string | null;
    cache_verified_to_db?: boolean;
    items: ParsedMealItem[];
  }) =>
    apiJson<{ saved: MealLog[]; totals: MacroTotals }>("/api/logs", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateLog: (
    id: string,
    payload: {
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
  ) =>
    apiJson<{ log: MealLog }>(`/api/logs/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteLog: (id: string) =>
    apiJson<{ deleted: boolean; id: string }>(`/api/logs/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  updateGoals: (payload: {
    display_name?: string;
    daily_calories?: number;
    daily_protein_g?: number;
    daily_carbs_g?: number;
    daily_fat_g?: number;
  }) =>
    apiJson<{ profile: UserProfile }>("/api/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  searchFoods: (
    q = "",
    category: FoodCategory | "all" = "all",
    scope: FoodScope = "sg"
  ) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (category !== "all") params.set("category", category);
    params.set("scope", scope);
    return apiJson<{ foods: SgFood[] }>(`/api/foods?${params.toString()}`);
  },

  deleteSavedFood: (id: string) =>
    apiJson<{ deleted: boolean; id: string }>(
      `/api/foods/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    ),

  createFood: (payload: {
    name: string;
    brand?: string | null;
    category: FoodCategory;
    aliases?: string[];
    serving_desc: string;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    source_type?: SourceType;
    source_name?: string | null;
    source_url?: string | null;
    notes?: string | null;
  }) =>
    apiJson<{ food: SgFood }>("/api/foods", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
