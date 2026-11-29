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
import type { CompareSlug } from "@/components/marketing/compare/compare-page-content.copy";
import type { HomepageFaqItem } from "@/components/marketing/homepage-faq-content";
import { getIntlShape } from "@/lib/app-i18n/intl";

import { alternativeSharedMessages as shared } from "./alternative-shared.copy";
import {
  ALTERNATIVE_SLUGS,
  type AlternativeSlug,
  type AlternativeStory,
} from "./alternative-types";
import { crowdinAlternativeStory } from "./stories/crowdin";
import { lokaliseAlternativeStory } from "./stories/lokalise";
import { phraseAlternativeStory } from "./stories/phrase";
import { smartlingAlternativeStory } from "./stories/smartling";
import { transifexAlternativeStory } from "./stories/transifex";

/** When the claims about other products were last checked against their public sites. */
export const ALTERNATIVES_REVIEWED_ON = "2026-11-29";

export type AlternativeEntry = {
  slug: AlternativeSlug;
  /** Product names are brands and are not translated. */
  competitorName: string;
  logoSrc: string;
  websiteUrl: string;
  /** `connected`: Hyperlocalise can run on top of it. `file`: the move is file-based. */
  connection: "connected" | "file";
  /** The detailed head-to-head page, when one exists. */
  compareSlug?: CompareSlug;
  integrationSlug?: string;
  keywords: readonly string[];
};

export const alternativeEntries: readonly AlternativeEntry[] = [
  {
    slug: "crowdin",
    competitorName: "Crowdin",
    logoSrc: "/images/tms/crowdin.png",
    websiteUrl: "https://crowdin.com",
    connection: "connected",
    compareSlug: "crowdin",
    integrationSlug: "crowdin",
    keywords: [
      "Crowdin alternative",
      "Crowdin alternatives",
      "switch from Crowdin",
      "Crowdin migration",
      "Crowdin competitors",
    ],
  },
  {
    slug: "lokalise",
    competitorName: "Lokalise",
    logoSrc: "/images/tms/lokalise.webp",
    websiteUrl: "https://lokalise.com",
    connection: "connected",
    compareSlug: "lokalise",
    integrationSlug: "lokalise",
    keywords: [
      "Lokalise alternative",
      "Lokalise alternatives",
      "switch from Lokalise",
      "Lokalise migration",
      "Lokalise competitors",
    ],
  },
  {
    slug: "phrase",
    competitorName: "Phrase",
    logoSrc: "/images/tms/phrase.png",
    websiteUrl: "https://phrase.com",
    connection: "connected",
    compareSlug: "phrase",
    integrationSlug: "phrase",
    keywords: [
      "Phrase alternative",
      "Phrase TMS alternative",
      "Phrase Strings alternative",
      "Memsource alternative",
      "switch from Phrase",
    ],
  },
  {
    slug: "smartling",
    competitorName: "Smartling",
    logoSrc: "/images/tms/smartling.png",
    websiteUrl: "https://www.smartling.com",
    connection: "connected",
    compareSlug: "smartling",
    integrationSlug: "smartling",
    keywords: [
      "Smartling alternative",
      "Smartling alternatives",
      "switch from Smartling",
      "Smartling migration",
      "Smartling competitors",
    ],
  },
  {
    slug: "transifex",
    competitorName: "Transifex",
    logoSrc: "/images/tms/transifex.webp",
    websiteUrl: "https://www.transifex.com",
    connection: "file",
    keywords: [
      "Transifex alternative",
      "Transifex alternatives",
      "switch from Transifex",
      "Transifex migration",
      "Transifex Native alternative",
    ],
  },
];

export const alternativeSlugs: readonly AlternativeSlug[] = ALTERNATIVE_SLUGS;

const STORIES: Record<AlternativeSlug, AlternativeStory> = {
  crowdin: crowdinAlternativeStory,
  lokalise: lokaliseAlternativeStory,
  phrase: phraseAlternativeStory,
  smartling: smartlingAlternativeStory,
  transifex: transifexAlternativeStory,
};

export function isAlternativeSlug(slug: string): slug is AlternativeSlug {
  return (ALTERNATIVE_SLUGS as readonly string[]).includes(slug);
}

export function getAlternativeEntry(slug: string): AlternativeEntry | null {
  return alternativeEntries.find((entry) => entry.slug === slug) ?? null;
}

export function getAlternativeStory(slug: AlternativeSlug): AlternativeStory {
  return STORIES[slug];
}

export function getAlternativeMetadata(locale: string, slug: AlternativeSlug) {
  const intl = getIntlShape(locale);
  const entry = getAlternativeEntry(slug);
  const story = STORIES[slug];

  return {
    title: intl.formatMessage(story.metadata.title),
    description: intl.formatMessage(story.metadata.description),
    headline: intl.formatMessage(story.hero.headline),
    keywords: [...(entry?.keywords ?? [])],
  };
}

export function getAlternativeFaqItems(locale: string, slug: AlternativeSlug): HomepageFaqItem[] {
  const intl = getIntlShape(locale);
  return STORIES[slug].faqs.map((faq) => ({
    question: intl.formatMessage(faq.question),
    answer: intl.formatMessage(faq.answer),
  }));
}

export function getAlternativeFaqSectionCopy(locale: string, competitorName: string) {
  const intl = getIntlShape(locale);
  const values = { competitor: competitorName };
  return {
    heading: intl.formatMessage(shared.faqHeading, values),
    subheading: intl.formatMessage(shared.faqSubheading, values),
  };
}

/** Plain-text summaries for llms.txt, the index cards and JSON-LD. */
export function getAlternativeSummaries(locale: string) {
  const intl = getIntlShape(locale);
  return alternativeEntries.map((entry) => {
    const story = STORIES[entry.slug];
    return {
      slug: entry.slug,
      competitorName: entry.competitorName,
      title: intl.formatMessage(story.metadata.title),
      description: intl.formatMessage(story.metadata.description),
      summary: intl.formatMessage(story.cardSummary),
      reasons: story.reasons.items.map((reason) => ({
        title: intl.formatMessage(reason.title),
        body: intl.formatMessage(reason.body),
      })),
    };
  });
}

export function getAlternativeIndexMetadata(locale: string) {
  const intl = getIntlShape(locale);
  return {
    title: intl.formatMessage(shared.indexMetaTitle),
    description: intl.formatMessage(shared.indexMetaDescription),
    headline: intl.formatMessage(shared.indexHeadline),
  };
}

export function getAlternativeBreadcrumbLabel(locale: string) {
  return getIntlShape(locale).formatMessage(shared.breadcrumb);
}
