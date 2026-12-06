import crypto from "node:crypto";
import { NextResponse } from "next/server";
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

/**
 * Parses TELEGRAM_ALLOWED_HANDLES (comma-separated @handles and/or numeric Telegram IDs).
 * Returns null if no whitelist is configured (open access).
 */
export function getAllowedTelegramSet(): Set<string> | null {
  const raw = process.env.TELEGRAM_ALLOWED_HANDLES?.trim();
  if (!raw) return null;

  const entries = raw
    .split(/[,\s]+/)
    .map((s) => s.trim().replace(/^@/, "").toLowerCase())
    .filter(Boolean);

  return entries.length > 0 ? new Set(entries) : null;
}

/**
 * Checks whether a Telegram user (by @username or numeric user id) is on TELEGRAM_ALLOWED_HANDLES.
 * If TELEGRAM_ALLOWED_HANDLES is unset/empty, returns true.
 */
export function isTelegramUserAllowed(user: {
  id?: number | null;
  username?: string | null;
}): boolean {
  const allowed = getAllowedTelegramSet();
  if (!allowed) return true;

  if (user.username && allowed.has(user.username.replace(/^@/, "").toLowerCase())) {
    return true;
  }
  if (user.id !== undefined && user.id !== null && allowed.has(String(user.id))) {
    return true;
  }
  return false;
}

export function isTelegramAuthRequired(): boolean {
  const explicit = process.env.REQUIRE_TELEGRAM_AUTH?.trim().toLowerCase();
  if (explicit === "true" || explicit === "1") return true;
  if (explicit === "false" || explicit === "0") return false;
  // Default: enforce Telegram auth automatically in production when a bot token or whitelist is set
  return (
    process.env.NODE_ENV === "production" &&
    Boolean(process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_ALLOWED_HANDLES)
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
 * 1. If Telegram initData is present, verifies HMAC-SHA256 signature and checks TELEGRAM_ALLOWED_HANDLES.
 * 2. If Telegram auth is required (production / REQUIRE_TELEGRAM_AUTH=true), rejects non-Telegram requests with 401.
 * 3. In local dev (when Telegram auth is not required), allows standalone browser usage via x-web-user-id.
 */
export function authenticateApiRequest(request: Request): AuthResult {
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

    if (!isTelegramUserAllowed({ id: tgUser.id, username: tgUser.username })) {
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
