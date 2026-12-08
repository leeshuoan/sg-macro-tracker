"use client";

import { useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Check,
  ExternalLink,
  Globe,
  Loader2,
  Minus,
  PenLine,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { NumericInput } from "@/components/NumericInput";
import { clientApi, triggerHaptic } from "@/lib/client-api";
import { suggestMealTypeBySgHour } from "@/lib/date-sg";
import {
  computeBasePerUnit,
  formatCleanNumber,
  sanitizeNumericInput,
  scaleMacrosFromBase,
  type EstimateTier,
  type MacroValues,
} from "@/lib/number-input";
import {
  buildSaveFoodPayloadFromParsedItem,
  getSaveFoodFingerprint,
} from "@/lib/save-food";
import type {
  MealType,
  NutritionLookupResult,
  ParsedMealItem,
  SourceType,
} from "@/types/nutrition";

const SG_QUICK_PROMPTS = [
  "Filet-O-Fish ala carte + Iced Milo small",
  "Large CHAGEE Bo Ya Jue Xian 30% sugar",
  "Roasted chicken rice breast no skin less rice",
  "Kopi C siew dai + Ya Kun kaya toast + 2 eggs",
  "Cai png half rice, steamed egg, kailan, sweet & sour pork",
];

const MEAL_TYPES: Array<{ value: MealType; label: string }> = [
  { value: "breakfast", label: "Breakfast" },
  { value: "lunch", label: "Lunch" },
  { value: "dinner", label: "Dinner" },
  { value: "snack", label: "Snack" },
  { value: "drink", label: "Drink" },
];

export function SourceBadge({ sourceType }: { sourceType: SourceType }) {
  const styles: Record<SourceType, { label: string; cls: string }> = {
    brand_official: {
      label: "Official SG",
      cls: "bg-teal-50 text-teal-700 border-teal-200",
    },
    hpb_sg: {
      label: "HPB SG",
      cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
    },
    web_grounded: {
      label: "Web Verified",
      cls: "bg-sky-50 text-sky-700 border-sky-200",
    },
    user_verified: {
      label: "Saved SG",
      cls: "bg-indigo-50 text-indigo-700 border-indigo-200",
    },
    estimate: {
      label: "Estimate",
      cls: "bg-amber-50 text-amber-700 border-amber-200",
    },
  };
  const cfg = styles[sourceType] ?? styles.estimate;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}

interface DraftRow {
  item: ParsedMealItem;
  base: MacroValues;
  rangeBases: { low: MacroValues; mid: MacroValues; high: MacroValues } | null;
  tier: EstimateTier;
  qtyText: string;
  isSavingFood: boolean;
  savedFingerprint: string | null;
}

const ESTIMATE_TIERS: Array<{
  key: EstimateTier;
  label: string;
  hint: string;
}> = [
  { key: "low", label: "Lighter", hint: "Less oil / smaller scoop" },
  { key: "mid", label: "Typical", hint: "Suggested median" },
  { key: "high", label: "Generous", hint: "Extra oil / safer cut" },
];

function formatMultiplier(n: number): string {
  return formatCleanNumber(n, 2);
}

interface NaturalLanguageLoggerProps {
  selectedDate: string;
  onLogged: (message: string) => void;
  onNotify?: (message: string) => void;
}

export function NaturalLanguageLogger({
  selectedDate,
  onLogged,
  onNotify,
}: NaturalLanguageLoggerProps) {
  const [mode, setMode] = useState<"lookup" | "custom">("lookup");
  const [query, setQuery] = useState("");
  const [forceWebSearch, setForceWebSearch] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [result, setResult] = useState<NutritionLookupResult | null>(null);
  const [draftRows, setDraftRows] = useState<DraftRow[]>([]);
  const [mealType, setMealType] = useState<MealType>(() =>
    suggestMealTypeBySgHour()
  );
  const [saveToMyFoodsOnLog, setSaveToMyFoodsOnLog] = useState(false);

  // Custom meal (manual entry, zero web lookup) state
  const [customName, setCustomName] = useState("");
  const [customServing, setCustomServing] = useState("1 serving");
  const [customCalories, setCustomCalories] = useState(0);
  const [customProtein, setCustomProtein] = useState(0);
  const [customCarbs, setCustomCarbs] = useState(0);
  const [customFat, setCustomFat] = useState(0);
  const [customMealType, setCustomMealType] = useState<MealType>(() =>
    suggestMealTypeBySgHour()
  );
  const [saveCustomToCatalog, setSaveCustomToCatalog] = useState(false);
  const [customKey, setCustomKey] = useState(0);

  const draftItems = draftRows.map((r) => r.item);

  async function runLookup(inputQuery?: string) {
    const q = (inputQuery ?? query).trim();
    if (!q) return;
    if (inputQuery !== undefined) setQuery(inputQuery);

    setError(null);
    setIsLookingUp(true);
    triggerHaptic("light");

    try {
      const data = await clientApi.lookupNutrition(q, forceWebSearch);
      setResult(data);
      setDraftRows(
        data.items.map((item) => {
          const qty = Math.max(item.quantity || 1, 0.01);
          const rangeBases = item.estimate_range
            ? {
                low: computeBasePerUnit(item.estimate_range.low, qty),
                mid: computeBasePerUnit(item.estimate_range.mid, qty),
                high: computeBasePerUnit(item.estimate_range.high, qty),
              }
            : null;
          return {
            item,
            base: rangeBases ? rangeBases.mid : computeBasePerUnit(item, qty),
            rangeBases,
            tier: "mid",
            qtyText: formatMultiplier(qty),
            isSavingFood: false,
            savedFingerprint: null,
          };
        })
      );
      setSaveToMyFoodsOnLog(
        data.items.length > 0 && data.items.every((i) => Boolean(i.can_cache_to_db))
      );
      setMealType(data.suggested_meal_type);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lookup failed");
      triggerHaptic("error");
    } finally {
      setIsLookingUp(false);
    }
  }

  function selectEstimateTier(index: number, tier: EstimateTier) {
    triggerHaptic("light");
    setDraftRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== index || !row.rangeBases) return row;
        const nextBase = row.rangeBases[tier];
        const scaled = scaleMacrosFromBase(nextBase, row.item.quantity || 1);
        return {
          ...row,
          tier,
          base: nextBase,
          item: {
            ...row.item,
            ...scaled,
          },
        };
      })
    );
  }

  function applyMultiplier(index: number, newQty: number, customText?: string) {
    setDraftRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const scaled = scaleMacrosFromBase(row.base, newQty);
        return {
          ...row,
          qtyText: customText ?? formatMultiplier(scaled.quantity),
          item: {
            ...row.item,
            ...scaled,
          },
        };
      })
    );
  }

  function handleCustomQtyChange(index: number, raw: string) {
    const cleaned = sanitizeNumericInput(raw, { allowDecimal: true });
    if (cleaned === null) return;
    const parsed = Number(cleaned);
    if (cleaned !== "" && !cleaned.endsWith(".") && Number.isFinite(parsed) && parsed > 0) {
      applyMultiplier(index, parsed, cleaned);
    } else {
      setDraftRows((prev) =>
        prev.map((row, idx) =>
          idx === index ? { ...row, qtyText: cleaned } : row
        )
      );
    }
  }

  function handleCustomQtyBlur(index: number) {
    setDraftRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const parsed = Number(row.qtyText);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          return { ...row, qtyText: formatMultiplier(row.item.quantity) };
        }
        const scaled = scaleMacrosFromBase(row.base, parsed);
        return {
          ...row,
          qtyText: formatMultiplier(scaled.quantity),
          item: {
            ...row.item,
            ...scaled,
          },
        };
      })
    );
  }

  function updateItemField(
    index: number,
    field: "calories" | "protein_g" | "carbs_g" | "fat_g",
    val: number
  ) {
    setDraftRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const qty = Math.max(row.item.quantity || 1, 0.01);
        return {
          ...row,
          base: {
            ...row.base,
            [field]: val / qty,
          },
          item: { ...row.item, [field]: val },
        };
      })
    );
  }

  function removeItem(index: number) {
    setDraftRows((prev) => prev.filter((_, i) => i !== index));
  }

  function buildPayloadForRow(row: DraftRow) {
    return buildSaveFoodPayloadFromParsedItem(row.item, {
      basePerUnit: row.base,
      rawQuery: result?.raw_query ?? query,
      isSingleItemResult: draftRows.length === 1,
      engineMode: result?.engine_mode,
    });
  }

  async function handleSaveRowToFoods(index: number) {
    const row = draftRows[index];
    if (!row || row.isSavingFood) return;

    const payload = buildPayloadForRow(row);
    const fingerprint = getSaveFoodFingerprint(payload);
    const isUpdate = row.savedFingerprint !== null;

    setError(null);
    triggerHaptic("light");
    setDraftRows((prev) =>
      prev.map((r, idx) => (idx === index ? { ...r, isSavingFood: true } : r))
    );

    try {
      const created = await clientApi.createFood(payload);
      setDraftRows((prev) =>
        prev.map((r, idx) =>
          idx === index
            ? {
                ...r,
                isSavingFood: false,
                savedFingerprint: fingerprint,
                item: {
                  ...r.item,
                  matched_food_id: created.food.id ?? r.item.matched_food_id,
                },
              }
            : r
        )
      );
      triggerHaptic("success");
      onNotify?.(
        `${isUpdate ? "Updated" : "Saved"} ${payload.name} (${payload.calories} kcal / ${payload.serving_desc}) in My Saved Foods`
      );
    } catch (err) {
      setDraftRows((prev) =>
        prev.map((r, idx) =>
          idx === index ? { ...r, isSavingFood: false } : r
        )
      );
      setError(
        err instanceof Error ? err.message : "Failed to save to My Saved Foods"
      );
      triggerHaptic("error");
    }
  }

  async function handleSave() {
    if (draftRows.length === 0) return;
    setIsSaving(true);
    setError(null);
    try {
      const itemsToLog = draftRows.map((row) => {
        const currentFp = getSaveFoodFingerprint(buildPayloadForRow(row));
        const alreadySavedCurrent = row.savedFingerprint === currentFp;
        return {
          ...row.item,
          save_to_my_foods: saveToMyFoodsOnLog && !alreadySavedCurrent,
        };
      });
      const willSaveCount = itemsToLog.filter((i) => i.save_to_my_foods).length;

      await clientApi.saveLogs({
        logged_date: selectedDate,
        meal_type: mealType,
        raw_query: result?.raw_query ?? query,
        cache_verified_to_db: saveToMyFoodsOnLog,
        items: itemsToLog,
      });
      const totalCals = itemsToLog.reduce((s, i) => s + i.calories, 0);
      triggerHaptic("success");
      setResult(null);
      setDraftRows([]);
      setQuery("");
      setSaveToMyFoodsOnLog(false);
      onLogged(
        willSaveCount > 0
          ? `Logged ${itemsToLog.length} item(s) (+${Math.round(totalCals)} kcal) & saved to My Foods`
          : `Saved ${itemsToLog.length} item(s) (+${Math.round(totalCals)} kcal)`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save meal");
      triggerHaptic("error");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleSaveCustomMeal(e: React.FormEvent) {
    e.preventDefault();
    const name = customName.trim();
    if (!name) {
      setError("Please enter a meal or food name.");
      return;
    }

    setIsSaving(true);
    setError(null);
    triggerHaptic("light");

    try {
      const serving = customServing.trim() || "1 serving";
      const kcal = Math.round(customCalories);
      const p = Math.round(customProtein * 10) / 10;
      const c = Math.round(customCarbs * 10) / 10;
      const f = Math.round(customFat * 10) / 10;

      let matchedFoodId: string | null = null;
      if (saveCustomToCatalog) {
        const created = await clientApi.createFood({
          name,
          brand: null,
          category: customMealType === "drink" ? "other" : "other",
          serving_desc: serving,
          calories: kcal,
          protein_g: p,
          carbs_g: c,
          fat_g: f,
          source_name: "Custom Meal",
        });
        matchedFoodId = created.food.id ?? null;
      }

      await clientApi.saveLogs({
        logged_date: selectedDate,
        meal_type: customMealType,
        raw_query: name,
        cache_verified_to_db: false,
        items: [
          {
            item_name: name,
            brand: null,
            category: "other",
            serving_desc: serving,
            quantity: 1,
            calories: kcal,
            protein_g: p,
            carbs_g: c,
            fat_g: f,
            source_type: "user_verified",
            source_name: "Custom Meal",
            source_url: null,
            confidence: "high",
            notes: null,
            matched_food_id: matchedFoodId,
          },
        ],
      });

      triggerHaptic("success");
      setCustomName("");
      setCustomServing("1 serving");
      setCustomCalories(0);
      setCustomProtein(0);
      setCustomCarbs(0);
      setCustomFat(0);
      setSaveCustomToCatalog(false);
      setCustomKey((k) => k + 1);
      onLogged(`Saved ${name} (+${kcal} kcal)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save custom meal");
      triggerHaptic("error");
    } finally {
      setIsSaving(false);
    }
  }

  const draftTotals = draftItems.reduce(
    (acc, i) => ({
      calories: acc.calories + i.calories,
      protein_g: Math.round((acc.protein_g + i.protein_g) * 10) / 10,
      carbs_g: Math.round((acc.carbs_g + i.carbs_g) * 10) / 10,
      fat_g: Math.round((acc.fat_g + i.fat_g) * 10) / 10,
    }),
    { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode("lookup");
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
              mode === "lookup"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-teal-600" />
            Search & Log
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("custom");
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
              mode === "custom"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <PenLine className="h-3.5 w-3.5 text-teal-600" />
            Custom Meal
          </button>
        </div>

        {mode === "lookup" && (
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <input
              type="checkbox"
              checked={forceWebSearch}
              onChange={(e) => setForceWebSearch(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
            />
            Force web lookup
          </label>
        )}
      </div>

      {mode === "custom" ? (
        <form
          key={customKey}
          onSubmit={handleSaveCustomMeal}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              type="text"
              required
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Meal name (e.g. Home chicken & broccoli)"
              className="sm:col-span-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              value={customServing}
              onChange={(e) => setCustomServing(e.target.value)}
              placeholder="Serving (e.g. 1 bowl)"
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-4 gap-2">
            <label className="block">
              <span className="block text-[10px] font-medium text-slate-500">
                Kcal*
              </span>
              <NumericInput
                value={customCalories}
                onChange={setCustomCalories}
                allowDecimal={false}
                maxDecimals={0}
                max={15000}
                ariaLabel="Custom meal calories"
                className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold tabular-nums text-slate-900 focus:border-teal-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="block text-[10px] font-medium text-emerald-700">
                Protein (g)
              </span>
              <NumericInput
                value={customProtein}
                onChange={setCustomProtein}
                allowDecimal={true}
                maxDecimals={1}
                max={1000}
                ariaLabel="Custom meal protein"
                className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold tabular-nums text-slate-900 focus:border-teal-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="block text-[10px] font-medium text-amber-700">
                Carbs (g)
              </span>
              <NumericInput
                value={customCarbs}
                onChange={setCustomCarbs}
                allowDecimal={true}
                maxDecimals={1}
                max={2000}
                ariaLabel="Custom meal carbs"
                className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold tabular-nums text-slate-900 focus:border-teal-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="block text-[10px] font-medium text-rose-700">
                Fat (g)
              </span>
              <NumericInput
                value={customFat}
                onChange={setCustomFat}
                allowDecimal={true}
                maxDecimals={1}
                max={1000}
                ariaLabel="Custom meal fat"
                className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold tabular-nums text-slate-900 focus:border-teal-500 focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {MEAL_TYPES.map((mt) => (
              <button
                key={mt.value}
                type="button"
                onClick={() => setCustomMealType(mt.value)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  customMealType === mt.value
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {mt.label}
              </button>
            ))}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={saveCustomToCatalog}
              onChange={(e) => setSaveCustomToCatalog(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-teal-600"
            />
            Also save to My Saved Foods (private) for 1-tap logging later
          </label>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isSaving || !customName.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            Log Custom Meal (+{Math.round(customCalories)} kcal)
          </button>
        </form>
      ) : (
      <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runLookup();
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='e.g. "filet o fish + large chagee bo ya 30% sugar"'
            className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-3.5 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              aria-label="Clear query"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={isLookingUp || !query.trim()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isLookingUp ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Search className="h-4 w-4" />
          )}
          <span className="hidden sm:inline">Check</span>
        </button>
      </form>

      {/* SG Example Chips */}
      {!result && (
        <div className="no-scrollbar mt-2.5 flex gap-1.5 overflow-x-auto pb-0.5">
          {SG_QUICK_PROMPTS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => runLookup(chip)}
              disabled={isLookingUp}
              className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Parsed Lookup Preview */}
      {result && draftItems.length > 0 && (
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
                <Globe className="h-3 w-3 text-teal-600" />
                {result.engine_mode === "tavily_gemini"
                  ? "Tavily Live SG Search + Gemini"
                  : result.engine_mode === "gemini_llm"
                  ? "Gemini AI (SG Context)"
                  : result.engine_mode === "db_exact"
                  ? "Verified SG Food DB"
                  : "Local SG Seed Fallback"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setDraftRows([]);
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-700"
            >
              Dismiss
            </button>
          </div>

          {result.summary_note && (
            <p className="text-xs text-slate-600">{result.summary_note}</p>
          )}

          {/* Grounding citations */}
          {result.grounding_sources.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">
                Sources:
              </span>
              {result.grounding_sources.slice(0, 3).map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-[200px] items-center gap-1 truncate rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-100"
                >
                  <span className="truncate">{src.title}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
              ))}
            </div>
          )}

          {/* Editable Item Cards */}
          <div className="space-y-2.5">
            {draftRows.map((row, idx) => {
              const { item } = row;
              const currentFp = getSaveFoodFingerprint(buildPayloadForRow(row));
              const isSavedCurrent = row.savedFingerprint === currentFp;
              const needsUpdate = row.savedFingerprint !== null && !isSavedCurrent;

              return (
              <div
                key={`${item.item_name}-${idx}`}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-900">
                        {item.brand ? `${item.brand} · ` : ""}
                        {item.item_name}
                      </span>
                      <SourceBadge sourceType={item.source_type} />
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {item.serving_desc}
                      {item.source_name && (
                        <>
                          {" · "}
                          {item.source_url ? (
                            <a
                              href={item.source_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-teal-700 underline decoration-teal-300 hover:text-teal-900"
                            >
                              {item.source_name}
                            </a>
                          ) : (
                            <span>{item.source_name}</span>
                          )}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={row.isSavingFood || isSavedCurrent}
                      onClick={() => handleSaveRowToFoods(idx)}
                      title={
                        isSavedCurrent
                          ? "Saved in My Saved Foods"
                          : needsUpdate
                          ? "Update saved food with edited macros"
                          : "Save to My Saved Foods (1× serving)"
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                        isSavedCurrent
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : needsUpdate
                          ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                          : "border-teal-200 bg-white text-teal-700 hover:bg-teal-50"
                      } disabled:cursor-default`}
                    >
                      {row.isSavingFood ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : isSavedCurrent ? (
                        <BookmarkCheck className="h-3.5 w-3.5" />
                      ) : (
                        <Bookmark className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {row.isSavingFood
                          ? "Saving"
                          : isSavedCurrent
                          ? "Saved"
                          : needsUpdate
                          ? "Update"
                          : "Save"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-rose-600"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Estimate Range Picker (ONLY shown when certainty < 90%) */}
                {row.rangeBases && (
                  <div className="mt-2.5 rounded-lg border border-amber-200/80 bg-amber-50/50 p-2">
                    <div className="mb-1.5 flex items-center justify-between text-[10px] font-medium text-amber-900/80">
                      <span>Estimate Range</span>
                      <span>
                        {item.certainty_pct
                          ? `~${item.certainty_pct}% certainty`
                          : "Varies by stall / portion"}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {ESTIMATE_TIERS.map((opt) => {
                        const scaledOpt = scaleMacrosFromBase(
                          row.rangeBases![opt.key],
                          item.quantity || 1
                        );
                        const active = row.tier === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            title={opt.hint}
                            onClick={() => selectEstimateTier(idx, opt.key)}
                            className={`rounded-lg px-2 py-1.5 text-center transition ${
                              active
                                ? "bg-teal-600 text-white shadow-sm"
                                : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            <div className="text-[11px] font-semibold leading-tight">
                              {opt.label}
                            </div>
                            <div
                              className={`mt-0.5 text-[10px] font-medium tabular-nums ${
                                active ? "text-teal-100" : "text-slate-500"
                              }`}
                            >
                              {scaledOpt.calories} kcal
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Quick & Custom portion multiplier */}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-slate-500">
                    Portion:
                  </span>
                  {[0.5, 0.75, 1, 1.5, 2].map((mult) => (
                    <button
                      key={mult}
                      type="button"
                      onClick={() => {
                        triggerHaptic("light");
                        applyMultiplier(idx, mult);
                      }}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                        Math.abs(item.quantity - mult) < 0.005
                          ? "bg-teal-600 text-white"
                          : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {mult}×
                    </button>
                  ))}

                  {/* Custom multiplier stepper & free-text input */}
                  <div className="ml-auto inline-flex items-center rounded-lg border border-slate-200 bg-white">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic("light");
                        applyMultiplier(
                          idx,
                          Math.max(0.25, Math.round((item.quantity - 0.25) * 100) / 100)
                        );
                      }}
                      className="px-1.5 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      aria-label="Decrease portion"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={draftRows[idx]?.qtyText ?? formatMultiplier(item.quantity)}
                      onChange={(e) => handleCustomQtyChange(idx, e.target.value)}
                      onBlur={() => handleCustomQtyBlur(idx)}
                      aria-label="Custom portion multiplier"
                      className="w-11 border-x border-slate-200 py-0.5 text-center text-[11px] font-semibold tabular-nums text-slate-900 focus:bg-teal-50/40 focus:outline-none"
                    />
                    <span className="pl-1 text-[10px] font-semibold text-slate-400">
                      ×
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic("light");
                        applyMultiplier(
                          idx,
                          Math.round((item.quantity + 0.25) * 100) / 100
                        );
                      }}
                      className="px-1.5 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      aria-label="Increase portion"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {/* Inline editable macros (NumericInput prevents "017" leading-zero bug) */}
                <div className="mt-2.5 grid grid-cols-4 gap-2">
                  {(
                    [
                      ["calories", "Kcal", false, 0],
                      ["protein_g", "Protein (g)", true, 1],
                      ["carbs_g", "Carbs (g)", true, 1],
                      ["fat_g", "Fat (g)", true, 1],
                    ] as const
                  ).map(([field, label, allowDecimal, maxDecimals]) => (
                    <label key={field} className="block">
                      <span className="block text-[10px] font-medium text-slate-500">
                        {label}
                      </span>
                      <NumericInput
                        value={item[field]}
                        onChange={(val) => updateItemField(idx, field, val)}
                        allowDecimal={allowDecimal}
                        maxDecimals={maxDecimals}
                        ariaLabel={label}
                        className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold tabular-nums text-slate-900 focus:border-teal-500 focus:outline-none"
                      />
                    </label>
                  ))}
                </div>

                {item.notes && (
                  <p className="mt-2 text-[11px] text-slate-500">
                    ℹ️ {item.notes}
                  </p>
                )}
              </div>
              );
            })}
          </div>

          {/* Meal Type & Save */}
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {MEAL_TYPES.map((mt) => (
                <button
                  key={mt.value}
                  type="button"
                  onClick={() => setMealType(mt.value)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    mealType === mt.value
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {mt.label}
                </button>
              ))}
            </div>

            {draftRows.some(
              (row) =>
                row.savedFingerprint !==
                getSaveFoodFingerprint(buildPayloadForRow(row))
            ) && (
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={saveToMyFoodsOnLog}
                  onChange={(e) => setSaveToMyFoodsOnLog(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-teal-600"
                />
                Also save to My Saved Foods (private) for 1-tap logging later
              </label>
            )}

            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 disabled:opacity-50"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              Save to Log (+{Math.round(draftTotals.calories)} kcal · P{" "}
              {draftTotals.protein_g}g · C {draftTotals.carbs_g}g · F{" "}
              {draftTotals.fat_g}g)
            </button>
          </div>
        </div>
      )}
      </>
      )}
    </section>
  );
}
