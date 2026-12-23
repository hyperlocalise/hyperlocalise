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
import Image from "next/image";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { TypographyH2, TypographyP } from "@/components/ui/typography";

import { tourfinderTestimonialSectionMessages } from "./tourfinder-testimonial-section.messages";

const quoteRichTextValues = {
  bold: (chunks: ReactNode) => <strong className="font-semibold text-foreground">{chunks}</strong>,
};

export function TourfinderTestimonialSection() {
  const intl = useIntl();

  return (
    <section id="customers" aria-labelledby="tourfinder-testimonial-heading">
      <div className="relative left-1/2 w-screen -translate-x-1/2 overflow-hidden bg-background text-foreground">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28 lg:px-10 lg:py-32">
          <Box maxWidth="article">
            <p className="text-[0.72rem] font-medium tracking-[0.16em] text-muted-foreground uppercase">
              <FormattedMessage {...tourfinderTestimonialSectionMessages.eyebrow} />
            </p>

            <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-4 sm:mt-6">
              <div>
                <dt className="text-[0.72rem] font-medium tracking-[0.12em] text-muted-foreground uppercase">
                  <FormattedMessage {...tourfinderTestimonialSectionMessages.industryLabel} />
                </dt>
                <dd className="mt-1 text-[0.95rem] font-medium text-foreground">
                  <FormattedMessage {...tourfinderTestimonialSectionMessages.industryValue} />
                </dd>
              </div>
              <div>
                <dt className="text-[0.72rem] font-medium tracking-[0.12em] text-muted-foreground uppercase">
                  <FormattedMessage {...tourfinderTestimonialSectionMessages.locationLabel} />
                </dt>
                <dd className="mt-1 text-[0.95rem] font-medium text-foreground">
                  <FormattedMessage {...tourfinderTestimonialSectionMessages.locationValue} />
                </dd>
              </div>
            </dl>

            <TypographyH2
              id="tourfinder-testimonial-heading"
              className="mt-8 pb-0 text-start text-[2.25rem] leading-[1.04] tracking-[-0.045em] normal-case sm:mt-10 sm:text-5xl md:text-[3.5rem] md:leading-[1.02]"
              weight="bold"
              tone="content"
            >
              <FormattedMessage {...tourfinderTestimonialSectionMessages.headline} />
            </TypographyH2>

            <blockquote className="mt-6 max-w-2xl border-s-2 border-border ps-6 sm:mt-8">
              <TypographyP
                className="pb-0 text-[1.15rem] leading-relaxed sm:text-[1.35rem] sm:leading-[1.4]"
                wrapStyle="pretty"
                tone="subtle"
              >
                <FormattedMessage
                  {...tourfinderTestimonialSectionMessages.quote}
                  values={quoteRichTextValues}
                />
              </TypographyP>
              <footer className="mt-4 text-[0.95rem] font-medium text-foreground">
                <cite className="not-italic">
                  <FormattedMessage {...tourfinderTestimonialSectionMessages.authorName} />
                </cite>
              </footer>
            </blockquote>

            <a
              href="https://tourfinder.vn"
              target="_blank"
              rel="noopener noreferrer"
              className="group/link mt-8 inline-flex items-center gap-3 sm:mt-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Image
                src="/images/customers/tourfinder-logo.png"
                alt={intl.formatMessage(tourfinderTestimonialSectionMessages.logoAlt)}
                width={1177}
                height={294}
                className="h-6 w-auto grayscale transition-[filter] duration-500 ease-out motion-reduce:transition-none group-hover/link:grayscale-0 group-focus-visible/link:grayscale-0 sm:h-7"
              />
              <span className="text-[0.9rem] font-medium text-foreground underline decoration-foreground/25 underline-offset-4 transition-colors group-hover/link:decoration-foreground">
                <FormattedMessage {...tourfinderTestimonialSectionMessages.visitSite} />
              </span>
            </a>
          </Box>

          <a
            href="https://tourfinder.vn"
            target="_blank"
            rel="noopener noreferrer"
            className="group relative mt-12 block overflow-hidden rounded-2xl border border-border bg-muted shadow-[0_36px_110px_color-mix(in_srgb,var(--foreground)_16%,transparent)] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:mt-16 lg:mt-20"
          >
            <Box
              display="flex"
              alignY="center"
              spacing="1u"
              border="bottom"
              borderTone="faint"
              background="faint"
              paddingX="2u"
              paddingY="1.5u"
              aria-hidden
            >
              <span className="size-2.5 rounded-full bg-foreground/15" />
              <span className="size-2.5 rounded-full bg-foreground/15" />
              <span className="size-2.5 rounded-full bg-foreground/15" />
              <span className="ms-3 truncate text-[0.7rem] tracking-wide text-muted-foreground">
                tourfinder.vn
              </span>
            </Box>
            <Image
              src="/images/customers/tourfinder-vn.png"
              alt={intl.formatMessage(tourfinderTestimonialSectionMessages.imageAlt)}
              width={1440}
              height={900}
              className="h-auto w-full grayscale transition-[filter] duration-700 ease-out motion-reduce:transition-none group-hover:grayscale-0 group-focus-visible:grayscale-0"
              sizes="(min-width: 1280px) 1120px, 100vw"
            />
          </a>
        </div>
      </div>
    </section>
  );
}
