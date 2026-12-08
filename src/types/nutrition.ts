export type FoodCategory =
  | "hawker"
  | "fast_food"
  | "bubble_tea"
  | "kopitiam"
  | "cafe_bakery"
  | "supermarket"
  | "protein_bowl"
  | "other";

export type SourceType =
  | "hpb_sg"
  | "brand_official"
  | "web_grounded"
  | "user_verified"
  | "estimate";

export type ConfidenceLevel = "high" | "medium" | "low";

export type MealType = "breakfast" | "lunch" | "dinner" | "snack" | "drink";

export type LoggedVia = "telegram_bot" | "mini_app" | "web";

export type FoodScope = "all" | "sg" | "mine";

export interface SgFood {
  id?: string;
  slug: string;
  name: string;
  brand: string | null;
  category: FoodCategory;
  aliases: string[];
  serving_desc: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  source_type: SourceType;
  source_name: string | null;
  source_url: string | null;
  notes: string | null;
  owner_user_id?: string | null;
}

export interface GroundingSource {
  title: string;
  url: string;
}

export interface EstimateRange {
  low: MacroTotals;
  mid: MacroTotals;
  high: MacroTotals;
}

export interface ParsedMealItem {
  item_name: string;
  brand: string | null;
  category: FoodCategory;
  serving_desc: string;
  quantity: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  source_type: SourceType;
  source_name: string | null;
  source_url: string | null;
  confidence: ConfidenceLevel;
  certainty_pct?: number; // 0-100; >= 90 hides range picker
  estimate_range?: EstimateRange | null;
  notes: string | null;
  matched_food_id?: string | null;
  matched_slug?: string | null;
  can_cache_to_db?: boolean;
  save_to_my_foods?: boolean;
}

export interface NutritionLookupResult {
  raw_query: string;
  suggested_meal_type: MealType;
  items: ParsedMealItem[];
  totals: MacroTotals;
  grounding_sources: GroundingSource[];
  search_queries: string[];
  engine_mode:
    | "tavily_gemini"
    | "gemini_llm"
    | "db_exact"
    | "local_fallback";
  summary_note?: string;
}

export interface MacroTotals {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface UserProfile {
  user_id: string;
  telegram_id: number | null;
  display_name: string;
  daily_calories: number;
  daily_protein_g: number;
  daily_carbs_g: number;
  daily_fat_g: number;
}

export interface MealLog {
  id: string;
  user_id: string;
  logged_date: string; // YYYY-MM-DD (Asia/Singapore)
  meal_type: MealType;
  raw_query: string | null;
  item_name: string;
  brand: string | null;
  serving_desc: string;
  quantity: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  source_type: SourceType;
  source_name: string | null;
  source_url: string | null;
  confidence: ConfidenceLevel;
  food_id: string | null;
  logged_via: LoggedVia;
  created_at: string;
}

export interface DailyTrendPoint {
  date: string; // YYYY-MM-DD
  label: string; // e.g. Mon
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  count: number;
}

export interface WeeklyAveragePoint {
  weekStart: string; // Sunday YYYY-MM-DD
  weekEnd: string; // Saturday YYYY-MM-DD
  label: string; // e.g. "6 Dec"
  totalCalories: number;
  avgCalories: number; // Average kcal per logged day in that week
  avgProteinG: number;
  loggedDays: number;
  isCurrentWeek: boolean;
}
