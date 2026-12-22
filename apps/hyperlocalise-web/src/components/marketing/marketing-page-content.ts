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
import type { MessageDescriptor } from "@formatjs/intl";

import type { AlternativeSlug } from "@/components/marketing/alternatives/alternative-types";
import type { CompareSlug } from "@/components/marketing/compare/compare-page-content.copy";
import { productFooterLinks } from "@/components/marketing/product/product-page-content";
import { REQUEST_DEMO_URL } from "@/components/marketing/request-demo";
import { useCaseFooterLinks } from "@/components/marketing/use-case/use-case-page-content";
import { integrationCatalogEntries } from "@/lib/integrations/integration-catalog";
import { integrationCatalogCopy } from "@/lib/integrations/integration-catalog.copy";

export const githubRepoUrl = "https://github.com/hyperlocalise/hyperlocalise";
export const githubActionUrl = "https://github.com/marketplace/actions/hyperlocalise-ci";
export const githubReleasesUrl = "https://github.com/hyperlocalise/hyperlocalise/releases";
export const docsUrl = "https://hyperlocalise.dev";
export const cliDocsUrl = "https://hyperlocalise.dev/cli/commands/overview";
export const contactUrl = "/contact";
export const statusUrl = "https://status.hyperlocalise.com/";
export const linkedInCompanyUrl = "https://www.linkedin.com/company/hyperlocalise/";
export const trustCenterUrl =
  "https://app.aus.vanta.com/hyperlocalise.com/trust/su9x7fcjfa8q700wu9pt2u";

export type MarketingFooterLink = {
  labelKey?: string;
  useCaseLabelKey?: import("@/components/marketing/use-case/use-case-page-content.messages").UseCaseMessageKey;
  productLabelKey?: import("@/components/marketing/product/product-page-content.messages").ProductMessageKey;
  /** Pre-defined message, e.g. an integration name from the catalog copy. */
  message?: MessageDescriptor;
  label?: string;
  href: string;
  /** Shows a "New" pill next to the link. */
  isNew?: boolean;
};

export type MarketingFooterColumn = {
  titleHref?: string;
  titleKey?: string;
  title?: string;
  links: MarketingFooterLink[];
};

export const testimonials = [
  {
    quoteKey: "testimonial0Quote",
    nameKey: "testimonial0Name",
    companyKey: "testimonial0Company",
    tone: "bg-[#dfe6ff] text-ink",
  },
  {
    quoteKey: "testimonial1Quote",
    nameKey: "testimonial1Name",
    companyKey: "testimonial1Company",
    tone: "bg-[#f4ff1e] text-ink",
  },
  {
    quoteKey: "testimonial2Quote",
    nameKey: "testimonial2Name",
    companyKey: "testimonial2Company",
    tone: "bg-[#2b87e8] text-ink",
  },
] as const;

export const githubOrgUrl = "https://github.com/hyperlocalise";

const FOOTER_INTEGRATION_LIMIT = 10;

const footerIntegrationLinks: MarketingFooterLink[] = integrationCatalogEntries
  .filter((entry) => entry.marketing && entry.status === "available")
  .slice(0, FOOTER_INTEGRATION_LIMIT)
  .map((entry) => ({
    message: integrationCatalogCopy[entry.slug as keyof typeof integrationCatalogCopy]?.name,
    label: entry.slug,
    href: `/integrations/${entry.slug}`,
  }));

/** Brand names stay untranslated; keep in sync with the compare entries. */
const footerCompareCompetitors: { slug: CompareSlug; name: string }[] = [
  { slug: "crowdin", name: "Crowdin" },
  { slug: "lokalise", name: "Lokalise" },
  { slug: "phrase", name: "Phrase" },
  { slug: "smartling", name: "Smartling" },
  { slug: "deepl", name: "DeepL" },
  { slug: "heygen", name: "HeyGen" },
  { slug: "rask", name: "Rask AI" },
  { slug: "elevenlabs", name: "ElevenLabs" },
  { slug: "papercup", name: "Papercup" },
];

/** Brand names stay untranslated; keep in sync with the alternative entries. */
const footerAlternativeCompetitors: { slug: AlternativeSlug; name: string }[] = [
  { slug: "crowdin", name: "Crowdin" },
  { slug: "lokalise", name: "Lokalise" },
  { slug: "phrase", name: "Phrase" },
  { slug: "smartling", name: "Smartling" },
  { slug: "transifex", name: "Transifex" },
];

/** Every marketing page, grouped so readers reach any page from the footer in one click. */
export const footerColumns: MarketingFooterColumn[] = [
  {
    titleKey: "footerProductTitle",
    links: productFooterLinks.map((link) =>
      link.href === "/iris" ? { ...link, isNew: true } : link,
    ),
  },
  {
    titleKey: "footerUseCasesTitle",
    titleHref: "/use-cases",
    links: useCaseFooterLinks,
  },
  {
    titleKey: "footerIntegrationsTitle",
    links: [
      ...footerIntegrationLinks,
      { labelKey: "footerAllIntegrations", href: "/integrations" },
    ],
  },
  {
    titleKey: "footerCompareTitle",
    links: [
      ...footerCompareCompetitors.map((competitor) => ({
        label: competitor.name,
        href: `/compare/${competitor.slug}`,
      })),
      { labelKey: "footerAllComparisons", href: "/compare", isNew: true },
    ],
  },
  {
    titleKey: "footerAlternativesTitle",
    links: [
      ...footerAlternativeCompetitors.map((competitor) => ({
        label: competitor.name,
        href: `/alternatives/${competitor.slug}`,
      })),
      { labelKey: "footerAllAlternatives", href: "/alternatives", isNew: true },
    ],
  },
  {
    titleKey: "footerDevelopersTitle",
    links: [
      { labelKey: "footerDocumentation", href: docsUrl },
      { labelKey: "footerCliDocs", href: cliDocsUrl },
      { labelKey: "footerGitHubAction", href: githubActionUrl },
      { labelKey: "footerChangelog", href: githubReleasesUrl },
      { labelKey: "footerGitHub", href: githubRepoUrl },
    ],
  },
  {
    titleKey: "footerResourcesTitle",
    links: [
      { labelKey: "footerBlog", href: "/blog" },
      { labelKey: "footerLocalisationAudit", href: "/localisation-audit" },
      { labelKey: "footerPricing", href: "/pricing" },
      { labelKey: "footerStartups", href: "/startups" },
    ],
  },
  {
    titleKey: "footerCompanyTitle",
    links: [
      { labelKey: "footerCompany", href: "/company" },
      { labelKey: "footerContact", href: contactUrl },
      { labelKey: "footerSupport", href: "/support" },
      { labelKey: "footerBookDemo", href: REQUEST_DEMO_URL },
      { labelKey: "footerStatus", href: statusUrl },
    ],
  },
  {
    titleKey: "footerLegalTitle",
    links: [
      { labelKey: "footerTerms", href: "/terms" },
      { labelKey: "footerPrivacy", href: "/privacy" },
      { labelKey: "footerTrustCenter", href: trustCenterUrl },
    ],
  },
  {
    titleKey: "footerSocialTitle",
    links: [
      { label: "LinkedIn", href: linkedInCompanyUrl },
      { label: "GitHub", href: githubOrgUrl },
    ],
  },
];
