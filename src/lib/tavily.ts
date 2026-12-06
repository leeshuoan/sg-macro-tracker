export interface TavilySearchResult {
  title: string;
  url: string;
  content: string;
  score: number;
  isOfficialSgBrand?: boolean;
}

export interface TavilyLookupOutput {
  queries: string[];
  results: TavilySearchResult[];
}

interface BrandDomainRule {
  pattern: RegExp;
  domains: string[];
  /** Optional cleaner brand name to inject into query for better site search hits */
  queryHint?: string;
}

/**
 * Official Singapore food & beverage domains so Tavily hits the actual SG source of truth
 * first instead of generic US/UK/IN calorie aggregators.
 */
const SG_BRAND_DOMAINS: BrandDomainRule[] = [
  {
    pattern: /\bboost(?:\s+juice)?\b/i,
    domains: ["boostjuicebars.com.sg"],
    queryHint: "Boost Juice",
  },
  {
    pattern:
      /\b(mcdonald'?s?|macs|mcd|mcspicy|mcchicken|mcwings|mcmuffin|filet[\s-]*o[\s-]*fish|fillet[\s-]*o[\s-]*fish)\b/i,
    domains: ["mcdonalds.com.sg"],
    queryHint: "McDonald's Singapore",
  },
  {
    pattern: /\b(chagee|bo[\s·]*ya[\s]*jue[\s]*xian)\b/i,
    domains: ["chagee.com.sg"],
    queryHint: "CHAGEE Singapore",
  },
  {
    pattern: /\b(kfc|zinger)\b/i,
    domains: ["kfc.com.sg"],
    queryHint: "KFC Singapore",
  },
  {
    pattern: /\bsubway\b/i,
    domains: ["subway.com"],
    queryHint: "Subway Singapore",
  },
  {
    pattern: /\b(burger\s*king|whopper)\b/i,
    domains: ["burgerking.com.sg"],
  },
  {
    pattern: /\bstarbucks\b/i,
    domains: ["starbucks.com.sg"],
  },
  {
    pattern: /\b(guzman|gyg)\b/i,
    domains: ["gyg.com.sg", "guzmanygomez.com.au"],
  },
  {
    pattern: /\bwingstop\b/i,
    domains: ["wingstop.com.sg"],
  },
  {
    pattern: /\bmos\s*burger\b/i,
    domains: ["mosburger.com.sg"],
  },
  {
    pattern: /\bmr\.?\s*bean\b/i,
    domains: ["mrbean.com.sg"],
  },
  {
    pattern: /\bold\s*chang\s*kee\b/i,
    domains: ["oldchangkee.com"],
  },
  {
    pattern: /\b(ya\s*kun|yakun)\b/i,
    domains: ["yakun.com"],
  },
  {
    pattern: /\bkoi(?:\s+th[eé])?\b/i,
    domains: ["koithe.com"],
  },
  {
    pattern: /\b(fairprice|ntuc)\b/i,
    domains: ["fairprice.com.sg"],
  },
  {
    pattern: /\b(7[\s-]*eleven|7[\s-]*11)\b/i,
    domains: ["7-eleven.com.sg"],
  },
];

const NOISY_EXCLUDE_DOMAINS = [
  "tiktok.com",
  "instagram.com",
  "pinterest.com",
  "fatsecret.co.uk",
  "fatsecret.co.in",
];

export function isTavilyConfigured(): boolean {
  return Boolean(process.env.TAVILY_API_KEY?.trim());
}

function matchBrandRule(term: string): BrandDomainRule | null {
  for (const rule of SG_BRAND_DOMAINS) {
    if (rule.pattern.test(term)) return rule;
  }
  return null;
}

/**
 * Runs focused Singapore nutrition web searches via Tavily (1,000 free searches/month).
 * - When a known SG brand is detected (e.g. Boost, McDonald's, CHAGEE), searches its
 *   official SG domain directly first with full markdown extraction so nutrition tables
 *   (including kJ, kcal, sizes) are captured accurately.
 * - Falls back to SG-focused general web search if the official site has no crawlable table.
 */
export async function searchSgNutritionWeb(
  rawQuery: string
): Promise<TavilyLookupOutput> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey) {
    return { queries: [], results: [] };
  }

  const segments = rawQuery
    .split(/(?:\s*\+\s*|\s+and\s+|,\s*)/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  // Use at most 2 searches per user prompt to conserve free monthly credits
  const searchTerms = segments.length === 2 ? segments : [rawQuery.trim()];

  const queriesUsed: string[] = [];
  const settled = await Promise.all(
    searchTerms.map(async (term) => {
      const brandRule = matchBrandRule(term);

      if (brandRule) {
        const officialQuery = `${term} nutrition`;
        queriesUsed.push(`${officialQuery} (${brandRule.domains.join(", ")})`);
        const officialResults = await fetchTavilySingle(apiKey, officialQuery, {
          maxResults: 3,
          includeDomains: brandRule.domains,
          includeRawContent: true,
        });

        if (officialResults.length > 0) {
          // Enrich top 1-2 official SG brand pages with direct HTML nutrition table extraction
          // (captures tabbed/hidden nutrition tables like Boost Juice's orig/med/kid info-tables)
          const enriched = await Promise.all(
            officialResults.map(async (r, idx) => {
              if (idx < 2) {
                const directTable = await fetchOfficialPageNutrition(r.url);
                if (directTable) {
                  return {
                    ...r,
                    isOfficialSgBrand: true,
                    content: `--- Official Page Nutrition Table (${r.url}) ---\n${directTable}\n\n${r.content}`.slice(
                      0,
                      4200
                    ),
                  };
                }
              }
              return { ...r, isOfficialSgBrand: true };
            })
          );
          return enriched;
        }
      }

      // General SG nutrition search fallback
      const generalQuery = `${term} nutrition calories kJ protein carbs fat Singapore`;
      queriesUsed.push(generalQuery);
      return fetchTavilySingle(apiKey, generalQuery, {
        maxResults: searchTerms.length === 2 ? 3 : 5,
        excludeDomains: NOISY_EXCLUDE_DOMAINS,
        includeRawContent: false,
      });
    })
  );

  const seenUrls = new Set<string>();
  const combined: TavilySearchResult[] = [];
  for (const batch of settled) {
    for (const item of batch) {
      if (item.url && !seenUrls.has(item.url)) {
        seenUrls.add(item.url);
        combined.push(item);
      }
    }
  }

  return { queries: queriesUsed, results: combined };
}

async function fetchTavilySingle(
  apiKey: string,
  query: string,
  opts: {
    maxResults: number;
    includeDomains?: string[];
    excludeDomains?: string[];
    includeRawContent?: boolean;
  }
): Promise<TavilySearchResult[]> {
  const body: Record<string, unknown> = {
    query,
    search_depth: "basic",
    max_results: opts.maxResults,
    include_answer: false,
    include_raw_content: opts.includeRawContent ? "markdown" : false,
  };
  if (opts.includeDomains?.length) {
    body.include_domains = opts.includeDomains;
  }
  if (opts.excludeDomains?.length) {
    body.exclude_domains = opts.excludeDomains;
  }

  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`Tavily search failed (${res.status}): ${text.slice(0, 160)}`);
  }

  const data = (await res.json()) as {
    results?: Array<{
      title?: string;
      url?: string;
      content?: string;
      raw_content?: string | null;
      score?: number;
    }>;
  };

  return (data.results ?? [])
    .filter((r) => r.url && (r.content || r.raw_content))
    .map((r) => {
      const snippet = (r.content || "").trim();
      const tableSlice = r.raw_content
        ? extractNutritionRelevantText(r.raw_content)
        : "";
      // Combine Tavily's relevance snippet + the actual nutrition table section (if found)
      const combined =
        tableSlice && !snippet.includes(tableSlice.slice(0, 80))
          ? `${snippet}\n\n--- Extracted Nutrition Section ---\n${tableSlice}`
          : snippet || tableSlice;

      return {
        title: r.title || r.url!,
        url: r.url!,
        content: combined.slice(0, 3800),
        score: Number(r.score ?? 0),
      };
    });
}

/**
 * Extracts the actual nutrition table / kJ / kcal / macro section from a markdown page,
 * skipping top navigation menus (e.g. "Calorie Counters" nav links).
 */
function extractNutritionRelevantText(markdown: string): string {
  const cleaned = markdown.replace(/\r/g, "");

  // 1. Prefer concrete numeric Energy / kJ / kcal or Nutrition Panel patterns
  const patterns = [
    /\b\d[\d,.]*\s*(?:kj|kcal)\b/i,
    /nutritional?\s+(?:information|info|facts|panel|values)/i,
    /\benergy\b[\s\S]{0,200}\bprotein\b/i,
    /\bprotein\b[\s\S]{0,120}\bcarb/i,
  ];

  for (const regex of patterns) {
    const match = cleaned.match(regex);
    if (match && match.index !== undefined) {
      const start = Math.max(0, match.index - 450);
      return cleaned.slice(start, start + 3000);
    }
  }

  return "";
}

/**
 * Directly fetches an official SG brand page (short timeout) and strips HTML into clean
 * nutrition-preserving text, keeping size labels (e.g., Original / Medium / Kids) intact.
 */
async function fetchOfficialPageNutrition(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; MakanMacrosSG/1.0; +https://makanmacros.sg)",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (!res.ok) return null;
    const html = await res.text();

    // Preserve useful size-tab class markers (like "orig info-table", "med info-table", "kid info-table")
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(
        /<div[^>]*class=["'][^"']*\b(orig|original|med|medium|kid|kids|large|regular|small)\b[^"']*info-table[^"']*["'][^>]*>/gi,
        "\n[SIZE: $1]\n"
      )
      .replace(/<\/(li|tr|div|p|h[1-6])>/gi, "\n")
      .replace(/<\/(td|th)>/gi, " | ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/[ \t]+/g, " ")
      .replace(/\n\s*\n+/g, "\n")
      .trim();

    const extracted = extractNutritionRelevantText(text);
    return extracted || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
