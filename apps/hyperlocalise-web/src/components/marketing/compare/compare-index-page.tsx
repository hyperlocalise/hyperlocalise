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
import {
  ArrowsLeftRightIcon,
  GlobeHemisphereWestIcon,
  PlugsConnectedIcon,
  ScalesIcon,
  TranslateIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr";

import {
  COMPARE_CATEGORY_ORDER,
  getCompareCtaCopy,
  getCompareDetailCopy,
  getCompareIndexCopy,
  type ComparePage,
} from "@/components/marketing/compare/compare-page-content";
import {
  COMPARE_BRAND_NAME,
  COMPARE_SECTION_INNER_CLASS,
  CompareBand,
  CompareHeroShell,
  MeshPanel,
  ON_MESH_SECONDARY_BUTTON_CLASS,
  SectionIntro,
  SupportBar,
  SupportLegend,
  competitorSupports,
  countSupport,
  getCompareMesh,
  hyperlocaliseSupports,
} from "@/components/marketing/compare/compare-ui";
import { IntegrationLogoMark } from "@/components/marketing/integrations/integration-logo-mark";
import { MarketingConversionCtaButtons } from "@/components/marketing/marketing-conversion-cta-buttons";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { footerColumns } from "@/components/marketing/marketing-page-content";
import { DotGrid } from "@/components/marketing/use-case/use-case-backdrops";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";
import { brandLogomarkSrc } from "@/lib/brand/brand-assets";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

type CompareIndexPageProps = {
  pages: ComparePage[];
  locale: AppLocale;
};

const PILLAR_ICONS = [TranslateIcon, UsersThreeIcon, ScalesIcon, GlobeHemisphereWestIcon];

/** Hero card: every competitor's coverage stacked against Hyperlocalise. */
function CoverageBoard({
  pages,
  locale,
  supportLabels,
}: {
  pages: ComparePage[];
  locale: AppLocale;
  supportLabels: ReturnType<typeof getCompareDetailCopy>["supportLabels"];
}) {
  const first = pages[0];

  return (
    <Box position="relative">
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-6 -z-10 rounded-[2.5rem] bg-white/10 blur-2xl"
      />
      <div className="overflow-hidden rounded-[1.75rem] border border-white/20 bg-background/95 p-5 text-foreground shadow-floating backdrop-blur-xl sm:p-7">
        {first ? (
          <div className="relative isolate flex items-center gap-3 overflow-hidden rounded-2xl border border-primary-border bg-primary-solid/[0.04] p-3 shadow-[0_24px_60px_-32px_rgba(37,99,235,0.45)]">
            <div
              aria-hidden
              className="absolute inset-x-0 top-0 -z-10 h-1 bg-gradient-to-r from-primary via-info to-purple-600"
            />
            <IntegrationLogoMark logoSrc={brandLogomarkSrc} name={COMPARE_BRAND_NAME} size="sm" />
            <span className="w-24 shrink-0 truncate text-sm font-semibold sm:w-28">
              {COMPARE_BRAND_NAME}
            </span>
            <SupportBar className="flex-1" supports={hyperlocaliseSupports(first.pillars)} />
            <span className="w-10 text-end text-sm font-semibold tabular-nums text-success">
              {first.pillars.reduce((total, pillar) => total + pillar.rows.length, 0)}
            </span>
          </div>
        ) : null}
        <ul className="mt-2 flex flex-col">
          {pages.map((page) => {
            const supports = competitorSupports(page.pillars);
            const counts = countSupport(supports);
            return (
              <li key={page.slug}>
                <Link
                  className="group flex items-center gap-3 rounded-2xl p-3 transition-colors hover:bg-muted"
                  href={rewriteAppLocalePath(`/compare/${page.slug}`, locale)}
                >
                  <IntegrationLogoMark
                    logoSrc={page.logoSrc}
                    name={page.competitorName}
                    size="sm"
                  />
                  <span className="w-24 shrink-0 truncate text-sm font-medium sm:w-28">
                    {page.competitorName}
                  </span>
                  <SupportBar className="flex-1" supports={supports} />
                  <span className="w-10 text-end text-sm font-semibold tabular-nums text-muted-foreground group-hover:text-foreground">
                    {counts.yes}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        <SupportLegend className="mt-4 border-t border-border pt-4" labels={supportLabels} />
      </div>
    </Box>
  );
}

function CompareCard({
  page,
  locale,
  worksWithBadge,
}: {
  page: ComparePage;
  locale: AppLocale;
  worksWithBadge: string;
}) {
  const supports = competitorSupports(page.pillars);
  const counts = countSupport(supports);

  return (
    <li>
      <Link
        className="group relative isolate flex h-full flex-col gap-5 overflow-hidden rounded-[1.75rem] border border-border bg-background p-6 transition-[box-shadow,transform] duration-300 hover:-translate-y-0.5 hover:shadow-floating sm:p-7"
        href={rewriteAppLocalePath(`/compare/${page.slug}`, locale)}
      >
        <DotGrid
          className="opacity-0 transition-opacity duration-500 group-hover:opacity-100"
          fade="radial"
        />
        <Row spacing="1.5u" alignX="spaceBetween" alignY="center" width="auto">
          <Row spacing="1u" alignY="center" width="auto">
            <IntegrationLogoMark logoSrc={brandLogomarkSrc} name={COMPARE_BRAND_NAME} size="md" />
            <ArrowsLeftRightIcon aria-hidden className="size-4 text-muted-foreground" />
            <IntegrationLogoMark logoSrc={page.logoSrc} name={page.competitorName} size="md" />
          </Row>
          {page.integrationSlug ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary-muted px-2.5 py-1 text-xs font-semibold text-primary">
              <PlugsConnectedIcon aria-hidden className="size-3.5" weight="bold" />
              {worksWithBadge}
            </span>
          ) : null}
        </Row>
        <Rows spacing="1u">
          <h3 className="text-xl font-semibold tracking-[-0.025em] text-balance">
            {page.headline}
          </h3>
          <Text lineHeight="loose" size="small" tone="subtle">
            {page.cardSummary}
          </Text>
        </Rows>
        <div className="mt-auto grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 rounded-2xl border border-border bg-muted-faint p-4 text-xs">
          <Text tagName="span" weight="semibold" size="inherit">
            {COMPARE_BRAND_NAME}
          </Text>
          <SupportBar className="h-2" supports={hyperlocaliseSupports(page.pillars)} />
          <Text tagName="span" weight="semibold" numeric="tabular" tone="positive" size="inherit">
            {counts.total}/{counts.total}
          </Text>
          <Text tagName="span" weight="semibold" size="inherit">
            {page.competitorName}
          </Text>
          <SupportBar className="h-2" supports={supports} />
          <span
            className={cn(
              "font-semibold tabular-nums",
              counts.yes === counts.total ? "text-success" : "text-warning",
            )}
          >
            {counts.yes}/{counts.total}
          </span>
        </div>
      </Link>
    </li>
  );
}

export function CompareIndexPage({ pages, locale }: CompareIndexPageProps) {
  const copy = getCompareIndexCopy(locale);
  const ctaCopy = getCompareCtaCopy(locale);
  const supportLabels = getCompareDetailCopy(locale, "").supportLabels;
  const mesh = getCompareMesh();
  const groups = COMPARE_CATEGORY_ORDER.map((category) => ({
    category,
    pages: pages.filter((page) => page.category === category),
  })).filter((group) => group.pages.length > 0);

  return (
    <Box minHeight="screen" background="canvas" textColor="foreground">
      <CompareHeroShell meshSrc={mesh.hero}>
        <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-14">
          <div className="flex flex-col gap-6 text-white">
            <div className="flex w-fit items-center gap-2 rounded-2xl border border-white/20 bg-white/10 p-2 pe-3 backdrop-blur-md">
              <IntegrationLogoMark logoSrc={brandLogomarkSrc} name={COMPARE_BRAND_NAME} size="sm" />
              <ArrowsLeftRightIcon aria-hidden className="size-4 text-white/70" />
              <div className="flex -space-x-2">
                {pages.map((page) => (
                  <div key={page.slug} className="rounded-[0.6rem] ring-2 ring-white/20">
                    <IntegrationLogoMark
                      logoSrc={page.logoSrc}
                      name={page.competitorName}
                      size="sm"
                    />
                  </div>
                ))}
              </div>
            </div>
            <h1 className="font-heading text-[clamp(2.4rem,4.8vw,4.25rem)] leading-[1.03] tracking-[-0.035em] text-balance">
              {copy.headline}
            </h1>
            <p className="max-w-xl text-base leading-7 text-pretty text-white/80 sm:text-lg sm:leading-8">
              {copy.subcopy}
            </p>
            <MarketingConversionCtaButtons
              className="flex flex-col items-start gap-3 pt-1 sm:flex-row sm:items-center"
              primaryButtonClassName="rounded-full px-5"
              secondaryButtonClassName={ON_MESH_SECONDARY_BUTTON_CLASS}
            />
          </div>
          <CoverageBoard locale={locale} pages={pages} supportLabels={supportLabels} />
        </div>
      </CompareHeroShell>

      <CompareBand bordered={false} className="pt-6 lg:pt-10">
        <Rows spacing="6u">
          <SectionIntro title={copy.pillarsHeading} />
          <ul className="grid gap-4 md:grid-cols-3">
            {copy.pillars.map((pillar, index) => {
              const PillarIcon = PILLAR_ICONS[index % PILLAR_ICONS.length] ?? TranslateIcon;
              return (
                <li
                  key={pillar.key}
                  className="group relative isolate flex flex-col gap-4 overflow-hidden rounded-[1.5rem] border border-border bg-background p-6 transition-shadow duration-300 hover:shadow-floating"
                >
                  <DotGrid
                    className="opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                    fade="radial"
                  />
                  <Row spacing="0" alignX="spaceBetween" alignY="center">
                    <span className="relative isolate flex size-11 items-center justify-center overflow-hidden rounded-xl text-white shadow-raised">
                      <Image
                        alt=""
                        className="-z-10 object-cover"
                        fill
                        sizes="44px"
                        src={mesh.hero}
                        unoptimized
                      />
                      <span aria-hidden className="absolute inset-0 -z-10 bg-black/25" />
                      <PillarIcon aria-hidden className="size-5" weight="duotone" />
                    </span>
                    <Text
                      tagName="span"
                      size="small"
                      weight="semibold"
                      tone="subtle"
                      numeric="tabular"
                    >
                      {String(index + 1).padStart(2, "0")}
                    </Text>
                  </Row>
                  <h3 className="text-lg font-semibold tracking-[-0.02em]">{pillar.title}</h3>
                  <Text lineHeight="loose" size="small" tone="subtle">
                    {pillar.summary}
                  </Text>
                </li>
              );
            })}
          </ul>
        </Rows>
      </CompareBand>

      {groups.map((group, index) => (
        <CompareBand
          key={group.category}
          className={index % 2 === 0 ? "bg-muted-faint" : undefined}
          dots={index % 2 === 0}
        >
          <Rows spacing="6u">
            <SectionIntro title={group.pages[0]?.categoryLabel ?? ""} />
            <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {group.pages.map((page) => (
                <CompareCard
                  key={page.slug}
                  locale={locale}
                  page={page}
                  worksWithBadge={copy.worksWithBadge}
                />
              ))}
            </ul>
          </Rows>
        </CompareBand>
      ))}

      <CompareBand bordered={false} className="pb-20 pt-4 lg:pt-4">
        <MeshPanel className="px-6 py-20 text-center sm:px-10 sm:py-24" meshSrc={mesh.accent}>
          <h2 className="mx-auto max-w-3xl font-heading text-4xl leading-[1.04] tracking-[-0.04em] text-balance sm:text-5xl">
            {ctaCopy.headline}
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-pretty text-white/80 sm:text-lg">
            {ctaCopy.description}
          </p>
          <MarketingConversionCtaButtons
            className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
            primaryButtonClassName="rounded-full px-5"
            secondaryButtonClassName={ON_MESH_SECONDARY_BUTTON_CLASS}
          />
        </MeshPanel>
      </CompareBand>

      <Box tagName="section" border="top">
        <div className={cn(COMPARE_SECTION_INNER_CLASS, "pt-16")}>
          <MarketingFooter columns={footerColumns} />
        </div>
      </Box>
    </Box>
  );
}
