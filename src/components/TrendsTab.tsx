"use client";

import type { DailyTrendPoint, UserProfile } from "@/types/nutrition";

interface TrendsTabProps {
  trends: DailyTrendPoint[];
  profile: UserProfile;
  onSelectDate: (date: string) => void;
}

export function TrendsTab({ trends, profile, onSelectDate }: TrendsTabProps) {
  const maxCal = Math.max(
    profile.daily_calories * 1.15,
    ...trends.map((d) => d.calories),
    1000
  );

  const loggedDays = trends.filter((d) => d.count > 0);
  const denom = Math.max(loggedDays.length, 1);

  const avgCal = Math.round(
    loggedDays.reduce((s, d) => s + d.calories, 0) / denom
  );
  const avgProtein =
    Math.round(
      (loggedDays.reduce((s, d) => s + d.protein_g, 0) / denom) * 10
    ) / 10;
  const avgCarbs =
    Math.round(
      (loggedDays.reduce((s, d) => s + d.carbs_g, 0) / denom) * 10
    ) / 10;
  const avgFat =
    Math.round((loggedDays.reduce((s, d) => s + d.fat_g, 0) / denom) * 10) / 10;

  const goalLinePct = Math.min((profile.daily_calories / maxCal) * 100, 100);

  return (
    <div className="space-y-3">
      {/* 7-day averages */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-[11px] font-medium text-slate-500">Avg Calories</p>
          <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
            {avgCal}
            <span className="ml-1 text-xs font-normal text-slate-400">kcal</span>
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-[11px] font-medium text-emerald-600">Avg Protein</p>
          <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
            {avgProtein}g
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-[11px] font-medium text-amber-600">Avg Carbs</p>
          <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
            {avgCarbs}g
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-[11px] font-medium text-rose-600">Avg Fat</p>
          <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
            {avgFat}g
          </p>
        </div>
      </div>

      {/* 7-Day Bar Chart */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Last 7 Days (Calories)
            </h2>
            <p className="text-xs text-slate-500">
              Tap any day to inspect or edit its log
            </p>
          </div>
          <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-700">
            Goal: {profile.daily_calories} kcal
          </span>
        </div>

        <div className="relative mt-4 h-44 pt-4">
          {/* Goal dashed line */}
          <div
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-teal-400"
            style={{ bottom: `${goalLinePct}%` }}
          />

          <div className="grid h-full grid-cols-7 items-end gap-2">
            {trends.map((day) => {
              const pct = Math.min((day.calories / maxCal) * 100, 100);
              const overGoal = day.calories > profile.daily_calories;
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => onSelectDate(day.date)}
                  className="group flex h-full flex-col items-center justify-end gap-1.5"
                >
                  <span className="text-[10px] font-semibold tabular-nums text-slate-500 group-hover:text-teal-700">
                    {day.calories > 0 ? day.calories : "—"}
                  </span>
                  <div className="flex w-full flex-1 items-end">
                    <div
                      className={`w-full rounded-t-lg transition-all duration-300 ${
                        day.calories === 0
                          ? "bg-slate-100"
                          : overGoal
                          ? "bg-rose-400 group-hover:bg-rose-500"
                          : "bg-teal-500 group-hover:bg-teal-600"
                      }`}
                      style={{
                        height: day.calories === 0 ? "6px" : `${Math.max(pct, 8)}%`,
                      }}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-slate-600">
                    {day.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Breakdown Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="mb-2.5 text-sm font-semibold text-slate-900">
          Daily Breakdown
        </h3>
        <div className="divide-y divide-slate-100">
          {[...trends].reverse().map((day) => (
            <button
              key={day.date}
              type="button"
              onClick={() => onSelectDate(day.date)}
              className="flex w-full items-center justify-between py-2.5 text-left transition hover:bg-slate-50"
            >
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  {day.label} · {day.date}
                </p>
                <p className="text-[11px] text-slate-500">
                  {day.count} item{day.count === 1 ? "" : "s"} logged
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className="text-xs font-bold text-slate-900">
                  {day.calories} kcal
                </p>
                <p className="text-[11px] text-slate-500">
                  P {day.protein_g}g · C {day.carbs_g}g · F {day.fat_g}g
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
