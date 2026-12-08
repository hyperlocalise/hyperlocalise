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
import {
  COMPARE_PILLAR_ORDER,
  compareCategoryCopy,
  compareCompetitorCopy,
  comparePillarCopy,
  compareTogetherSteps,
  type CompareCategory,
  type ComparePillarKey,
  type CompareSlug,
} from "@/components/marketing/compare/compare-page-content.copy";
import {
  COMPARE_PILLAR_ROWS_BY_CATEGORY,
  compareCompetitorCells,
  compareRowCopy,
  type CompareRowKey,
  type CompareSupport,
} from "@/components/marketing/compare/compare-page-rows.copy";
import {
  compareCategoryDiscussion,
  compareCompetitorDiscussion,
} from "@/components/marketing/compare/compare-page-discussion.copy";
import { COMPARE_VIDEO_REVIEWED_ON } from "@/components/marketing/compare/compare-video-dubbing.copy";
import type { MessageDescriptor } from "@formatjs/intl";

import { getIntlShape } from "@/lib/app-i18n/intl";

export type { CompareCategory, ComparePillarKey, CompareRowKey, CompareSlug, CompareSupport };

/** When the claims about other products were last checked against their public sites. */
export const COMPARE_REVIEWED_ON = "2026-11-29";

type CompareEntry = {
  slug: CompareSlug;
  /** Product names are brands and are not translated. */
  competitorName: string;
  category: CompareCategory;
  websiteUrl: string;
  logoSrc?: string;
  /** The integration page for this product, when Hyperlocalise connects to it. */
  integrationSlug?: string;
  /** When this product's claims were last checked. Defaults to COMPARE_REVIEWED_ON. */
  reviewedOn?: string;
  /** Search terms with buying intent: "alternative", "vs", "pricing", "for business". */
  keywords: readonly string[];
};

const compareEntries: readonly CompareEntry[] = [
  {
    slug: "crowdin",
    competitorName: "Crowdin",
    category: "tms",
    websiteUrl: "https://crowdin.com",
    logoSrc: "/images/tms/crowdin.png",
    integrationSlug: "crowdin",
    keywords: ["Hyperlocalise vs Crowdin", "Crowdin vs Hyperlocalise", "Crowdin comparison"],
  },
  {
    slug: "lokalise",
    competitorName: "Lokalise",
    category: "tms",
    websiteUrl: "https://lokalise.com",
    logoSrc: "/images/tms/lokalise.webp",
    integrationSlug: "lokalise",
    keywords: ["Hyperlocalise vs Lokalise", "Lokalise vs Hyperlocalise", "Lokalise comparison"],
  },
  {
    slug: "phrase",
    competitorName: "Phrase",
    category: "tms",
    websiteUrl: "https://phrase.com",
    logoSrc: "/images/tms/phrase.png",
    integrationSlug: "phrase",
    keywords: ["Hyperlocalise vs Phrase", "Phrase vs Hyperlocalise", "Phrase TMS comparison"],
  },
  {
    slug: "smartling",
    competitorName: "Smartling",
    category: "tms",
    websiteUrl: "https://www.smartling.com",
    logoSrc: "/images/tms/smartling.png",
    integrationSlug: "smartling",
    keywords: ["Hyperlocalise vs Smartling", "Smartling vs Hyperlocalise", "Smartling comparison"],
  },
  {
    slug: "deepl",
    competitorName: "DeepL",
    category: "machine-translation",
    websiteUrl: "https://www.deepl.com",
    keywords: ["DeepL alternative", "Hyperlocalise vs DeepL", "DeepL for business localisation"],
  },
  {
    slug: "heygen",
    competitorName: "HeyGen",
    category: "video-dubbing",
    websiteUrl: "https://www.heygen.com",
    logoSrc: "/images/compare/heygen.png",
    reviewedOn: COMPARE_VIDEO_REVIEWED_ON,
    keywords: [
      "HeyGen alternative",
      "HeyGen alternatives for video translation",
      "Hyperlocalise vs HeyGen",
      "HeyGen video translate alternative",
      "HeyGen pricing alternative",
      "AI video translation software for business",
    ],
  },
  {
    slug: "rask",
    competitorName: "Rask AI",
    category: "video-dubbing",
    websiteUrl: "https://www.rask.ai",
    logoSrc: "/images/compare/rask.png",
    reviewedOn: COMPARE_VIDEO_REVIEWED_ON,
    keywords: [
      "Rask AI alternative",
      "Rask AI alternatives",
      "Hyperlocalise vs Rask AI",
      "Rask AI pricing alternative",
      "AI dubbing software for business",
      "video localisation platform",
    ],
  },
  {
    slug: "elevenlabs",
    competitorName: "ElevenLabs",
    category: "video-dubbing",
    websiteUrl: "https://elevenlabs.io",
    logoSrc: "/images/model-providers/elevenlabs.svg",
    reviewedOn: COMPARE_VIDEO_REVIEWED_ON,
    keywords: [
      "ElevenLabs dubbing alternative",
      "ElevenLabs Dubbing Studio alternative",
      "Hyperlocalise vs ElevenLabs",
      "AI dubbing with lip sync",
      "enterprise AI dubbing software",
    ],
  },
  {
    slug: "papercup",
    competitorName: "Papercup",
    category: "video-dubbing",
    websiteUrl: "https://www.papercup.com",
    reviewedOn: COMPARE_VIDEO_REVIEWED_ON,
    keywords: [
      "Papercup alternative",
      "Papercup AI dubbing alternative",
      "Hyperlocalise vs Papercup",
      "self-serve AI dubbing platform",
      "AI dubbing software for brands",
    ],
  },
];

export const compareSlugs: readonly CompareSlug[] = compareEntries.map((entry) => entry.slug);

export const COMPARE_CATEGORY_ORDER: readonly CompareCategory[] = [
  "tms",
  "machine-translation",
  "video-dubbing",
];

export type CompareRow = {
  key: CompareRowKey;
  label: string;
  hyperlocalise: string;
  competitor: string;
  competitorSupport: CompareSupport;
};

export type ComparePillar = {
  key: ComparePillarKey;
  title: string;
  summary: string;
  /** How the other product handles this pillar, in prose. */
  competitorDiscussion: string;
  /** How Hyperlocalise handles this pillar, in prose. */
  hyperlocaliseDiscussion: string;
  takeaway: string;
  rows: CompareRow[];
};

export type CompareTitledText = { title: string; description: string };

export type ComparePage = {
  slug: CompareSlug;
  competitorName: string;
  category: CompareCategory;
  categoryLabel: string;
  websiteUrl: string;
  logoSrc?: string;
  integrationSlug?: string;
  /** ISO date the claims on this page were last checked. */
  reviewedOn: string;
  headline: string;
  subhead: string;
  cardSummary: string;
  shortAnswer: string[];
  competitorBestFor: string;
  hyperlocaliseBestFor: string;
  pillars: ComparePillar[];
  competitorStrengths: CompareTitledText[];
  hyperlocaliseStrengths: CompareTitledText[];
  /** Things to know about Hyperlocalise before choosing, framed as design choices or what's next. */
  goodToKnow: CompareTitledText[];
  considerations: CompareTitledText[];
  verdict: string[];
  chooseCompetitor: string[];
  chooseHyperlocalise: string[];
  /** How Hyperlocalise runs on top of this product. Empty when there is no integration. */
  togetherSteps: { title: string; description: string }[];
  faqs: { question: string; answer: string }[];
  metadata: { title: string; description: string; keywords: string[] };
};

function isCompareSlug(slug: string): slug is CompareSlug {
  return (compareSlugs as readonly string[]).includes(slug);
}

function getCompetitorCell(slug: CompareSlug, rowKey: CompareRowKey) {
  const cell = compareCompetitorCells[slug][rowKey];
  if (!cell) {
    throw new Error(`Missing compare cell for ${slug}.${rowKey}`);
  }
  return cell;
}

function resolveEntry(locale: string, entry: CompareEntry): ComparePage {
  const intl = getIntlShape(locale);
  const competitorCopy = compareCompetitorCopy[entry.slug];
  const categoryCopy = compareCategoryCopy[entry.category];
  const competitorDiscussion = compareCompetitorDiscussion[entry.slug];
  const categoryDiscussion = compareCategoryDiscussion[entry.category];
  const values = { competitor: entry.competitorName };
  const formatTitled = (
    items: readonly { title: MessageDescriptor; description: MessageDescriptor }[],
  ) =>
    items.map((item) => ({
      title: intl.formatMessage(item.title, values),
      description: intl.formatMessage(item.description, values),
    }));

  const pillars = COMPARE_PILLAR_ORDER.map((pillarKey) => ({
    key: pillarKey,
    title: intl.formatMessage(comparePillarCopy[pillarKey].title),
    summary: intl.formatMessage(comparePillarCopy[pillarKey].summary),
    competitorDiscussion: intl.formatMessage(competitorDiscussion.pillars[pillarKey].competitor),
    hyperlocaliseDiscussion: intl.formatMessage(
      competitorDiscussion.pillars[pillarKey].hyperlocalise,
    ),
    takeaway: intl.formatMessage(competitorDiscussion.pillars[pillarKey].takeaway),
    rows: COMPARE_PILLAR_ROWS_BY_CATEGORY[entry.category][pillarKey].map((rowKey) => {
      const cell = getCompetitorCell(entry.slug, rowKey);
      return {
        key: rowKey,
        label: intl.formatMessage(compareRowCopy[rowKey].label),
        hyperlocalise: intl.formatMessage(compareRowCopy[rowKey].hyperlocalise),
        competitor: intl.formatMessage(cell.note),
        competitorSupport: cell.support,
      };
    }),
  }));

  return {
    slug: entry.slug,
    competitorName: entry.competitorName,
    category: entry.category,
    categoryLabel: intl.formatMessage(categoryCopy.label),
    websiteUrl: entry.websiteUrl,
    logoSrc: entry.logoSrc,
    integrationSlug: entry.integrationSlug,
    reviewedOn: entry.reviewedOn ?? COMPARE_REVIEWED_ON,
    headline: intl.formatMessage(
      {
        defaultMessage: "Hyperlocalise vs {competitor}",
        id: "qKxbR7actS",
        description: "Compare page main headline. {competitor} is the other product's name",
      },
      values,
    ),
    subhead: intl.formatMessage(categoryCopy.subhead, values),
    cardSummary: intl.formatMessage(competitorCopy.cardSummary),
    shortAnswer: competitorCopy.shortAnswer.map((paragraph) => intl.formatMessage(paragraph)),
    competitorBestFor: intl.formatMessage(competitorDiscussion.bestFor),
    hyperlocaliseBestFor: intl.formatMessage(categoryDiscussion.hyperlocaliseBestFor),
    pillars,
    competitorStrengths: formatTitled(competitorDiscussion.strengths),
    hyperlocaliseStrengths: formatTitled(categoryDiscussion.hyperlocaliseStrengths),
    goodToKnow: formatTitled(categoryDiscussion.goodToKnow),
    considerations: formatTitled(categoryDiscussion.considerations),
    verdict: competitorDiscussion.verdict.map((paragraph) => intl.formatMessage(paragraph)),
    chooseCompetitor: competitorCopy.chooseCompetitor.map((item) => intl.formatMessage(item)),
    chooseHyperlocalise: categoryCopy.chooseHyperlocalise.map((item) =>
      intl.formatMessage(item, values),
    ),
    togetherSteps: entry.integrationSlug
      ? compareTogetherSteps.map((step) => ({
          title: intl.formatMessage(step.title, values),
          description: intl.formatMessage(step.description, values),
        }))
      : [],
    faqs: [
      ...competitorCopy.faqs.map((faq) => ({
        question: intl.formatMessage(faq.question),
        answer: intl.formatMessage(faq.answer),
      })),
      {
        question: intl.formatMessage(categoryDiscussion.pricingFaq.question, values),
        answer: intl.formatMessage(categoryDiscussion.pricingFaq.answer, values),
      },
    ],
    metadata: {
      title: intl.formatMessage(categoryCopy.metadataTitle, values),
      description: intl.formatMessage(categoryCopy.metadataDescription, values),
      keywords: [...entry.keywords],
    },
  };
}

export function getComparePages(locale: string): ComparePage[] {
  return compareEntries.map((entry) => resolveEntry(locale, entry));
}

export function getComparePageBySlug(locale: string, slug: string): ComparePage | null {
  if (!isCompareSlug(slug)) {
    return null;
  }

  const entry = compareEntries.find((candidate) => candidate.slug === slug);
  return entry ? resolveEntry(locale, entry) : null;
}

export function getRelatedComparePages(locale: string, page: ComparePage): ComparePage[] {
  return getComparePages(locale).filter((candidate) => candidate.slug !== page.slug);
}

/** Section headings and labels on a single comparison page. */
export function getCompareDetailCopy(
  locale: string,
  competitorName: string,
  capabilityTotal = 0,
  reviewedOn = COMPARE_REVIEWED_ON,
) {
  const intl = getIntlShape(locale);
  const values = { competitor: competitorName };

  return {
    capabilityCount: intl.formatMessage(
      {
        defaultMessage: "{count, plural, one {# capability} other {# capabilities}} compared",
        id: "gOX6iX+moS",
        description:
          "Caption on the coverage scorecard in a compare page hero. {count} is how many capabilities are compared",
      },
      { count: capabilityTotal },
    ),
    backToCompare: intl.formatMessage({
      defaultMessage: "Compare",
      id: "fxnQQRZxY3",
      description: "Breadcrumb link back to the compare index page",
    }),
    shortAnswerHeading: intl.formatMessage({
      defaultMessage: "The short answer",
      id: "w+DEY7hKlE",
      description: "Heading for the answer-first summary on a compare page",
    }),
    comparisonHeading: intl.formatMessage({
      defaultMessage: "Language, culture and regulation, side by side",
      id: "+yjaGWjAmF",
      description: "Heading for the feature comparison tables on a compare page",
    }),
    comparisonIntro: intl.formatMessage(
      {
        defaultMessage:
          "Entering a market takes more than translated words. Here's how Hyperlocalise and {competitor} handle each part.",
        id: "dfGoKl7DNV",
        description: "Intro under the comparison heading. {competitor} is the other product",
      },
      values,
    ),
    capabilityColumn: intl.formatMessage({
      defaultMessage: "What you need",
      id: "167k2KtB/o",
      description: "Compare table header for the capability column",
    }),
    togetherHeading: intl.formatMessage(
      {
        defaultMessage: "Use Hyperlocalise with {competitor}",
        id: "3KzqMvYPCh",
        description:
          "Heading for the section on running Hyperlocalise on top of a TMS. {competitor} is the TMS",
      },
      values,
    ),
    togetherIntro: intl.formatMessage(
      {
        defaultMessage:
          "You don't have to switch. Hyperlocalise runs on top of {competitor}, so translators keep their workflow and you add what a market launch needs.",
        id: "lBvzgAJE4t",
        description:
          "Intro for the section on running Hyperlocalise on top of a TMS. {competitor} is the TMS",
      },
      values,
    ),
    integrationLink: intl.formatMessage(
      {
        defaultMessage: "See the {competitor} integration",
        id: "XV62JwO7mR",
        description: "Link from a compare page to the matching integration page",
      },
      values,
    ),
    chooseCompetitorHeading: intl.formatMessage(
      {
        defaultMessage: "{competitor} on its own fits when",
        id: "y5Ck+D9Sqx",
        description: "Heading for the list of situations where the other product alone is enough",
      },
      values,
    ),
    chooseHyperlocaliseHeading: intl.formatMessage({
      defaultMessage: "Hyperlocalise fits when",
      id: "THpTDXFV2z",
      description: "Heading for the list of situations where Hyperlocalise is the better fit",
    }),
    irisLink: intl.formatMessage({
      defaultMessage: "Meet Hyperlocalise for Mac, for images, video and voice",
      id: "6bufDKIfWy",
      description: "Link from a compare page to the Iris product page",
    }),
    faqHeading: intl.formatMessage({
      defaultMessage: "Questions",
      id: "joF0RnwLgV",
      description: "Heading for the FAQ section on a compare page",
    }),
    relatedHeading: intl.formatMessage({
      defaultMessage: "More comparisons",
      id: "uYUyWUnKoa",
      description: "Heading for links to other compare pages",
    }),
    reviewedNote: intl.formatMessage(
      {
        defaultMessage:
          "Based on public product information, reviewed {date}. {competitor} is a trademark of its owner.",
        id: "ZLnStxd+Wr",
        description:
          "Note at the end of a compare page. {date} is the review date, {competitor} the other product",
      },
      {
        ...values,
        date: intl.formatDate(reviewedOn, {
          year: "numeric",
          month: "long",
          day: "numeric",
          timeZone: "UTC",
        }),
      },
    ),
    correctionLink: intl.formatMessage({
      defaultMessage: "Spotted something out of date? Tell us.",
      id: "TAZHwB45oC",
      description: "Link at the end of a compare page asking readers to report outdated claims",
    }),
    biasNote: intl.formatMessage(
      {
        defaultMessage:
          "We make Hyperlocalise, so we're not neutral. We've tried to describe {competitor} the way its own team would, and to say plainly where it's the better choice.",
        id: "d5mAvTs32w",
        description:
          "Fairness note under the short answer on a compare page. {competitor} is the other product",
      },
      values,
    ),
    atAGlanceHeading: intl.formatMessage({
      defaultMessage: "At a glance",
      id: "uh7yvvId0w",
      description: "Heading for the side-by-side 'best for' summary on a compare page",
    }),
    bestForLabel: intl.formatMessage({
      defaultMessage: "Best for",
      id: "brm9Y43GJH",
      description: "Label before the 'best for' line for each product on a compare page",
    }),
    competitorHowLabel: intl.formatMessage(
      {
        defaultMessage: "How {competitor} handles it",
        id: "JOEADWk8nK",
        description:
          "Label above the paragraph describing the other product's approach in one pillar. {competitor} is its name",
      },
      values,
    ),
    hyperlocaliseHowLabel: intl.formatMessage({
      defaultMessage: "How Hyperlocalise handles it",
      id: "GzpX7W3AI7",
      description: "Label above the paragraph describing the Hyperlocalise approach in one pillar",
    }),
    supportLabels: {
      yes: intl.formatMessage({
        defaultMessage: "Yes",
        id: "wMBzZ1391i",
        description:
          "Accessible label for a compare table cell where the product covers the feature",
      }),
      partial: intl.formatMessage({
        defaultMessage: "Partly",
        id: "zAAFcXnuSB",
        description:
          "Accessible label for a compare table cell where the product partly covers the feature",
      }),
      no: intl.formatMessage({
        defaultMessage: "Not listed",
        id: "3TmQkI/Dh2",
        description:
          "Accessible label for a compare table cell where the feature isn't listed for the product",
      }),
    } satisfies Record<CompareSupport, string>,
    takeawayLabel: intl.formatMessage({
      defaultMessage: "Takeaway",
      id: "rUSBAl+/yI",
      description: "Label before the one-line takeaway at the end of each compare pillar",
    }),
    competitorStrengthsHeading: intl.formatMessage(
      {
        defaultMessage: "Where {competitor} is stronger",
        id: "QnSA8Bzgvp",
        description:
          "Heading for the list of the other product's strengths on a compare page. {competitor} is its name",
      },
      values,
    ),
    hyperlocaliseStrengthsHeading: intl.formatMessage({
      defaultMessage: "Where Hyperlocalise is stronger",
      id: "r7RydtSsLa",
      description: "Heading for the list of Hyperlocalise strengths on a compare page",
    }),
    goodToKnowHeading: intl.formatMessage({
      defaultMessage: "Good to know about Hyperlocalise",
      id: "rsOakqlpIU",
      description:
        "Heading for notes on Hyperlocalise design choices and what's coming next, on a compare page",
    }),
    considerationsHeading: intl.formatMessage({
      defaultMessage: "If you're deciding",
      id: "09zoPUNgAG",
      description: "Heading for the decision considerations section on a compare page",
    }),
    verdictHeading: intl.formatMessage({
      defaultMessage: "Our take",
      id: "tF5JSlXykV",
      description: "Heading for the closing verdict on a compare page",
    }),
    requestDemoCta: intl.formatMessage({
      defaultMessage: "Book a demo",
      id: "b+y4nkFNcL",
      description: "Primary call to action in the compare page hero",
    }),
  };
}

export function getCompareIndexCopy(locale: string) {
  const intl = getIntlShape(locale);

  return {
    headline: intl.formatMessage({
      defaultMessage: "How Hyperlocalise compares",
      id: "/+1AnuLDZq",
      description: "Headline on the compare index page",
    }),
    subcopy: intl.formatMessage({
      defaultMessage:
        "Translation tools handle language. Entering a market also takes culture and regulation. See how Hyperlocalise compares, and where it runs on top of the tools you already use.",
      id: "dEyotZy7+v",
      description: "Intro under the compare index headline",
    }),
    pillarsHeading: intl.formatMessage({
      defaultMessage: "What every comparison covers",
      id: "rtJ09Cuqk2",
      description:
        "Heading above the language, culture and regulation summary on the compare index",
    }),
    pillars: COMPARE_PILLAR_ORDER.map((pillarKey) => ({
      key: pillarKey,
      title: intl.formatMessage(comparePillarCopy[pillarKey].title),
      summary: intl.formatMessage(comparePillarCopy[pillarKey].summary),
    })),
    worksWithBadge: intl.formatMessage({
      defaultMessage: "Works with Hyperlocalise",
      id: "NdxF6lcNWb",
      description: "Badge on a compare index card when Hyperlocalise connects to that product",
    }),
    metadata: {
      title: intl.formatMessage({
        defaultMessage:
          "Compare Hyperlocalise with TMS, machine translation and AI dubbing tools | Hyperlocalise",
        id: "JkP0JDvcOf",
        description: "Meta title for the compare index page",
      }),
      description: intl.formatMessage({
        defaultMessage:
          "Compare Hyperlocalise with Crowdin, Lokalise, Phrase, Smartling, DeepL, HeyGen, Rask AI, ElevenLabs and Papercup, and see where it runs on top of your TMS.",
        id: "WFJbVVXFw8",
        description: "Meta description for the compare index page",
      }),
    },
  };
}

export function getCompareCtaCopy(locale: string) {
  const intl = getIntlShape(locale);

  return {
    headline: intl.formatMessage({
      defaultMessage: "Plan your next market launch with us",
      id: "J3iBgQkjdJ",
      description: "Closing call-to-action headline on compare pages",
    }),
    description: intl.formatMessage({
      defaultMessage:
        "See how Hyperlocalise handles language, culture and regulation for the markets you're entering, with or without your current TMS.",
      id: "Cm0EO5gIc0",
      description: "Closing call-to-action description on compare pages",
    }),
    primaryCtaLabel: intl.formatMessage({
      defaultMessage: "Book a demo",
      id: "4ypuXI4sMF",
      description: "Closing call-to-action button on compare pages",
    }),
  };
}
