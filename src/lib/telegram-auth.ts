import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { isTelegramIdentifierWhitelisted } from "@/lib/repository";
import type { LoggedVia } from "@/types/nutrition";

export interface TelegramWebAppUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
}

export interface ResolvedRequestUser {
  userId: string;
  telegramId: number | null;
  username: string | null;
  displayName: string;
  loggedVia: LoggedVia;
  isVerifiedTelegram: boolean;
}

const VALID_TG_HANDLE_REGEX = /^[a-z0-9_]{3,32}$/;
const VALID_TG_ID_REGEX = /^\d{4,20}$/;

export function normalizeTelegramIdentifier(raw: string): string | null {
  const cleaned = raw.trim().replace(/^@/, "").toLowerCase();
  if (!cleaned) return null;
  if (VALID_TG_HANDLE_REGEX.test(cleaned) || VALID_TG_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return null;
}

export function formatTelegramIdentifier(identifier: string): string {
  return VALID_TG_ID_REGEX.test(identifier) ? `ID ${identifier}` : `@${identifier}`;
}

/**
 * Parses TELEGRAM_ADMIN_HANDLE (or TELEGRAM_ADMIN_HANDLES) from env config.
 * Supports one or more comma/space-separated @handles and/or numeric Telegram IDs.
 */
export function getAdminTelegramSet(): Set<string> | null {
  const raw = (
    process.env.TELEGRAM_ADMIN_HANDLE ??
    process.env.TELEGRAM_ADMIN_HANDLES ??
    ""
  ).trim();
  if (!raw) return null;

  const entries = raw
    .split(/[,\s]+/)
    .map((s) => s.trim().replace(/^@/, "").toLowerCase())
    .filter(Boolean);

  return entries.length > 0 ? new Set(entries) : null;
}

export function isTelegramAdmin(user: {
  id?: number | null;
  username?: string | null;
}): boolean {
  const admins = getAdminTelegramSet();
  if (!admins) return false;

  if (user.username && admins.has(user.username.replace(/^@/, "").toLowerCase())) {
    return true;
  }
  if (user.id !== undefined && user.id !== null && admins.has(String(user.id))) {
    return true;
  }
  return false;
}

/**
 * Legacy env fallback: parses TELEGRAM_ALLOWED_HANDLES when TELEGRAM_ADMIN_HANDLE is not yet set.
 */
export function getLegacyAllowedTelegramSet(): Set<string> | null {
  const raw = process.env.TELEGRAM_ALLOWED_HANDLES?.trim();
  if (!raw) return null;

  const entries = raw
    .split(/[,\s]+/)
    .map((s) => s.trim().replace(/^@/, "").toLowerCase())
    .filter(Boolean);

  return entries.length > 0 ? new Set(entries) : null;
}

export type WhitelistCommand =
  | { action: "list" }
  | { action: "add"; targets: string[]; invalid: string[] }
  | { action: "remove"; targets: string[]; invalid: string[] }
  | { action: "help" };

/**
 * Parses admin Telegram bot whitelist commands:
 *   /whitelist
 *   /whitelist list
 *   /whitelist add @alice @bob 123456
 *   /whitelist remove @alice   (also supports rm / del / delete)
 *   /allow @alice @bob
 *   /revoke @alice             (also supports /disallow)
 */
export function parseWhitelistCommand(text: string): WhitelistCommand | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith("/")) return null;

  const tokens = trimmed.split(/\s+/);
  const cmd = tokens[0].toLowerCase().split("@")[0];
  const rest = tokens.slice(1);

  const parseTargets = (args: string[]) => {
    const rawItems = args
      .flatMap((a) => a.split(","))
      .map((s) => s.trim())
      .filter(Boolean);
    const targets: string[] = [];
    const invalid: string[] = [];
    for (const item of rawItems) {
      const norm = normalizeTelegramIdentifier(item);
      if (norm) {
        if (!targets.includes(norm)) targets.push(norm);
      } else {
        invalid.push(item);
      }
    }
    return { targets, invalid };
  };

  if (cmd === "/allow") {
    const { targets, invalid } = parseTargets(rest);
    if (targets.length === 0 && invalid.length === 0) return { action: "help" };
    return { action: "add", targets, invalid };
  }

  if (cmd === "/revoke" || cmd === "/disallow") {
    const { targets, invalid } = parseTargets(rest);
    if (targets.length === 0 && invalid.length === 0) return { action: "help" };
    return { action: "remove", targets, invalid };
  }

  if (cmd === "/whitelist") {
    const sub = rest[0]?.toLowerCase();
    if (!sub || sub === "list" || sub === "ls" || sub === "show") {
      return { action: "list" };
    }
    if (sub === "add" || sub === "allow") {
      const { targets, invalid } = parseTargets(rest.slice(1));
      if (targets.length === 0 && invalid.length === 0) return { action: "help" };
      return { action: "add", targets, invalid };
    }
    if (sub === "remove" || sub === "rm" || sub === "del" || sub === "delete" || sub === "revoke") {
      const { targets, invalid } = parseTargets(rest.slice(1));
      if (targets.length === 0 && invalid.length === 0) return { action: "help" };
      return { action: "remove", targets, invalid };
    }
    return { action: "help" };
  }

  return null;
}

/**
 * Checks whether a Telegram user is authorized to use the bot & Mini App:
 * - When TELEGRAM_ADMIN_HANDLE is set: the admin is always allowed, and any other user
 *   must be in the bot-managed `telegram_whitelist` DB table.
 * - Fallback (when TELEGRAM_ADMIN_HANDLE is not set): uses legacy TELEGRAM_ALLOWED_HANDLES
 *   if configured; otherwise open access.
 */
export async function isTelegramUserAllowed(user: {
  id?: number | null;
  username?: string | null;
}): Promise<boolean> {
  const admins = getAdminTelegramSet();
  if (admins) {
    if (isTelegramAdmin(user)) return true;

    const candidates: string[] = [];
    if (user.username) {
      candidates.push(user.username.replace(/^@/, "").toLowerCase());
    }
    if (user.id !== undefined && user.id !== null) {
      candidates.push(String(user.id));
    }
    return isTelegramIdentifierWhitelisted(candidates);
  }

  const legacyAllowed = getLegacyAllowedTelegramSet();
  if (!legacyAllowed) return true;

  if (
    user.username &&
    legacyAllowed.has(user.username.replace(/^@/, "").toLowerCase())
  ) {
    return true;
  }
  if (
    user.id !== undefined &&
    user.id !== null &&
    legacyAllowed.has(String(user.id))
  ) {
    return true;
  }
  return false;
}

export function isTelegramAuthRequired(): boolean {
  const explicit = process.env.REQUIRE_TELEGRAM_AUTH?.trim().toLowerCase();
  if (explicit === "true" || explicit === "1") return true;
  if (explicit === "false" || explicit === "0") return false;
  // Default: enforce Telegram auth automatically in production when a bot token, admin, or whitelist is set
  return (
    process.env.NODE_ENV === "production" &&
    Boolean(
      process.env.TELEGRAM_BOT_TOKEN ||
        process.env.TELEGRAM_ADMIN_HANDLE ||
        process.env.TELEGRAM_ADMIN_HANDLES ||
        process.env.TELEGRAM_ALLOWED_HANDLES
    )
  );
}

/**
 * Cryptographically verifies Telegram Mini App `initData` per official Telegram spec:
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds = 86400
): TelegramWebAppUser | null {
  if (!initData || !botToken) return null;

  try {
    const params = new URLSearchParams(initData);
    const hash = params.get("hash");
    if (!hash) return null;

    const authDate = Number(params.get("auth_date") ?? "0");
    const nowSec = Math.floor(Date.now() / 1000);
    if (!authDate || Math.abs(nowSec - authDate) > maxAgeSeconds) {
      return null;
    }

    const entries: string[] = [];
    params.forEach((value, key) => {
      if (key !== "hash") {
        entries.push(`${key}=${value}`);
      }
    });
    entries.sort();
    const dataCheckString = entries.join("\n");

    const secretKey = crypto
      .createHmac("sha256", "WebAppData")
      .update(botToken)
      .digest();

    const calculatedHash = crypto
      .createHmac("sha256", secretKey)
      .update(dataCheckString)
      .digest("hex");

    const hashBuf = Buffer.from(hash, "hex");
    const calcBuf = Buffer.from(calculatedHash, "hex");
    if (
      hashBuf.length !== calcBuf.length ||
      !crypto.timingSafeEqual(hashBuf, calcBuf)
    ) {
      return null;
    }

    const userJson = params.get("user");
    if (!userJson) return null;
    const user = JSON.parse(userJson) as TelegramWebAppUser;
    if (!user?.id) return null;
    return user;
  } catch {
    return null;
  }
}

export type AuthResult =
  | { ok: true; user: ResolvedRequestUser }
  | { ok: false; response: NextResponse };

/**
 * Authenticates & authorizes an incoming API request:
 * 1. If Telegram initData is present, verifies HMAC-SHA256 signature and checks admin/DB whitelist.
 * 2. If Telegram auth is required (production / REQUIRE_TELEGRAM_AUTH=true), rejects non-Telegram requests with 401.
 * 3. In local dev (when Telegram auth is not required), allows standalone browser usage via x-web-user-id.
 */
export async function authenticateApiRequest(
  request: Request
): Promise<AuthResult> {
  const initData = request.headers.get("x-telegram-init-data") ?? "";
  const botToken = process.env.TELEGRAM_BOT_TOKEN ?? "";
  const requireTg = isTelegramAuthRequired();

  if (initData) {
    if (!botToken) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Server missing TELEGRAM_BOT_TOKEN for Telegram auth verification." },
          { status: 500 }
        ),
      };
    }

    const tgUser = verifyTelegramInitData(initData, botToken);
    if (!tgUser) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Invalid or expired Telegram session. Please reopen from Telegram." },
          { status: 401 }
        ),
      };
    }

    if (!(await isTelegramUserAllowed({ id: tgUser.id, username: tgUser.username }))) {
      const handleLabel = tgUser.username ? `@${tgUser.username}` : `ID ${tgUser.id}`;
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: `Access restricted: ${handleLabel} is not on the whitelist.`,
            code: "NOT_WHITELISTED",
          },
          { status: 403 }
        ),
      };
    }

    const fullName = [tgUser.first_name, tgUser.last_name]
      .filter(Boolean)
      .join(" ");

    return {
      ok: true,
      user: {
        userId: `tg:${tgUser.id}`,
        telegramId: tgUser.id,
        username: tgUser.username ?? null,
        displayName: fullName || tgUser.username || `TG ${tgUser.id}`,
        loggedVia: "mini_app",
        isVerifiedTelegram: true,
      },
    };
  }

  // No Telegram initData present
  if (requireTg) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "Telegram authentication required. Please open this Mini App inside Telegram.",
          code: "TELEGRAM_AUTH_REQUIRED",
        },
        { status: 401 }
      ),
    };
  }

  // Local development standalone web mode
  const rawWebId = request.headers.get("x-web-user-id") ?? "personal";
  const safeId =
    rawWebId
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "")
      .slice(0, 32) || "personal";

  const rawDisplayName = request.headers.get("x-web-display-name") ?? "";
  const safeDisplayName =
    rawDisplayName.trim().slice(0, 40) ||
    (safeId === "personal" ? "Personal Tracker" : safeId);

  return {
    ok: true,
    user: {
      userId: `web:${safeId}`,
      telegramId: null,
      username: null,
      displayName: safeDisplayName,
      loggedVia: "web",
      isVerifiedTelegram: false,
    },
  };
}
