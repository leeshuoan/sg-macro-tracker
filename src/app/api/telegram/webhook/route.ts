import { NextResponse } from "next/server";
import { formatSgDateLabel, getSgToday, suggestMealTypeBySgHour } from "@/lib/date-sg";
import { parseManualLogCommand } from "@/lib/number-input";
import { lookupSgNutrition } from "@/lib/nutrition-engine";
import {
  createPendingBotLog,
  getMealLogsByDate,
  getOrCreateProfile,
  getPendingBotLog,
  insertMealLogs,
  markPendingBotLogStatus,
  saveParsedItemsToUserFoods,
  sumMacros,
  updateProfileGoals,
} from "@/lib/repository";
import {
  escapeHtml,
  formatDailySummaryHtml,
  formatLookupMessageHtml,
  telegramApi,
  type InlineKeyboardButton,
} from "@/lib/telegram-bot";
import { isTelegramUserAllowed } from "@/lib/telegram-auth";

interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    text?: string;
    chat: { id: number; type: string };
    from?: {
      id: number;
      first_name: string;
      last_name?: string;
      username?: string;
    };
  };
  callback_query?: {
    id: string;
    data?: string;
    from: {
      id: number;
      first_name: string;
      last_name?: string;
      username?: string;
    };
    message?: {
      message_id: number;
      chat: { id: number };
    };
  };
}

function getMiniAppButton(): InlineKeyboardButton | null {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl || !appUrl.startsWith("https://")) return null;
  return {
    text: "📊 Open Macro Tracker",
    web_app: { url: appUrl },
  };
}

export async function POST(request: Request) {
  // Optional webhook secret header verification
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (expectedSecret) {
    const receivedSecret = request.headers.get("x-telegram-bot-api-secret-token");
    if (receivedSecret !== expectedSecret) {
      return NextResponse.json({ error: "Unauthorized webhook" }, { status: 401 });
    }
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ ok: true });
  }

  try {
    if (update.callback_query) {
      await handleCallbackQuery(update.callback_query);
    } else if (update.message?.text) {
      await handleTextMessage(update.message);
    }
  } catch (err) {
    console.error("[telegram/webhook] Handler error:", err);
  }

  // Always return 200 to Telegram so it doesn't retry endlessly
  return NextResponse.json({ ok: true });
}

async function handleTextMessage(msg: NonNullable<TelegramUpdate["message"]>) {
  const chatId = msg.chat.id;
  const text = (msg.text ?? "").trim();
  const from = msg.from;
  if (!from || !text) return;

  // Enforce Telegram handle / user ID whitelist before touching DB or AI APIs
  if (!isTelegramUserAllowed({ id: from.id, username: from.username })) {
    const who = from.username ? `@${escapeHtml(from.username)}` : `ID ${from.id}`;
    await telegramApi("sendMessage", {
      chat_id: chatId,
      text: `🔒 <b>Access Restricted</b>\nThis bot is invite-only. Your Telegram handle (${who}) is not on the whitelist.`,
      parse_mode: "HTML",
    });
    return;
  }

  const userId = `tg:${from.id}`;
  const displayName =
    [from.first_name, from.last_name].filter(Boolean).join(" ") ||
    from.username ||
    `TG ${from.id}`;

  const profile = await getOrCreateProfile(userId, {
    telegramId: from.id,
    displayName,
  });

  const miniAppBtn = getMiniAppButton();

  // /start or /help
  if (text.startsWith("/start") || text.startsWith("/help")) {
    const welcome = [
      `<b>🇸🇬 Welcome to MakanMacros SG!</b>\n`,
      `Just text me what you ate or drank (Singlish welcome!), and I'll look up Singapore nutrition info and log your calories, protein, carbs & fat.\n`,
      `<b>Try sending:</b>`,
      `• <code>filet o fish ala carte + iced milo small</code>`,
      `• <code>large chagee bo ya jue xian 30% sugar</code>`,
      `• <code>roasted chicken rice breast no skin less rice</code>`,
      `• <code>kopi c siew dai + 2 soft boiled eggs</code>\n`,
      `<b>Commands:</b>`,
      `/today — Today's calories & macro progress`,
      `/log — Quick manual entry (no web lookup): <code>/log Protein Oats 420 35 45 10</code>`,
      `/goals — View or update targets (e.g. <code>/goals 2100 150 220 65</code>)`,
    ].join("\n");

    await telegramApi("sendMessage", {
      chat_id: chatId,
      text: welcome,
      parse_mode: "HTML",
      reply_markup: miniAppBtn
        ? { inline_keyboard: [[miniAppBtn]] }
        : undefined,
    });
    return;
  }

  // /log <name> <kcal> [protein] [carbs] [fat] — direct custom meal logging (no web lookup)
  if (text.startsWith("/log")) {
    const parsed = parseManualLogCommand(text);
    if (!parsed) {
      await telegramApi("sendMessage", {
        chat_id: chatId,
        text: [
          `<b>✏️ Log a Custom Meal (No Web Lookup)</b>`,
          `Format:\n<code>/log &lt;name&gt; &lt;kcal&gt; [protein] [carbs] [fat]</code>\n`,
          `Examples:`,
          `• <code>/log Protein Oats 420 35 45 10</code>`,
          `• <code>/log Homemade Chicken Salad 350</code>`,
        ].join("\n"),
        parse_mode: "HTML",
      });
      return;
    }

    const today = getSgToday();
    await insertMealLogs({
      userId,
      loggedDate: today,
      mealType: suggestMealTypeBySgHour(),
      rawQuery: parsed.item_name,
      loggedVia: "telegram_bot",
      cacheVerifiedToDb: false,
      items: [
        {
          item_name: parsed.item_name,
          brand: null,
          category: "other",
          serving_desc: "1 serving",
          quantity: 1,
          calories: parsed.calories,
          protein_g: parsed.protein_g,
          carbs_g: parsed.carbs_g,
          fat_g: parsed.fat_g,
          source_type: "user_verified",
          source_name: "Custom Meal",
          source_url: null,
          confidence: "high",
          notes: null,
        },
      ],
      profileDefaults: {
        telegramId: from.id,
        displayName,
      },
    });

    const todayLogs = await getMealLogsByDate(userId, today);
    const dayTotals = sumMacros(todayLogs);
    const remaining = profile.daily_calories - dayTotals.calories;

    await telegramApi("sendMessage", {
      chat_id: chatId,
      text: [
        `✅ <b>Logged custom meal!</b>`,
        `<b>${escapeHtml(parsed.item_name)}</b> — +${parsed.calories} kcal (P ${parsed.protein_g}g · C ${parsed.carbs_g}g · F ${parsed.fat_g}g)\n`,
        `<b>Today's Total:</b> ${dayTotals.calories} / ${profile.daily_calories} kcal (${
          remaining >= 0 ? `${remaining} left` : `${Math.abs(remaining)} over`
        })`,
      ].join("\n"),
      parse_mode: "HTML",
      reply_markup: miniAppBtn
        ? { inline_keyboard: [[miniAppBtn]] }
        : undefined,
    });
    return;
  }

  // /today
  if (text.startsWith("/today")) {
    const today = getSgToday();
    const logs = await getMealLogsByDate(userId, today);
    const totals = sumMacros(logs);
    const html = formatDailySummaryHtml(
      formatSgDateLabel(today),
      profile,
      totals,
      logs
    );
    await telegramApi("sendMessage", {
      chat_id: chatId,
      text: html,
      parse_mode: "HTML",
      reply_markup: miniAppBtn
        ? { inline_keyboard: [[miniAppBtn]] }
        : undefined,
    });
    return;
  }

  // /goals [calories protein carbs fat]
  if (text.startsWith("/goals")) {
    const parts = text.split(/\s+/).slice(1).map(Number);
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n) && n > 0)) {
      const updated = await updateProfileGoals(userId, {
        daily_calories: Math.round(parts[0]),
        daily_protein_g: Math.round(parts[1]),
        daily_carbs_g: Math.round(parts[2]),
        daily_fat_g: Math.round(parts[3]),
      });
      await telegramApi("sendMessage", {
        chat_id: chatId,
        text: `✅ <b>Goals updated!</b>\n🔥 ${updated.daily_calories} kcal | P ${updated.daily_protein_g}g · C ${updated.daily_carbs_g}g · F ${updated.daily_fat_g}g`,
        parse_mode: "HTML",
      });
      return;
    }

    await telegramApi("sendMessage", {
      chat_id: chatId,
      text: [
        `<b>🎯 Current Daily Targets</b>`,
        `🔥 Calories: <b>${profile.daily_calories} kcal</b>`,
        `🥩 Protein: <b>${profile.daily_protein_g}g</b>`,
        `🍚 Carbs: <b>${profile.daily_carbs_g}g</b>`,
        `🥑 Fat: <b>${profile.daily_fat_g}g</b>\n`,
        `To update, send:\n<code>/goals [kcal] [protein] [carbs] [fat]</code>\nExample: <code>/goals 2100 155 210 65</code>`,
      ].join("\n"),
      parse_mode: "HTML",
    });
    return;
  }

  // Natural language food/drink check & log flow
  await telegramApi("sendChatAction", {
    chat_id: chatId,
    action: "typing",
  });

  const lookup = await lookupSgNutrition(text, { userId });
  const pendingId = await createPendingBotLog({
    userId,
    chatId,
    rawQuery: text,
    mealType: lookup.suggested_meal_type,
    items: lookup.items,
    displayName,
    telegramId: from.id,
  });

  const keyboard: InlineKeyboardButton[][] = [
    [
      { text: "✅ Log Meal", callback_data: `confirm:${pendingId}` },
      { text: "🔖 Log & Save", callback_data: `confirm_save:${pendingId}` },
    ],
    [
      { text: "💾 Save to My Foods", callback_data: `save_food:${pendingId}` },
      { text: "❌ Cancel", callback_data: `cancel:${pendingId}` },
    ],
  ];
  if (miniAppBtn) {
    keyboard.push([miniAppBtn]);
  }

  await telegramApi("sendMessage", {
    chat_id: chatId,
    text: formatLookupMessageHtml(lookup),
    parse_mode: "HTML",
    disable_web_page_preview: true,
    reply_markup: { inline_keyboard: keyboard },
  });
}

async function handleCallbackQuery(
  cb: NonNullable<TelegramUpdate["callback_query"]>
) {
  const data = cb.data ?? "";
  const [action, pendingId] = data.split(":");
  const chatId = cb.message?.chat.id;
  const messageId = cb.message?.message_id;

  if (!pendingId || !chatId || !messageId) {
    await telegramApi("answerCallbackQuery", {
      callback_query_id: cb.id,
      text: "Expired action.",
    });
    return;
  }

  if (!isTelegramUserAllowed({ id: cb.from.id, username: cb.from.username })) {
    await telegramApi("answerCallbackQuery", {
      callback_query_id: cb.id,
      text: "Access restricted: not on whitelist.",
      show_alert: true,
    });
    return;
  }

  const pending = await getPendingBotLog(pendingId);
  if (!pending || pending.status !== "pending") {
    await telegramApi("answerCallbackQuery", {
      callback_query_id: cb.id,
      text: "This meal was already handled.",
    });
    return;
  }

  // Ensure only the owner of this pending log can confirm/cancel it
  if (pending.user_id !== `tg:${cb.from.id}`) {
    await telegramApi("answerCallbackQuery", {
      callback_query_id: cb.id,
      text: "Only the person who ran this check can log it.",
      show_alert: true,
    });
    return;
  }

  if (action === "cancel") {
    await markPendingBotLogStatus(pendingId, "cancelled");
    await telegramApi("answerCallbackQuery", {
      callback_query_id: cb.id,
      text: "Cancelled",
    });
    await telegramApi("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: `❌ Cancelled logging <i>"${escapeHtml(pending.raw_query)}"</i>.`,
      parse_mode: "HTML",
    });
    return;
  }

  if (action === "save_food") {
    const displayName =
      [cb.from.first_name, cb.from.last_name].filter(Boolean).join(" ") ||
      cb.from.username ||
      `TG ${cb.from.id}`;

    const savedFoods = await saveParsedItemsToUserFoods({
      userId: pending.user_id,
      items: pending.items,
      rawQuery: pending.raw_query,
      profileDefaults: {
        telegramId: cb.from.id,
        displayName,
      },
    });

    const miniAppBtn = getMiniAppButton();
    const updatedKeyboard: InlineKeyboardButton[][] = [
      [
        { text: "✅ Log Meal", callback_data: `confirm:${pendingId}` },
        { text: "❌ Cancel", callback_data: `cancel:${pendingId}` },
      ],
    ];
    if (miniAppBtn) {
      updatedKeyboard.push([miniAppBtn]);
    }

    await telegramApi("answerCallbackQuery", {
      callback_query_id: cb.id,
      text: `Saved ${savedFoods.length} item(s) to My Saved Foods!`,
    });

    await telegramApi("editMessageReplyMarkup", {
      chat_id: chatId,
      message_id: messageId,
      reply_markup: { inline_keyboard: updatedKeyboard },
    });
    return;
  }

  if (action === "confirm" || action === "confirm_save") {
    const alsoSaveFoods = action === "confirm_save";
    const today = getSgToday();
    const displayName =
      [cb.from.first_name, cb.from.last_name].filter(Boolean).join(" ") ||
      cb.from.username ||
      `TG ${cb.from.id}`;

    await insertMealLogs({
      userId: pending.user_id,
      loggedDate: today,
      mealType: pending.meal_type,
      rawQuery: pending.raw_query,
      loggedVia: "telegram_bot",
      items: pending.items,
      cacheVerifiedToDb: true,
      saveToMyFoods: alsoSaveFoods,
      profileDefaults: {
        telegramId: cb.from.id,
        displayName,
      },
    });
    await markPendingBotLogStatus(pendingId, "confirmed");

    const [profile, todayLogs] = await Promise.all([
      getOrCreateProfile(pending.user_id),
      getMealLogsByDate(pending.user_id, today),
    ]);
    const mealTotals = sumMacros(pending.items);
    const dayTotals = sumMacros(todayLogs);
    const remaining = profile.daily_calories - dayTotals.calories;
    const miniAppBtn = getMiniAppButton();

    await telegramApi("answerCallbackQuery", {
      callback_query_id: cb.id,
      text: alsoSaveFoods
        ? `Logged ${mealTotals.calories} kcal & saved to My Foods!`
        : `Logged ${mealTotals.calories} kcal!`,
    });

    const summary = [
      alsoSaveFoods
        ? `✅ <b>Logged &amp; saved to My Foods!</b> <i>(${escapeHtml(pending.raw_query)})</i>`
        : `✅ <b>Logged!</b> <i>(${escapeHtml(pending.raw_query)})</i>`,
      `+${mealTotals.calories} kcal (P ${mealTotals.protein_g}g · C ${mealTotals.carbs_g}g · F ${mealTotals.fat_g}g)\n`,
      `<b>Today's Total:</b> ${dayTotals.calories} / ${profile.daily_calories} kcal (${
        remaining >= 0 ? `${remaining} left` : `${Math.abs(remaining)} over`
      })`,
      `P: ${dayTotals.protein_g}/${profile.daily_protein_g}g · C: ${dayTotals.carbs_g}/${profile.daily_carbs_g}g · F: ${dayTotals.fat_g}/${profile.daily_fat_g}g`,
    ].join("\n");

    await telegramApi("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: summary,
      parse_mode: "HTML",
      reply_markup: miniAppBtn
        ? { inline_keyboard: [[miniAppBtn]] }
        : undefined,
    });
  }
}
