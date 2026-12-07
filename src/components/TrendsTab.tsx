"use client";

import { useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  History,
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
import type {
  DailyTrendPoint,
  MealLog,
  UserProfile,
  WeeklyAveragePoint,
} from "@/types/nutrition";

type TrendsView = "last7" | "week";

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
  last7Logs,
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
  const [view, setView] = useState<TrendsView>("week");
  const [expandedDate, setExpandedDate] = useState<string | null>(() =>
    getSgToday()
  );

  const sgToday = getSgToday();
  const currentWeekStart = getSgWeekStartSunday(sgToday);
  const isCurrentWeek = weekStart === currentWeekStart;

  const activeDays = view === "week" ? weekDays : trends;
  const activeLogs = view === "week" ? weekLogs : last7Logs;

  const loggedDays = activeDays.filter((d) => d.count > 0);
  const denom = Math.max(loggedDays.length, 1);

  const totalCal = loggedDays.reduce((s, d) => s + d.calories, 0);
  const avgCal =
    loggedDays.length > 0 ? Math.round(totalCal / loggedDays.length) : 0;
  const avgProtein =
    loggedDays.length > 0
      ? Math.round(
          (loggedDays.reduce((s, d) => s + d.protein_g, 0) / denom) * 10
        ) / 10
      : 0;
  const avgCarbs =
    loggedDays.length > 0
      ? Math.round(
          (loggedDays.reduce((s, d) => s + d.carbs_g, 0) / denom) * 10
        ) / 10
      : 0;
  const avgFat =
    loggedDays.length > 0
      ? Math.round((loggedDays.reduce((s, d) => s + d.fat_g, 0) / denom) * 10) /
        10
      : 0;

  // Weekly budget math for flexible dieting / cheat days (Sun-Sat view)
  const weeklyBudget = profile.daily_calories * 7;
  const weekRemainingBudget = weeklyBudget - totalCal;
  const remainingDaysInWeek = isCurrentWeek
    ? weekDays.filter((d) => d.date > sgToday).length
    : 0;
  const adjustedPerDayRemaining =
    remainingDaysInWeek > 0
      ? Math.max(0, Math.round(weekRemainingBudget / remainingDaysInWeek))
      : null;

  // Bar chart scaling
  const maxBarCal = Math.max(
    profile.daily_calories * 1.2,
    ...activeDays.map((d) => d.calories),
    1000
  );
  const goalLinePct = Math.min((profile.daily_calories / maxBarCal) * 100, 100);
  const avgLinePct =
    avgCal > 0 ? Math.min((avgCal / maxBarCal) * 100, 100) : null;

  return (
    <div className="space-y-3">
      {/* View Switcher: Week (Sun–Sat) vs Last 7 Days */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setView("week")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                view === "week"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5 text-teal-600" />
              Week (Sun–Sat)
            </button>
            <button
              type="button"
              onClick={() => setView("last7")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                view === "last7"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <History className="h-3.5 w-3.5 text-teal-600" />
              Last 7 Days
            </button>
          </div>

          {view === "week" && (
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
          )}
        </div>

        {/* Weekly Budget / Cheat-Day Cushion Summary (shown in Sun-Sat view) */}
        {view === "week" && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-100 bg-teal-50/50 px-3 py-2 text-xs">
            <div>
              <span className="font-semibold text-slate-800">
                Weekly Budget:
              </span>{" "}
              <span className="tabular-nums font-bold text-teal-800">
                {totalCal.toLocaleString()} / {weeklyBudget.toLocaleString()} kcal
              </span>
            </div>
            <div className="text-[11px] font-medium text-slate-600">
              {weekRemainingBudget < 0 ? (
                <span className="font-semibold text-rose-600">
                  {Math.abs(weekRemainingBudget).toLocaleString()} kcal over weekly target
                </span>
              ) : adjustedPerDayRemaining !== null ? (
                <span>
                  ~<strong className="text-slate-900">{adjustedPerDayRemaining} kcal/day</strong>{" "}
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
        )}
      </div>

      {/* Period Averages */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-[11px] font-medium text-slate-500">
            Avg Calories/Day
          </p>
          <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
            {avgCal}
            <span className="ml-1 text-xs font-normal text-slate-400">
              / {profile.daily_calories}
            </span>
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

      {/* Weekly Average Calories Line Graph (Last 6 Sun-Sat Weeks vs Daily Goal) */}
      <WeeklyAverageLineChart
        weeks={weeklyAverages}
        dailyGoal={profile.daily_calories}
        selectedWeekStart={view === "week" ? weekStart : null}
        onSelectWeek={(ws) => {
          setView("week");
          onChangeWeekStart(ws);
        }}
      />

      {/* Daily Bar Chart for Active View (Last 7 Days OR Selected Sun-Sat Week) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {view === "week"
                ? `Daily Calories (${formatShortDayMonth(weekStart)} – ${formatShortDayMonth(weekEnd)})`
                : "Last 7 Days (Daily Calories)"}
            </h2>
            <p className="text-xs text-slate-500">
              Tap a bar to open that day, or expand below to edit meals
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1 text-teal-700">
              <span className="h-0.5 w-3 border-t-2 border-dashed border-teal-500" />
              Goal {profile.daily_calories}
            </span>
            {avgCal > 0 && (
              <span className="inline-flex items-center gap-1 text-indigo-700">
                <span className="h-0.5 w-3 bg-indigo-500" />
                Avg {avgCal}
              </span>
            )}
          </div>
        </div>

        <div className="relative mt-4 h-44 pt-4">
          {/* Goal dashed line */}
          <div
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-teal-500"
            style={{ bottom: `${goalLinePct}%` }}
          />

          {/* Active Period Average line */}
          {avgLinePct !== null && (
            <div
              className="pointer-events-none absolute inset-x-0 border-t-2 border-indigo-400/80"
              style={{ bottom: `${avgLinePct}%` }}
            />
          )}

          <div className="grid h-full grid-cols-7 items-end gap-2">
            {activeDays.map((day) => {
              const pct = Math.min((day.calories / maxBarCal) * 100, 100);
              const overGoal = day.calories > profile.daily_calories;
              const isFuture = day.date > sgToday;
              const isToday = day.date === sgToday;
              return (
                <button
                  key={day.date}
                  type="button"
                  disabled={isFuture}
                  onClick={() => onSelectDate(day.date)}
                  className="group flex h-full flex-col items-center justify-end gap-1.5 disabled:cursor-default disabled:opacity-45"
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
                  <span
                    className={`text-[11px] font-medium ${
                      isToday ? "font-bold text-teal-700" : "text-slate-600"
                    }`}
                  >
                    {day.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Expandable Breakdown (Edit / Delete directly for any day) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="mb-2.5 text-sm font-semibold text-slate-900">
          {view === "week" ? "Sun–Sat Log Breakdown" : "Last 7 Days Breakdown"}
        </h3>
        <div className="divide-y divide-slate-100">
          {(view === "week" ? activeDays : [...activeDays].reverse()).map(
            (day) => {
              const isExpanded = expandedDate === day.date;
              const isFuture = day.date > sgToday;
              const dayItems = activeLogs.filter(
                (l) => l.logged_date === day.date
              );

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
                            P {day.protein_g}g · C {day.carbs_g}g · F{" "}
                            {day.fat_g}g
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
            }
          )}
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
        {/* Subtle horizontal baseline */}
        <line
          x1={padLeft}
          y1={padTop + plotH}
          x2={width - padRight}
          y2={padTop + plotH}
          stroke="#e2e8f0"
          strokeWidth={1}
        />

        {/* Daily Goal dashed reference line */}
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

        {/* Connecting line across weeks with logged data */}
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

        {/* Week markers & clickable columns */}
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
              {/* Invisible hit target for easy mobile tapping */}
              <rect
                x={x - 28}
                y={padTop}
                width={56}
                height={plotH + padBottom}
                fill="transparent"
              />

              {/* Selected week subtle vertical highlight */}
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

              {/* X-axis week label (Sunday start date) */}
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
