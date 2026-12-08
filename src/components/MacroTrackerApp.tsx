"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Flame,
  Loader2,
  Lock,
  Pencil,
  RotateCcw,
  Settings,
  Trash2,
  Utensils,
} from "lucide-react";
import { EditMealLogModal } from "@/components/EditMealLogModal";
import { FoodLibraryTab } from "@/components/FoodLibraryTab";
import { GoalsModal } from "@/components/GoalsModal";
import { MacroSummaryCard } from "@/components/MacroSummaryCard";
import {
  NaturalLanguageLogger,
  SourceBadge,
} from "@/components/NaturalLanguageLogger";
import { TrendsTab } from "@/components/TrendsTab";
import {
  clientApi,
  getTelegramWebApp,
  triggerHaptic,
  type DashboardResponse,
  type RuntimeStatus,
} from "@/lib/client-api";
import {
  formatSgDateLabel,
  getSgToday,
  getSgWeekStartSunday,
  shiftSgDate,
} from "@/lib/date-sg";
import type { MealLog } from "@/types/nutrition";

type ActiveTab = "today" | "foods" | "trends";

export function MacroTrackerApp() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("today");
  const [selectedDate, setSelectedDate] = useState<string>(() => getSgToday());
  const [selectedWeekStart, setSelectedWeekStart] = useState<string>(() =>
    getSgWeekStartSunday(getSgToday())
  );
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [status, setStatus] = useState<RuntimeStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingLog, setEditingLog] = useState<MealLog | null>(null);
  const [showGoals, setShowGoals] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [isTelegram, setIsTelegram] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const loadDashboard = useCallback(
    async (date: string, weekStart: string = selectedWeekStart) => {
      try {
        const data = await clientApi.getDashboard(date, weekStart);
        setAuthError(null);
        setDashboard(data);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to load";
        if (/telegram|whitelist|restricted|session/i.test(msg)) {
          setAuthError(msg);
        }
        console.error(err);
      } finally {
        setLoading(false);
      }
    },
    [selectedWeekStart]
  );

  useEffect(() => {
    const wa = getTelegramWebApp();
    if (wa) {
      wa.ready();
      wa.expand();
      setIsTelegram(true);
    }
    clientApi
      .getStatus()
      .then((s) => setStatus(s))
      .catch(() => null);
  }, []);

  useEffect(() => {
    loadDashboard(selectedDate, selectedWeekStart);
  }, [selectedDate, selectedWeekStart, loadDashboard]);

  async function handleDeleteLog(log: MealLog) {
    setDeletingId(log.id);
    triggerHaptic("light");
    try {
      await clientApi.deleteLog(log.id);
      await loadDashboard(selectedDate);
      showToast(`Removed ${log.item_name}`);
    } finally {
      setDeletingId(null);
    }
  }

  async function handleRelog(log: MealLog) {
    triggerHaptic("light");
    await clientApi.saveLogs({
      logged_date: selectedDate,
      meal_type: log.meal_type,
      raw_query: log.raw_query,
      cache_verified_to_db: false,
      items: [
        {
          item_name: log.item_name,
          brand: log.brand,
          category: "other",
          serving_desc: log.serving_desc,
          quantity: log.quantity,
          calories: log.calories,
          protein_g: log.protein_g,
          carbs_g: log.carbs_g,
          fat_g: log.fat_g,
          source_type: log.source_type,
          source_name: log.source_name,
          source_url: log.source_url,
          confidence: log.confidence,
          notes: null,
          matched_food_id: log.food_id,
        },
      ],
    });
    triggerHaptic("success");
    await loadDashboard(selectedDate);
    showToast(`Logged ${log.item_name} again (+${log.calories} kcal)`);
  }

  const sgToday = status?.sgToday ?? getSgToday();
  const isToday = selectedDate === sgToday;

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col pb-24">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
              <Flame className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-bold leading-tight text-slate-900">
                MakanMacros SG
              </h1>
              <p className="text-[11px] text-slate-500">
                {dashboard?.user.isVerifiedTelegram || isTelegram
                  ? `Telegram · ${dashboard?.profile.display_name ?? ""}`
                  : `${dashboard?.profile.display_name ?? "Singapore Tracker"}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Date Switcher */}
            <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 px-1 py-0.5">
              <button
                type="button"
                onClick={() => setSelectedDate((d) => shiftSgDate(d, -1))}
                className="rounded-lg p-1 text-slate-500 hover:bg-white hover:text-slate-900"
                aria-label="Previous day"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(sgToday)}
                className="min-w-[74px] px-1.5 text-center text-xs font-semibold text-slate-800"
              >
                {formatSgDateLabel(selectedDate)}
              </button>
              <button
                type="button"
                disabled={isToday}
                onClick={() => setSelectedDate((d) => shiftSgDate(d, 1))}
                className="rounded-lg p-1 text-slate-500 hover:bg-white hover:text-slate-900 disabled:opacity-30"
                aria-label="Next day"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowGoals(true)}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              aria-label="Macro goals"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Optional Setup Banner when running locally without env keys */}
      {status &&
        (!status.supabaseConfigured ||
          !status.geminiConfigured ||
          !status.tavilyConfigured) && (
          <div className="mx-4 mt-3 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <span className="font-semibold">Setup Status: </span>
              {!status.supabaseConfigured &&
                "Supabase not configured (using in-memory storage). "}
              {!status.geminiConfigured &&
                "GEMINI_API_KEY not set (using local SG matcher). "}
              {status.geminiConfigured &&
                !status.tavilyConfigured &&
                "Add TAVILY_API_KEY in .env.local for live Singapore web search (1,000 free/mo). "}
            </div>
          </div>
        )}

      {/* Main Content */}
      <main className="flex-1 space-y-4 px-4 pt-4">
        {authError ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
              <Lock className="h-6 w-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900">
              Telegram Access Required
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">{authError}</p>
            <p className="mt-3 text-xs text-slate-400">
              Open this Mini App from your Telegram bot menu so your personal
              macro log is verified privately via Telegram Auth.
            </p>
          </div>
        ) : loading || !dashboard ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : activeTab === "today" ? (
          <>
            <MacroSummaryCard
              profile={dashboard.profile}
              totals={dashboard.totals}
            />

            <NaturalLanguageLogger
              selectedDate={selectedDate}
              onLogged={async (msg) => {
                await loadDashboard(selectedDate);
                showToast(msg);
              }}
              onNotify={showToast}
            />

            {/* Today's Logged Meals */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Logged Meals ({dashboard.logs.length})
                </h2>
                <span className="text-xs text-slate-500">
                  SGT · {selectedDate}
                </span>
              </div>

              {dashboard.logs.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-7 text-center">
                  <Utensils className="mx-auto mb-2 h-6 w-6 text-slate-300" />
                  <p className="text-sm font-medium text-slate-600">
                    Nothing logged for {formatSgDateLabel(selectedDate)} yet
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Try typing a meal above, or tap a quick SG example chip.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {dashboard.logs.map((log) => (
                    <article
                      key={log.id}
                      className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                              {log.meal_type}
                            </span>
                            <h3 className="text-sm font-semibold text-slate-900">
                              {log.brand ? `${log.brand} · ` : ""}
                              {log.item_name}
                            </h3>
                            <SourceBadge sourceType={log.source_type} />
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {log.serving_desc}
                            {log.quantity !== 1 ? ` × ${log.quantity}` : ""}
                            {log.source_url && (
                              <>
                                {" · "}
                                <a
                                  href={log.source_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 text-teal-700 hover:underline"
                                >
                                  {log.source_name || "Source"}
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              </>
                            )}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-xs tabular-nums">
                            <span className="font-bold text-slate-900">
                              {log.calories} kcal
                            </span>
                            <span className="text-emerald-700">
                              P {log.protein_g}g
                            </span>
                            <span className="text-amber-700">
                              C {log.carbs_g}g
                            </span>
                            <span className="text-rose-700">
                              F {log.fat_g}g
                            </span>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic("light");
                              setEditingLog(log);
                            }}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-teal-700"
                            title="Edit meal"
                            aria-label={`Edit ${log.item_name}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRelog(log)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-teal-700"
                            title="Log again"
                          >
                            <RotateCcw className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === log.id}
                            onClick={() => handleDeleteLog(log)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                            title="Delete"
                          >
                            {deletingId === log.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : activeTab === "foods" ? (
          <FoodLibraryTab
            selectedDate={selectedDate}
            onLogged={async (msg) => {
              await loadDashboard(selectedDate);
              showToast(msg);
            }}
          />
        ) : (
          <TrendsTab
            trends={dashboard.trends}
            last7Logs={dashboard.last7Logs ?? []}
            weekStart={dashboard.weekStart ?? selectedWeekStart}
            weekEnd={dashboard.weekEnd ?? shiftSgDate(selectedWeekStart, 6)}
            weekDays={dashboard.weekDays ?? []}
            weekLogs={dashboard.weekLogs ?? []}
            weeklyAverages={dashboard.weeklyAverages ?? []}
            profile={dashboard.profile}
            deletingId={deletingId}
            onSelectDate={(date) => {
              setSelectedDate(date);
              setActiveTab("today");
            }}
            onChangeWeekStart={(ws) => {
              triggerHaptic("light");
              setSelectedWeekStart(ws);
            }}
            onEditLog={(log) => {
              triggerHaptic("light");
              setEditingLog(log);
            }}
            onDeleteLog={handleDeleteLog}
          />
        )}
      </main>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 z-40 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Bottom Tab Navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto grid max-w-xl grid-cols-3">
          {(
            [
              { id: "today", label: "Today", icon: Utensils },
              { id: "foods", label: "Food DB", icon: BookOpen },
              { id: "trends", label: "Trends", icon: BarChart3 },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  setActiveTab(tab.id);
                }}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition ${
                  active
                    ? "text-teal-700"
                    : "text-slate-400 hover:text-slate-700"
                }`}
              >
                <Icon className="h-5 w-5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Edit Logged Meal Modal */}
      {editingLog && (
        <EditMealLogModal
          log={editingLog}
          onClose={() => setEditingLog(null)}
          onSaved={async (updated) => {
            await loadDashboard(selectedDate);
            showToast(`Updated ${updated.item_name} (${updated.calories} kcal)`);
          }}
        />
      )}

      {/* Goals Settings Modal */}
      {showGoals && dashboard && (
        <GoalsModal
          profile={dashboard.profile}
          isTelegram={isTelegram || dashboard.user.isVerifiedTelegram}
          onClose={() => setShowGoals(false)}
          onSaved={async () => {
            await loadDashboard(selectedDate);
            showToast("Daily macro targets updated");
          }}
        />
      )}
    </div>
  );
}
