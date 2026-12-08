import type {
  FoodCategory,
  NutritionLookupResult,
  ParsedMealItem,
  SgFood,
  SourceType,
} from "@/types/nutrition";
import { computeBasePerUnit, type MacroValues } from "@/lib/number-input";

export interface SaveFoodPayload {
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
}

function defaultSourceName(
  sourceType: SourceType,
  engineMode?: NutritionLookupResult["engine_mode"]
): string {
  if (engineMode === "tavily_gemini") return "AI + Web Search";
  if (engineMode === "gemini_llm") return "AI Estimate";
  switch (sourceType) {
    case "brand_official":
      return "Official SG";
    case "hpb_sg":
      return "HPB SG";
    case "web_grounded":
      return "Web Search";
    case "user_verified":
      return "Saved Food";
    default:
      return "AI Estimate";
  }
}

/**
 * Converts a parsed lookup item (from AI estimate, web search, or DB match)
 * into a clean per-1-serving payload for saving into a user's private My Saved Foods.
 *
 * Always normalizes macros back to a 1x serving (using basePerUnit if provided,
 * otherwise dividing item macros by quantity) so future 1-tap logging scales accurately.
 */
export function buildSaveFoodPayloadFromParsedItem(
  item: ParsedMealItem,
  options?: {
    basePerUnit?: MacroValues;
    rawQuery?: string | null;
    isSingleItemResult?: boolean;
    engineMode?: NutritionLookupResult["engine_mode"];
  }
): SaveFoodPayload {
  const base =
    options?.basePerUnit ?? computeBasePerUnit(item, item.quantity || 1);

  const name = item.item_name.trim().slice(0, 160);
  const brand = item.brand?.trim() ? item.brand.trim().slice(0, 120) : null;
  const servingDesc = (item.serving_desc.trim() || "1 serving").slice(0, 120);

  const aliases = new Set<string>();
  if (name) aliases.add(name.toLowerCase());
  const rawQuery = options?.rawQuery?.trim();
  if (
    options?.isSingleItemResult &&
    rawQuery &&
    rawQuery.length >= 2 &&
    rawQuery.length <= 120
  ) {
    aliases.add(rawQuery.toLowerCase());
  }

  const sourceType: SourceType = item.source_type ?? "estimate";
  const sourceName =
    item.source_name?.trim() || defaultSourceName(sourceType, options?.engineMode);
  const sourceUrl = item.source_url?.trim() || null;
  const notes = item.notes?.trim() || null;

  return {
    name,
    brand,
    category: item.category ?? "other",
    aliases: Array.from(aliases),
    serving_desc: servingDesc,
    calories: Math.min(Math.max(Math.round(base.calories), 0), 10000),
    protein_g: Math.min(Math.max(Math.round(base.protein_g * 10) / 10, 0), 500),
    carbs_g: Math.min(Math.max(Math.round(base.carbs_g * 10) / 10, 0), 1000),
    fat_g: Math.min(Math.max(Math.round(base.fat_g * 10) / 10, 0), 500),
    source_type: sourceType,
    source_name: sourceName,
    source_url: sourceUrl,
    notes,
  };
}

/**
 * Produces a deterministic fingerprint for the saved 1x values of a draft item
 * so the UI can distinguish "Saved" vs "Update" if the user later edits macros
 * or switches Estimate Range tiers.
 */
export function getSaveFoodFingerprint(payload: SaveFoodPayload): string {
  return [
    payload.name.toLowerCase(),
    (payload.brand ?? "").toLowerCase(),
    payload.serving_desc.toLowerCase(),
    payload.calories,
    payload.protein_g,
    payload.carbs_g,
    payload.fat_g,
  ].join("|");
}

export function toSgFoodRecord(
  payload: SaveFoodPayload,
  slug: string,
  ownerUserId: string
): Omit<SgFood, "id"> {
  return {
    slug,
    name: payload.name,
    brand: payload.brand,
    category: payload.category,
    aliases: payload.aliases,
    serving_desc: payload.serving_desc,
    calories: payload.calories,
    protein_g: payload.protein_g,
    carbs_g: payload.carbs_g,
    fat_g: payload.fat_g,
    source_type: payload.source_type,
    source_name: payload.source_name,
    source_url: payload.source_url,
    notes: payload.notes,
    owner_user_id: ownerUserId,
  };
}
