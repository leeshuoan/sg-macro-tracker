"use client";

import type { MacroTotals, UserProfile } from "@/types/nutrition";

interface MacroSummaryCardProps {
  profile: UserProfile;
  totals: MacroTotals;
}

export function MacroSummaryCard({ profile, totals }: MacroSummaryCardProps) {
  const calGoal = Math.max(profile.daily_calories, 1);
  const calRatio = Math.min(totals.calories / calGoal, 1);
  const remaining = profile.daily_calories - totals.calories;
  const isOver = remaining < 0;

  // SVG Ring metrics
  const size = 112;
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - calRatio);

  const macros = [
    {
      label: "Protein",
      value: totals.protein_g,
      goal: profile.daily_protein_g,
      barColor: "bg-emerald-500",
      trackColor: "bg-emerald-100",
      textColor: "text-emerald-700",
    },
    {
      label: "Carbs",
      value: totals.carbs_g,
      goal: profile.daily_carbs_g,
      barColor: "bg-amber-500",
      trackColor: "bg-amber-100",
      textColor: "text-amber-700",
    },
    {
      label: "Fat",
      value: totals.fat_g,
      goal: profile.daily_fat_g,
      barColor: "bg-rose-500",
      trackColor: "bg-rose-100",
      textColor: "text-rose-700",
    },
  ];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-4">
        {/* Calorie Ring */}
        <div className="relative flex shrink-0 items-center justify-center">
          <svg width={size} height={size} className="-rotate-90">
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth={strokeWidth}
            />
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={isOver ? "#e11d48" : "#0d9488"}
              strokeWidth={strokeWidth}
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              className="transition-all duration-500 ease-out"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-xl font-bold tracking-tight text-slate-900">
              {totals.calories}
            </span>
            <span className="text-[11px] font-medium text-slate-500">
              / {profile.daily_calories} kcal
            </span>
          </div>
        </div>

        {/* Macro Bars */}
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Daily Macros
            </span>
            <span
              className={`text-xs font-semibold ${
                isOver ? "text-rose-600" : "text-teal-700"
              }`}
            >
              {isOver
                ? `${Math.abs(remaining)} kcal over`
                : `${remaining} kcal left`}
            </span>
          </div>

          {macros.map((m) => {
            const pct = Math.min((m.value / Math.max(m.goal, 1)) * 100, 100);
            return (
              <div key={m.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-semibold ${m.textColor}`}>
                    {m.label}
                  </span>
                  <span className="tabular-nums text-slate-600">
                    <strong className="text-slate-900">{m.value}g</strong> /{" "}
                    {m.goal}g
                  </span>
                </div>
                <div
                  className={`h-2 w-full overflow-hidden rounded-full ${m.trackColor}`}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${m.barColor}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
