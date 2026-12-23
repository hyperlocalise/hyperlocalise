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
import { ArrowUpRightIcon } from "@phosphor-icons/react/ssr";
import Image from "next/image";

import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { footerColumns } from "@/components/marketing/marketing-page-content";
import { REQUEST_DEMO_URL } from "@/components/marketing/request-demo";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Text, TypographyH1, TypographyH2, TypographyP } from "@/components/ui/typography";

import {
  companyHeroImageSrc,
  founders,
  getCompanyPageCopy,
  startmateLogoSrc,
  startmateUrl,
} from "./company-page-content";

type CompanyPageProps = {
  locale: string;
};

export function CompanyPage({ locale }: CompanyPageProps) {
  const copy = getCompanyPageCopy(locale);

  return (
    <Box minHeight="screen" background="canvas" textColor="foreground" data-testid="page-company">
      <Box centered maxWidth="page">
        <section className="px-5 pt-16 pb-16 sm:px-8 sm:pt-20 sm:pb-20 lg:px-10">
          <div className="max-w-4xl space-y-6">
            <TypographyH1>{copy.headline}</TypographyH1>
            <TypographyP className="max-w-2xl" size="large" tone="subtle">
              {copy.subcopy}
            </TypographyP>
            <Box paddingTop="1u">
              <Button
                size="lg"
                render={<a href={REQUEST_DEMO_URL} target="_blank" rel="noopener noreferrer" />}
              >
                {copy.requestDemo}
              </Button>
            </Box>
          </div>
          <div className="relative mt-12 aspect-[4/3] overflow-hidden rounded-xl border border-border bg-muted sm:mt-14 sm:aspect-[16/7] sm:rounded-2xl">
            <Image
              src={companyHeroImageSrc}
              alt=""
              aria-hidden
              fill
              priority
              sizes="(max-width: 1280px) 100vw, 1280px"
              className="object-cover object-center"
            />
          </div>
        </section>

        <Box tagName="section" border="top" aria-labelledby="company-backed-by-heading">
          <div className="flex flex-col gap-8 px-5 py-16 sm:px-8 sm:py-20 lg:px-10">
            <TypographyH2
              id="company-backed-by-heading"
              className="pb-0 text-3xl leading-tight tracking-[-0.03em] sm:text-4xl md:text-5xl"
              tone="subtle"
            >
              {copy.backedByHeading}
            </TypographyH2>
            <Box border="top" paddingTop="4u">
              <a
                href={startmateUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-36 max-w-md flex-col items-start justify-center gap-4 rounded-xl bg-muted px-8 py-10 transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <Image
                  src={startmateLogoSrc}
                  alt={copy.startmateName}
                  width={220}
                  height={45}
                  unoptimized
                  className="h-9 w-auto opacity-60 brightness-0 dark:invert sm:h-10"
                />
                <Text tagName="span" size="small" tone="subtle">
                  {copy.startmateDescription}
                </Text>
              </a>
            </Box>
          </div>
        </Box>

        <Box tagName="section" border="top" aria-labelledby="company-founders-note-heading">
          <div className="grid gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start lg:gap-16 lg:px-10">
            <TypographyH2
              id="company-founders-note-heading"
              className="pb-0 text-3xl leading-tight tracking-[-0.03em] sm:text-4xl md:text-5xl lg:sticky lg:top-24"
            >
              {copy.foundersNoteHeading}
            </TypographyH2>
            <Rows spacing="2.5u">
              {copy.foundersNoteParagraphs.map((paragraph) => (
                <TypographyP key={paragraph} className="sm:text-lg" tone="subtle">
                  {paragraph}
                </TypographyP>
              ))}
              <div className="flex flex-wrap gap-x-8 gap-y-3 border-t border-border pt-6">
                {founders.map((founder) => (
                  <span
                    key={founder.id}
                    className="font-heading text-lg font-semibold tracking-tight text-foreground"
                  >
                    {founder.name}
                  </span>
                ))}
              </div>
            </Rows>
          </div>
        </Box>

        <Box tagName="section" border="top" aria-labelledby="company-team-heading">
          <div className="px-5 py-16 sm:px-8 sm:py-20 lg:px-10">
            <TypographyH2
              id="company-team-heading"
              className="pb-0 text-3xl leading-tight tracking-[-0.03em] sm:text-4xl md:text-4xl"
            >
              {copy.teamHeading}
            </TypographyH2>
            <ul className="mt-10 grid gap-5 sm:grid-cols-2 sm:gap-6">
              {founders.map((founder) => (
                <li
                  key={founder.id}
                  className="overflow-hidden rounded-2xl border border-border bg-card shadow-resting"
                >
                  <div className="relative aspect-[4/5] overflow-hidden bg-foreground text-background">
                    <div className="flex flex-col gap-2 absolute inset-x-0 top-0 z-10 px-6 pt-8 text-center">
                      <p className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
                        {founder.name}
                      </p>
                      <p className="text-sm font-medium text-background/85 sm:text-base">
                        {copy.cofounderRole}
                      </p>
                    </div>
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[72%]">
                      <Image
                        src={founder.photoSrc}
                        alt={founder.name}
                        fill
                        sizes="(max-width: 640px) 100vw, 40vw"
                        className="object-cover object-top grayscale contrast-125"
                      />
                      <div
                        aria-hidden
                        className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-foreground/30 to-transparent"
                      />
                    </div>
                  </div>
                  <Box border="top" paddingX="2.5u" paddingY="2u">
                    <a
                      href={founder.linkedInUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                      {copy.linkedInLabel}
                      <ArrowUpRightIcon className="size-3.5" />
                    </a>
                  </Box>
                </li>
              ))}
            </ul>
          </div>
        </Box>

        <Box tagName="section" border="top">
          <div className="px-5 pt-20 sm:px-8 sm:pt-24 lg:px-10">
            <MarketingFooter columns={footerColumns} />
          </div>
        </Box>
      </Box>
    </Box>
  );
}
