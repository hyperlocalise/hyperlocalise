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
import type { UseCaseMessageKey } from "./use-case-page-content.messages";

export type { UseCaseMessageKey } from "./use-case-page-content.messages";

export type UseCasePersona = "localisation-manager" | "international-growth" | "developer";

/**
 * Server-safe registry of use case pages. Page copy lives in `stories/<slug>.ts`
 * (client modules); this file only holds routing, audience, and SEO keywords.
 */
export type UseCasePageContent = {
  slug: string;
  scene: `/images/scenes/${string}.webp`;
  persona: UseCasePersona;
  labelKey: UseCaseMessageKey;
  /** Search terms with buying intent, used for page metadata and JSON-LD. */
  keywords: string[];
  /** Blog posts in `_posts/<locale>/` shown as further reading, most relevant first. */
  relatedPostSlugs?: string[];
};

export const useCasePages: UseCasePageContent[] = [
  {
    slug: "localisation-operations",
    scene: "/images/scenes/knotwork-ireland.webp",
    persona: "localisation-manager",
    labelKey: "localisationOperationsLabel",
    keywords: [
      "localisation operations platform",
      "localisation programme management",
      "TMS agnostic localisation",
      "translation workflow automation",
    ],
  },
  {
    slug: "localisation-quality-monitoring",
    scene: "/images/scenes/azulejo-portugal.webp",
    persona: "localisation-manager",
    labelKey: "qualityAndGuidelinesLabel",
    keywords: [
      "translation quality assurance",
      "brand guidelines translation",
      "glossary enforcement",
      "AI translation QA",
    ],
    relatedPostSlugs: ["keeping-glossary-and-brand-voice-consistent-in-images-and-video"],
  },
  {
    slug: "help-center-localisation",
    scene: "/images/scenes/delftware-netherlands.webp",
    persona: "localisation-manager",
    labelKey: "helpCenterLocalisationLabel",
    keywords: [
      "help center localisation",
      "knowledge base translation",
      "support content localisation",
      "Zendesk Intercom translation",
    ],
  },
  {
    slug: "market-entry",
    scene: "/images/scenes/nile-painting-egypt.webp",
    persona: "international-growth",
    labelKey: "marketEntryLabel",
    keywords: [
      "international market entry",
      "multilingual SEO",
      "international keyword research",
      "AI search visibility by market",
    ],
  },
  {
    slug: "marketing-localisation",
    scene: "/images/scenes/art-nouveau-france.webp",
    persona: "international-growth",
    labelKey: "globalCampaignsLabel",
    keywords: [
      "global campaign localisation",
      "marketing translation",
      "creative localisation",
      "brand-safe translation",
    ],
    relatedPostSlugs: [
      "how-to-localise-image-ads-and-social-creatives-for-every-market",
      "introducing-iris-ai-localisation-engine-for-multilingual-assets",
      "how-to-keep-brand-voice-and-terminology-consistent-across-markets",
    ],
  },
  {
    slug: "video-localisation",
    scene: "/images/scenes/lacquer-vietnam.webp",
    persona: "international-growth",
    labelKey: "videoLocalisationLabel",
    keywords: [
      "video localisation software",
      "AI dubbing software for business",
      "video translation platform",
      "AI dubbing with lip sync",
      "localise video ads",
      "subtitle and dubbing tool for marketing teams",
      "HeyGen alternative",
      "Rask AI alternative",
    ],
    relatedPostSlugs: [
      "introducing-iris-ai-localisation-engine-for-multilingual-assets",
      "keeping-glossary-and-brand-voice-consistent-in-images-and-video",
      "using-iris-from-claude-code-and-other-agents-over-mcp",
    ],
  },
  {
    slug: "ad-creative-localisation",
    scene: "/images/scenes/folk-embroidery-mexico.webp",
    persona: "international-growth",
    labelKey: "adCreativeLocalisationLabel",
    keywords: [
      "ad creative localisation software",
      "localise social media ads",
      "image ad translation tool",
      "creative localisation platform",
      "localise banner ads for international markets",
      "multilingual ad creative",
    ],
    relatedPostSlugs: [
      "how-to-localise-image-ads-and-social-creatives-for-every-market",
      "introducing-iris-ai-localisation-engine-for-multilingual-assets",
      "keeping-glossary-and-brand-voice-consistent-in-images-and-video",
    ],
  },
  {
    slug: "market-experimentation",
    scene: "/images/scenes/woodblock-japan.webp",
    persona: "international-growth",
    labelKey: "marketExperimentsLabel",
    keywords: [
      "market experimentation",
      "country A/B testing",
      "localised feature flags",
      "international growth experiments",
    ],
  },
  {
    slug: "github-release-localisation",
    scene: "/images/scenes/tidal-sphere.webp",
    persona: "developer",
    labelKey: "pullRequestLocalisationLabel",
    keywords: [
      "GitHub localisation",
      "localisation CI check",
      "i18n pull request automation",
      "continuous localisation",
    ],
    relatedPostSlugs: ["github-localisation-workflow-from-pull-request-to-multilingual-release"],
  },
  {
    slug: "localisation-cli-and-api",
    scene: "/images/scenes/ink-wash-china.webp",
    persona: "developer",
    labelKey: "cliAndApiLabel",
    keywords: ["localisation CLI", "translation API", "i18n file sync", "localisation for CI/CD"],
    relatedPostSlugs: ["react-intl-icu-localisation-workflow-extract-sync-and-review"],
  },
  {
    slug: "localisation-for-ai-coding-agents",
    scene: "/images/scenes/minhwa-korea.webp",
    persona: "developer",
    labelKey: "aiCodingAgentsLabel",
    keywords: [
      "localisation MCP server",
      "Claude Code localisation",
      "Cursor translation",
      "AI coding agent i18n",
    ],
    relatedPostSlugs: ["using-iris-from-claude-code-and-other-agents-over-mcp"],
  },
];

export const useCasePagesBySlug = Object.fromEntries(
  useCasePages.map((page) => [page.slug, page]),
) as Record<string, UseCasePageContent>;

export const useCaseSlugs = useCasePages.map((page) => page.slug);

export const useCaseFooterLinks = useCasePages.map((page) => ({
  useCaseLabelKey: page.labelKey,
  href: `/use-cases/${page.slug}`,
}));

/** Slugs that moved. Kept so old links and search results still land somewhere useful. */
export const RETIRED_USE_CASE_SLUGS: Record<string, string> = {
  "product-localisation": "github-release-localisation",
};
