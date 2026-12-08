import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  addWhitelistedTelegramIdentifiers,
  listWhitelistedTelegramIdentifiers,
  removeWhitelistedTelegramIdentifiers,
} from "../src/lib/repository";
import {
  isTelegramAdmin,
  isTelegramUserAllowed,
  parseWhitelistCommand,
} from "../src/lib/telegram-auth";

// Ensure repository tests run against isolated in-memory store, never live Supabase
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const ORIG_ADMIN = process.env.TELEGRAM_ADMIN_HANDLE;
const ORIG_ADMINS = process.env.TELEGRAM_ADMIN_HANDLES;
const ORIG_LEGACY = process.env.TELEGRAM_ALLOWED_HANDLES;

afterEach(() => {
  if (ORIG_ADMIN === undefined) delete process.env.TELEGRAM_ADMIN_HANDLE;
  else process.env.TELEGRAM_ADMIN_HANDLE = ORIG_ADMIN;

  if (ORIG_ADMINS === undefined) delete process.env.TELEGRAM_ADMIN_HANDLES;
  else process.env.TELEGRAM_ADMIN_HANDLES = ORIG_ADMINS;

  if (ORIG_LEGACY === undefined) delete process.env.TELEGRAM_ALLOWED_HANDLES;
  else process.env.TELEGRAM_ALLOWED_HANDLES = ORIG_LEGACY;
});

describe("parseWhitelistCommand — Telegram admin slash commands", () => {
  it("parses list, add, remove, and shortcut commands cleanly", () => {
    assert.deepEqual(parseWhitelistCommand("/whitelist"), { action: "list" });
    assert.deepEqual(parseWhitelistCommand("/whitelist@MakanMacrosBot list"), {
      action: "list",
    });

    assert.deepEqual(
      parseWhitelistCommand("/whitelist add @Alice, bob 123456789 @alice"),
      {
        action: "add",
        targets: ["alice", "bob", "123456789"],
        invalid: [],
      }
    );

    assert.deepEqual(parseWhitelistCommand("/allow @Friend_SG bad!handle"), {
      action: "add",
      targets: ["friend_sg"],
      invalid: ["bad!handle"],
    });

    assert.deepEqual(parseWhitelistCommand("/whitelist rm @Alice"), {
      action: "remove",
      targets: ["alice"],
      invalid: [],
    });

    assert.deepEqual(parseWhitelistCommand("/revoke @bob 987654"), {
      action: "remove",
      targets: ["bob", "987654"],
      invalid: [],
    });

    assert.deepEqual(parseWhitelistCommand("/whitelist add"), { action: "help" });
    assert.equal(parseWhitelistCommand("/today"), null);
    assert.equal(parseWhitelistCommand("chicken rice"), null);
  });
});

describe("bot-managed Telegram whitelist & admin-only control", () => {
  it("allows admin from TELEGRAM_ADMIN_HANDLE and enforces DB whitelist for everyone else", async () => {
    process.env.TELEGRAM_ADMIN_HANDLE = "@BossAdmin";
    // Even if legacy env var is still set, TELEGRAM_ADMIN_HANDLE switches to DB-managed mode
    process.env.TELEGRAM_ALLOWED_HANDLES = "stale_env_user";

    assert.equal(isTelegramAdmin({ id: 1001, username: "bossadmin" }), true);
    assert.equal(isTelegramAdmin({ id: 2002, username: "alice_sg" }), false);

    // Admin is always allowed without needing a DB entry
    assert.equal(
      await isTelegramUserAllowed({ id: 1001, username: "BossAdmin" }),
      true
    );

    // Stale env user and unknown user are rejected when admin mode is active
    assert.equal(
      await isTelegramUserAllowed({ id: 3003, username: "stale_env_user" }),
      false
    );
    assert.equal(
      await isTelegramUserAllowed({ id: 2002, username: "alice_sg" }),
      false
    );

    // Admin adds @alice_sg and numeric ID 44445555 via bot
    await addWhitelistedTelegramIdentifiers(["@Alice_SG", "44445555"], "@BossAdmin");

    assert.equal(
      await isTelegramUserAllowed({ id: 2002, username: "alice_sg" }),
      true
    );
    assert.equal(await isTelegramUserAllowed({ id: 44445555 }), true);
    // Whitelisted user still cannot become admin
    assert.equal(isTelegramAdmin({ id: 2002, username: "alice_sg" }), false);

    const listed = await listWhitelistedTelegramIdentifiers();
    assert.ok(listed.some((e) => e.identifier === "alice_sg"));
    assert.ok(listed.some((e) => e.identifier === "44445555"));

    // Admin revokes @alice_sg -> immediately blocked
    const removed = await removeWhitelistedTelegramIdentifiers(["alice_sg", "44445555"]);
    assert.equal(removed.length, 2);
    assert.equal(
      await isTelegramUserAllowed({ id: 2002, username: "alice_sg" }),
      false
    );
  });

  it("falls back to legacy TELEGRAM_ALLOWED_HANDLES only when TELEGRAM_ADMIN_HANDLE is unset", async () => {
    delete process.env.TELEGRAM_ADMIN_HANDLE;
    delete process.env.TELEGRAM_ADMIN_HANDLES;
    process.env.TELEGRAM_ALLOWED_HANDLES = "legacy_user";

    assert.equal(
      await isTelegramUserAllowed({ id: 1, username: "legacy_user" }),
      true
    );
    assert.equal(
      await isTelegramUserAllowed({ id: 2, username: "someone_else" }),
      false
    );
  });
});
