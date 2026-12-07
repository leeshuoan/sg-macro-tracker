import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { suggestMealTypeBySgHour } from "@/lib/date-sg";
import { normalizeEstimateRange } from "@/lib/number-input";
import { listSgFoods, sumMacros } from "@/lib/repository";
import { isGeminiConfigured } from "@/lib/supabase";
import {
  isTavilyConfigured,
  searchSgNutritionWeb,
  type TavilySearchResult,
} from "@/lib/tavily";
import type {
  GroundingSource,
  MealType,
  NutritionLookupResult,
  ParsedMealItem,
  SgFood,
} from "@/types/nutrition";

const MacroBoundSchema = z.object({
  calories: z.number().nonnegative(),
  protein_g: z.number().nonnegative(),
  carbs_g: z.number().nonnegative(),
  fat_g: z.number().nonnegative(),
});

const ParsedItemSchema = z.object({
  item_name: z.string().min(1),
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
  serving_desc: z.string().min(1).default("1 serving"),
  quantity: z.number().positive().default(1),
  calories: z.number().nonnegative(),
  protein_g: z.number().nonnegative(),
  carbs_g: z.number().nonnegative(),
  fat_g: z.number().nonnegative(),
  source_type: z
    .enum(["hpb_sg", "brand_official", "web_grounded", "user_verified", "estimate"])
    .default("estimate"),
  source_name: z.string().nullable().optional().default(null),
  source_url: z.string().nullable().optional().default(null),
  confidence: z.enum(["high", "medium", "low"]).default("medium"),
  certainty_pct: z.number().min(0).max(100).optional(),
  estimate_range: z
    .object({
      low: MacroBoundSchema,
      high: MacroBoundSchema,
    })
    .nullable()
    .optional()
    .default(null),
  notes: z.string().nullable().optional().default(null),
  matched_slug: z.string().nullable().optional().default(null),
  can_cache_to_db: z.boolean().optional().default(false),
});

const GeminiResponseSchema = z.object({
  suggested_meal_type: z
    .enum(["breakfast", "lunch", "dinner", "snack", "drink"])
    .optional(),
  summary_note: z.string().optional(),
  items: z.array(ParsedItemSchema).min(1),
});

const MODIFIER_REGEX =
  /\b(less|more|half|double|triple|no |without|extra|large|small|medium|upsize|kosong|siew dai|ga dai|peng|0%|25%|30%|50%|70%|75%|100%|breast|thigh|skin|pearls?|topping|oat milk|soy milk|and|,|\+|\d+\s*x)\b/i;

/**
 * 3-Tier Singapore Nutrition Lookup Engine (100% Free-Tier Friendly):
 *   Tier 1: Fast exact match from local/Supabase verified SG food catalog (0 API calls)
 *   Tier 2: Live Singapore web search via Tavily (1,000 free/month) + free-tier Gemini Flash-Lite
 *   Tier 3: Free-tier Gemini Flash-Lite with SG DB anchors (or offline matcher if Gemini unset)
 */
export async function lookupSgNutrition(
  rawQuery: string,
  options?: { forceWebSearch?: boolean; userId?: string | null }
): Promise<NutritionLookupResult> {
  const query = rawQuery.trim();
  const defaultMealType = suggestMealTypeBySgHour();
  const candidates = await listSgFoods({
    query,
    limit: 8,
    userId: options?.userId ?? null,
    scope: "all",
  });

  // Tier 1 Fast Path: Exact unmodified single-item hit for published high-certainty brand specs
  // (Hawker / HPB / estimate dishes route through Gemini when configured to generate dish-specific Lighter/Typical/Generous ranges)
  if (!options?.forceWebSearch && !MODIFIER_REGEX.test(query)) {
    const exact = findExactFoodMatch(candidates, query);
    const isHighCertaintyPublished =
      exact &&
      exact.source_type === "brand_official" &&
      exact.category !== "hawker";

    if (exact && (isHighCertaintyPublished || !isGeminiConfigured())) {
      const certaintyPct = isHighCertaintyPublished ? 95 : 75;
      const midMacros = {
        calories: exact.calories,
        protein_g: exact.protein_g,
        carbs_g: exact.carbs_g,
        fat_g: exact.fat_g,
      };
      const item: ParsedMealItem = {
        item_name: exact.name,
        brand: exact.brand,
        category: exact.category,
        serving_desc: exact.serving_desc,
        quantity: 1,
        calories: exact.calories,
        protein_g: exact.protein_g,
        carbs_g: exact.carbs_g,
        fat_g: exact.fat_g,
        source_type: exact.source_type,
        source_name: exact.source_name,
        source_url: exact.source_url,
        confidence: isHighCertaintyPublished ? "high" : "medium",
        certainty_pct: certaintyPct,
        estimate_range: normalizeEstimateRange({
          certaintyPct,
          mid: midMacros,
        }),
        notes: exact.notes,
        matched_food_id: exact.id ?? null,
        matched_slug: exact.slug,
        can_cache_to_db: false,
      };
      return {
        raw_query: query,
        suggested_meal_type: inferMealTypeFromItems([item], defaultMealType),
        items: [item],
        totals: sumMacros([item]),
        grounding_sources: exact.source_url
          ? [{ title: exact.source_name ?? exact.name, url: exact.source_url }]
          : [],
        search_queries: [],
        engine_mode: "db_exact",
        summary_note: "Matched directly from verified Singapore food database.",
      };
    }
  }

  // Tier 2 + 3: Free-tier Gemini Flash-Lite + optional live Tavily Singapore web search
  if (isGeminiConfigured()) {
    try {
      return await runGeminiWithTavilyLookup(
        query,
        candidates,
        defaultMealType,
        Boolean(options?.forceWebSearch)
      );
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Unknown Gemini error";
      console.error("[nutrition-engine] Gemini lookup failed, falling back:", reason);
      return runLocalFallbackLookup(query, candidates, defaultMealType, reason);
    }
  }

  // Offline / unconfigured fallback parser using our seeded SG food catalog
  return runLocalFallbackLookup(query, candidates, defaultMealType);
}

async function runGeminiWithTavilyLookup(
  query: string,
  dbCandidates: SgFood[],
  defaultMealType: MealType,
  forceWebSearch: boolean
): Promise<NutritionLookupResult> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  // Uses free-tier Gemini Flash-Lite WITHOUT paid Google Search Grounding tool
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

  // Run Tavily live web search when configured (always if forceWebSearch or when DB lacks a close hit)
  let tavilyResults: TavilySearchResult[] = [];
  let searchQueries: string[] = [];
  let tavilyError: string | null = null;

  const shouldSearchWeb =
    isTavilyConfigured() &&
    (forceWebSearch || !isQueryWellCoveredByDb(query, dbCandidates));

  if (shouldSearchWeb) {
    try {
      const web = await searchSgNutritionWeb(query);
      tavilyResults = web.results;
      searchQueries = web.queries;
    } catch (err) {
      tavilyError = err instanceof Error ? err.message : "Tavily search error";
      console.warn("[nutrition-engine] Tavily web search failed:", tavilyError);
    }
  }

  const candidateContext =
    dbCandidates.length > 0
      ? dbCandidates
          .map(
            (c) =>
              `- [slug: ${c.slug}] ${c.name}${c.brand ? ` (${c.brand})` : ""} | ${c.serving_desc} | ${c.calories} kcal, P:${c.protein_g}g C:${c.carbs_g}g F:${c.fat_g}g | source: ${c.source_type} (${c.source_name ?? "DB"}${c.source_url ? ` ${c.source_url}` : ""})${c.notes ? ` | note: ${c.notes}` : ""}`
          )
          .join("\n")
      : "None found in local SG DB.";

  const webContext =
    tavilyResults.length > 0
      ? tavilyResults
          .map(
            (r, i) =>
              `[Web #${i + 1}] ${r.title}\nURL: ${r.url}\nSnippet: ${r.content}`
          )
          .join("\n\n")
      : "No live web results fetched for this query.";

  const systemInstruction = `You are MakanMacros SG, an expert Singapore nutritionist and calorie/macro lookup engine.

Your job:
1. Parse the user's natural language food/drink query in the SINGAPORE context (including Singlish, hawker dishes, cai png, kopi/teh shorthand, bubble tea sugar/size levels, and SG restaurant/fast-food menus).
2. Priority order for nutrition facts:
   a) LIVE WEB SEARCH RESULTS (provided below from Tavily) when they contain official Singapore nutrition facts (e.g., boostjuicebars.com.sg, mcdonalds.com.sg, chagee.com.sg, subway.com/en-SG, kfc.com.sg, hpb.gov.sg, healthhub.sg, FairPrice/7-Eleven SG).
      - Always copy the EXACT matching URL from LIVE WEB SEARCH RESULTS into source_url and set source_type to "brand_official" (if official SG brand site) or "web_grounded". Never invent URLs!
      - CRITICAL kJ/kcal rule: Many SG/AU brand sites (e.g. Boost Juice SG, GYG) list Energy in **kJ** (kilojoules) alongside or instead of kcal. ALWAYS read the exact official numbers from the table: convert kJ to kcal using kcal = round(kJ / 4.184) (or use the exact official cal figure if printed), match the user's requested size (default to Medium / Regular if unspecified), and mention the official kJ figure and other available sizes in "notes" (e.g., "Official Boost Juice SG Medium (400ml): 828 kJ (~198 kcal); Original (500ml): 1,035 kJ (~247 kcal)").
   b) VERIFIED SG DB CANDIDATES (provided below) if they match accurately (adjust cleanly for user modifiers like quantity, size, sugar level, or less rice, and set matched_slug to the candidate's slug).
   c) Singapore nutrition knowledge & HPB SG FoodID portion decomposition for hawker/custom meals (set source_type="estimate" or "hpb_sg", source_url=null unless backed by DB or web results).
3. Regional accuracy rules:
   - Never use US fast-food portions when Singapore data is available (e.g. McDonald's SG Filet-O-Fish is ~332 kcal, NOT US ~390 kcal).
   - Kopi = condensed milk + sugar; Kopi-O = black + sugar; Kopi-O Kosong = black, 0 sugar (~8 kcal); Kopi-C = evaporated milk + sugar; Siew Dai = less sugar (-30 to -40 kcal); Ga Dai = extra sweet (+35 kcal); Peng = iced.
   - Bubble tea: 0% sugar removes ~100-140 kcal (25-35g carbs) vs 100% sugar. Large cup is ~1.3-1.4x Regular. Pearls add ~120-150 kcal (30-35g carbs). Cheese/snow cap foam adds ~80-130 kcal.
   - Hawker tweaks: "less rice"/"half rice" (-100 to -130 kcal, -25g carbs); "chicken breast no skin" (-100 to -130 kcal fat, +5g protein); "cai png" -> split into rice + each dish if listed.
4. Certainty & Estimate Range rules (CRITICAL):
   - Always output "certainty_pct" (integer 0-100):
     * 90-99: ONLY for standardized chain/packaged items with published exact official nutrition specs for the exact size/variant (e.g. McDonald's SG Filet-O-Fish, Boost Juice SG Berry Blast Medium, Subway SG 6-inch, 7-Eleven packaged item). For these, set "estimate_range": null.
     * 55-85: Hawker dishes (Char Kway Teow, Chicken Rice, Laksa, Cai Png, Nasi Lemak, Bak Chor Mee, etc. — EVEN when HPB SG FoodID has a reference number, because stall portions/oil/gravy vary significantly!), unstandardized restaurants, custom modifications ("less rice", "no skin"), or general web estimates.
   - Whenever certainty_pct < 90, you MUST provide "estimate_range": { "low": {...}, "high": {...} } around the default median/suggested macros:
     * Top-level calories/protein_g/carbs_g/fat_g = Typical / Median suggested count (default).
     * estimate_range.low = Lighter realistic version (less oil/gravy, slightly smaller/leaner hawker scoop).
     * estimate_range.high = Generous realistic version (more oil/lard/gravy, fuller portion — safer for cutting).
     * Make the macro deltas realistic for the specific dish (e.g., Char Kway Teow varies heavily in oil fat & noodles; Chicken Rice varies in skin fat & rice carbs).
5. Set can_cache_to_db=true ONLY when a branded/chain item was verified from LIVE WEB SEARCH RESULTS and is not already in VERIFIED SG DB CANDIDATES.

CRITICAL OUTPUT FORMAT:
Return ONLY valid JSON matching this exact shape:
{
  "suggested_meal_type": "breakfast" | "lunch" | "dinner" | "snack" | "drink",
  "summary_note": "Short 1-sentence note explaining SG source or key modifier adjustment",
  "items": [
    {
      "item_name": "Clear SG item name including key modifier",
      "brand": "Brand name or null",
      "category": "hawker" | "fast_food" | "bubble_tea" | "kopitiam" | "cafe_bakery" | "supermarket" | "protein_bowl" | "other",
      "serving_desc": "Serving description (e.g. 1 burger 136g or 1 plate ~385g)",
      "quantity": 1,
      "calories": 744,
      "protein_g": 22.0,
      "carbs_g": 78.0,
      "fat_g": 38.0,
      "source_type": "hpb_sg" | "brand_official" | "web_grounded" | "estimate",
      "source_name": "e.g. HPB SG FoodID",
      "source_url": "Exact URL from web results or DB candidate, or null",
      "confidence": "high" | "medium" | "low",
      "certainty_pct": 75,
      "estimate_range": {
        "low": { "calories": 660, "protein_g": 20.0, "carbs_g": 72.0, "fat_g": 32.0 },
        "high": { "calories": 850, "protein_g": 24.0, "carbs_g": 86.0, "fat_g": 46.0 }
      },
      "notes": "Brief helpful note on accuracy/assumptions or null",
      "matched_slug": "slug from candidates if anchored on one, else null",
      "can_cache_to_db": true
    }
  ]
}
Ensure calories, protein_g, carbs_g, fat_g represent the TOTAL for the specified quantity (sanity check: 4*P + 4*C + 9*F should roughly match calories).`;

  const userPrompt = `User query: "${query}"
Current Singapore local meal window suggestion: ${defaultMealType}

VERIFIED SG DB CANDIDATES:
${candidateContext}

LIVE WEB SEARCH RESULTS (TAVILY):
${webContext}

Return ONLY the JSON object.`;

  // Plain free-tier Gemini call (zero paid Google Search Grounding charges)
  const response = await ai.models.generateContent({
    model,
    contents: userPrompt,
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      temperature: 0.2,
    },
  });

  const rawText = response.text ?? "";
  const parsedJson = extractJsonObject(rawText);
  const validated = GeminiResponseSchema.parse(parsedJson);

  const groundingSources: GroundingSource[] = tavilyResults.map((r) => ({
    title: r.title,
    url: r.url,
  }));
  const allowedUrls = new Set<string>([
    ...tavilyResults.map((r) => r.url),
    ...dbCandidates.map((c) => c.source_url).filter((u): u is string => Boolean(u)),
  ]);

  const dbBySlug = new Map(dbCandidates.map((c) => [c.slug, c]));
  const usedTavily = tavilyResults.length > 0;

  const items: ParsedMealItem[] = validated.items.map((item) => {
    const matchedDb = item.matched_slug ? dbBySlug.get(item.matched_slug) : null;
    const candidateUrl = sanitizeUrl(item.source_url);
    // Only trust URLs that actually came from Tavily results or our verified SG DB
    const verifiedUrl =
      (candidateUrl && allowedUrls.has(candidateUrl) ? candidateUrl : null) ??
      matchedDb?.source_url ??
      null;

    const effectiveSourceType =
      !usedTavily && item.source_type === "web_grounded"
        ? matchedDb
          ? matchedDb.source_type
          : "estimate"
        : item.source_type;

    // Infer sensible certainty if omitted; cap hawker dishes below 90% so range selector appears
    let certaintyPct =
      item.certainty_pct !== undefined
        ? Math.round(item.certainty_pct)
        : effectiveSourceType === "brand_official" && item.category !== "hawker"
        ? 95
        : effectiveSourceType === "hpb_sg" || item.category === "hawker"
        ? 75
        : effectiveSourceType === "web_grounded"
        ? 85
        : 70;

    if (item.category === "hawker" && certaintyPct >= 90) {
      certaintyPct = 80;
    }

    const midMacros = {
      calories: Math.round(item.calories),
      protein_g: Math.round(item.protein_g * 10) / 10,
      carbs_g: Math.round(item.carbs_g * 10) / 10,
      fat_g: Math.round(item.fat_g * 10) / 10,
    };

    const normalizedRange = normalizeEstimateRange({
      certaintyPct,
      mid: midMacros,
      candidateRange: item.estimate_range,
    });

    return {
      item_name: item.item_name,
      brand: item.brand ?? matchedDb?.brand ?? null,
      category: item.category,
      serving_desc: item.serving_desc,
      quantity: item.quantity,
      ...midMacros,
      source_type: effectiveSourceType,
      source_name: item.source_name ?? matchedDb?.source_name ?? null,
      source_url: verifiedUrl,
      confidence: item.confidence,
      certainty_pct: certaintyPct,
      estimate_range: normalizedRange,
      notes: item.notes ?? null,
      matched_food_id: matchedDb?.id ?? null,
      matched_slug: item.matched_slug ?? null,
      can_cache_to_db: Boolean(usedTavily && item.can_cache_to_db && !matchedDb),
    };
  });

  const noteParts = [validated.summary_note ?? ""];
  if (tavilyError) {
    noteParts.push("Live Tavily search failed, used Gemini AI + SG DB.");
  } else if (!isTavilyConfigured() && forceWebSearch) {
    noteParts.push("Add TAVILY_API_KEY in .env.local to enable live web search.");
  }

  return {
    raw_query: query,
    suggested_meal_type:
      validated.suggested_meal_type ??
      inferMealTypeFromItems(items, defaultMealType),
    items,
    totals: sumMacros(items),
    grounding_sources: groundingSources,
    search_queries: searchQueries,
    engine_mode: usedTavily ? "tavily_gemini" : "gemini_llm",
    summary_note: noteParts.filter(Boolean).join(" "),
  };
}

/**
 * Checks whether every segment of a query already has a strong match in our verified SG DB
 * so we don't burn Tavily credits unnecessarily on known items (unless forceWebSearch is true).
 */
function isQueryWellCoveredByDb(query: string, dbCandidates: SgFood[]): boolean {
  if (dbCandidates.length === 0) return false;
  const segments = query
    .toLowerCase()
    .split(/(?:\s*\+\s*|\s+and\s+|,\s*)/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  if (segments.length === 0) return false;

  return segments.every((seg) =>
    dbCandidates.some((c) => {
      const name = c.name.toLowerCase();
      if (seg.includes(name) || name.includes(seg)) return true;
      return c.aliases.some((a) => {
        const al = a.toLowerCase();
        return al.length >= 4 && seg.includes(al);
      });
    })
  );
}

/**
 * Local fallback parser when GEMINI_API_KEY is not configured yet (or Gemini is unreachable).
 * Splits multi-item queries and matches against our seeded SG food catalog.
 */
async function runLocalFallbackLookup(
  query: string,
  initialCandidates: SgFood[],
  defaultMealType: MealType,
  fallbackReason?: string
): Promise<NutritionLookupResult> {
  const segments = query
    .split(/(?:\s*\+\s*|\s+and\s+|,\s*|\s+with\s+)/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const items: ParsedMealItem[] = [];

  for (const segment of segments) {
    const qtyMatch = segment.match(/^(\d+(?:\.\d+)?)\s*(?:x\s*)?/i);
    const quantity = qtyMatch ? Number(qtyMatch[1]) : 1;
    const cleanSeg = qtyMatch ? segment.slice(qtyMatch[0].length).trim() : segment;

    const matches = await listSgFoods({ query: cleanSeg, limit: 3 });
    const best = matches[0] ?? initialCandidates[0];

    if (best) {
      let scale = quantity;
      const notes: string[] = [];

      if (/\b(large|upsize)\b/i.test(cleanSeg) && !/large/i.test(best.name)) {
        scale *= 1.3;
        notes.push("Scaled ~1.3x for Large");
      } else if (/\bhalf\b/i.test(cleanSeg)) {
        scale *= 0.5;
        notes.push("Scaled 0.5x for half portion");
      }

      let kcal = best.calories * scale;
      let carbs = best.carbs_g * scale;
      let fat = best.fat_g * scale;
      const protein = best.protein_g * scale;

      if (/\bless rice\b/i.test(cleanSeg)) {
        kcal = Math.max(80, kcal - 110);
        carbs = Math.max(0, carbs - 25);
        notes.push("Adjusted -110 kcal / -25g carbs for less rice");
      }
      if (/\bno skin\b/i.test(cleanSeg)) {
        kcal = Math.max(80, kcal - 95);
        fat = Math.max(0, fat - 10);
        notes.push("Adjusted -95 kcal / -10g fat for no skin");
      }
      if (/\b0%|kosong\b/i.test(cleanSeg) && best.category === "bubble_tea" && !/0%/i.test(best.name)) {
        kcal = Math.max(40, kcal - 60);
        carbs = Math.max(0, carbs - 15);
        notes.push("Adjusted for 0% sugar");
      }

      const certaintyPct =
        best.source_type === "brand_official" &&
        best.category !== "hawker" &&
        notes.length === 0
          ? 95
          : 75;
      const midMacros = {
        calories: Math.round(kcal),
        protein_g: Math.round(protein * 10) / 10,
        carbs_g: Math.round(carbs * 10) / 10,
        fat_g: Math.round(fat * 10) / 10,
      };

      items.push({
        item_name: best.name,
        brand: best.brand,
        category: best.category,
        serving_desc: best.serving_desc,
        quantity,
        ...midMacros,
        source_type: best.source_type,
        source_name: best.source_name,
        source_url: best.source_url,
        confidence: notes.length > 0 ? "medium" : "high",
        certainty_pct: certaintyPct,
        estimate_range: normalizeEstimateRange({
          certaintyPct,
          mid: midMacros,
        }),
        notes: notes.length > 0 ? notes.join("; ") : best.notes,
        matched_food_id: best.id ?? null,
        matched_slug: best.slug,
        can_cache_to_db: false,
      });
    } else {
      items.push({
        item_name: cleanSeg || query,
        brand: null,
        category: "other",
        serving_desc: "1 serving (unverified local fallback)",
        quantity,
        calories: Math.round(350 * quantity),
        protein_g: Math.round(15 * quantity),
        carbs_g: Math.round(40 * quantity),
        fat_g: Math.round(14 * quantity),
        source_type: "estimate",
        source_name: "Offline placeholder — add GEMINI_API_KEY for AI parsing",
        source_url: null,
        confidence: "low",
        notes: "Add GEMINI_API_KEY and TAVILY_API_KEY to .env.local for live SG web search & parsing.",
        matched_food_id: null,
        matched_slug: null,
        can_cache_to_db: false,
      });
    }
  }

  return {
    raw_query: query,
    suggested_meal_type: inferMealTypeFromItems(items, defaultMealType),
    items,
    totals: sumMacros(items),
    grounding_sources: items
      .filter((i) => i.source_url)
      .map((i) => ({ title: i.source_name ?? i.item_name, url: i.source_url! })),
    search_queries: [],
    engine_mode: "local_fallback",
    summary_note: fallbackReason
      ? `Gemini temporarily unavailable (${fallbackReason.slice(0, 120)}) — fell back to local SG catalog.`
      : "Running in local DB mode (add GEMINI_API_KEY in .env.local to enable Gemini AI).",
  };
}

function findExactFoodMatch(candidates: SgFood[], query: string): SgFood | null {
  const norm = query.toLowerCase().trim();
  for (const c of candidates) {
    if (c.name.toLowerCase() === norm) return c;
    if (c.aliases.some((a) => a.toLowerCase() === norm)) return c;
    if (c.brand && `${c.brand} ${c.name}`.toLowerCase() === norm) return c;
  }
  return null;
}

function inferMealTypeFromItems(
  items: ParsedMealItem[],
  fallback: MealType
): MealType {
  if (
    items.length > 0 &&
    items.every((i) => i.category === "bubble_tea" || i.category === "kopitiam")
  ) {
    return "drink";
  }
  return fallback;
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("Model did not return valid JSON");
  }
}

function sanitizeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
