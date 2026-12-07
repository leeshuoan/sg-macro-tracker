import type {
  MacroTotals,
  MealLog,
  NutritionLookupResult,
  SourceType,
  UserProfile,
} from "@/types/nutrition";

const TG_API_BASE = "https://api.telegram.org";

export interface InlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
  web_app?: { url: string };
}

export async function telegramApi<T = unknown>(
  method: string,
  payload: Record<string, unknown>
): Promise<T> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw new Error("TELEGRAM_BOT_TOKEN is not configured");
  }

  const res = await fetch(`${TG_API_BASE}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const json = (await res.json()) as {
    ok: boolean;
    result?: T;
    description?: string;
  };

  if (!json.ok) {
    throw new Error(`Telegram API ${method} failed: ${json.description ?? res.statusText}`);
  }
  return json.result as T;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sourceBadge(sourceType: SourceType): string {
  switch (sourceType) {
    case "brand_official":
      return "Official SG";
    case "hpb_sg":
      return "HPB SG";
    case "web_grounded":
      return "Web Verified";
    case "user_verified":
      return "Verified";
    default:
      return "Estimate";
  }
}

export function renderProgressBar(current: number, goal: number, width = 10): string {
  const ratio = goal > 0 ? Math.min(current / goal, 1) : 0;
  const filled = Math.round(ratio * width);
  return `${"█".repeat(filled)}${"░".repeat(width - filled)}`;
}

export function formatLookupMessageHtml(result: NutritionLookupResult): string {
  const lines: string[] = [];
  lines.push(`<b>🍽️ Macro Check (SG)</b>`);
  lines.push(`<i>"${escapeHtml(result.raw_query)}"</i>\n`);

  for (const item of result.items) {
    const brandPrefix = item.brand ? `${escapeHtml(item.brand)} · ` : "";
    lines.push(
      `• <b>${brandPrefix}${escapeHtml(item.item_name)}</b> (${escapeHtml(item.serving_desc)})`
    );
    lines.push(
      `  <b>${item.calories} kcal</b> | P ${item.protein_g}g · C ${item.carbs_g}g · F ${item.fat_g}g`
    );
    if (item.estimate_range) {
      lines.push(
        `  📊 Range: ${item.estimate_range.low.calories}–${item.estimate_range.high.calories} kcal (Lighter / Generous${
          item.certainty_pct ? ` · ~${item.certainty_pct}% certainty` : ""
        })`
      );
    }
    const badge = sourceBadge(item.source_type);
    if (item.source_url) {
      lines.push(
        `  <i>[${badge}]</i> <a href="${escapeHtml(item.source_url)}">${escapeHtml(
          item.source_name || "Source"
        )}</a>`
      );
    } else if (item.source_name) {
      lines.push(`  <i>[${badge} · ${escapeHtml(item.source_name)}]</i>`);
    }
    if (item.notes) {
      lines.push(`  ℹ️ ${escapeHtml(item.notes)}`);
    }
    lines.push("");
  }

  const t = result.totals;
  lines.push(
    `<b>Total: ${t.calories} kcal</b>  (P: <b>${t.protein_g}g</b> · C: <b>${t.carbs_g}g</b> · F: <b>${t.fat_g}g</b>)`
  );

  if (result.grounding_sources.length > 0) {
    const uniqueSources = result.grounding_sources.slice(0, 2);
    const links = uniqueSources
      .map(
        (s) =>
          `<a href="${escapeHtml(s.url)}">${escapeHtml(s.title.slice(0, 38))}</a>`
      )
      .join(" · ");
    lines.push(`🔎 Sources: ${links}`);
  }

  return lines.join("\n");
}

export function formatDailySummaryHtml(
  dateLabel: string,
  profile: UserProfile,
  totals: MacroTotals,
  logs: MealLog[]
): string {
  const kcalPct = Math.round((totals.calories / Math.max(profile.daily_calories, 1)) * 100);
  const remaining = profile.daily_calories - totals.calories;

  const lines: string[] = [
    `<b>📊 Daily Tracker — ${escapeHtml(dateLabel)} (SGT)</b>\n`,
    `🔥 <b>Calories:</b> ${totals.calories} / ${profile.daily_calories} kcal (${kcalPct}%)`,
    `<code>${renderProgressBar(totals.calories, profile.daily_calories)}</code> ${
      remaining >= 0 ? `${remaining} kcal left` : `${Math.abs(remaining)} kcal over`
    }\n`,
    `🥩 <b>Protein:</b> ${totals.protein_g}g / ${profile.daily_protein_g}g`,
    `🍚 <b>Carbs:</b>   ${totals.carbs_g}g / ${profile.daily_carbs_g}g`,
    `🥑 <b>Fat:</b>     ${totals.fat_g}g / ${profile.daily_fat_g}g`,
  ];

  if (logs.length === 0) {
    lines.push(
      `\n<i>No meals logged yet. Just text me what you ate (e.g. "filet o fish + chagee bo ya 30% sugar")!</i>`
    );
  } else {
    lines.push(`\n<b>Logged today (${logs.length}):</b>`);
    for (const log of logs.slice(0, 12)) {
      lines.push(
        `• ${escapeHtml(log.item_name)} — <b>${log.calories} kcal</b> (P${log.protein_g} C${log.carbs_g} F${log.fat_g})`
      );
    }
    if (logs.length > 12) {
      lines.push(`<i>...and ${logs.length - 12} more in the Mini App.</i>`);
    }
  }

  return lines.join("\n");
}
