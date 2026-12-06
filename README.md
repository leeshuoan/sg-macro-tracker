# MakanMacros SG — Singapore Calorie & Macro Tracker

A mobile-first **Telegram Bot + Telegram Mini App** (also works standalone in any web browser) built for tracking **calories, protein, carbs, and fats** in the Singapore context.

## Features

- **3-Tier Singapore Nutrition Engine**:
  1. **Tier 1 (Verified SG Catalog)**: Instant lookup against 40+ curated Singapore staples (HPB SG FoodID hawker dishes, McDonald's SG, CHAGEE, KOI, Ya Kun, Stuff'd, 7-Eleven SG, cai png components).
  2. **Tier 2 (Live SG Web Search via Tavily + Free-Tier Gemini)**: Runs live Singapore web searches through **Tavily** (1,000 free searches/month, no credit card) and extracts structured macros via free-tier **`gemini-3.5-flash-lite`** (zero paid Google Search Grounding charges), surfacing real clickable source URLs. Newly verified SG items can be auto-cached back into Supabase.
  3. **Tier 3 (Singlish & Hawker Modifiers)**: Handles *"kopi c siew dai"*, *"bo ya jue xian large 30% sugar"*, *"roasted chicken rice breast no skin less rice"*, and multi-item cai png breakdowns.
- **Telegram Bot Chat Logging**: Text meals directly to your bot → get an itemised SG macro breakdown with sources → tap **✅ Log Meal**. Also supports `/today` and `/goals`.
- **Telegram Mini App & Standalone Web UI**:
  - Daily calorie ring & Protein / Carbs / Fat progress bars (Singapore timezone `UTC+8`)
  - Editable natural-language preview before saving (portion scalers + inline macro editing)
  - Searchable **SG Food DB** with 1-tap logging & "+ Add Verified Food"
  - **7-Day Trends** chart & daily averages
  - Server-side cryptographic verification of Telegram Mini App `initData` (HMAC-SHA256)

---

## 1. Run Locally Right Away

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Even before adding API keys, the app runs in **Local Preview Mode** (in-memory logs + 40+ built-in SG foods) so you can try everything immediately.

---

## 2. Configure Environment Variables

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Fill in:
- **Supabase**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- **Gemini**: `GEMINI_API_KEY` (from [Google AI Studio](https://aistudio.google.com/apikey))
- **Telegram** (optional until you connect your bot): `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `NEXT_PUBLIC_APP_URL`

---

## 3. Set Up Supabase (PostgreSQL)

1. Open your Supabase project → **SQL Editor** → paste and run `supabase/schema.sql`.
2. Seed the curated Singapore food catalog into `sg_foods`:

```bash
npm run db:seed
```

---

## 4. Deploy & Connect Telegram Bot + Mini App

1. Deploy this repo to **Vercel** (add the same env vars from `.env.local`, with `NEXT_PUBLIC_APP_URL=https://your-app.vercel.app`).
2. Create a bot with **@BotFather** on Telegram (`/newbot`) and copy the bot token into `TELEGRAM_BOT_TOKEN`.
3. Register the webhook, bot commands, and Mini App menu button in one command:

```bash
npm run telegram:setup
```

Now open your bot in Telegram:
- Tap the **Tracker** menu button to open the Mini App dashboard.
- Or text a meal directly in chat, e.g. `filet o fish ala carte + large chagee bo ya jue xian 30% sugar`.
