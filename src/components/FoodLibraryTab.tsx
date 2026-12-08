"use client";

import { useEffect, useState } from "react";
import {
  Bookmark,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { SourceBadge } from "@/components/NaturalLanguageLogger";
import { clientApi, triggerHaptic } from "@/lib/client-api";
import { sanitizeNumericInput } from "@/lib/number-input";
import type { FoodCategory, MealType, SgFood } from "@/types/nutrition";

const CATEGORIES: Array<{ value: FoodCategory | "all"; label: string }> = [
  { value: "all", label: "All" },
  { value: "hawker", label: "Hawker" },
  { value: "fast_food", label: "Fast Food SG" },
  { value: "bubble_tea", label: "Bubble Tea" },
  { value: "kopitiam", label: "Kopitiam" },
  { value: "protein_bowl", label: "Bowls" },
  { value: "cafe_bakery", label: "Cafe/Snacks" },
  { value: "supermarket", label: "Supermarket" },
  { value: "other", label: "Other" },
];

type CatalogView = "mine" | "sg";

interface FoodLibraryTabProps {
  selectedDate: string;
  onLogged: (message: string) => void;
}

export function FoodLibraryTab({
  selectedDate,
  onLogged,
}: FoodLibraryTabProps) {
  const [view, setView] = useState<CatalogView>("sg");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FoodCategory | "all">("all");
  const [sgFoods, setSgFoods] = useState<SgFood[]>([]);
  const [mineFoods, setMineFoods] = useState<SgFood[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loggingSlug, setLoggingSlug] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [qtyBySlug, setQtyBySlug] = useState<Record<string, string>>({});
  const [showAddForm, setShowAddForm] = useState(false);

  // New private saved food form state
  const [newName, setNewName] = useState("");
  const [newBrand, setNewBrand] = useState("");
  const [newCategory, setNewCategory] = useState<FoodCategory>("other");
  const [newServing, setNewServing] = useState("1 serving");
  const [newCal, setNewCal] = useState("");
  const [newProtein, setNewProtein] = useState("");
  const [newCarbs, setNewCarbs] = useState("");
  const [newFat, setNewFat] = useState("");
  const [newSourceUrl, setNewSourceUrl] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  async function refreshCatalogs(showSpinner = false) {
    if (showSpinner) setInitialLoading(true);
    try {
      const [sgRes, mineRes] = await Promise.all([
        clientApi.searchFoods("", "all", "sg"),
        clientApi.searchFoods("", "all", "mine"),
      ]);
      setSgFoods(sgRes.foods);
      setMineFoods(mineRes.foods);
    } finally {
      setInitialLoading(false);
    }
  }

  useEffect(() => {
    refreshCatalogs(true);
  }, []);

  // Instant client-side filtering — zero debounce delay, zero spinner flash on tab switch
  const activePool = view === "mine" ? mineFoods : sgFoods;
  const normQuery = query.trim().toLowerCase();
  const foods = activePool.filter((food) => {
    if (view === "sg" && category !== "all" && food.category !== category) {
      return false;
    }
    if (!normQuery) return true;
    const haystack = `${food.name} ${food.brand ?? ""} ${(food.aliases ?? []).join(" ")}`.toLowerCase();
    return normQuery
      .split(/\s+/)
      .every((tok) => haystack.includes(tok));
  });

  function getMultiplier(slug: string): number {
    const raw = qtyBySlug[slug];
    if (raw === undefined) return 1;
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return 1;
    return Math.min(Math.max(n, 0.05), 50);
  }

  async function quickLogFood(food: SgFood) {
    setLoggingSlug(food.slug);
    triggerHaptic("light");
    try {
      const qty = Math.round(getMultiplier(food.slug) * 100) / 100;
      const scaledCal = Math.round(food.calories * qty);
      const scaledP = Math.round(food.protein_g * qty * 10) / 10;
      const scaledC = Math.round(food.carbs_g * qty * 10) / 10;
      const scaledF = Math.round(food.fat_g * qty * 10) / 10;

      const mealType: MealType =
        food.category === "bubble_tea" || food.category === "kopitiam"
          ? "drink"
          : "lunch";
      await clientApi.saveLogs({
        logged_date: selectedDate,
        meal_type: mealType,
        raw_query: qty === 1 ? food.name : `${qty}x ${food.name}`,
        cache_verified_to_db: false,
        items: [
          {
            item_name: food.name,
            brand: food.brand,
            category: food.category,
            serving_desc: food.serving_desc,
            quantity: qty,
            calories: scaledCal,
            protein_g: scaledP,
            carbs_g: scaledC,
            fat_g: scaledF,
            source_type: food.source_type,
            source_name: food.source_name,
            source_url: food.source_url,
            confidence: food.source_type === "estimate" ? "medium" : "high",
            notes: food.notes,
            matched_food_id: food.id ?? null,
          },
        ],
      });
      triggerHaptic("success");
      onLogged(
        `Logged ${qty === 1 ? "" : `${qty}× `}${food.name} (+${scaledCal} kcal)`
      );
    } finally {
      setLoggingSlug(null);
    }
  }

  async function handleDeleteSavedFood(food: SgFood) {
    if (!food.id) return;
    setDeletingId(food.id);
    triggerHaptic("light");
    try {
      await clientApi.deleteSavedFood(food.id);
      setMineFoods((prev) => prev.filter((f) => f.id !== food.id));
    } finally {
      setDeletingId(null);
    }
  }

  async function handleCreateFood(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newCal) return;
    setIsCreating(true);
    try {
      const res = await clientApi.createFood({
        name: newName.trim(),
        brand: newBrand.trim() || null,
        category: newCategory,
        serving_desc: newServing.trim() || "1 serving",
        calories: Number(newCal) || 0,
        protein_g: Number(newProtein) || 0,
        carbs_g: Number(newCarbs) || 0,
        fat_g: Number(newFat) || 0,
        source_url: newSourceUrl.trim() || null,
      });
      setMineFoods((prev) => [
        res.food,
        ...prev.filter((f) => f.slug !== res.food.slug),
      ]);
      setShowAddForm(false);
      setNewName("");
      setNewBrand("");
      setNewCal("");
      setNewProtein("");
      setNewCarbs("");
      setNewFat("");
      setNewSourceUrl("");
      triggerHaptic("success");
      setView("mine");
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        {/* Segmented Toggle: My Saved Foods vs SG Food Repo */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                setView("mine");
                setCategory("all");
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                view === "mine"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Bookmark className="h-3.5 w-3.5 text-teal-600" />
              My Saved Foods
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                setView("sg");
                setCategory("all");
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                view === "sg"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Globe className="h-3.5 w-3.5 text-teal-600" />
              SG Food Repo
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
          >
            {showAddForm ? (
              <X className="h-3.5 w-3.5" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            {showAddForm ? "Close" : "Add Custom"}
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-500">
          {view === "mine"
            ? "Private foods & custom meals saved only for your account."
            : "Curated Singapore catalog: HPB SG FoodID, McDonald's SG, CHAGEE, KOI & more."}
        </p>

        {/* Add Private Custom Food Form */}
        {showAddForm && (
          <form
            onSubmit={handleCreateFood}
            className="mt-3 space-y-2.5 rounded-xl border border-teal-100 bg-teal-50/40 p-3"
          >
            <p className="text-[11px] font-semibold text-teal-900">
              Add to My Saved Foods (private to you)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="Food name (e.g. Homemade Protein Oats)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-teal-500 focus:outline-none"
              />
              <input
                type="text"
                placeholder="Brand (optional)"
                value={newBrand}
                onChange={(e) => setNewBrand(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-teal-500 focus:outline-none"
              />
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as FoodCategory)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-teal-500 focus:outline-none"
              >
                {CATEGORIES.filter((c) => c.value !== "all").map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Serving (e.g. 1 bowl)"
                value={newServing}
                onChange={(e) => setNewServing(e.target.value)}
                className="col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-4 gap-2">
              <input
                type="text"
                inputMode="numeric"
                required
                placeholder="Kcal*"
                value={newCal}
                onChange={(e) => {
                  const cleaned = sanitizeNumericInput(e.target.value, {
                    allowDecimal: false,
                  });
                  if (cleaned !== null) setNewCal(cleaned);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
              <input
                type="text"
                inputMode="decimal"
                placeholder="Prot (g)"
                value={newProtein}
                onChange={(e) => {
                  const cleaned = sanitizeNumericInput(e.target.value);
                  if (cleaned !== null) setNewProtein(cleaned);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
              <input
                type="text"
                inputMode="decimal"
                placeholder="Carbs (g)"
                value={newCarbs}
                onChange={(e) => {
                  const cleaned = sanitizeNumericInput(e.target.value);
                  if (cleaned !== null) setNewCarbs(cleaned);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
              <input
                type="text"
                inputMode="decimal"
                placeholder="Fat (g)"
                value={newFat}
                onChange={(e) => {
                  const cleaned = sanitizeNumericInput(e.target.value);
                  if (cleaned !== null) setNewFat(cleaned);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
            </div>

            <input
              type="url"
              placeholder="Source URL (optional)"
              value={newSourceUrl}
              onChange={(e) => setNewSourceUrl(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-teal-500 focus:outline-none"
            />

            <button
              type="submit"
              disabled={isCreating}
              className="w-full rounded-lg bg-teal-600 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              {isCreating ? "Saving..." : "Save to My Saved Foods"}
            </button>
          </form>
        )}

        {/* Search Input */}
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              view === "mine"
                ? "Search your saved foods..."
                : "Search filet o fish, chagee, chicken rice, kopi..."
            }
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-teal-500 focus:bg-white focus:outline-none"
          />
        </div>

        {/* Category Filter Chips (primarily helpful in SG Food Repo) */}
        {view === "sg" && (
          <div className="no-scrollbar mt-2.5 flex gap-1.5 overflow-x-auto pb-0.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.value}
                type="button"
                onClick={() => setCategory(cat.value)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                  category === cat.value
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Results List */}
      {initialLoading ? (
        <div className="flex items-center justify-center py-10 text-slate-400">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : foods.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          {view === "mine" ? (
            <>
              No saved custom foods yet. Tap <strong>+ Add Custom</strong> above,
              tap <strong>Save</strong> on any AI/web search result, or tick{" "}
              <strong>Also save to My Saved Foods</strong> when logging a meal.
            </>
          ) : (
            <>
              No matching items in the SG Food Repo. Try checking it on the{" "}
              <strong>Today</strong> tab to look it up online!
            </>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {foods.map((food) => {
            const mult = getMultiplier(food.slug);
            const qtyStr = qtyBySlug[food.slug] ?? "1";
            const dispCal = Math.round(food.calories * mult);
            const dispP = Math.round(food.protein_g * mult * 10) / 10;
            const dispC = Math.round(food.carbs_g * mult * 10) / 10;
            const dispF = Math.round(food.fat_g * mult * 10) / 10;

            return (
              <div
                key={food.slug}
                className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {food.brand ? `${food.brand} · ` : ""}
                      {food.name}
                    </h3>
                    <SourceBadge sourceType={food.source_type} />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {food.serving_desc}
                    {mult !== 1 ? ` × ${mult}` : ""}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs tabular-nums">
                    <span className="font-bold text-slate-900">
                      {dispCal} kcal
                    </span>
                    <span className="text-emerald-700">P {dispP}g</span>
                    <span className="text-amber-700">C {dispC}g</span>
                    <span className="text-rose-700">F {dispF}g</span>
                  </div>
                  {food.notes && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      {food.notes}
                    </p>
                  )}
                  {food.source_url && (
                    <a
                      href={food.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:underline"
                    >
                      {food.source_name || "View source"}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <div className="flex items-center gap-1">
                    <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-0.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={qtyStr}
                        onChange={(e) => {
                          const cleaned = sanitizeNumericInput(e.target.value, {
                            allowDecimal: true,
                          });
                          if (cleaned !== null) {
                            setQtyBySlug((prev) => ({
                              ...prev,
                              [food.slug]: cleaned,
                            }));
                          }
                        }}
                        onBlur={() => {
                          const n = Number(qtyBySlug[food.slug]);
                          if (!Number.isFinite(n) || n <= 0) {
                            setQtyBySlug((prev) => ({
                              ...prev,
                              [food.slug]: "1",
                            }));
                          }
                        }}
                        aria-label={`Portion multiplier for ${food.name}`}
                        className="w-9 bg-transparent text-center text-xs font-semibold tabular-nums text-slate-900 focus:outline-none"
                      />
                      <span className="text-[11px] font-semibold text-slate-400">
                        ×
                      </span>
                    </div>

                    {view === "mine" && food.id && (
                      <button
                        type="button"
                        disabled={deletingId === food.id}
                        onClick={() => handleDeleteSavedFood(food)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                        title="Remove from My Saved Foods"
                        aria-label={`Delete ${food.name}`}
                      >
                        {deletingId === food.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => quickLogFood(food)}
                    disabled={loggingSlug === food.slug}
                    className="inline-flex items-center gap-1 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
                  >
                    {loggingSlug === food.slug ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Log
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
