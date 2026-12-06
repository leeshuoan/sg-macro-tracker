"use client";

import { useState } from "react";
import {
  Check,
  ExternalLink,
  Globe,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { clientApi, triggerHaptic } from "@/lib/client-api";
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

interface NaturalLanguageLoggerProps {
  selectedDate: string;
  onLogged: (message: string) => void;
}

export function NaturalLanguageLogger({
  selectedDate,
  onLogged,
}: NaturalLanguageLoggerProps) {
  const [query, setQuery] = useState("");
  const [forceWebSearch, setForceWebSearch] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [result, setResult] = useState<NutritionLookupResult | null>(null);
  const [draftItems, setDraftItems] = useState<ParsedMealItem[]>([]);
  const [mealType, setMealType] = useState<MealType>("lunch");
  const [cacheVerifiedToDb, setCacheVerifiedToDb] = useState(true);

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
      setDraftItems(data.items);
      setMealType(data.suggested_meal_type);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lookup failed");
      triggerHaptic("error");
    } finally {
      setIsLookingUp(false);
    }
  }

  function scaleItem(index: number, newQty: number) {
    setDraftItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const oldQty = Math.max(item.quantity, 0.01);
        const ratio = newQty / oldQty;
        return {
          ...item,
          quantity: newQty,
          calories: Math.round(item.calories * ratio),
          protein_g: Math.round(item.protein_g * ratio * 10) / 10,
          carbs_g: Math.round(item.carbs_g * ratio * 10) / 10,
          fat_g: Math.round(item.fat_g * ratio * 10) / 10,
        };
      })
    );
  }

  function updateItemField(
    index: number,
    field: "calories" | "protein_g" | "carbs_g" | "fat_g",
    raw: string
  ) {
    const val = Math.max(0, Number(raw) || 0);
    setDraftItems((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, [field]: val } : item
      )
    );
  }

  function removeItem(index: number) {
    setDraftItems((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSave() {
    if (draftItems.length === 0) return;
    setIsSaving(true);
    setError(null);
    try {
      await clientApi.saveLogs({
        logged_date: selectedDate,
        meal_type: mealType,
        raw_query: result?.raw_query ?? query,
        cache_verified_to_db: cacheVerifiedToDb,
        items: draftItems,
      });
      const totalCals = draftItems.reduce((s, i) => s + i.calories, 0);
      triggerHaptic("success");
      setResult(null);
      setDraftItems([]);
      setQuery("");
      onLogged(`Saved ${draftItems.length} item(s) (+${Math.round(totalCals)} kcal)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save meal");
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
      <div className="mb-2 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
          <Sparkles className="h-4 w-4 text-teal-600" />
          Ask & Log (SG Natural Language)
        </h2>
        <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-500">
          <input
            type="checkbox"
            checked={forceWebSearch}
            onChange={(e) => setForceWebSearch(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
          />
          Force web lookup
        </label>
      </div>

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
                setDraftItems([]);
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
            {draftItems.map((item, idx) => (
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
                  <button
                    type="button"
                    onClick={() => removeItem(idx)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-rose-600"
                    aria-label="Remove item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {/* Quick portion scaler */}
                <div className="mt-2 flex items-center gap-1.5">
                  <span className="text-[11px] font-medium text-slate-500">
                    Portion:
                  </span>
                  {[0.5, 1, 1.5, 2].map((mult) => (
                    <button
                      key={mult}
                      type="button"
                      onClick={() => scaleItem(idx, mult)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                        Math.abs(item.quantity - mult) < 0.01
                          ? "bg-teal-600 text-white"
                          : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {mult}x
                    </button>
                  ))}
                </div>

                {/* Inline editable macros */}
                <div className="mt-2.5 grid grid-cols-4 gap-2">
                  {(
                    [
                      ["calories", "Kcal"],
                      ["protein_g", "Protein (g)"],
                      ["carbs_g", "Carbs (g)"],
                      ["fat_g", "Fat (g)"],
                    ] as const
                  ).map(([field, label]) => (
                    <label key={field} className="block">
                      <span className="block text-[10px] font-medium text-slate-500">
                        {label}
                      </span>
                      <input
                        type="number"
                        step={field === "calories" ? "1" : "0.5"}
                        min="0"
                        value={item[field]}
                        onChange={(e) =>
                          updateItemField(idx, field, e.target.value)
                        }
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
            ))}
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

            {draftItems.some((i) => i.can_cache_to_db) && (
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={cacheVerifiedToDb}
                  onChange={(e) => setCacheVerifiedToDb(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-teal-600"
                />
                Save newly verified SG web item(s) to food catalog for faster future lookups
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
    </section>
  );
}
