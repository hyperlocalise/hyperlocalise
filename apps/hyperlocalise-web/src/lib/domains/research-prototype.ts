/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */

export const DOMAIN_RESEARCH_SURFACES = [
  "keywords",
  "overview",
  "ranks",
  "brand",
  "prompts",
  "search-console",
  "audit",
] as const;

export type DomainResearchSurface = (typeof DOMAIN_RESEARCH_SURFACES)[number];

export type DomainResearchNavId = DomainResearchSurface;

export type DomainResearchStatus = "verified" | "pending_verification";

export type DomainResearchDevice = "desktop" | "mobile";

export type KeywordIntent = "informational" | "commercial" | "transactional" | "navigational";

export type BrandEngine = "chatgpt" | "claude" | "gemini" | "perplexity";

export type BrandSentiment = "positive" | "mixed" | "negative";

export type DomainResearchMarket = {
  id: string;
  location: string;
  language: string;
  /** The language and the country, which gives its flag. */
  locale: string;
  label: string;
  locationCode: number;
};

export const DEFAULT_DOMAIN_RESEARCH_MARKET_IDS = [
  "france-fr",
  "germany-de",
  "japan-ja",
  "vietnam-vi",
] as const;

export type DomainResearchDomain = {
  id: string;
  domainKey: string;
  domainSlug?: string;
  sourceUrl: string;
  localisationAuditId?: string | null;
  locales: DomainResearchMarket[];
  status: DomainResearchStatus;
  keywordCount: number;
  keywordCountLabel: string | null;
  traffic: number;
  trafficLabel: string | null;
  score: number | null;
  trackedCount: number;
  aiMentions: number;
};

export type KeywordIdea = {
  id: string;
  keyword: string;
  volume: number;
  kd: number;
  cpc: number;
  intent: KeywordIntent;
  marketId?: string;
  competition?: number;
  monthlySearches?: { month: string; volume: number }[];
  capturedAt?: string;
};

export type RankRow = {
  id: string;
  keyword: string;
  position: number | null;
  previousPosition: number | null;
  url: string;
  volume: number;
  marketId?: string;
  device?: DomainResearchDevice;
};

export type OverviewKeywordRow = {
  id: string;
  keyword: string;
  position: number;
  volume: number;
  traffic: number;
};

export type OverviewPageRow = {
  id: string;
  path: string;
  keywords: number;
  traffic: number;
};

export type BrandCompetitor = {
  id: string;
  name: string;
  mentions: number;
  sentiment: BrandSentiment;
};

export type PromptEngineResult = {
  engine: BrandEngine;
  mentioned: boolean;
  excerpt: string;
};

export type SerpResult = {
  position: number;
  title: string;
  url: string;
  snippet: string;
  isOwn?: boolean;
};

export type DomainResearchCatalog = {
  domain: DomainResearchDomain;
  market: DomainResearchMarket;
  keywords: KeywordIdea[];
  ranks: RankRow[];
  overviewKeywords: OverviewKeywordRow[];
  overviewPages: OverviewPageRow[];
  competitors: BrandCompetitor[];
  engineMentions: Record<BrandEngine, number>;
  prompt: string;
  promptResults: PromptEngineResult[];
  serpByKeywordId: Record<string, SerpResult[]>;
  cpcCurrency: string;
  serpCapturedAtByKeywordId: Record<string, string>;
};

export const DOMAIN_RESEARCH_MARKETS: DomainResearchMarket[] = [
  {
    id: "france-fr",
    location: "France",
    language: "fr",
    locale: "fr-FR",
    label: "French (France)",
    locationCode: 2250,
  },
  {
    id: "germany-de",
    location: "Germany",
    language: "de",
    locale: "de-DE",
    label: "German (Germany)",
    locationCode: 2276,
  },
  {
    id: "japan-ja",
    location: "Japan",
    language: "ja",
    locale: "ja-JP",
    label: "Japanese (Japan)",
    locationCode: 2392,
  },
  {
    id: "vietnam-vi",
    location: "Vietnam",
    language: "vi",
    locale: "vi-VN",
    label: "Vietnamese (Vietnam)",
    locationCode: 2704,
  },
  {
    id: "united-states-en",
    location: "United States",
    language: "en",
    locale: "en-US",
    label: "English (United States)",
    locationCode: 2840,
  },
  {
    id: "united-kingdom-en",
    location: "United Kingdom",
    language: "en",
    locale: "en-GB",
    label: "English (United Kingdom)",
    locationCode: 2826,
  },
  {
    id: "australia-en",
    location: "Australia",
    language: "en",
    locale: "en-AU",
    label: "English (Australia)",
    locationCode: 2036,
  },
  {
    id: "india-en",
    location: "India",
    language: "en",
    locale: "en-IN",
    label: "English (India)",
    locationCode: 2356,
  },
  {
    id: "spain-es",
    location: "Spain",
    language: "es",
    locale: "es-ES",
    label: "Spanish (Spain)",
    locationCode: 2724,
  },
  {
    id: "mexico-es",
    location: "Mexico",
    language: "es",
    locale: "es-MX",
    label: "Spanish (Mexico)",
    locationCode: 2484,
  },
  {
    id: "canada-fr",
    location: "Canada",
    language: "fr",
    locale: "fr-CA",
    label: "French (Canada)",
    locationCode: 2124,
  },
  {
    id: "italy-it",
    location: "Italy",
    language: "it",
    locale: "it-IT",
    label: "Italian (Italy)",
    locationCode: 2380,
  },
  {
    id: "brazil-pt",
    location: "Brazil",
    language: "pt",
    locale: "pt-BR",
    label: "Portuguese (Brazil)",
    locationCode: 2076,
  },
  {
    id: "portugal-pt",
    location: "Portugal",
    language: "pt",
    locale: "pt-PT",
    label: "Portuguese (Portugal)",
    locationCode: 2620,
  },
  {
    id: "netherlands-nl",
    location: "Netherlands",
    language: "nl",
    locale: "nl-NL",
    label: "Dutch (Netherlands)",
    locationCode: 2528,
  },
  {
    id: "sweden-sv",
    location: "Sweden",
    language: "sv",
    locale: "sv-SE",
    label: "Swedish (Sweden)",
    locationCode: 2752,
  },
  {
    id: "denmark-da",
    location: "Denmark",
    language: "da",
    locale: "da-DK",
    label: "Danish (Denmark)",
    locationCode: 2208,
  },
  {
    id: "norway-nb",
    location: "Norway",
    language: "nb",
    locale: "nb-NO",
    label: "Norwegian (Norway)",
    locationCode: 2578,
  },
  {
    id: "finland-fi",
    location: "Finland",
    language: "fi",
    locale: "fi-FI",
    label: "Finnish (Finland)",
    locationCode: 2246,
  },
  {
    id: "poland-pl",
    location: "Poland",
    language: "pl",
    locale: "pl-PL",
    label: "Polish (Poland)",
    locationCode: 2616,
  },
  {
    id: "czechia-cs",
    location: "Czechia",
    language: "cs",
    locale: "cs-CZ",
    label: "Czech (Czechia)",
    locationCode: 2203,
  },
  {
    id: "hungary-hu",
    location: "Hungary",
    language: "hu",
    locale: "hu-HU",
    label: "Hungarian (Hungary)",
    locationCode: 2348,
  },
  {
    id: "romania-ro",
    location: "Romania",
    language: "ro",
    locale: "ro-RO",
    label: "Romanian (Romania)",
    locationCode: 2642,
  },
  {
    id: "greece-el",
    location: "Greece",
    language: "el",
    locale: "el-GR",
    label: "Greek (Greece)",
    locationCode: 2300,
  },
  {
    id: "turkey-tr",
    location: "Türkiye",
    language: "tr",
    locale: "tr-TR",
    label: "Turkish (Türkiye)",
    locationCode: 2792,
  },
  {
    id: "russia-ru",
    location: "Russia",
    language: "ru",
    locale: "ru-RU",
    label: "Russian (Russia)",
    locationCode: 2643,
  },
  {
    id: "ukraine-uk",
    location: "Ukraine",
    language: "uk",
    locale: "uk-UA",
    label: "Ukrainian (Ukraine)",
    locationCode: 2804,
  },
  {
    id: "saudi-arabia-ar",
    location: "Saudi Arabia",
    language: "ar",
    locale: "ar-SA",
    label: "Arabic (Saudi Arabia)",
    locationCode: 2682,
  },
  {
    id: "israel-he",
    location: "Israel",
    language: "he",
    locale: "he-IL",
    label: "Hebrew (Israel)",
    locationCode: 2376,
  },
  {
    id: "iran-fa",
    location: "Iran",
    language: "fa",
    locale: "fa-IR",
    label: "Persian (Iran)",
    locationCode: 2364,
  },
  {
    id: "bangladesh-bn",
    location: "Bangladesh",
    language: "bn",
    locale: "bn-BD",
    label: "Bengali (Bangladesh)",
    locationCode: 2050,
  },
  {
    id: "indonesia-id",
    location: "Indonesia",
    language: "id",
    locale: "id-ID",
    label: "Indonesian (Indonesia)",
    locationCode: 2360,
  },
  {
    id: "malaysia-ms",
    location: "Malaysia",
    language: "ms",
    locale: "ms-MY",
    label: "Malay (Malaysia)",
    locationCode: 2458,
  },
  {
    id: "thailand-th",
    location: "Thailand",
    language: "th",
    locale: "th-TH",
    label: "Thai (Thailand)",
    locationCode: 2764,
  },
  {
    id: "philippines-fil",
    location: "Philippines",
    language: "fil",
    locale: "fil-PH",
    label: "Filipino (Philippines)",
    locationCode: 2608,
  },
  {
    id: "china-zh",
    location: "China",
    language: "zh",
    locale: "zh-CN",
    label: "Chinese (China)",
    locationCode: 2156,
  },
  {
    id: "taiwan-zh",
    location: "Taiwan",
    language: "zh",
    locale: "zh-TW",
    label: "Chinese (Taiwan)",
    locationCode: 2158,
  },
  {
    id: "hong-kong-zh",
    location: "Hong Kong",
    language: "zh",
    locale: "zh-HK",
    label: "Chinese (Hong Kong)",
    locationCode: 2344,
  },
  {
    id: "south-korea-ko",
    location: "South Korea",
    language: "ko",
    locale: "ko-KR",
    label: "Korean (South Korea)",
    locationCode: 2410,
  },
];

const FRANCE_FR = DOMAIN_RESEARCH_MARKETS[0]!;
const GERMANY_DE = DOMAIN_RESEARCH_MARKETS[1]!;
const JAPAN_JA = DOMAIN_RESEARCH_MARKETS[2]!;
const VIETNAM_VI = DOMAIN_RESEARCH_MARKETS[3]!;

const HYPERLOCALISE_KEYWORDS: KeywordIdea[] = [
  {
    competition: 0.28,
    monthlySearches: [
      { month: "2025-09", volume: 6600 },
      { month: "2025-10", volume: 7200 },
      { month: "2025-11", volume: 8100 },
      { month: "2025-12", volume: 5900 },
      { month: "2026-01", volume: 7400 },
      { month: "2026-02", volume: 8100 },
      { month: "2026-03", volume: 9900 },
      { month: "2026-04", volume: 9100 },
      { month: "2026-05", volume: 8800 },
      { month: "2026-06", volume: 8100 },
      { month: "2026-07", volume: 7600 },
      { month: "2026-08", volume: 8100 },
    ],
    id: "kw-traduction-automatique",
    keyword: "traduction automatique",
    volume: 8100,
    kd: 41,
    cpc: 1.2,
    intent: "commercial",
  },
  {
    id: "kw-logiciel-de-traduction",
    keyword: "logiciel de traduction",
    volume: 5400,
    kd: 48,
    cpc: 2.1,
    intent: "commercial",
  },
  {
    id: "kw-traduire-un-site-web",
    keyword: "traduire un site web",
    volume: 3600,
    kd: 35,
    cpc: 1.8,
    intent: "commercial",
  },
  {
    id: "kw-localisation-de-logiciel",
    keyword: "localisation de logiciel",
    volume: 2900,
    kd: 39,
    cpc: 3.4,
    intent: "commercial",
  },
  {
    id: "kw-traduction-ia",
    keyword: "traduction IA",
    volume: 4400,
    kd: 44,
    cpc: 1.65,
    intent: "commercial",
  },
  {
    id: "kw-gestion-terminologique",
    keyword: "gestion terminologique",
    volume: 880,
    kd: 28,
    cpc: 4.2,
    intent: "informational",
  },
  {
    id: "kw-api-de-traduction",
    keyword: "API de traduction",
    volume: 1600,
    kd: 52,
    cpc: 5.1,
    intent: "transactional",
  },
  {
    id: "kw-memoire-de-traduction",
    keyword: "mémoire de traduction",
    volume: 2100,
    kd: 33,
    cpc: 2.8,
    intent: "informational",
  },
  {
    id: "kw-tms-traduction",
    keyword: "TMS traduction",
    volume: 720,
    kd: 31,
    cpc: 6.4,
    intent: "commercial",
  },
  {
    id: "kw-localisation-de-site-web",
    keyword: "localisation de site web",
    volume: 1900,
    kd: 37,
    cpc: 2.45,
    intent: "commercial",
  },
];

const ACME_FR_KEYWORDS: KeywordIdea[] = [
  {
    id: "kw-acme-catalogue",
    keyword: "catalogue produits France",
    volume: 2900,
    kd: 29,
    cpc: 1.1,
    intent: "commercial",
  },
  {
    id: "kw-acme-livraison",
    keyword: "livraison France",
    volume: 6600,
    kd: 46,
    cpc: 0.9,
    intent: "transactional",
  },
  {
    id: "kw-acme-support",
    keyword: "support client français",
    volume: 1200,
    kd: 22,
    cpc: 1.4,
    intent: "informational",
  },
];

const ACME_JP_KEYWORDS: KeywordIdea[] = [
  {
    id: "kw-jp-localization",
    keyword: "ソフトウェアローカライズ",
    volume: 2400,
    kd: 36,
    cpc: 3.1,
    intent: "commercial",
  },
  {
    id: "kw-jp-translation",
    keyword: "翻訳管理システム",
    volume: 1800,
    kd: 41,
    cpc: 4.6,
    intent: "commercial",
  },
  {
    id: "kw-jp-help",
    keyword: "日本語ヘルプセンター",
    volume: 980,
    kd: 24,
    cpc: 1.2,
    intent: "informational",
  },
];

const DOCS_KEYWORDS: KeywordIdea[] = [
  {
    id: "kw-vi-docs",
    keyword: "tài liệu sản phẩm tiếng Việt",
    volume: 720,
    kd: 18,
    cpc: 0.7,
    intent: "informational",
  },
  {
    id: "kw-vi-api",
    keyword: "tài liệu API",
    volume: 1600,
    kd: 27,
    cpc: 1.3,
    intent: "informational",
  },
];

const HYPERLOCALISE_SERP: SerpResult[] = [
  {
    position: 1,
    // oxlint-disable-next-line hyperlocalise/no-em-dash-copy -- a page title as a search engine shows it
    title: "Traduction automatique — Wikipédia",
    url: "https://fr.wikipedia.org/wiki/Traduction_automatique",
    snippet: "La traduction automatique est un domaine de la linguistique et de l’informatique…",
  },
  {
    position: 2,
    title: "DeepL Traduction : le meilleur traducteur au monde",
    url: "https://www.deepl.com/fr/translator",
    snippet: "Traduisez des textes et documents entiers en un instant. Qualité proche de l’humain.",
  },
  {
    position: 3,
    title: "Google Traduction",
    url: "https://translate.google.com/?hl=fr",
    snippet: "Service de traduction automatique de Google pour sites, documents et conversations.",
  },
  {
    position: 4,
    title: "SYSTRAN : solutions de traduction automatique",
    url: "https://www.systran.fr/",
    snippet: "Moteurs de traduction pour entreprises, API et workflows de localisation.",
  },
  {
    position: 22,
    // oxlint-disable-next-line hyperlocalise/no-em-dash-copy -- a page title as a search engine shows it
    title: "Hyperlocalise — localisation produit pour les équipes",
    url: "https://hyperlocalise.com/fr",
    snippet: "Recherche, traduction et publication sur le marché français, dans le même workspace.",
    isOwn: true,
  },
];

function catalogFor(
  domain: DomainResearchDomain,
  extras?: Partial<Omit<DomainResearchCatalog, "domain">>,
): DomainResearchCatalog {
  return {
    domain,
    market: extras?.market ?? domain.locales[0]!,
    keywords: [],
    ranks: [],
    overviewKeywords: [],
    overviewPages: [],
    competitors: [],
    engineMentions: {
      chatgpt: 0,
      claude: 0,
      gemini: 0,
      perplexity: 0,
    },
    prompt: "",
    promptResults: [],
    serpByKeywordId: {},
    cpcCurrency: "EUR",
    serpCapturedAtByKeywordId: {},
    ...extras,
  };
}

const HYPERLOCALISE_DOMAIN: DomainResearchDomain = {
  id: "hyperlocalise-com",
  domainKey: "hyperlocalise.com",
  sourceUrl: "https://hyperlocalise.com",
  locales: [FRANCE_FR, GERMANY_DE, VIETNAM_VI],
  status: "verified",
  keywordCount: 12400,
  keywordCountLabel: "12.4k",
  traffic: 84000,
  trafficLabel: "84k",
  score: 82,
  trackedCount: 48,
  aiMentions: 36,
};

const RESEARCH_PROTOTYPE_CATALOG: DomainResearchCatalog[] = [
  catalogFor(HYPERLOCALISE_DOMAIN, {
    keywords: HYPERLOCALISE_KEYWORDS,
    ranks: [
      {
        id: "rank-traduction-automatique",
        keyword: "traduction automatique",
        position: 22,
        previousPosition: 25,
        url: "https://hyperlocalise.com/fr",
        volume: 8100,
      },
      {
        id: "rank-logiciel-de-traduction",
        keyword: "logiciel de traduction",
        position: 8,
        previousPosition: 9,
        url: "https://hyperlocalise.com/fr/product",
        volume: 5400,
      },
      {
        id: "rank-traduction-ia",
        keyword: "traduction IA",
        position: 14,
        previousPosition: 11,
        url: "https://hyperlocalise.com/fr/blog/traduction-ia",
        volume: 4400,
      },
      {
        id: "rank-tms-traduction",
        keyword: "TMS traduction",
        position: 6,
        previousPosition: 6,
        url: "https://hyperlocalise.com/fr/product",
        volume: 720,
      },
    ],
    overviewKeywords: [
      {
        id: "ov-kw-1",
        keyword: "traduction automatique",
        position: 22,
        volume: 8100,
        traffic: 420,
      },
      {
        id: "ov-kw-2",
        keyword: "logiciel de traduction",
        position: 8,
        volume: 5400,
        traffic: 980,
      },
      {
        id: "ov-kw-3",
        keyword: "traduction IA",
        position: 14,
        volume: 4400,
        traffic: 610,
      },
      {
        id: "ov-kw-4",
        keyword: "TMS traduction",
        position: 6,
        volume: 720,
        traffic: 210,
      },
    ],
    overviewPages: [
      { id: "ov-pg-1", path: "/fr", keywords: 86, traffic: 12400 },
      { id: "ov-pg-2", path: "/fr/product", keywords: 41, traffic: 8600 },
      { id: "ov-pg-3", path: "/fr/pricing", keywords: 18, traffic: 2100 },
      { id: "ov-pg-4", path: "/fr/blog/traduction-ia", keywords: 12, traffic: 940 },
    ],
    competitors: [
      { id: "comp-phrase", name: "Phrase", mentions: 18, sentiment: "mixed" },
      { id: "comp-crowdin", name: "Crowdin", mentions: 14, sentiment: "positive" },
      { id: "comp-lokalise", name: "Lokalise", mentions: 11, sentiment: "mixed" },
      { id: "comp-smartling", name: "Smartling", mentions: 9, sentiment: "positive" },
      { id: "comp-deepl", name: "DeepL", mentions: 22, sentiment: "positive" },
    ],
    engineMentions: {
      chatgpt: 42,
      claude: 38,
      gemini: 12,
      perplexity: 29,
    },
    prompt: "meilleur outil de localisation pour une équipe produit",
    promptResults: [
      {
        engine: "chatgpt",
        mentioned: true,
        excerpt:
          "Hyperlocalise appears among tools for product teams that need research and translation in one workspace.",
      },
      {
        engine: "claude",
        mentioned: true,
        excerpt:
          "For French-market localisation, Hyperlocalise is listed next to Crowdin and Phrase for product orgs.",
      },
      {
        engine: "gemini",
        mentioned: false,
        excerpt: "Answers focus on Phrase, Crowdin, and Smartling. Hyperlocalise is not named.",
      },
      {
        engine: "perplexity",
        mentioned: true,
        excerpt:
          "Cites Hyperlocalise for domain-scoped keyword research tied to a market and language.",
      },
    ],
    serpByKeywordId: {
      "kw-traduction-automatique": HYPERLOCALISE_SERP,
    },
  }),
  catalogFor(HYPERLOCALISE_DOMAIN, {
    market: VIETNAM_VI,
    keywords: [
      {
        id: "kw-dich-tu-dong",
        keyword: "dịch tự động",
        volume: 2400,
        kd: 28,
        cpc: 0.6,
        intent: "commercial",
      },
    ],
    ranks: [
      {
        id: "rank-dich-tu-dong",
        keyword: "dịch tự động",
        position: 11,
        previousPosition: 14,
        url: "https://hyperlocalise.com/vi",
        volume: 2400,
      },
    ],
    overviewKeywords: [
      {
        id: "ov-vi-1",
        keyword: "dịch tự động",
        position: 11,
        volume: 2400,
        traffic: 180,
      },
    ],
    overviewPages: [{ id: "ov-vi-home", path: "/vi", keywords: 22, traffic: 1600 }],
  }),
  catalogFor(
    {
      id: "acme-fr",
      domainKey: "acme.fr",
      sourceUrl: "https://acme.fr",
      locales: [FRANCE_FR],
      status: "verified",
      keywordCount: 6100,
      keywordCountLabel: "6.1k",
      traffic: 29000,
      trafficLabel: "29k",
      score: 71,
      trackedCount: 22,
      aiMentions: 11,
    },
    {
      keywords: ACME_FR_KEYWORDS,
      ranks: [
        {
          id: "rank-acme-livraison",
          keyword: "livraison France",
          position: 4,
          previousPosition: 7,
          url: "https://acme.fr/livraison",
          volume: 6600,
        },
      ],
      overviewKeywords: [
        {
          id: "ov-acme-1",
          keyword: "livraison France",
          position: 4,
          volume: 6600,
          traffic: 1800,
        },
      ],
      overviewPages: [{ id: "ov-acme-home", path: "/", keywords: 54, traffic: 9100 }],
      competitors: [
        { id: "comp-fnac", name: "Fnac", mentions: 8, sentiment: "mixed" },
        { id: "comp-cdiscount", name: "Cdiscount", mentions: 6, sentiment: "negative" },
      ],
      engineMentions: {
        chatgpt: 18,
        claude: 9,
        gemini: 4,
        perplexity: 7,
      },
      prompt: "meilleure boutique acme en France",
      promptResults: [
        {
          engine: "chatgpt",
          mentioned: true,
          excerpt: "acme.fr is named as the French storefront.",
        },
        {
          engine: "claude",
          mentioned: false,
          excerpt: "Recommends marketplaces instead of the branded domain.",
        },
        {
          engine: "gemini",
          mentioned: false,
          excerpt: "No branded mention in the sampled answer.",
        },
        {
          engine: "perplexity",
          mentioned: true,
          excerpt: "Links to acme.fr for shipping and support in French.",
        },
      ],
    },
  ),
  catalogFor({
    id: "help-acme-com",
    domainKey: "help.acme.com",
    sourceUrl: "https://help.acme.com",
    locales: [GERMANY_DE],
    status: "pending_verification",
    keywordCount: 0,
    keywordCountLabel: null,
    traffic: 0,
    trafficLabel: null,
    score: null,
    trackedCount: 0,
    aiMentions: 0,
  }),
  catalogFor(
    {
      id: "acme-jp",
      domainKey: "acme.jp",
      sourceUrl: "https://acme.jp",
      locales: [JAPAN_JA],
      status: "verified",
      keywordCount: 8600,
      keywordCountLabel: "8.6k",
      traffic: 41000,
      trafficLabel: "41k",
      score: 77,
      trackedCount: 31,
      aiMentions: 19,
    },
    {
      keywords: ACME_JP_KEYWORDS,
      ranks: [
        {
          id: "rank-jp-tms",
          keyword: "翻訳管理システム",
          position: 11,
          previousPosition: 13,
          url: "https://acme.jp/product",
          volume: 1800,
        },
      ],
      overviewKeywords: [
        {
          id: "ov-jp-1",
          keyword: "翻訳管理システム",
          position: 11,
          volume: 1800,
          traffic: 340,
        },
      ],
      overviewPages: [{ id: "ov-jp-home", path: "/", keywords: 63, traffic: 15200 }],
      competitors: [{ id: "comp-phrase-jp", name: "Phrase", mentions: 12, sentiment: "positive" }],
      engineMentions: {
        chatgpt: 24,
        claude: 21,
        gemini: 16,
        perplexity: 14,
      },
      prompt: "日本向けのローカライズツール",
      promptResults: [
        {
          engine: "chatgpt",
          mentioned: true,
          excerpt: "acme.jp is listed for Japanese product localisation.",
        },
        {
          engine: "claude",
          mentioned: true,
          excerpt: "Names acme.jp among Japan-market localisation stacks.",
        },
        {
          engine: "gemini",
          mentioned: true,
          excerpt: "Includes acme.jp in a shortlist of JP help centers.",
        },
        {
          engine: "perplexity",
          mentioned: false,
          excerpt: "Cites Phrase and Crowdin only.",
        },
      ],
    },
  ),
  catalogFor(
    {
      id: "docs-acme-com",
      domainKey: "docs.acme.com",
      sourceUrl: "https://docs.acme.com",
      locales: [VIETNAM_VI],
      status: "verified",
      keywordCount: 2400,
      keywordCountLabel: "2.4k",
      traffic: 11000,
      trafficLabel: "11k",
      score: 64,
      trackedCount: 0,
      aiMentions: 4,
    },
    {
      keywords: DOCS_KEYWORDS,
      overviewKeywords: [
        {
          id: "ov-docs-1",
          keyword: "tài liệu API",
          position: 9,
          volume: 1600,
          traffic: 280,
        },
      ],
      overviewPages: [{ id: "ov-docs-home", path: "/vi", keywords: 19, traffic: 2400 }],
      competitors: [{ id: "comp-readme", name: "ReadMe", mentions: 5, sentiment: "mixed" }],
      engineMentions: {
        chatgpt: 8,
        claude: 6,
        gemini: 3,
        perplexity: 5,
      },
      prompt: "tài liệu sản phẩm tiếng Việt tốt nhất",
      promptResults: [
        {
          engine: "chatgpt",
          mentioned: false,
          excerpt: "Points to generic documentation hosts.",
        },
        {
          engine: "claude",
          mentioned: true,
          excerpt: "Mentions docs.acme.com for Vietnamese product docs.",
        },
        {
          engine: "gemini",
          mentioned: false,
          excerpt: "No branded mention.",
        },
        {
          engine: "perplexity",
          mentioned: false,
          excerpt: "No branded mention.",
        },
      ],
    },
  ),
  catalogFor({
    id: "shop-acme-de",
    domainKey: "shop.acme.de",
    sourceUrl: "https://shop.acme.de",
    locales: [GERMANY_DE],
    status: "pending_verification",
    keywordCount: 0,
    keywordCountLabel: null,
    traffic: 0,
    trafficLabel: null,
    score: null,
    trackedCount: 0,
    aiMentions: 0,
  }),
];

const RESEARCH_PROTOTYPE_DOMAINS = new Map<string, DomainResearchDomain>();
const RESEARCH_PROTOTYPE_CATALOGS = new Map<string, Map<string, DomainResearchCatalog>>();

for (const catalog of RESEARCH_PROTOTYPE_CATALOG) {
  if (!RESEARCH_PROTOTYPE_DOMAINS.has(catalog.domain.id)) {
    RESEARCH_PROTOTYPE_DOMAINS.set(catalog.domain.id, catalog.domain);
  }
  const catalogsByLocale =
    RESEARCH_PROTOTYPE_CATALOGS.get(catalog.domain.id) ?? new Map<string, DomainResearchCatalog>();
  catalogsByLocale.set(catalog.market.id, catalog);
  RESEARCH_PROTOTYPE_CATALOGS.set(catalog.domain.id, catalogsByLocale);
}

export function isDomainResearchSurface(value: string): value is DomainResearchSurface {
  return (DOMAIN_RESEARCH_SURFACES as readonly string[]).includes(value);
}

export function listResearchPrototypeDomains(): DomainResearchDomain[] {
  return [...RESEARCH_PROTOTYPE_DOMAINS.values()];
}

export function getResearchPrototypeDomain(linkedDomainId: string): DomainResearchDomain | null {
  return RESEARCH_PROTOTYPE_DOMAINS.get(linkedDomainId) ?? null;
}

export function getResearchPrototypeCatalog(
  linkedDomainId: string,
  localeId?: string,
): DomainResearchCatalog | null {
  const catalogsByLocale = RESEARCH_PROTOTYPE_CATALOGS.get(linkedDomainId);
  if (!catalogsByLocale) return null;
  if (localeId) return catalogsByLocale.get(localeId) ?? null;
  const domain = RESEARCH_PROTOTYPE_DOMAINS.get(linkedDomainId);
  return domain ? (catalogsByLocale.get(domain.locales[0]!.id) ?? null) : null;
}

export function resolveDomainLocale(domain: DomainResearchDomain, localeId: string | null) {
  return domain.locales.find((locale) => locale.id === localeId) ?? domain.locales[0]!;
}

export function isResearchPrototypeDomain(linkedDomainId: string): boolean {
  return RESEARCH_PROTOTYPE_DOMAINS.has(linkedDomainId);
}

export function getResearchMarket(marketId: string): DomainResearchMarket | undefined {
  return DOMAIN_RESEARCH_MARKETS.find((market) => market.id === marketId);
}

export function filterCatalogForLocale(
  catalog: DomainResearchCatalog,
  localeId: string,
): DomainResearchCatalog {
  const market = getResearchMarket(localeId) ?? catalog.market;
  const matchesLocale = (marketId: string | undefined) =>
    (marketId ?? catalog.market.id) === localeId;
  const keywords = catalog.keywords.filter((keyword) => matchesLocale(keyword.marketId));
  const ranks = catalog.ranks.filter((row) => matchesLocale(row.marketId));
  const keywordIds = new Set(keywords.map((keyword) => keyword.id));
  const rankIds = new Set(ranks.map((row) => row.id));
  return {
    ...catalog,
    market,
    keywords,
    ranks,
    overviewKeywords: catalog.overviewKeywords.filter((row) => rankIds.has(row.id)),
    overviewPages: catalog.overviewPages.filter((row) => rankIds.has(row.id)),
    serpByKeywordId: Object.fromEntries(
      Object.entries(catalog.serpByKeywordId).filter(([id]) => keywordIds.has(id)),
    ),
  };
}

export function isLiveDomainResearchId(linkedDomainId: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    linkedDomainId,
  );
}

export function researchLocalesForMarketIds(marketIds: readonly string[]) {
  return marketIds
    .map((marketId) => getResearchMarket(marketId))
    .filter((market): market is DomainResearchMarket => Boolean(market));
}

export function linkedDomainToResearchDomain(input: {
  id: string;
  domainKey: string;
  domainSlug?: string;
  sourceUrl: string;
  localisationAuditId?: string | null;
  status: string;
  auditScore: number | null;
  marketIds?: string[];
}): DomainResearchDomain {
  const locales =
    input.marketIds === undefined
      ? DEFAULT_DOMAIN_RESEARCH_MARKET_IDS.map((marketId) => getResearchMarket(marketId)!).filter(
          (market): market is DomainResearchMarket => Boolean(market),
        )
      : researchLocalesForMarketIds(input.marketIds);
  return {
    id: input.id,
    domainKey: input.domainKey,
    domainSlug: input.domainSlug,
    sourceUrl: input.sourceUrl,
    localisationAuditId: input.localisationAuditId,
    locales,
    status: input.status === "verified" ? "verified" : "pending_verification",
    keywordCount: 0,
    keywordCountLabel: null,
    traffic: 0,
    trafficLabel: null,
    score: input.auditScore,
    trackedCount: 0,
    aiMentions: 0,
  };
}

export const DOMAIN_RESEARCH_VERIFY_RECORD = {
  host: "_hyperlocalise-verify",
  type: "TXT",
  value: "hl-verify=demo",
} as const;
