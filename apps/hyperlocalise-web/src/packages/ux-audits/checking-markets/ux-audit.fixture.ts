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
import type { UxAudit, UxAuditCapture, UxAuditMarket, UxAuditMarketRun } from "./ux-audit";

export const storyMarkets: UxAuditMarket[] = [
  { id: "japan-ja", name: "Japan", locale: "ja-JP" },
  { id: "germany-de", name: "Germany", locale: "de-DE" },
  { id: "france-fr", name: "France", locale: "fr-FR" },
  { id: "brazil-pt", name: "Brazil", locale: "pt-BR" },
  { id: "vietnam-vi", name: "Vietnam", locale: "vi-VN" },
  { id: "south-korea-ko", name: "South Korea", locale: "ko-KR" },
  { id: "singapore-en", name: "Singapore", locale: "en-SG" },
  { id: "spain-es", name: "Spain", locale: "es-ES" },
  { id: "italy-it", name: "Italy", locale: "it-IT" },
  { id: "mexico-es", name: "Mexico", locale: "es-MX" },
  { id: "indonesia-id", name: "Indonesia", locale: "id-ID" },
  { id: "united-arab-emirates-ar", name: "United Arab Emirates", locale: "ar-AE" },
  { id: "poland-pl", name: "Poland", locale: "pl-PL" },
  { id: "netherlands-nl", name: "Netherlands", locale: "nl-NL" },
];

const PAGE_WIDTH = 390;
const PAGE_HEIGHT = 1100;

type PageText = {
  title: [string, string];
  text: string;
  button: string;
  plan: string;
  price: string;
  notice?: string;
};

/** A made-up pricing page on a phone, so that stories need no network. */
function pageCapture({ title, text, button, plan, price, notice }: PageText): UxAuditCapture {
  const row = (y: number, width: number) =>
    `<rect x="48" y="${y}" width="${width}" height="10" rx="5" fill="#d9dce3"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_WIDTH}" height="${PAGE_HEIGHT}" font-family="Arial, 'Noto Sans CJK JP', sans-serif" fill="#1c2333">
<rect width="100%" height="100%" fill="#fff"/>
<circle cx="36" cy="36" r="12" fill="#5b4bdb"/><text x="58" y="42" font-size="17" font-weight="700">Acme</text>
<path d="M338 30h28M338 38h28M338 46h28" stroke="#1c2333" stroke-width="2"/>
<rect y="72" width="100%" height="308" fill="#f1effc"/>
<text x="24" y="140" font-size="30" font-weight="700">${title[0]}</text><text x="24" y="178" font-size="30" font-weight="700">${title[1]}</text>
<text x="24" y="222" font-size="15" fill="#51596b">${text}</text>
<rect x="24" y="258" width="200" height="50" rx="10" fill="#5b4bdb"/><text x="124" y="289" font-size="15" font-weight="700" fill="#fff" text-anchor="middle">${button}</text>
<rect x="24" y="416" width="342" height="330" rx="16" fill="#fff" stroke="#d9dce3"/>
<text x="48" y="462" font-size="18" font-weight="700">${plan}</text><text x="48" y="514" font-size="32" font-weight="700">${price}</text>
${row(552, 240)}${row(580, 200)}${row(608, 260)}${row(636, 180)}
<rect x="48" y="676" width="294" height="46" rx="10" fill="#1c2333"/><text x="195" y="705" font-size="15" font-weight="700" fill="#fff" text-anchor="middle">${button}</text>
<rect y="800" width="100%" height="300" fill="#1c2333"/><text x="24" y="850" font-size="14" fill="#c6cad6">${notice ?? "Acme"}</text>
<rect x="24" y="884" width="180" height="10" rx="5" fill="#4a5268"/><rect x="24" y="912" width="140" height="10" rx="5" fill="#4a5268"/>
</svg>`;
  return {
    url: `data:image/svg+xml,${encodeURIComponent(svg)}`,
    width: PAGE_WIDTH,
    height: PAGE_HEIGHT,
  };
}

const PRICE = { x: 0.1, y: 0.43, width: 0.6, height: 0.055 };
const HERO = { x: 0.04, y: 0.095, width: 0.86, height: 0.085 };
const BUTTON = { x: 0.045, y: 0.228, width: 0.55, height: 0.056 };
const FOOTER = { x: 0.03, y: 0.755, width: 0.8, height: 0.03 };

const PAGES = {
  japan: pageCapture({
    title: ["チームの仕事を", "ひとつの場所で"],
    text: "すべてのプロジェクトをまとめて管理",
    button: "無料で始める",
    plan: "プロ",
    price: "$24.00 / mo",
  }),
  germany: pageCapture({
    title: ["Alle Aufgaben", "an einem Ort"],
    text: "Projekte gemeinsam planen und erledigen",
    button: "Jetzt kostenlos te…",
    plan: "Pro",
    price: "22,00 € / Monat",
  }),
  france: pageCapture({
    title: ["Tout le travail", "au même endroit"],
    text: "Planifiez vos projets en équipe",
    button: "Essai gratuit",
    plan: "Pro",
    price: "22,00 € / mois",
    notice: "Terms of service",
  }),
  brazil: pageCapture({
    title: ["All your work", "in one place"],
    text: "Planeje projetos com a sua equipe",
    button: "Teste grátis",
    plan: "Pro",
    price: "R$ 119,00 / mês",
  }),
};

const market = (id: string) => storyMarkets.find((item) => item.id === id)!;
const site = "https://acme.example";

const japan: UxAuditMarketRun = {
  market: market("japan-ja"),
  status: { code: "checked", stoppedAt: null },
  currentUrl: `${site}/ja/pricing`,
  latestCapture: PAGES.japan,
  pageUrls: [`${site}/ja`, `${site}/ja/pricing`, `${site}/ja/features`],
  findings: [
    {
      id: "japan-price",
      title: "Prices show in US dollars",
      summary:
        "The page is in Japanese, but the Pro plan costs $24.00, so visitors have to work out the price in yen.",
      advice: "Show prices in yen, without decimals, and write the period in Japanese.",
      pageUrl: `${site}/ja/pricing`,
      impact: 9,
      confidence: 9,
      ease: 6,
      capture: PAGES.japan,
      region: PRICE,
    },
    {
      id: "japan-period",
      title: "The billing period is in English",
      summary: "“/ mo” is not translated beside the price.",
      advice: "Write 月額 before the price.",
      pageUrl: `${site}/ja/pricing`,
      impact: 5,
      confidence: 8,
      ease: 9,
      capture: PAGES.japan,
      region: PRICE,
    },
  ],
};

const germany: UxAuditMarketRun = {
  market: market("germany-de"),
  status: { code: "checked", stoppedAt: null },
  currentUrl: `${site}/de/preise`,
  latestCapture: PAGES.germany,
  pageUrls: [`${site}/de`, `${site}/de/preise`],
  findings: [
    {
      id: "germany-button",
      title: "The main button is cut off",
      summary: "“Jetzt kostenlos testen” doesn't fit, so visitors can't read what the button does.",
      advice: "Let the button grow with its text, or use “Gratis testen”.",
      pageUrl: `${site}/de`,
      impact: 7,
      confidence: 8,
      ease: 8,
      capture: PAGES.germany,
      region: BUTTON,
    },
  ],
};

const france: UxAuditMarketRun = {
  market: market("france-fr"),
  status: { code: "checked", stoppedAt: null },
  currentUrl: `${site}/fr/tarifs`,
  latestCapture: PAGES.france,
  pageUrls: [`${site}/fr`, `${site}/fr/tarifs`],
  findings: [
    {
      id: "france-footer",
      title: "A link in the footer is in English",
      summary: "“Terms of service” is not translated.",
      advice: "Use “Conditions d'utilisation”.",
      pageUrl: `${site}/fr`,
      impact: 3,
      confidence: 9,
      ease: 9,
      capture: PAGES.france,
      region: FOOTER,
    },
  ],
};

const brazil: UxAuditMarketRun = {
  market: market("brazil-pt"),
  status: { code: "not_finished", reason: "timed_out" },
  currentUrl: `${site}/pt-br`,
  latestCapture: PAGES.brazil,
  pageUrls: [`${site}/pt-br`],
  findings: [
    {
      id: "brazil-title",
      title: "The headline is still in English",
      summary: "The largest text on the homepage is not translated, while the rest of the page is.",
      advice: "Translate the headline.",
      pageUrl: `${site}/pt-br`,
      impact: 8,
      confidence: 9,
      ease: 5,
      capture: PAGES.brazil,
      region: HERO,
    },
  ],
};

export const storyFinishedAudit: UxAudit = {
  id: "audit-1",
  site: "acme.example",
  status: "finished",
  siteIsVerified: false,
  markets: [germany, france, brazil, japan],
};

export const storyRunningAudit: UxAudit = {
  ...storyFinishedAudit,
  status: "running",
  markets: [
    { ...japan, findings: [] },
    { ...germany, status: { code: "checking" }, findings: [] },
    { ...france, status: { code: "checking" }, latestCapture: null, currentUrl: null },
    { ...brazil, status: { code: "queued" }, latestCapture: null, currentUrl: null },
  ],
};

/** Twelve markets, with every kind of result among them. */
export const storyLargeAudit: UxAudit = {
  ...storyFinishedAudit,
  id: "audit-12",
  siteIsVerified: true,
  markets: [
    ...storyFinishedAudit.markets,
    ...storyMarkets.slice(4, 12).map((item, index): UxAuditMarketRun => {
      const template = [germany, france][index % 2]!;
      if (item.id === "united-arab-emirates-ar") {
        return {
          market: item,
          status: { code: "not_finished", reason: "country_unavailable" },
          currentUrl: null,
          latestCapture: null,
          pageUrls: [],
          findings: [],
        };
      }
      return {
        ...template,
        market: item,
        status: { code: "checked", stoppedAt: index === 2 ? "sign_in" : null },
        findings:
          index === 3
            ? []
            : template.findings.map((finding) => ({ ...finding, id: `${item.id}-${finding.id}` })),
      };
    }),
  ],
};
