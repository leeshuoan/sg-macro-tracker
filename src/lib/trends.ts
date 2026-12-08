import {
  formatShortDayMonth,
  formatShortWeekday,
  getSgWeekDates,
  getSgWeekStartSunday,
  shiftSgDate,
} from "@/lib/date-sg";
import type {
  DailyTrendPoint,
  MealLog,
  WeeklyAveragePoint,
} from "@/types/nutrition";

/**
 * Aggregates meal logs into daily macro points for an ordered list of YYYY-MM-DD dates.
 */
export function buildDailyTrendPoints(
  dates: string[],
  logs: MealLog[]
): DailyTrendPoint[] {
  return dates.map((date) => {
    const dayLogs = logs.filter((l) => l.logged_date === date);
    let calories = 0;
    let protein_g = 0;
    let carbs_g = 0;
    let fat_g = 0;

    for (const l of dayLogs) {
      calories += Number(l.calories || 0);
      protein_g += Number(l.protein_g || 0);
      carbs_g += Number(l.carbs_g || 0);
      fat_g += Number(l.fat_g || 0);
    }

    return {
      date,
      label: formatShortWeekday(date),
      calories: Math.round(calories),
      protein_g: Math.round(protein_g * 10) / 10,
      carbs_g: Math.round(carbs_g * 10) / 10,
      fat_g: Math.round(fat_g * 10) / 10,
      count: dayLogs.length,
    };
  });
}

/**
 * Computes weekly average calories (per logged day) across the last `numWeeks`
 * Sunday-to-Saturday calendar weeks ending at the week containing `todaySg`.
 *
 * Ideal for flexible dieting / cheat days: a high day and lower days in the same
 * Sun-Sat week average out directly against the user's daily calorie target.
 */
export function buildWeeklyAverages(
  logs: MealLog[],
  todaySg: string,
  numWeeks = 6
): WeeklyAveragePoint[] {
  const currentWeekStart = getSgWeekStartSunday(todaySg);
  const points: WeeklyAveragePoint[] = [];

  for (let i = numWeeks - 1; i >= 0; i--) {
    const weekStart = shiftSgDate(currentWeekStart, -i * 7);
    const weekEnd = shiftSgDate(weekStart, 6);
    const weekDates = getSgWeekDates(weekStart);
    const dailyPoints = buildDailyTrendPoints(weekDates, logs);

    const activeDays = dailyPoints.filter((d) => d.count > 0);
    const loggedDays = activeDays.length;
    const totalCalories = activeDays.reduce((s, d) => s + d.calories, 0);
    const totalProtein = activeDays.reduce((s, d) => s + d.protein_g, 0);

    points.push({
      weekStart,
      weekEnd,
      label: formatShortDayMonth(weekStart),
      totalCalories: Math.round(totalCalories),
      avgCalories: loggedDays > 0 ? Math.round(totalCalories / loggedDays) : 0,
      avgProteinG:
        loggedDays > 0 ? Math.round((totalProtein / loggedDays) * 10) / 10 : 0,
      loggedDays,
      isCurrentWeek: weekStart === currentWeekStart,
    });
  }

  return points;
}

/**
 * Computes unified 0–100% vertical plot coordinates shared by bars, the daily goal
 * dashed line, and the period average line inside the Daily Calories bar plot area.
 */
export function computeDailyBarChartScale(
  days: Array<{ calories: number }>,
  dailyGoal: number,
  avgCalories: number
): {
  maxBarCal: number;
  goalLinePct: number;
  avgLinePct: number | null;
  getBarHeightPct: (calories: number) => number;
} {
  const maxBarCal = Math.max(
    dailyGoal * 1.2,
    ...days.map((d) => d.calories),
    1000
  );
  const toPct = (val: number) => Math.min(Math.max((val / maxBarCal) * 100, 0), 100);

  return {
    maxBarCal,
    goalLinePct: toPct(dailyGoal),
    avgLinePct: avgCalories > 0 ? toPct(avgCalories) : null,
    getBarHeightPct: (calories: number) => (calories <= 0 ? 0 : toPct(calories)),
  };
}
