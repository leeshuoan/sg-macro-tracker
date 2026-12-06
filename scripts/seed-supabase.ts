import { createClient } from "@supabase/supabase-js";
import { SG_FOODS_SEED } from "../src/data/sg-foods-seed";
import { loadLocalEnv } from "./load-env";

loadLocalEnv();

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    console.error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local"
    );
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false },
  });

  console.log(`Seeding ${SG_FOODS_SEED.length} Singapore foods into sg_foods...`);

  const { data, error } = await supabase
    .from("sg_foods")
    .upsert(SG_FOODS_SEED, { onConflict: "slug" })
    .select("slug");

  if (error) {
    console.error("Failed to seed sg_foods:", error.message);
    process.exit(1);
  }

  console.log(`Successfully upserted ${data?.length ?? 0} SG foods.`);
}

main();
