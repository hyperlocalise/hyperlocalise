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
import type {
  UxAudit,
  UxAuditCapture,
  UxAuditFinding,
  UxAuditMarket,
  UxAuditMarketRun,
  UxAuditVisit,
} from "./ux-audit";

const country = (id: string, name: string, ...languages: string[]): UxAuditMarket => ({
  id,
  name,
  languages,
});

const japan = country("jp", "Japan", "ja");
const southKorea = country("kr", "South Korea", "ko");
const vietnam = country("vn", "Vietnam", "vi");
const singapore = country("sg", "Singapore", "en", "zh");
const germany = country("de", "Germany", "de");
const brazil = country("br", "Brazil", "pt");

export const storyMarkets: UxAuditMarket[] = [
  country("au", "Australia", "en"),
  brazil,
  country("ca", "Canada", "en", "fr"),
  country("fr", "France", "fr"),
  germany,
  country("in", "India", "hi", "en"),
  country("id", "Indonesia", "id"),
  country("it", "Italy", "it"),
  japan,
  country("mx", "Mexico", "es"),
  country("nl", "Netherlands", "nl"),
  country("pl", "Poland", "pl"),
  singapore,
  southKorea,
  country("es", "Spain", "es"),
  country("ch", "Switzerland", "de", "fr", "it"),
  country("ae", "United Arab Emirates", "ar"),
  vietnam,
];

const PAGE_WIDTH = 390;
const PAGE_HEIGHT = 845;
const BRAND = "#0f766e";

function phonePage(content: string): UxAuditCapture {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_WIDTH}" height="${PAGE_HEIGHT}" font-family="Inter, Arial, 'Noto Sans CJK JP', 'Noto Sans CJK KR', sans-serif" fill="#1a1a2e"><rect width="100%" height="100%" fill="#fff"/><circle cx="29" cy="31" r="9" fill="${BRAND}"/><circle cx="41" cy="31" r="9" fill="#f59e0b"/><text x="58" y="37" font-size="17" font-weight="700">Tandem</text><path d="M344 26h24M344 36h24" stroke="#1a1a2e" stroke-width="2"/><path d="M0 61h390" stroke="#e7e7ee"/>${content}</svg>`;
  return {
    url: `data:image/svg+xml,${encodeURIComponent(svg)}`,
    width: PAGE_WIDTH,
    height: PAGE_HEIGHT,
  };
}

type PricingText = {
  title: string;
  subtitle: string;
  monthly: string;
  yearly: string;
  prices: [string, string];
  period: string;
  features: string[];
  button: string;
};

/** A made-up pricing page on a phone, so that stories need no network. */
function pricingPage(text: PricingText) {
  const { title, subtitle, monthly, yearly, prices, period, features, button } = text;
  const price = (value: string, y: number) =>
    `<text x="43" y="${y}" font-size="38" font-weight="800">${value}<tspan dx="10" font-size="15" font-weight="400" fill="#6b6b80">${period}</tspan></text>`;
  return phonePage(
    `<text x="20" y="114" font-size="25" font-weight="700">${title}</text><text x="20" y="150" font-size="15" fill="#5a5a70">${subtitle}</text>
<rect x="20" y="176" width="350" height="46" rx="10" fill="#f1f1f7"/><rect x="24" y="180" width="171" height="38" rx="7" fill="#fff"/><text x="109" y="205" font-size="15" font-weight="600" text-anchor="middle">${monthly}</text><text x="282" y="205" font-size="15" fill="#5a5a70" text-anchor="middle">${yearly}</text>
<rect x="20" y="244" width="350" height="336" rx="14" fill="#fff" stroke="${BRAND}" stroke-width="2"/><text x="43" y="290" font-size="20" font-weight="700">Pro</text>${price(prices[0], 340)}
${features.map((feature, index) => `<path d="M45 ${381 + index * 32}l4 4 7-9" fill="none" stroke="${BRAND}" stroke-width="2"/><text x="69" y="${386 + index * 32}" font-size="15">${feature}</text>`).join("")}
<rect x="43" y="506" width="304" height="52" rx="10" fill="${BRAND}"/><text x="195" y="538" font-size="16" font-weight="700" fill="#fff" text-anchor="middle">${button}</text>
<rect x="20" y="598" width="350" height="128" rx="14" fill="#fff" stroke="#e7e7ee" stroke-width="2"/><text x="43" y="644" font-size="20" font-weight="700">Team</text>${price(prices[1], 694)}`,
  );
}

const PRICE = { x: 0.105, y: 0.357, width: 0.79, height: 0.062 };
const TITLE = { x: 0.035, y: 0.1, width: 0.9, height: 0.09 };

const PAGES = {
  japan: pricingPage({
    title: "チームに合ったプランを選ぶ",
    subtitle: "いつでも変更・解約できます。",
    monthly: "月払い",
    yearly: "年払い −20%",
    prices: ["US$12", "US$29"],
    period: "/ 月",
    features: ["ノートとページが無制限", "90日間の変更履歴", "PDF内の検索", "メンバー10名まで"],
    button: "Proプランを選ぶ",
  }),
  singapore: pricingPage({
    title: "Choose a plan for your team",
    subtitle: "Change or cancel at any time.",
    monthly: "Monthly",
    yearly: "Yearly −20%",
    prices: ["S$16", "S$39"],
    period: "/ month",
    features: ["Unlimited notes", "90 days of history", "Search in PDFs", "Up to 10 members"],
    button: "Choose Pro",
  }),
  brazil: pricingPage({
    title: "Choose a plan for your team",
    subtitle: "Mude ou cancele quando quiser.",
    monthly: "Mensal",
    yearly: "Anual −20%",
    prices: ["R$ 59", "R$ 149"],
    period: "/ mês",
    features: ["Unlimited notes", "90 days of history", "Busca em PDFs", "Até 10 membros"],
    button: "Escolher o Pro",
  }),
  germany: pricingPage({
    title: "Der passende Tarif",
    subtitle: "Jederzeit änderbar oder kündbar.",
    monthly: "Monatlich",
    yearly: "Jährlich −20%",
    prices: ["11 €", "27 €"],
    period: "/ Monat",
    features: ["Unbegrenzte Notizen", "90 Tage Verlauf", "Suche in PDFs", "Bis zu 10 Mitglieder"],
    button: "Pro wählen",
  }),
  southKorea: pricingPage({
    title: "팀에 맞는 요금제 선택",
    subtitle: "언제든지 변경하거나 해지하세요.",
    monthly: "월간",
    yearly: "연간 −20%",
    prices: ["₩15,900", "₩38,900"],
    period: "/ 월",
    features: ["무제한 노트", "90일 변경 기록", "PDF 검색", "멤버 최대 10명"],
    button: "Pro 선택",
  }),
};

const SITE = "https://tandemnotes.example";

const visit = (
  city: string,
  language: string,
  timeZone: string,
  more: Partial<UxAuditVisit>,
): UxAuditVisit => ({
  at: "2026-12-26T10:12:00Z",
  city,
  language,
  timeZone,
  deviceName: "Pixel 9",
  response: "200, text/html",
  loadMs: 2100,
  element: null,
  found: null,
  expected: null,
  ...more,
});

const base = {
  page: "pricing",
  devices: ["phone", "desktop"],
  isNew: false,
  dismissed: false,
  issues: [],
  region: null,
  captureNote: null,
  comparison: null,
} as const satisfies Partial<UxAuditFinding>;

const japanPrices: UxAuditFinding = {
  ...base,
  id: "japan-prices",
  problemId: "japan-prices",
  title: "Prices show in US dollars",
  headline: "Japan sees prices in US dollars",
  reason: "Visitors there expect yen, like ¥1,980.",
  advice: "Show prices in yen for visitors from Japan, without decimals and with tax included.",
  pageUrl: `${SITE}/ja/pricing`,
  impact: 9,
  confidence: 9,
  ease: 6,
  capture: PAGES.japan,
  region: PRICE,
  captureNote: "Prices are in US dollars",
  comparison: {
    marketName: singapore.name,
    capture: PAGES.singapore,
    note: "Prices are in Singapore dollars",
  },
  visit: visit("Tokyo", "ja-JP", "Asia/Tokyo", {
    element: "#plans .price",
    found: "US$12",
    expected: "¥1,980",
  }),
};

const brazilEnglish: UxAuditFinding = {
  ...base,
  id: "brazil-english",
  problemId: "brazil-english",
  title: "Pricing page is partly in English",
  headline: "Brazil sees a pricing page that is partly in English",
  reason: "The title and two of the features aren’t translated, so the plan is hard to compare.",
  advice: "Translate the title and the two features into Brazilian Portuguese.",
  pageUrl: `${SITE}/pt-br/pricing`,
  impact: 6,
  confidence: 9,
  ease: 9,
  capture: PAGES.brazil,
  region: TITLE,
  captureNote: "The title is in English",
  visit: visit("São Paulo", "pt-BR", "America/Sao_Paulo", { element: "main h1" }),
};

const germanyTax: UxAuditFinding = {
  ...base,
  id: "germany-tax",
  problemId: "germany-tax",
  title: "Prices don’t say if tax is included",
  headline: "Germany can’t see if tax is included",
  reason: "Shops in Germany show the final price, so visitors look for “inkl. MwSt.”",
  advice: "Add “inkl. MwSt.” under each price.",
  pageUrl: `${SITE}/de/pricing`,
  impact: 5,
  confidence: 8,
  ease: 9,
  capture: PAGES.germany,
  region: PRICE,
  captureNote: "Nothing about tax",
  visit: visit("Frankfurt", "de-DE", "Europe/Berlin", { expected: "inkl. MwSt." }),
};

const koreaSlow: UxAuditFinding = {
  ...base,
  id: "korea-slow",
  problemId: "korea-slow",
  title: "Pricing page takes 5.4 s on a phone",
  headline: "South Korea waits 5.4 s for the pricing page",
  reason: "The page loads two fonts from another continent before it shows any text.",
  advice: "Serve the fonts from your own site, and show the text while they load.",
  pageUrl: `${SITE}/ko/pricing`,
  devices: ["phone"],
  impact: 4,
  confidence: 9,
  ease: 3,
  capture: PAGES.southKorea,
  visit: visit("Seoul", "ko-KR", "Asia/Seoul", { loadMs: 5400 }),
};

/** What a market has besides its status and problems, in a first audit without checkout. */
const first = { checkout: null, fixed: [], previous: null } as const;

const checked = (
  market: UxAuditMarket,
  ...findings: readonly UxAuditFinding[]
): UxAuditMarketRun => ({ ...first, market, status: { code: "checked" }, findings });

export const storyFinishedAudit: UxAudit = {
  id: "audit-1",
  site: "tandemnotes.example",
  status: "finished",
  finishedAt: "2026-12-26T10:24:00Z",
  pageCount: 84,
  devices: ["phone", "desktop"],
  includesCheckout: false,
  siteVerified: true,
  nextRunAt: "2027-01-02T10:20:00Z",
  markets: [
    checked(japan, japanPrices),
    checked(southKorea, koreaSlow),
    checked(vietnam),
    checked(singapore),
    checked(germany, germanyTax),
    checked(brazil, brazilEnglish),
  ],
};

export const storySuggestedIds = storyFinishedAudit.markets.map(({ market }) => market.id);

export const storyRunningAudit: UxAudit = {
  ...storyFinishedAudit,
  status: "running",
  finishedAt: null,
  markets: [
    checked(japan, japanPrices),
    checked(singapore),
    {
      market: southKorea,
      status: { code: "checking", page: "pricing", device: "desktop" },
      findings: [],
      ...first,
    },
    {
      market: vietnam,
      status: { code: "checking", page: "home", device: "phone" },
      findings: [],
      ...first,
    },
    { market: germany, status: { code: "queued" }, findings: [], ...first },
    { market: brazil, status: { code: "queued" }, findings: [], ...first },
  ],
};

export const storyPartlyFinishedAudit: UxAudit = {
  ...storyFinishedAudit,
  id: "audit-2",
  markets: [
    checked(japan, japanPrices),
    checked(southKorea, koreaSlow),
    checked(vietnam),
    checked(germany, germanyTax),
    {
      market: singapore,
      status: { code: "not_finished", reason: "blocked", page: "pricing" },
      findings: [],
      ...first,
    },
    {
      market: brazil,
      status: { code: "not_finished", reason: "timed_out", page: null },
      findings: [],
      ...first,
    },
  ],
};

export const storyBlockedAudit: UxAudit = {
  ...storyFinishedAudit,
  id: "audit-3",
  status: "failed",
  markets: storyFinishedAudit.markets.map(({ market }) => ({
    market,
    status: { code: "not_finished", reason: "blocked", page: "home" },
    findings: [],
    ...first,
  })),
};

const koreaCards: UxAuditFinding = {
  ...base,
  id: "korea-cards",
  problemId: "korea-cards",
  isNew: true,
  title: "Only cards accepted at payment",
  headline: "South Korea can only pay by card",
  reason:
    "Many people in Korea pay with KakaoPay, Naver Pay or Toss. Without them, some will stop here.",
  advice: "Add KakaoPay, Naver Pay and Toss for customers in Korea, and list them above card.",
  page: "payment",
  pageUrl: `${SITE}/ko/checkout/payment`,
  impact: 9,
  confidence: 8,
  ease: 5,
  capture: PAGES.southKorea,
  captureNote: "Card is the only choice",
  visit: visit("Seoul", "ko-KR", "Asia/Seoul", {
    element: "form#payment .payment-methods",
    found: "1 method: card",
    expected: "KakaoPay, Naver Pay, Toss",
  }),
};

const again = (
  run: UxAuditMarketRun,
  ratings: NonNullable<UxAuditMarketRun["previous"]>["ratings"],
): UxAuditMarketRun => ({
  ...run,
  checkout: "reached_payment",
  previous: { includedCheckout: false, ratings },
});

/** A weekly audit, with the checkout for the first time. */
export const storyLaterAudit: UxAudit = {
  ...storyFinishedAudit,
  id: "audit-4",
  finishedAt: "2027-01-02T10:24:00Z",
  includesCheckout: true,
  nextRunAt: "2027-01-09T10:20:00Z",
  markets: [
    {
      ...again(checked(japan), [japanPrices]),
      fixed: [{ problemId: "japan-prices", title: japanPrices.title, page: "pricing" }],
    },
    again(checked(southKorea, koreaCards, koreaSlow), [koreaSlow]),
    { ...again(checked(vietnam), []), checkout: "needs_account" },
    again(checked(singapore), []),
    again(checked(germany, { ...germanyTax, dismissed: true }), []),
    again(
      checked(brazil, {
        ...brazilEnglish,
        issues: [
          { tracker: "linear", identifier: "ENG-12", url: "https://linear.app/acme/issue/ENG-12" },
        ],
      }),
      [brazilEnglish],
    ),
  ],
};

/** As many markets as one audit can have. */
export const storyLargeAudit: UxAudit = {
  ...storyFinishedAudit,
  id: "audit-16",
  markets: storyMarkets.slice(0, 16).map((market, index) => {
    const known = storyFinishedAudit.markets.find((run) => run.market.id === market.id);
    if (known) return known;
    return index % 3 === 0
      ? checked(market, {
          ...brazilEnglish,
          id: `${market.id}-english`,
          problemId: `${market.id}-english`,
        })
      : checked(market);
  }),
};
