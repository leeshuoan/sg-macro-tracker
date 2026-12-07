import { loadLocalEnv } from "./load-env";

loadLocalEnv();

async function tgCall(token: string, method: string, body: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as { ok: boolean; description?: string; result?: unknown };
  if (!json.ok) {
    throw new Error(`${method} failed: ${json.description ?? res.statusText}`);
  }
  return json.result;
}

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "");
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;

  if (!token) {
    console.error("Missing TELEGRAM_BOT_TOKEN in .env.local");
    process.exit(1);
  }
  if (!appUrl || !appUrl.startsWith("https://")) {
    console.error(
      "Missing or non-HTTPS NEXT_PUBLIC_APP_URL in .env.local (e.g. https://your-app.vercel.app)"
    );
    process.exit(1);
  }

  const webhookUrl = `${appUrl}/api/telegram/webhook`;
  console.log(`1. Setting Telegram webhook -> ${webhookUrl}`);
  await tgCall(token, "setWebhook", {
    url: webhookUrl,
    ...(webhookSecret ? { secret_token: webhookSecret } : {}),
    allowed_updates: ["message", "callback_query"],
  });

  console.log("2. Setting bot slash commands...");
  await tgCall(token, "setMyCommands", {
    commands: [
      { command: "start", description: "Start & open MakanMacros SG" },
      { command: "today", description: "View today's calories & macros (SGT)" },
      { command: "log", description: "Log a custom meal manually (no web lookup)" },
      { command: "goals", description: "View or set daily macro targets" },
      { command: "help", description: "How to log meals and commands" },
    ],
  });

  console.log(`3. Setting Mini App menu button -> ${appUrl}`);
  await tgCall(token, "setChatMenuButton", {
    menu_button: {
      type: "web_app",
      text: "Tracker",
      web_app: { url: appUrl },
    },
  });

  console.log("\nAll done! Open your bot in Telegram and send /start or a meal like:");
  console.log('  "filet o fish + large chagee bo ya jue xian 30% sugar"');
}

main().catch((err) => {
  console.error("Telegram setup failed:", err);
  process.exit(1);
});
