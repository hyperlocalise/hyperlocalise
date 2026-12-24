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
import Image from "next/image";
import Link from "next/link";

import { HomepageFaqSection } from "@/components/marketing/homepage-faq-section";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { footerColumns } from "@/components/marketing/marketing-page-content";
import { REQUEST_DEMO_URL } from "@/components/marketing/request-demo";
import { Button } from "@/components/ui/button";
import { List } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Text, TypographyH1, TypographyH2, TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";

import {
  getStartupsFaqItems,
  getStartupsPageCopy,
  slatorLogoSrc,
  slatorUrl,
  startmateLogoSrc,
  startmateUrl,
  startupsHeroImageSrc,
  trustedByLogos,
} from "./startups-page-content";

const SEAFOAM_MESH_GRADIENT_SRC = "/images/mesh/mesh-gradient-1784864145512.jpg";
const SAGE_MESH_GRADIENT_SRC = "/images/mesh/mesh-gradient-1784864073608.jpg";
const LAVENDER_MESH_GRADIENT_SRC = "/images/mesh/mesh-gradient-1784864042890.jpg";

const benefitMeshById = {
  "global-complexity": SEAFOAM_MESH_GRADIENT_SRC,
  "context-without-overhead": SAGE_MESH_GRADIENT_SRC,
  "launch-at-speed": LAVENDER_MESH_GRADIENT_SRC,
} as const;

type StartupsPageProps = {
  locale: AppLocale;
};

export function StartupsPage({ locale }: StartupsPageProps) {
  const copy = getStartupsPageCopy(locale);
  const faqItems = getStartupsFaqItems(locale);
  const logoAltById = {
    "heidi-health": copy.heidiHealthAlt,
    tourfinder: copy.tourfinderAlt,
    tourmatic: copy.tourmaticAlt,
  } as const;

  return (
    <Box minHeight="screen" background="canvas" textColor="foreground" data-testid="page-startups">
      <section className="relative left-1/2 -mt-16 w-screen min-h-[100svh] -translate-x-1/2 overflow-hidden">
        <Image
          src={startupsHeroImageSrc}
          alt=""
          aria-hidden
          fill
          priority
          sizes="100vw"
          className="object-cover object-[center_35%]"
        />
        <div
          className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/45 to-black/85"
          aria-hidden
        />
        <div className="relative z-10 mx-auto flex min-h-[100svh] max-w-5xl flex-col items-center justify-center px-5 py-28 text-center sm:px-8 lg:px-10">
          <TypographyH1 className="max-w-3xl text-white" wrapStyle="balance">
            {copy.headline}
          </TypographyH1>
          <p className="mt-5 text-lg text-white/80 sm:text-xl">{copy.offerLine}</p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              size="lg"
              className="bg-white text-ink hover:bg-white/90"
              render={<a href={REQUEST_DEMO_URL} target="_blank" rel="noopener noreferrer" />}
            >
              {copy.applyCta}
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white"
              render={<Link href={rewriteAppLocalePath("/pricing", locale)} />}
            >
              {copy.seePricingCta}
            </Button>
          </div>
        </div>
      </section>

      <Box centered maxWidth="page">
        <Box tagName="section" border="top" aria-labelledby="startups-why-heading">
          <div className="px-5 py-20 sm:px-8 sm:py-24 lg:px-10">
            <Box maxWidth="article" display="flex" flexDirection="column" spacing="2u">
              <TypographyH2
                id="startups-why-heading"
                className="pb-0 text-3xl leading-tight tracking-[-0.03em] sm:text-4xl md:text-5xl"
              >
                {copy.whyHeading}
              </TypographyH2>
              <TypographyP size="large" tone="subtle">
                {copy.whySubcopy}
              </TypographyP>
            </Box>
            <ol className="mt-14 grid gap-4 sm:gap-5 md:grid-cols-3 md:gap-6">
              {copy.benefits.map((benefit, index) => {
                const meshSrc =
                  benefitMeshById[benefit.id as keyof typeof benefitMeshById] ??
                  SEAFOAM_MESH_GRADIENT_SRC;

                return (
                  <li
                    key={benefit.id}
                    className="relative isolate min-h-[18rem] overflow-hidden rounded-[1.5rem] shadow-floating sm:min-h-[20rem] sm:rounded-[1.75rem]"
                  >
                    <Image
                      src={meshSrc}
                      alt=""
                      aria-hidden
                      fill
                      sizes="(min-width: 768px) 22rem, 100vw"
                      className="object-cover object-center"
                    />
                    <div
                      className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/30 to-black/70"
                      aria-hidden
                    />
                    <div className="relative flex h-full min-h-[18rem] flex-col justify-between gap-8 p-5 sm:min-h-[20rem] sm:p-7">
                      <div className="space-y-3 sm:space-y-4">
                        <p className="font-heading text-sm font-semibold tracking-[0.16em] text-white/70 uppercase">
                          {String(index + 1).padStart(2, "0")}
                        </p>
                        <h3 className="font-heading text-xl font-semibold tracking-tight text-white sm:text-2xl">
                          {benefit.title}
                        </h3>
                      </div>
                      <p className="text-base leading-7 text-white/85">{benefit.body}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </Box>

        <Box tagName="section" border="top" aria-labelledby="startups-proof-heading">
          <div className="flex flex-col gap-16 px-5 py-20 sm:px-8 sm:py-24 lg:px-10">
            <Rows spacing="6u">
              <TypographyH2
                id="startups-proof-heading"
                className="pb-0 text-3xl leading-tight tracking-[-0.03em] sm:text-4xl md:text-5xl"
              >
                {copy.proofHeading}
              </TypographyH2>

              <div className="space-y-8">
                <ul className="flex flex-wrap items-center gap-2 sm:gap-3">
                  {trustedByLogos.map((logo) => (
                    <li key={logo.id}>
                      <a
                        href={logo.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group inline-flex items-center rounded-lg px-4 py-3 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                      >
                        <Image
                          src={logo.src}
                          alt={logoAltById[logo.id]}
                          width={logo.width}
                          height={logo.height}
                          unoptimized={logo.src.endsWith(".svg")}
                          className={cn(
                            "w-auto opacity-70 brightness-0 transition-[opacity,filter] duration-300 group-hover:opacity-100 dark:invert",
                            logo.className,
                          )}
                        />
                      </a>
                    </li>
                  ))}
                </ul>
                <TypographyP maxWidth="42rem" size="large" tone="subtle">
                  {copy.tourfinderResult}
                </TypographyP>
              </div>
            </Rows>

            <div className="flex flex-col gap-6 border-t border-border pt-10">
              <p className="text-[0.7rem] font-medium tracking-[0.18em] text-muted-foreground uppercase">
                {copy.recognitionHeading}
              </p>
              <ul className="grid gap-6 sm:grid-cols-2">
                <li>
                  <a
                    href={startmateUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-36 flex-col items-start justify-center gap-4 rounded-xl bg-muted px-8 py-10 transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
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
                </li>
                <li>
                  <a
                    href={slatorUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-36 flex-col items-start justify-center gap-4 rounded-xl bg-muted px-8 py-10 transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <Image
                      src={slatorLogoSrc}
                      alt={copy.slatorName}
                      width={220}
                      height={57}
                      unoptimized
                      className="h-9 w-auto opacity-60 brightness-0 dark:invert sm:h-10"
                    />
                    <Text tagName="span" size="small" tone="subtle">
                      {copy.slatorDescription}
                    </Text>
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </Box>

        <Box
          tagName="section"
          id="startup-program"
          border="top"
          aria-labelledby="startups-program-heading"
        >
          <div className="grid gap-12 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-start lg:gap-16 lg:px-10">
            <Rows spacing="2.5u">
              <TypographyH2
                id="startups-program-heading"
                className="pb-0 text-3xl leading-tight tracking-[-0.03em] sm:text-4xl md:text-5xl"
              >
                {copy.programHeading}
              </TypographyH2>
              <TypographyP maxWidth="36rem" size="large" tone="subtle">
                {copy.programSubcopy}
              </TypographyP>
              <Box paddingTop="1u">
                <Button
                  size="lg"
                  render={<a href={REQUEST_DEMO_URL} target="_blank" rel="noopener noreferrer" />}
                >
                  {copy.applyCta}
                </Button>
              </Box>
            </Rows>
            <div className="flex flex-col gap-6 rounded-2xl border border-border bg-muted-faint px-6 py-8 sm:px-8">
              <h3 className="font-heading text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                {copy.eligibilityHeading}
              </h3>
              <List spacing="2u">
                {copy.eligibility.map((item) => (
                  <li
                    key={item}
                    className="flex gap-3 border-t border-border pt-4 text-base text-muted-foreground first:border-t-0 first:pt-0"
                  >
                    <span
                      aria-hidden
                      className="mt-2 size-1.5 shrink-0 rounded-full bg-foreground"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </List>
            </div>
          </div>
        </Box>

        <section className="border-t border-border scroll-mt-24">
          <div className="px-5 py-20 sm:px-8 sm:py-24 lg:px-10">
            <HomepageFaqSection items={faqItems} />
          </div>
        </section>

        <Box tagName="section" border="top" aria-labelledby="startups-final-cta-heading">
          <div className="px-5 py-20 text-center sm:px-8 sm:py-24 lg:px-10">
            <TypographyH2
              id="startups-final-cta-heading"
              className="pb-0 text-4xl leading-[1.04] tracking-[-0.04em] normal-case sm:text-5xl"
              weight="bold"
            >
              {copy.finalHeading}
            </TypographyH2>
            <Box display="flex" justifyContent="center" paddingTop="2u">
              <TypographyP maxWidth="36rem" size="large" tone="subtle">
                {copy.finalSubcopy}
              </TypographyP>
            </Box>
            <div className="mt-8 flex justify-center">
              <Button
                size="lg"
                render={<a href={REQUEST_DEMO_URL} target="_blank" rel="noopener noreferrer" />}
              >
                {copy.applyCta}
              </Button>
            </div>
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
