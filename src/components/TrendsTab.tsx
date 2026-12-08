"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Loader2,
  Pencil,
  Trash2,
  TrendingUp,
} from "lucide-react";
import {
  formatShortDayMonth,
  getSgToday,
  getSgWeekStartSunday,
  shiftSgDate,
} from "@/lib/date-sg";
import { computeDailyBarChartScale } from "@/lib/trends";
import type {
  DailyTrendPoint,
  MealLog,
  UserProfile,
  WeeklyAveragePoint,
} from "@/types/nutrition";

type BarChartMode = "week" | "last7";

interface TrendsTabProps {
  trends: DailyTrendPoint[];
  last7Logs: MealLog[];
  weekStart: string;
  weekEnd: string;
  weekDays: DailyTrendPoint[];
  weekLogs: MealLog[];
  weeklyAverages: WeeklyAveragePoint[];
  profile: UserProfile;
  deletingId: string | null;
  onSelectDate: (date: string) => void;
  onChangeWeekStart: (weekStartSunday: string) => void;
  onEditLog: (log: MealLog) => void;
  onDeleteLog: (log: MealLog) => void;
}

export function TrendsTab({
  trends,
  weekStart,
  weekEnd,
  weekDays,
  weekLogs,
  weeklyAverages,
  profile,
  deletingId,
  onSelectDate,
  onChangeWeekStart,
  onEditLog,
  onDeleteLog,
}: TrendsTabProps) {
  const [barMode, setBarMode] = useState<BarChartMode>("week");
  const [expandedDate, setExpandedDate] = useState<string | null>(() =>
    getSgToday()
  );

  const sgToday = getSgToday();
  const currentWeekStart = getSgWeekStartSunday(sgToday);
  const isCurrentWeek = weekStart === currentWeekStart;

  // Weekly summary stats (always anchored to the selected Sun–Sat week)
  const weekLoggedDays = weekDays.filter((d) => d.count > 0);
  const weekDenom = Math.max(weekLoggedDays.length, 1);

  const weekTotalCal = weekLoggedDays.reduce((s, d) => s + d.calories, 0);
  const weekAvgCal =
    weekLoggedDays.length > 0
      ? Math.round(weekTotalCal / weekLoggedDays.length)
      : 0;
  const weekAvgProtein =
    weekLoggedDays.length > 0
      ? Math.round(
          (weekLoggedDays.reduce((s, d) => s + d.protein_g, 0) / weekDenom) * 10
        ) / 10
      : 0;
  const weekAvgCarbs =
    weekLoggedDays.length > 0
      ? Math.round(
          (weekLoggedDays.reduce((s, d) => s + d.carbs_g, 0) / weekDenom) * 10
        ) / 10
      : 0;
  const weekAvgFat =
    weekLoggedDays.length > 0
      ? Math.round(
          (weekLoggedDays.reduce((s, d) => s + d.fat_g, 0) / weekDenom) * 10
        ) / 10
      : 0;

  // Weekly budget math for flexible dieting / cheat days (Sun-Sat)
  const weeklyBudget = profile.daily_calories * 7;
  const weekRemainingBudget = weeklyBudget - weekTotalCal;
  const remainingDaysInWeek = isCurrentWeek
    ? weekDays.filter((d) => d.date > sgToday).length
    : 0;
  const adjustedPerDayRemaining =
    remainingDaysInWeek > 0
      ? Math.max(0, Math.round(weekRemainingBudget / remainingDaysInWeek))
      : null;

  // Daily Bar Chart data ONLY toggles between Selected Week (Sun–Sat) and Last 7 Days
  const barDays = barMode === "week" ? weekDays : trends;
  const barLoggedDays = barDays.filter((d) => d.count > 0);
  const barAvgCal =
    barLoggedDays.length > 0
      ? Math.round(
          barLoggedDays.reduce((s, d) => s + d.calories, 0) /
            barLoggedDays.length
        )
      : 0;

  const {
    goalLinePct,
    avgLinePct: barAvgLinePct,
    getBarHeightPct,
  } = computeDailyBarChartScale(barDays, profile.daily_calories, barAvgCal);

  return (
    <div className="space-y-3">
      {/* Sun–Sat Week Header & Weekly Budget */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {isCurrentWeek ? "This Week (Sun–Sat)" : "Week (Sun–Sat)"}
            </h2>
            <p className="text-[11px] text-slate-500">
              {weekLoggedDays.length} of 7 days logged
            </p>
          </div>

          <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 px-1 py-0.5">
            <button
              type="button"
              onClick={() => onChangeWeekStart(shiftSgDate(weekStart, -7))}
              className="rounded-lg p-1 text-slate-500 hover:bg-white hover:text-slate-900"
              aria-label="Previous week"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeWeekStart(currentWeekStart)}
              className="px-2 text-xs font-semibold text-slate-800"
            >
              {formatShortDayMonth(weekStart)} – {formatShortDayMonth(weekEnd)}
            </button>
            <button
              type="button"
              disabled={isCurrentWeek}
              onClick={() => onChangeWeekStart(shiftSgDate(weekStart, 7))}
              className="rounded-lg p-1 text-slate-500 hover:bg-white hover:text-slate-900 disabled:opacity-30"
              aria-label="Next week"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Weekly Budget / Cheat-Day Cushion Summary */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-100 bg-teal-50/50 px-3 py-2 text-xs">
          <div>
            <span className="font-semibold text-slate-800">Weekly Budget:</span>{" "}
            <span className="tabular-nums font-bold text-teal-800">
              {weekTotalCal.toLocaleString()} / {weeklyBudget.toLocaleString()}{" "}
              kcal
            </span>
          </div>
          <div className="text-[11px] font-medium text-slate-600">
            {weekRemainingBudget < 0 ? (
              <span className="font-semibold text-rose-600">
                {Math.abs(weekRemainingBudget).toLocaleString()} kcal over weekly
                target
              </span>
            ) : adjustedPerDayRemaining !== null ? (
              <span>
                ~
                <strong className="text-slate-900">
                  {adjustedPerDayRemaining} kcal/day
                </strong>{" "}
                left across {remainingDaysInWeek} remaining day
                {remainingDaysInWeek === 1 ? "" : "s"}
              </span>
            ) : (
              <span className="font-semibold text-emerald-700">
                {weekRemainingBudget.toLocaleString()} kcal under weekly target
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Selected Week Averages */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-[11px] font-medium text-slate-500">
            Avg Calories/Day
          </p>
          <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
            {weekAvgCal}
            <span className="ml-1 text-xs font-normal text-slate-400">
              / {profile.daily_calories}
            </span>
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-[11px] font-medium text-emerald-600">Avg Protein</p>
          <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
            {weekAvgProtein}g
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-[11px] font-medium text-amber-600">Avg Carbs</p>
          <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
            {weekAvgCarbs}g
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-[11px] font-medium text-rose-600">Avg Fat</p>
          <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
            {weekAvgFat}g
          </p>
        </div>
      </div>

      {/* Weekly Average Calories Line Graph (Last 6 Sun-Sat Weeks vs Daily Goal) */}
      <WeeklyAverageLineChart
        weeks={weeklyAverages}
        dailyGoal={profile.daily_calories}
        selectedWeekStart={weekStart}
        onSelectWeek={(ws) => {
          onChangeWeekStart(ws);
          setBarMode("week");
        }}
      />

      {/* Daily Calories Bar Chart — Local Toggle: This Week (Sun–Sat) vs Last 7 Days */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Daily Calories
            </h2>
            <p className="text-xs text-slate-500">
              {barMode === "week"
                ? `${formatShortDayMonth(weekStart)} – ${formatShortDayMonth(weekEnd)} (Sun–Sat)`
                : "Rolling last 7 days"}
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setBarMode("week")}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                barMode === "week"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {isCurrentWeek ? "This Week" : "Selected Week"}
            </button>
            <button
              type="button"
              onClick={() => setBarMode("last7")}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                barMode === "last7"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Last 7 Days
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1 text-teal-700">
            <span className="h-0.5 w-3 border-t-2 border-dashed border-teal-500" />
            Goal {profile.daily_calories}
          </span>
          {barAvgCal > 0 && (
            <span className="inline-flex items-center gap-1 text-indigo-700">
              <span className="h-0.5 w-3 bg-indigo-500" />
              Avg {barAvgCal}
            </span>
          )}
        </div>

        <div className="mt-4">
          {/* Calorie numbers above plot area (kept outside so bars & reference lines share exact 0–100% coordinates) */}
          <div className="mb-1.5 grid grid-cols-7 gap-2">
            {barDays.map((day) => {
              const overGoal = day.calories > profile.daily_calories;
              const isFuture = day.date > sgToday;
              return (
                <button
                  key={`${day.date}-val`}
                  type="button"
                  disabled={isFuture}
                  onClick={() => onSelectDate(day.date)}
                  className={`text-center text-[10px] font-semibold tabular-nums transition disabled:cursor-default disabled:opacity-45 ${
                    overGoal
                      ? "text-rose-600 hover:text-rose-700"
                      : "text-slate-500 hover:text-teal-700"
                  }`}
                >
                  {day.calories > 0 ? day.calories : "—"}
                </button>
              );
            })}
          </div>

          {/* Shared plot box: bars, Goal line, and Avg line all map 0%..100% identically */}
          <div className="relative h-36 border-b border-slate-200">
            {/* Goal dashed line */}
            <div
              className="pointer-events-none absolute inset-x-0 z-10 translate-y-1/2 border-t-2 border-dashed border-teal-500"
              style={{ bottom: `${goalLinePct}%` }}
            />

            {/* Bar chart period Average line */}
            {barAvgLinePct !== null && (
              <div
                className="pointer-events-none absolute inset-x-0 z-10 translate-y-1/2 border-t-2 border-indigo-400/80"
                style={{ bottom: `${barAvgLinePct}%` }}
              />
            )}

            <div className="grid h-full grid-cols-7 items-end gap-2">
              {barDays.map((day) => {
                const pct = getBarHeightPct(day.calories);
                const overGoal = day.calories > profile.daily_calories;
                const isFuture = day.date > sgToday;
                return (
                  <button
                    key={day.date}
                    type="button"
                    disabled={isFuture}
                    onClick={() => onSelectDate(day.date)}
                    aria-label={`${day.label}: ${day.calories} kcal`}
                    className="group flex h-full w-full items-end disabled:cursor-default disabled:opacity-45"
                  >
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
                          day.calories === 0 ? "6px" : `${Math.max(pct, 3)}%`,
                      }}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Weekday labels below plot area */}
          <div className="mt-1.5 grid grid-cols-7 gap-2">
            {barDays.map((day) => {
              const isFuture = day.date > sgToday;
              const isToday = day.date === sgToday;
              return (
                <button
                  key={`${day.date}-lbl`}
                  type="button"
                  disabled={isFuture}
                  onClick={() => onSelectDate(day.date)}
                  className={`text-center text-[11px] font-medium disabled:cursor-default disabled:opacity-45 ${
                    isToday ? "font-bold text-teal-700" : "text-slate-600"
                  }`}
                >
                  {day.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Expandable Sun–Sat Log Breakdown (Edit / Delete directly for any day) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="mb-2.5 text-sm font-semibold text-slate-900">
          Sun–Sat Log Breakdown
        </h3>
        <div className="divide-y divide-slate-100">
          {weekDays.map((day) => {
            const isExpanded = expandedDate === day.date;
            const isFuture = day.date > sgToday;
            const dayItems = weekLogs.filter((l) => l.logged_date === day.date);

            return (
              <div key={day.date} className="py-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={isFuture}
                    onClick={() =>
                      setExpandedDate((prev) =>
                        prev === day.date ? null : day.date
                      )
                    }
                    className="flex flex-1 items-center justify-between rounded-lg px-1 py-1 text-left transition hover:bg-slate-50 disabled:cursor-default disabled:opacity-45"
                  >
                    <div className="flex items-center gap-1.5">
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-400" />
                      )}
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          {day.label} · {formatShortDayMonth(day.date)}
                          {day.date === sgToday && (
                            <span className="ml-1.5 rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-700">
                              Today
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {isFuture
                            ? "Upcoming"
                            : `${day.count} item${day.count === 1 ? "" : "s"} logged`}
                        </p>
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="text-xs font-bold text-slate-900">
                        {day.calories > 0 ? `${day.calories} kcal` : "—"}
                      </p>
                      {day.count > 0 && (
                        <p className="text-[11px] text-slate-500">
                          P {day.protein_g}g · C {day.carbs_g}g · F {day.fat_g}g
                        </p>
                      )}
                    </div>
                  </button>
                </div>

                {isExpanded && !isFuture && (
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
                                {log.quantity !== 1
                                  ? ` (×${log.quantity})`
                                  : ""}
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
                          Open {day.label} ({formatShortDayMonth(day.date)}) in
                          Day View →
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

/**
 * Responsive SVG line chart showing weekly average calories/day (Sun–Sat weeks)
 * plotted against the user's daily calorie goal — makes cheat-day trade-offs clear.
 */
function WeeklyAverageLineChart({
  weeks,
  dailyGoal,
  selectedWeekStart,
  onSelectWeek,
}: {
  weeks: WeeklyAveragePoint[];
  dailyGoal: number;
  selectedWeekStart: string | null;
  onSelectWeek: (weekStart: string) => void;
}) {
  const width = 460;
  const height = 176;
  const padLeft = 28;
  const padRight = 28;
  const padTop = 26;
  const padBottom = 34;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const nonZeroVals = weeks
    .filter((w) => w.loggedDays > 0)
    .map((w) => w.avgCalories);
  const maxVal = Math.max(dailyGoal * 1.25, ...nonZeroVals, 1200);
  const minVal = 0;

  const toX = (idx: number) =>
    weeks.length <= 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (weeks.length - 1)) * plotW;

  const toY = (val: number) =>
    padTop + plotH - ((val - minVal) / Math.max(maxVal - minVal, 1)) * plotH;

  const goalY = toY(dailyGoal);

  const plottedPoints = weeks
    .map((w, idx) => ({
      ...w,
      idx,
      x: toX(idx),
      y: toY(w.avgCalories),
    }))
    .filter((p) => p.loggedDays > 0);

  const polylineStr = plottedPoints.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
            <TrendingUp className="h-4 w-4 text-teal-600" />
            Weekly Average Calories (Sun–Sat)
          </h2>
          <p className="text-xs text-slate-500">
            Average kcal/day per week vs. daily goal — tap any week to inspect
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-700">
          Goal: {dailyGoal}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        role="img"
        aria-label="Weekly average calories line graph"
      >
        <line
          x1={padLeft}
          y1={padTop + plotH}
          x2={width - padRight}
          y2={padTop + plotH}
          stroke="#e2e8f0"
          strokeWidth={1}
        />

        <line
          x1={padLeft}
          y1={goalY}
          x2={width - padRight}
          y2={goalY}
          stroke="#0d9488"
          strokeWidth={1.5}
          strokeDasharray="5 4"
        />
        <text
          x={width - padRight}
          y={goalY - 5}
          textAnchor="end"
          fontSize="10"
          fontWeight="600"
          fill="#0f766e"
        >
          Goal {dailyGoal} kcal
        </text>

        {plottedPoints.length >= 2 && (
          <polyline
            fill="none"
            stroke="#0f766e"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylineStr}
          />
        )}

        {weeks.map((w, idx) => {
          const x = toX(idx);
          const hasData = w.loggedDays > 0;
          const y = hasData ? toY(w.avgCalories) : padTop + plotH;
          const isOver = w.avgCalories > dailyGoal;
          const isSelected = selectedWeekStart === w.weekStart;

          return (
            <g
              key={w.weekStart}
              onClick={() => onSelectWeek(w.weekStart)}
              className="cursor-pointer"
            >
              <rect
                x={x - 28}
                y={padTop}
                width={56}
                height={plotH + padBottom}
                fill="transparent"
              />

              {isSelected && (
                <line
                  x1={x}
                  y1={padTop}
                  x2={x}
                  y2={padTop + plotH}
                  stroke="#cbd5e1"
                  strokeWidth={1}
                  strokeDasharray="2 2"
                />
              )}

              {hasData ? (
                <>
                  <circle
                    cx={x}
                    cy={y}
                    r={isSelected ? 6.5 : 5}
                    fill={isOver ? "#f43f5e" : "#0d9488"}
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                  <text
                    x={x}
                    y={Math.max(12, y - 10)}
                    textAnchor="middle"
                    fontSize="10.5"
                    fontWeight="700"
                    fill={isOver ? "#be123c" : "#0f172a"}
                  >
                    {w.avgCalories}
                  </text>
                </>
              ) : (
                <circle
                  cx={x}
                  cy={padTop + plotH}
                  r={3}
                  fill="#cbd5e1"
                />
              )}

              <text
                x={x}
                y={height - 14}
                textAnchor="middle"
                fontSize="10"
                fontWeight={isSelected || w.isCurrentWeek ? "700" : "500"}
                fill={isSelected ? "#0f766e" : "#64748b"}
              >
                {w.label}
              </text>
              <text
                x={x}
                y={height - 3}
                textAnchor="middle"
                fontSize="8.5"
                fill="#94a3b8"
              >
                {w.loggedDays > 0 ? `${w.loggedDays}d` : "—"}
              </text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}
