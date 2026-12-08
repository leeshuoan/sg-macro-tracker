-- Run this in Supabase Dashboard -> SQL Editor to enable bot-managed Telegram whitelist
CREATE TABLE IF NOT EXISTS public.telegram_whitelist (
  identifier TEXT PRIMARY KEY,
  added_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Block all direct anon access; managed server-side via SUPABASE_SERVICE_ROLE_KEY
ALTER TABLE public.telegram_whitelist ENABLE ROW LEVEL SECURITY;
