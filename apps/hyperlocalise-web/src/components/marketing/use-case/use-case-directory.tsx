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
import {
  ArrowRightIcon,
  BookOpenTextIcon,
  ChartBarIcon,
  FunnelSimpleIcon,
  GearIcon,
  GitBranchIcon,
  ImageIcon,
  LightningIcon,
  ListChecksIcon,
  NotePencilIcon,
  SealCheckIcon,
  TextAaIcon,
} from "@phosphor-icons/react";
import Image from "next/image";
import Link from "next/link";
import { FormattedMessage } from "react-intl";

import { finalCtaSectionMessages } from "@/components/marketing/final-cta-section.messages";
import { heroFrameMessages } from "@/components/marketing/hero-frame.messages";
import { homepageMessages } from "@/components/marketing/homepage/homepage.messages";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { footerColumns } from "@/components/marketing/marketing-page-content";
import { marketingPageMessages } from "@/components/marketing/marketing-page-content.messages";
import {
  TypographyH1,
  TypographyH2,
  TypographyH3,
  TypographyLead,
  TypographyP,
} from "@/components/ui/typography";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";
import { useAppLocale } from "@/lib/app-i18n/use-app-locale";

import { UseCaseCtaSection } from "./use-case-cta-section";
import { useCasePagesBySlug } from "./use-case-page-content";
import { useCasePageMessages as shared } from "./use-case-page-content.messages";
import { useCaseStoriesBySlug } from "./use-case-stories";

const FEATURED_SLUG = "marketing-localisation";

const GROUPS = [
  {
    heading: heroFrameMessages.breadcrumbMarketing,
    entries: [
      [FEATURED_SLUG, NotePencilIcon],
      ["ad-creative-localisation", ImageIcon],
      ["video-localisation", TextAaIcon],
      ["help-center-localisation", BookOpenTextIcon],
    ],
  },
  {
    heading: shared.personaDeveloperName,
    entries: [
      ["github-release-localisation", GitBranchIcon],
      ["localisation-cli-and-api", GearIcon],
      ["localisation-for-ai-coding-agents", LightningIcon],
    ],
  },
  {
    heading: shared.personaGrowthName,
    entries: [
      ["market-entry", ChartBarIcon],
      ["market-experimentation", FunnelSimpleIcon],
    ],
  },
  {
    heading: shared.personaLocalisationManagerName,
    entries: [
      ["localisation-operations", ListChecksIcon],
      ["localisation-quality-monitoring", SealCheckIcon],
    ],
  },
] as const;

function FeaturedCampaign() {
  const locale = useAppLocale();
  const page = useCasePagesBySlug[FEATURED_SLUG];
  const story = useCaseStoriesBySlug[FEATURED_SLUG];
  return (
    <Link
      href={rewriteAppLocalePath(`/use-cases/${page.slug}`, locale)}
      className="group relative isolate flex flex-col overflow-hidden rounded-2xl bg-[#dfebff] md:min-h-[380px] md:justify-center dark:bg-primary-muted"
    >
      <div className="flex flex-col items-start gap-5 p-6 sm:p-10 md:w-[44%] md:pe-0 lg:ps-12">
        <TypographyP weight="medium" className="text-primary">
          <FormattedMessage {...shared[page.labelKey]} />
        </TypographyP>
        <TypographyH2
          weight="medium"
          className="pb-0 text-4xl leading-[1.04] tracking-tighter md:text-[clamp(2.25rem,4vw,3.5rem)]"
        >
          <FormattedMessage {...story.guide.title} />
        </TypographyH2>
        <TypographyP
          weight="medium"
          size="large"
          className="inline-flex items-center gap-2 text-primary group-hover:underline"
        >
          <FormattedMessage {...shared.guideSectionLabel} />
          <ArrowRightIcon aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
        </TypographyP>
      </div>
      <div className="relative aspect-video md:absolute md:inset-y-0 md:end-0 md:aspect-auto md:w-[60%] md:[clip-path:polygon(25%_0,100%_0,100%_100%,8%_100%)] rtl:md:-scale-x-100">
        <Image
          alt=""
          src="/images/scenes/woodblock-japan.webp"
          fill
          preload
          sizes="(min-width:1280px) 724px, (min-width:768px) 60vw, 100vw"
          className="object-cover"
        />
      </div>
    </Link>
  );
}

export function UseCaseDirectory() {
  const locale = useAppLocale();
  return (
    <div className="bg-background text-foreground [overflow-wrap:anywhere]">
      <div className="mx-auto max-w-7xl px-5 pb-16 sm:px-8 lg:px-10 lg:pb-[100px]">
        <header className="flex flex-col gap-5 py-12 lg:flex-row lg:items-center lg:justify-between lg:pt-[92px] lg:pb-[62px]">
          <TypographyH1
            weight="medium"
            className="text-5xl leading-[1.04] tracking-tighter lg:text-[5.375rem]"
          >
            <FormattedMessage {...marketingPageMessages.footerUseCasesTitle} />
          </TypographyH1>
          <TypographyLead tone="subtlest" className="max-w-[495px] lg:text-[1.3125rem]">
            <FormattedMessage {...homepageMessages.useCasesBody} />
          </TypographyLead>
        </header>
        <FeaturedCampaign />
        {GROUPS.map(({ heading, entries }) => (
          <section
            key={heading.id}
            className="mt-12 grid border-t border-foreground/30 lg:mt-[76px] lg:grid-cols-[minmax(0,34fr)_minmax(0,86fr)]"
          >
            <TypographyH2
              weight="medium"
              className="pt-6 tracking-tight md:text-[1.6875rem] lg:pe-8 lg:pt-7"
            >
              <FormattedMessage {...heading} />
            </TypographyH2>
            <ul className="divide-y">
              {entries.map(([slug, Icon]) => {
                const page = useCasePagesBySlug[slug];
                const story = useCaseStoriesBySlug[slug];
                return (
                  <li key={slug}>
                    <Link
                      href={rewriteAppLocalePath(`/use-cases/${slug}`, locale)}
                      className="group grid min-h-[90px] grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1.5 py-5 sm:grid-cols-[auto_minmax(0,3fr)_minmax(0,7fr)_auto] sm:gap-x-5"
                    >
                      <Icon aria-hidden className="size-6 text-primary" />
                      <TypographyH3
                        size="xsmall"
                        weight="medium"
                        className="text-xl leading-tight tracking-tight group-hover:text-primary group-focus-visible:text-primary"
                      >
                        <FormattedMessage {...shared[page.labelKey]} />
                      </TypographyH3>
                      <TypographyP
                        tone="subtlest"
                        lineHeight="snug"
                        className="col-start-2 row-start-2 sm:col-auto sm:row-auto sm:text-[1.0625rem]"
                      >
                        <FormattedMessage {...story.hero.headline} />
                      </TypographyP>
                      <ArrowRightIcon
                        aria-hidden
                        className="col-start-3 row-start-1 size-6 text-primary sm:col-start-4 rtl:rotate-180"
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <UseCaseCtaSection headline={finalCtaSectionMessages.headline} />
      <div className="mx-auto max-w-7xl px-5 pt-12 sm:px-8 lg:px-10">
        <MarketingFooter columns={footerColumns} />
      </div>
    </div>
  );
}
