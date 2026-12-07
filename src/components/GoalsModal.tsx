"use client";

import { useState } from "react";
import { Loader2, X } from "lucide-react";
import {
  clientApi,
  getLocalWebIdentity,
  setLocalWebIdentity,
  triggerHaptic,
} from "@/lib/client-api";
import { sanitizeNumericInput } from "@/lib/number-input";
import type { UserProfile } from "@/types/nutrition";

const PRESETS = [
  { label: "Cut", kcal: 1700, p: 145, c: 155, f: 55 },
  { label: "Maintain", kcal: 2050, p: 145, c: 220, f: 65 },
  { label: "Lean Bulk", kcal: 2500, p: 165, c: 300, f: 70 },
];

interface GoalsModalProps {
  profile: UserProfile;
  isTelegram: boolean;
  onClose: () => void;
  onSaved: (profile: UserProfile) => void;
}

export function GoalsModal({
  profile,
  isTelegram,
  onClose,
  onSaved,
}: GoalsModalProps) {
  const localIdentity = getLocalWebIdentity();

  const [displayName, setDisplayName] = useState(profile.display_name);
  const [webUserId, setWebUserId] = useState(localIdentity.userId);
  const [calories, setCalories] = useState(String(profile.daily_calories));
  const [protein, setProtein] = useState(String(profile.daily_protein_g));
  const [carbs, setCarbs] = useState(String(profile.daily_carbs_g));
  const [fat, setFat] = useState(String(profile.daily_fat_g));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      if (!isTelegram) {
        setLocalWebIdentity(webUserId, displayName);
      }

      const res = await clientApi.updateGoals({
        display_name: displayName.trim() || "SG Tracker",
        daily_calories: Number(calories),
        daily_protein_g: Number(protein),
        daily_carbs_g: Number(carbs),
        daily_fat_g: Number(fat),
      });
      triggerHaptic("success");
      onSaved(res.profile);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save goals");
      triggerHaptic("error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">
            Daily Macro Goals
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 flex gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setCalories(String(p.kcal));
                setProtein(String(p.p));
                setCarbs(String(p.c));
                setFat(String(p.f));
              }}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-semibold text-slate-700 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
            >
              {p.label} ({p.kcal})
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Display Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>

          {!isTelegram && (
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Web Profile Handle (for syncing across browsers without Telegram)
              </label>
              <input
                type="text"
                value={webUserId}
                onChange={(e) => setWebUserId(e.target.value)}
                placeholder="personal"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Daily Calories (kcal)
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={calories}
                onChange={(e) => {
                  const cleaned = sanitizeNumericInput(e.target.value, {
                    allowDecimal: false,
                  });
                  if (cleaned !== null) setCalories(cleaned);
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold tabular-nums focus:border-teal-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-emerald-700">
                Protein (g)
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={protein}
                onChange={(e) => {
                  const cleaned = sanitizeNumericInput(e.target.value, {
                    allowDecimal: false,
                  });
                  if (cleaned !== null) setProtein(cleaned);
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold tabular-nums focus:border-teal-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-amber-700">
                Carbs (g)
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={carbs}
                onChange={(e) => {
                  const cleaned = sanitizeNumericInput(e.target.value, {
                    allowDecimal: false,
                  });
                  if (cleaned !== null) setCarbs(cleaned);
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold tabular-nums focus:border-teal-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-rose-700">
                Fat (g)
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={fat}
                onChange={(e) => {
                  const cleaned = sanitizeNumericInput(e.target.value, {
                    allowDecimal: false,
                  });
                  if (cleaned !== null) setFat(cleaned);
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold tabular-nums focus:border-teal-500 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 py-3 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Targets
          </button>
        </form>
      </div>
    </div>
  );
}
