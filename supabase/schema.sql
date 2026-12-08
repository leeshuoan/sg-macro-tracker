-- =============================================================================
-- MakanMacros SG — Supabase (PostgreSQL) Schema
-- Run this first in Supabase Dashboard -> SQL Editor
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. User Profiles & Daily Macro Targets
CREATE TABLE IF NOT EXISTS public.user_profiles (
  user_id TEXT PRIMARY KEY,
  telegram_id BIGINT UNIQUE,
  display_name TEXT NOT NULL DEFAULT 'SG Tracker',
  daily_calories INT NOT NULL DEFAULT 2000 CHECK (daily_calories BETWEEN 800 AND 8000),
  daily_protein_g INT NOT NULL DEFAULT 140 CHECK (daily_protein_g BETWEEN 20 AND 500),
  daily_carbs_g INT NOT NULL DEFAULT 210 CHECK (daily_carbs_g BETWEEN 0 AND 1000),
  daily_fat_g INT NOT NULL DEFAULT 65 CHECK (daily_fat_g BETWEEN 10 AND 300),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Verified & Cached Singapore Food Catalog (Source of Truth Layer)
CREATE TABLE IF NOT EXISTS public.sg_foods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  brand TEXT,
  category TEXT NOT NULL DEFAULT 'other'
    CHECK (category IN ('hawker', 'fast_food', 'bubble_tea', 'kopitiam', 'cafe_bakery', 'supermarket', 'protein_bowl', 'other')),
  aliases TEXT[] NOT NULL DEFAULT '{}',
  serving_desc TEXT NOT NULL,
  calories INT NOT NULL CHECK (calories >= 0),
  protein_g NUMERIC(6, 1) NOT NULL DEFAULT 0 CHECK (protein_g >= 0),
  carbs_g NUMERIC(6, 1) NOT NULL DEFAULT 0 CHECK (carbs_g >= 0),
  fat_g NUMERIC(6, 1) NOT NULL DEFAULT 0 CHECK (fat_g >= 0),
  source_type TEXT NOT NULL DEFAULT 'estimate'
    CHECK (source_type IN ('hpb_sg', 'brand_official', 'web_grounded', 'user_verified', 'estimate')),
  source_name TEXT,
  source_url TEXT,
  notes TEXT,
  owner_user_id TEXT REFERENCES public.user_profiles(user_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Fast search indexes for SG food lookups (handles Singlish & brand queries)
CREATE INDEX IF NOT EXISTS idx_sg_foods_owner
  ON public.sg_foods (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_sg_foods_name_trgm
  ON public.sg_foods USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_sg_foods_brand_trgm
  ON public.sg_foods USING gin (coalesce(brand, '') gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_sg_foods_category
  ON public.sg_foods (category);

CREATE INDEX IF NOT EXISTS idx_sg_foods_aliases
  ON public.sg_foods USING gin (aliases);

-- 3. Daily Meal Logs (dates stored in Asia/Singapore YYYY-MM-DD)
CREATE TABLE IF NOT EXISTS public.meal_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES public.user_profiles(user_id) ON DELETE CASCADE,
  logged_date DATE NOT NULL,
  meal_type TEXT NOT NULL DEFAULT 'snack'
    CHECK (meal_type IN ('breakfast', 'lunch', 'dinner', 'snack', 'drink')),
  raw_query TEXT,
  item_name TEXT NOT NULL,
  brand TEXT,
  serving_desc TEXT NOT NULL,
  quantity NUMERIC(5, 2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  calories INT NOT NULL CHECK (calories >= 0),
  protein_g NUMERIC(6, 1) NOT NULL DEFAULT 0 CHECK (protein_g >= 0),
  carbs_g NUMERIC(6, 1) NOT NULL DEFAULT 0 CHECK (carbs_g >= 0),
  fat_g NUMERIC(6, 1) NOT NULL DEFAULT 0 CHECK (fat_g >= 0),
  source_type TEXT NOT NULL DEFAULT 'estimate'
    CHECK (source_type IN ('hpb_sg', 'brand_official', 'web_grounded', 'user_verified', 'estimate')),
  source_name TEXT,
  source_url TEXT,
  confidence TEXT NOT NULL DEFAULT 'medium'
    CHECK (confidence IN ('high', 'medium', 'low')),
  food_id UUID REFERENCES public.sg_foods(id) ON DELETE SET NULL,
  logged_via TEXT NOT NULL DEFAULT 'web'
    CHECK (logged_via IN ('telegram_bot', 'mini_app', 'web')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meal_logs_user_date
  ON public.meal_logs (user_id, logged_date DESC, created_at DESC);

-- 4. Pending Telegram Bot Confirmations (stateless serverless callback store)
CREATE TABLE IF NOT EXISTS public.pending_bot_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES public.user_profiles(user_id) ON DELETE CASCADE,
  chat_id BIGINT NOT NULL,
  raw_query TEXT NOT NULL,
  meal_type TEXT NOT NULL DEFAULT 'snack',
  items JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pending_bot_logs_user_status
  ON public.pending_bot_logs (user_id, status, created_at DESC);

-- 5. Bot-Managed Telegram Whitelist (managed exclusively by TELEGRAM_ADMIN_HANDLE via bot commands)
CREATE TABLE IF NOT EXISTS public.telegram_whitelist (
  identifier TEXT PRIMARY KEY,
  added_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Auto-update updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_user_profiles_updated_at ON public.user_profiles;
CREATE TRIGGER trg_user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_sg_foods_updated_at ON public.sg_foods;
CREATE TRIGGER trg_sg_foods_updated_at
  BEFORE UPDATE ON public.sg_foods
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Row Level Security:
-- Our Next.js API routes verify Telegram HMAC initData server-side and query
-- via SUPABASE_SERVICE_ROLE_KEY. Enabling RLS blocks accidental anon access.
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sg_foods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pending_bot_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_whitelist ENABLE ROW LEVEL SECURITY;

-- Allow read-only public access ONLY to shared SG Food Repo entries (never private user foods)
DROP POLICY IF EXISTS "Public read sg_foods" ON public.sg_foods;
CREATE POLICY "Public read sg_foods"
  ON public.sg_foods
  FOR SELECT
  USING (owner_user_id IS NULL);
