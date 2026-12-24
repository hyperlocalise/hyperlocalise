"use client";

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
import { CaretDownIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";
import { Box } from "@/components/ui/layout/box";
import { TypographyH2, TypographyP } from "@/components/ui/typography";

import type { HomepageFaqItem } from "@/components/marketing/homepage-faq-content";
import { HomepageFaqSection } from "@/components/marketing/homepage-faq-section";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { footerColumns } from "@/components/marketing/marketing-page-content";
import type { PostSummary } from "@/lib/blog/blog-post";
import { cn } from "@/lib/primitives/cn";

import { useCasePageMessages as shared } from "./use-case-page-content.messages";
import type { UseCasePageContent } from "./use-case-page-content";
import { UseCaseCtaSection } from "./use-case-cta-section";
import { UseCasePersonaSection, UseCasePersonaTag } from "./use-case-persona-section";
import {
  UseCaseCapabilitiesSection,
  UseCaseGuideSection,
  UseCaseHero,
  UseCaseIntegrationsRow,
  UseCaseRelatedPostsSection,
  UseCaseShiftSection,
  UseCaseVideoSection,
} from "./use-case-sections";
import { useCaseStoriesBySlug } from "./use-case-stories";

type UseCasePageProps = {
  page: UseCasePageContent;
  faqItems: HomepageFaqItem[];
  faqHeading: string;
  faqSubheading: string;
  relatedPosts?: PostSummary[];
  lang: string;
};

const SECTION_INNER_CLASS = "mx-auto max-w-7xl px-5 sm:px-8 lg:px-10";

function MoreInfo({
  label,
  title,
  children,
}: {
  label: ReactNode;
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="group border-t">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-6 marker:hidden sm:py-8 [&::-webkit-details-marker]:hidden">
        <span className="grid grow gap-x-6 gap-y-2 lg:grid-cols-[1fr_2fr]">
          <TypographyP tagName="span" tone="subtlest">
            {label}
          </TypographyP>
          <TypographyH2
            tagName="span"
            weight="medium"
            className="pb-0 text-xl tracking-tight group-hover:text-primary md:text-2xl"
          >
            {title}
          </TypographyH2>
        </span>
        <CaretDownIcon aria-hidden className="size-5 text-primary group-open:rotate-180" />
      </summary>
      <Box paddingBottom="6u">{children}</Box>
    </details>
  );
}

export function UseCasePage({
  page,
  faqItems,
  faqHeading,
  faqSubheading,
  relatedPosts = [],
  lang,
}: UseCasePageProps) {
  const story = useCaseStoriesBySlug[page.slug];

  if (!story) {
    return null;
  }

  return (
    <div className="min-h-screen bg-background text-foreground [overflow-wrap:anywhere]">
      <UseCaseHero page={page} story={story} />
      <UseCaseGuideSection key={page.slug} story={story} />
      <div className={SECTION_INNER_CLASS}>
        <MoreInfo
          label={<FormattedMessage {...shared.shiftSectionLabel} />}
          title={<FormattedMessage {...story.shift.title} />}
        >
          <UseCaseShiftSection story={story} />
        </MoreInfo>
        <MoreInfo
          label={<FormattedMessage {...shared.capabilitiesSectionLabel} />}
          title={<FormattedMessage {...story.capabilities.title} />}
        >
          <UseCaseCapabilitiesSection page={page} story={story} />
        </MoreInfo>
        <MoreInfo
          label={<FormattedMessage {...shared.integrationsSectionLabel} />}
          title={<FormattedMessage {...story.integrations.title} />}
        >
          <UseCaseIntegrationsRow story={story} />
        </MoreInfo>
        <MoreInfo
          label={<FormattedMessage {...shared.videoSectionLabel} />}
          title={<FormattedMessage {...shared.videoFrameTitle} />}
        >
          <UseCaseVideoSection slug={page.slug} />
        </MoreInfo>
        <div id="use-cases" className="scroll-mt-24">
          <MoreInfo
            label={<FormattedMessage {...shared.personaSectionLabel} />}
            title={<UseCasePersonaTag persona={page.persona} />}
          >
            <UseCasePersonaSection page={page} />
          </MoreInfo>
        </div>
        <div className="border-t py-16 lg:pt-[78px] lg:pb-[100px]">
          <HomepageFaqSection
            variant="use-case"
            items={faqItems}
            heading={faqHeading}
            subheading={faqSubheading}
          />
        </div>
        {relatedPosts.length > 0 && (
          <Box tagName="section" border="top" paddingY="8u">
            <UseCaseRelatedPostsSection lang={lang} posts={relatedPosts} />
          </Box>
        )}
      </div>
      <UseCaseCtaSection {...story.cta} />
      <div className={cn(SECTION_INNER_CLASS, "pt-12")}>
        <MarketingFooter columns={footerColumns} />
      </div>
    </div>
  );
}
