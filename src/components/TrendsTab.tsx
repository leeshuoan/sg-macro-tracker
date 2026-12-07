"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Loader2, Pencil, Trash2 } from "lucide-react";
import type { DailyTrendPoint, MealLog, UserProfile } from "@/types/nutrition";

interface TrendsTabProps {
  trends: DailyTrendPoint[];
  weekLogs: MealLog[];
  profile: UserProfile;
  deletingId: string | null;
  onSelectDate: (date: string) => void;
  onEditLog: (log: MealLog) => void;
  onDeleteLog: (log: MealLog) => void;
}

export function TrendsTab({
  trends,
  weekLogs,
  profile,
  deletingId,
  onSelectDate,
  onEditLog,
  onDeleteLog,
}: TrendsTabProps) {
  const [expandedDate, setExpandedDate] = useState<string | null>(
    () => trends[trends.length - 1]?.date ?? null
  );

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
              Tap a bar to open that day, or expand any day below to edit meals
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
                        height:
                          day.calories === 0 ? "6px" : `${Math.max(pct, 8)}%`,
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

      {/* Expandable Weekly Log Breakdown (Edit / Delete directly for any day of the week) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="mb-2.5 text-sm font-semibold text-slate-900">
          Weekly Log Breakdown
        </h3>
        <div className="divide-y divide-slate-100">
          {[...trends].reverse().map((day) => {
            const isExpanded = expandedDate === day.date;
            const dayItems = weekLogs.filter((l) => l.logged_date === day.date);

            return (
              <div key={day.date} className="py-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedDate((prev) =>
                        prev === day.date ? null : day.date
                      )
                    }
                    className="flex flex-1 items-center justify-between rounded-lg px-1 py-1 text-left transition hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-1.5">
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-400" />
                      )}
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          {day.label} · {day.date}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {day.count} item{day.count === 1 ? "" : "s"} logged
                        </p>
                      </div>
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
                </div>

                {isExpanded && (
                  <div className="mt-2 space-y-1.5 pl-5">
                    {dayItems.length === 0 ? (
                      <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">
                        <span>No meals logged on {day.date}.</span>
                        <button
                          type="button"
                          onClick={() => onSelectDate(day.date)}
                          className="font-semibold text-teal-700 hover:underline"
                        >
                          + Log meal
                        </button>
                      </div>
                    ) : (
                      <>
                        {dayItems.map((log) => (
                          <div
                            key={log.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-slate-900">
                                {log.brand ? `${log.brand} · ` : ""}
                                {log.item_name}
                                {log.quantity !== 1 ? ` (×${log.quantity})` : ""}
                              </p>
                              <p className="text-[11px] tabular-nums text-slate-500">
                                <span className="font-semibold text-slate-700">
                                  {log.calories} kcal
                                </span>{" "}
                                · P {log.protein_g}g · C {log.carbs_g}g · F{" "}
                                {log.fat_g}g
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onEditLog(log)}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-teal-700"
                                title="Edit meal"
                                aria-label={`Edit ${log.item_name}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === log.id}
                                onClick={() => onDeleteLog(log)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                                title="Delete meal"
                                aria-label={`Delete ${log.item_name}`}
                              >
                                {deletingId === log.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => onSelectDate(day.date)}
                          className="pt-0.5 text-[11px] font-semibold text-teal-700 hover:underline"
                        >
                          Open {day.label} ({day.date}) in Day View →
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
