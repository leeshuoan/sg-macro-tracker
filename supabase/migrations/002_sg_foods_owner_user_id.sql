-- Run this in Supabase Dashboard -> SQL Editor to enable private per-user saved foods
ALTER TABLE public.sg_foods
  ADD COLUMN IF NOT EXISTS owner_user_id TEXT REFERENCES public.user_profiles(user_id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_sg_foods_owner
  ON public.sg_foods (owner_user_id);

-- Ensure anon key can only ever read shared SG Food Repo entries (owner_user_id IS NULL)
DROP POLICY IF EXISTS "Public read sg_foods" ON public.sg_foods;
CREATE POLICY "Public read sg_foods"
  ON public.sg_foods
  FOR SELECT
  USING (owner_user_id IS NULL);
