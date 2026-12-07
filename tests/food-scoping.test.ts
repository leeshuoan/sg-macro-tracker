import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  deleteUserSgFood,
  listSgFoods,
  slugifyFood,
  upsertSgFood,
} from "../src/lib/repository";

// Ensure repository tests run against isolated in-memory store, never live Supabase
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

describe("per-user Food DB scoping (My Saved Foods vs SG Food Repo)", () => {
  const userA = `tg:alice-${Math.random().toString(36).slice(2)}`;
  const userB = `tg:bob-${Math.random().toString(36).slice(2)}`;

  it("isolates private saved foods per user and keeps SG Food Repo clean", async () => {
    const savedA = await upsertSgFood({
      slug: slugifyFood("custom-protein-oats"),
      name: "My Secret Protein Oats",
      brand: null,
      category: "other",
      aliases: ["my secret protein oats"],
      serving_desc: "1 bowl",
      calories: 420,
      protein_g: 35,
      carbs_g: 45,
      fat_g: 10,
      source_type: "user_verified",
      source_name: "Custom Meal",
      source_url: null,
      notes: null,
      owner_user_id: userA,
    });

    const savedB = await upsertSgFood({
      slug: slugifyFood("custom-protein-oats"),
      name: "My Secret Protein Oats",
      brand: null,
      category: "other",
      aliases: ["my secret protein oats"],
      serving_desc: "1 bowl",
      calories: 550,
      protein_g: 45,
      carbs_g: 60,
      fat_g: 14,
      source_type: "user_verified",
      source_name: "Custom Meal",
      source_url: null,
      notes: null,
      owner_user_id: userB,
    });

    // Same name, different users -> distinct scoped slugs, no overwrite
    assert.notEqual(savedA.slug, savedB.slug);

    const aMine = await listSgFoods({ userId: userA, scope: "mine" });
    const bMine = await listSgFoods({ userId: userB, scope: "mine" });
    const sgRepo = await listSgFoods({ userId: userA, scope: "sg" });

    assert.equal(aMine.length, 1);
    assert.equal(aMine[0].calories, 420);
    assert.equal(bMine.length, 1);
    assert.equal(bMine[0].calories, 550);

    // Private items never leak into shared SG Food Repo
    assert.equal(
      sgRepo.some((f) => f.name === "My Secret Protein Oats"),
      false
    );

    // User B cannot see User A's entry even in scope="all"
    const bAll = await listSgFoods({
      userId: userB,
      scope: "all",
      query: "My Secret Protein Oats",
    });
    assert.equal(
      bAll.some((f) => f.owner_user_id === userA),
      false
    );
    const bMatches = bAll.filter((f) => f.name === "My Secret Protein Oats");
    assert.equal(bMatches.length, 1);
    assert.equal(bMatches[0].calories, 550);

    // User B cannot delete User A's private food
    const forbidden = await deleteUserSgFood(userB, savedA.id!);
    assert.equal(forbidden, false);

    // Shared SG Food Repo items cannot be deleted by users
    const sharedItem = sgRepo[0];
    const deleteShared = await deleteUserSgFood(userA, sharedItem.id!);
    assert.equal(deleteShared, false);

    // User A can delete their own private food
    const ownDelete = await deleteUserSgFood(userA, savedA.id!);
    assert.equal(ownDelete, true);
    const aMineAfter = await listSgFoods({ userId: userA, scope: "mine" });
    assert.equal(aMineAfter.length, 0);
  });
});
