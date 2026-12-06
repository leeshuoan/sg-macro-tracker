import { NextResponse } from "next/server";
import { getSgToday } from "@/lib/date-sg";
import {
  isGeminiConfigured,
  isSupabaseConfigured,
  isTelegramConfigured,
} from "@/lib/supabase";
import { isTavilyConfigured } from "@/lib/tavily";

export async function GET() {
  return NextResponse.json({
    supabaseConfigured: isSupabaseConfigured(),
    geminiConfigured: isGeminiConfigured(),
    tavilyConfigured: isTavilyConfigured(),
    telegramConfigured: isTelegramConfigured(),
    sgToday: getSgToday(),
  });
}
