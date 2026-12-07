"use client";

import { useState } from "react";
import { Loader2, Minus, Plus, X } from "lucide-react";
import { NumericInput } from "@/components/NumericInput";
import { clientApi, triggerHaptic } from "@/lib/client-api";
import {
  computeBasePerUnit,
  formatCleanNumber,
  sanitizeNumericInput,
  scaleMacrosFromBase,
  type MacroValues,
} from "@/lib/number-input";
import type { MealLog, MealType } from "@/types/nutrition";

const MEAL_TYPES: Array<{ value: MealType; label: string }> = [
  { value: "breakfast", label: "Breakfast" },
  { value: "lunch", label: "Lunch" },
  { value: "dinner", label: "Dinner" },
  { value: "snack", label: "Snack" },
  { value: "drink", label: "Drink" },
];

interface EditMealLogModalProps {
  log: MealLog;
  onClose: () => void;
  onSaved: (updated: MealLog) => void;
}

export function EditMealLogModal({
  log,
  onClose,
  onSaved,
}: EditMealLogModalProps) {
  const [itemName, setItemName] = useState(log.item_name);
  const [servingDesc, setServingDesc] = useState(log.serving_desc);
  const [mealType, setMealType] = useState<MealType>(log.meal_type);
  const [loggedDate, setLoggedDate] = useState(log.logged_date);

  const [base, setBase] = useState<MacroValues>(() =>
    computeBasePerUnit(
      {
        calories: log.calories,
        protein_g: log.protein_g,
        carbs_g: log.carbs_g,
        fat_g: log.fat_g,
      },
      log.quantity
    )
  );
  const [quantity, setQuantity] = useState<number>(log.quantity || 1);
  const [qtyText, setQtyText] = useState<string>(() =>
    formatCleanNumber(log.quantity || 1, 2)
  );

  const [calories, setCalories] = useState<number>(log.calories);
  const [protein, setProtein] = useState<number>(log.protein_g);
  const [carbs, setCarbs] = useState<number>(log.carbs_g);
  const [fat, setFat] = useState<number>(log.fat_g);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function applyMultiplier(nextQty: number, rawText?: string) {
    const scaled = scaleMacrosFromBase(base, nextQty);
    setQuantity(scaled.quantity);
    setQtyText(rawText ?? formatCleanNumber(scaled.quantity, 2));
    setCalories(scaled.calories);
    setProtein(scaled.protein_g);
    setCarbs(scaled.carbs_g);
    setFat(scaled.fat_g);
  }

  function handleQtyChange(raw: string) {
    const cleaned = sanitizeNumericInput(raw, { allowDecimal: true });
    if (cleaned === null) return;
    setQtyText(cleaned);
    if (cleaned === "" || cleaned.endsWith(".")) return;
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed) && parsed > 0) {
      applyMultiplier(parsed, cleaned);
    }
  }

  function handleQtyBlur() {
    const parsed = Number(qtyText);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setQtyText(formatCleanNumber(quantity, 2));
      return;
    }
    applyMultiplier(parsed);
  }

  function updateMacro(field: keyof MacroValues, nextVal: number) {
    const qty = Math.max(quantity || 1, 0.01);
    setBase((prev) => ({ ...prev, [field]: nextVal / qty }));
    if (field === "calories") setCalories(nextVal);
    if (field === "protein_g") setProtein(nextVal);
    if (field === "carbs_g") setCarbs(nextVal);
    if (field === "fat_g") setFat(nextVal);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!itemName.trim()) {
      setError("Food name cannot be empty.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await clientApi.updateLog(log.id, {
        item_name: itemName.trim(),
        serving_desc: servingDesc.trim() || "1 serving",
        meal_type: mealType,
        logged_date: loggedDate,
        quantity,
        calories: Math.round(calories),
        protein_g: Math.round(protein * 10) / 10,
        carbs_g: Math.round(carbs * 10) / 10,
        fat_g: Math.round(fat * 10) / 10,
      });
      triggerHaptic("success");
      onSaved(res.log);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update log");
      triggerHaptic("error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Edit Logged Meal
            </h2>
            <p className="text-xs text-slate-500">
              Adjust portion, macros, meal type, or date
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close edit modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Food / Drink Name
            </label>
            <input
              type="text"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Serving Description
              </label>
              <input
                type="text"
                value={servingDesc}
                onChange={(e) => setServingDesc(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-teal-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Date (SGT)
              </label>
              <input
                type="date"
                value={loggedDate}
                onChange={(e) => setLoggedDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900 focus:border-teal-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Meal Type */}
          <div>
            <span className="block text-xs font-medium text-slate-600">
              Meal Type
            </span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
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
          </div>

          {/* Portion Multiplier */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-slate-600">
                Portion:
              </span>
              {[0.5, 0.75, 1, 1.5, 2].map((mult) => (
                <button
                  key={mult}
                  type="button"
                  onClick={() => {
                    triggerHaptic("light");
                    applyMultiplier(mult);
                  }}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                    Math.abs(quantity - mult) < 0.005
                      ? "bg-teal-600 text-white"
                      : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {mult}×
                </button>
              ))}

              <div className="ml-auto inline-flex items-center rounded-lg border border-slate-200 bg-white">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic("light");
                    applyMultiplier(
                      Math.max(0.25, Math.round((quantity - 0.25) * 100) / 100)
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
                  value={qtyText}
                  onChange={(e) => handleQtyChange(e.target.value)}
                  onBlur={handleQtyBlur}
                  aria-label="Custom portion multiplier"
                  className="w-11 border-x border-slate-200 py-0.5 text-center text-xs font-semibold tabular-nums text-slate-900 focus:bg-teal-50/40 focus:outline-none"
                />
                <span className="pl-1 text-[10px] font-semibold text-slate-400">
                  ×
                </span>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic("light");
                    applyMultiplier(Math.round((quantity + 0.25) * 100) / 100);
                  }}
                  className="px-1.5 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  aria-label="Increase portion"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Macro Inputs (clean NumericInput — no 017 leading zero bug) */}
          <div className="grid grid-cols-4 gap-2">
            <label className="block">
              <span className="block text-[11px] font-medium text-slate-600">
                Kcal
              </span>
              <NumericInput
                value={calories}
                onChange={(v) => updateMacro("calories", v)}
                allowDecimal={false}
                maxDecimals={0}
                max={15000}
                ariaLabel="Calories"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold tabular-nums text-slate-900 focus:border-teal-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-emerald-700">
                Prot (g)
              </span>
              <NumericInput
                value={protein}
                onChange={(v) => updateMacro("protein_g", v)}
                allowDecimal={true}
                maxDecimals={1}
                max={1000}
                ariaLabel="Protein grams"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold tabular-nums text-slate-900 focus:border-teal-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-amber-700">
                Carbs (g)
              </span>
              <NumericInput
                value={carbs}
                onChange={(v) => updateMacro("carbs_g", v)}
                allowDecimal={true}
                maxDecimals={1}
                max={2000}
                ariaLabel="Carbs grams"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold tabular-nums text-slate-900 focus:border-teal-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-rose-700">
                Fat (g)
              </span>
              <NumericInput
                value={fat}
                onChange={(v) => updateMacro("fat_g", v)}
                allowDecimal={true}
                maxDecimals={1}
                max={1000}
                ariaLabel="Fat grams"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold tabular-nums text-slate-900 focus:border-teal-500 focus:outline-none"
              />
            </label>
          </div>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-teal-600 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
