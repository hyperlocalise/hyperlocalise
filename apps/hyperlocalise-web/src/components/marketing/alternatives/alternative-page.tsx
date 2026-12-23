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
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import type { HomepageFaqItem } from "@/components/marketing/homepage-faq-content";
import { HomepageFaqSection } from "@/components/marketing/homepage-faq-section";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { footerColumns } from "@/components/marketing/marketing-page-content";
import { DotGrid } from "@/components/marketing/use-case/use-case-backdrops";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";

import type { AlternativeEntry } from "./alternative-content";
import {
  AlternativeComparisonSection,
  AlternativeCtaSection,
  AlternativeHero,
  AlternativeKeepGainSection,
  AlternativeMigrationSection,
  AlternativeOthersSection,
  AlternativePricingSection,
  AlternativeProofSection,
  AlternativeReasonsSection,
  AlternativeShiftSection,
  AlternativeShortAnswerSection,
  AlternativeTimelineSection,
  getAlternativeMesh,
} from "./alternative-sections";
import type { AlternativeStory } from "./alternative-types";

export const ALTERNATIVE_SECTION_INNER_CLASS = "mx-auto max-w-7xl px-5 sm:px-8 lg:px-10";

/** Full-bleed band with an optional dot grid; content stays in the 7xl column. */
export function AlternativeBand({
  children,
  dots = false,
  bordered = true,
  className,
}: {
  children: ReactNode;
  dots?: boolean;
  bordered?: boolean;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "relative isolate overflow-hidden py-20 lg:py-28",
        bordered && "border-t border-border",
        className,
      )}
    >
      {dots ? <DotGrid fade="radial" /> : null}
      <div className={ALTERNATIVE_SECTION_INNER_CLASS}>{children}</div>
    </section>
  );
}

type AlternativePageProps = {
  entry: AlternativeEntry;
  story: AlternativeStory;
  others: { entry: AlternativeEntry; story: AlternativeStory }[];
  faqItems: HomepageFaqItem[];
  faqHeading: string;
  faqSubheading: string;
  reviewedOn: string;
};

export function AlternativePage({
  entry,
  story,
  others,
  faqItems,
  faqHeading,
  faqSubheading,
  reviewedOn,
}: AlternativePageProps) {
  const mesh = getAlternativeMesh(entry.slug);

  return (
    <Box minHeight="screen" background="canvas" textColor="foreground">
      <AlternativeHero entry={entry} story={story} />

      <main>
        <AlternativeBand bordered={false} className="pt-6 lg:pt-10">
          <AlternativeShortAnswerSection entry={entry} story={story} reviewedOn={reviewedOn} />
        </AlternativeBand>

        <AlternativeBand dots className="bg-muted-faint">
          <AlternativeReasonsSection story={story} />
        </AlternativeBand>

        <AlternativeBand>
          <AlternativeShiftSection entry={entry} story={story} />
        </AlternativeBand>

        <AlternativeBand dots className="bg-muted-faint">
          <AlternativeComparisonSection entry={entry} story={story} />
        </AlternativeBand>

        <AlternativeBand>
          <AlternativeMigrationSection entry={entry} story={story} />
        </AlternativeBand>

        <AlternativeBand dots className="bg-muted-faint py-16 lg:py-20">
          <AlternativeProofSection entry={entry} />
        </AlternativeBand>

        <AlternativeBand>
          <AlternativeKeepGainSection entry={entry} story={story} />
        </AlternativeBand>

        <AlternativeBand dots className="bg-muted-faint">
          <AlternativePricingSection entry={entry} story={story} reviewedOn={reviewedOn} />
        </AlternativeBand>

        <AlternativeBand>
          <AlternativeTimelineSection story={story} />
        </AlternativeBand>

        <AlternativeBand>
          <HomepageFaqSection items={faqItems} heading={faqHeading} subheading={faqSubheading} />
        </AlternativeBand>

        <AlternativeBand className="bg-muted-faint">
          <AlternativeOthersSection others={others} />
        </AlternativeBand>

        <AlternativeBand bordered={false} className="pb-20 pt-4 lg:pt-4">
          <AlternativeCtaSection
            meshSrc={mesh.accent}
            headline={<FormattedMessage {...story.cta.headline} />}
            body={<FormattedMessage {...story.cta.body} />}
          />
        </AlternativeBand>

        <Box tagName="section" border="top">
          <div className={cn(ALTERNATIVE_SECTION_INNER_CLASS, "pt-16")}>
            <MarketingFooter columns={footerColumns} />
          </div>
        </Box>
      </main>
    </Box>
  );
}
