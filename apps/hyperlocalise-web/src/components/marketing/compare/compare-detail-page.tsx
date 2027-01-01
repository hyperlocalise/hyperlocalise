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
import Link from "next/link";
import { buildCompareMatrix } from "@/components/marketing/compare/matrix/build-compare-matrix";
import { CompareMatrix } from "@/components/marketing/compare/matrix/compare-matrix";
import { matrixPageCopy } from "@/components/marketing/compare/matrix/compare-matrix.copy";
import { MatrixIntro } from "@/components/marketing/compare/matrix/matrix-intro";
import { PictureWindow } from "@/components/marketing/compare/matrix/picture-window";
import { getIntlShape } from "@/lib/app-i18n/intl";
import {
  ArrowsLeftRightIcon,
  CaretDownIcon,
  CheckIcon,
  InfoIcon,
  LightbulbIcon,
  PlusIcon,
  ScalesIcon,
} from "@phosphor-icons/react/ssr";
import Image from "next/image";

import {
  getCompareCtaCopy,
  getCompareDetailCopy,
  getComparePages,
  getRelatedComparePages,
  type ComparePage,
  type ComparePillar,
  type CompareTitledText,
} from "@/components/marketing/compare/compare-page-content";
import {
  COMPARE_BRAND_NAME,
  COMPARE_EYEBROW_CLASS,
  COMPARE_SECTION_INNER_CLASS,
  CompareBand,
  CompareHeroShell,
  MeshPanel,
  SUPPORT_ORDER,
  SUPPORT_STYLES,
  SectionIntro,
  SupportBar,
  SupportChip,
  SupportIcon,
  SupportLegend,
  competitorSupports,
  countSupport,
  getCompareMesh,
  hyperlocaliseSupports,
} from "@/components/marketing/compare/compare-ui";
import { IntegrationLogoMark } from "@/components/marketing/integrations/integration-logo-mark";
import { MarketingConversionCtaButtons } from "@/components/marketing/marketing-conversion-cta-buttons";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { contactUrl, footerColumns } from "@/components/marketing/marketing-page-content";
import { REQUEST_DEMO_URL } from "@/components/marketing/request-demo";
import { DotGrid } from "@/components/marketing/use-case/use-case-backdrops";
import { BackIcon, ForwardIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";
import { brandLogomarkSrc } from "@/lib/brand/brand-assets";
import { cn } from "@/lib/primitives/cn";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

type CompareDetailPageProps = {
  page: ComparePage;
  locale: AppLocale;
};

type CompareDetailCopy = ReturnType<typeof getCompareDetailCopy>;

const CARD_SHADOW = "shadow-floating";
const BRAND_CARD_SHADOW = "shadow-[0_24px_60px_-32px_rgba(37,99,235,0.45)]";

function BrandTopBar() {
  return (
    <div
      aria-hidden
      className="absolute inset-x-0 top-0 -z-10 h-1 bg-gradient-to-r from-primary via-info to-purple-600"
    />
  );
}

function MeshIconTile({
  meshSrc,
  children,
  className,
}: {
  meshSrc: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "relative isolate flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl text-white shadow-raised",
        className,
      )}
    >
      <Image alt="" className="-z-10 object-cover" fill sizes="44px" src={meshSrc} unoptimized />
      <span aria-hidden className="absolute inset-0 -z-10 bg-black/25" />
      {children}
    </span>
  );
}

/** Hero card: each product's coverage, total and per pillar, in green / amber / red. */
function CoverageScorecard({ page, copy }: { page: ComparePage; copy: CompareDetailCopy }) {
  const hlSupports = hyperlocaliseSupports(page.pillars);
  const competitorAll = competitorSupports(page.pillars);
  const products = [
    {
      key: "hyperlocalise",
      name: COMPARE_BRAND_NAME,
      logoSrc: brandLogomarkSrc,
      supports: hlSupports,
      highlight: true,
    },
    {
      key: "competitor",
      name: page.competitorName,
      logoSrc: page.logoSrc,
      supports: competitorAll,
      highlight: false,
    },
  ];

  return (
    <Box position="relative">
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-6 -z-10 rounded-[2.5rem] bg-white/10 blur-2xl"
      />
      <div className="overflow-hidden rounded-[1.75rem] border border-white/20 bg-background/95 p-5 text-foreground shadow-floating backdrop-blur-xl sm:p-7">
        <Row
          spacing="1u"
          alignX="spaceBetween"
          alignY="baseline"
          wrap="wrap"
          constrainChildren={false}
        >
          <Text size="small" weight="semibold">
            {copy.atAGlanceHeading}
          </Text>
          <Text size="xsmall" tone="subtle">
            {copy.capabilityCount}
          </Text>
        </Row>

        <div className="mt-5 flex flex-col gap-3">
          {products.map((product) => {
            const counts = countSupport(product.supports);
            return (
              <div
                key={product.key}
                className={cn(
                  "relative isolate flex flex-col gap-3 overflow-hidden rounded-2xl border p-4",
                  product.highlight
                    ? cn("border-primary-border bg-primary-solid/[0.04]", BRAND_CARD_SHADOW)
                    : "border-border bg-muted-faint",
                )}
              >
                {product.highlight ? <BrandTopBar /> : null}
                <Row spacing="1.5u" alignY="center" width="auto">
                  <IntegrationLogoMark logoSrc={product.logoSrc} name={product.name} size="sm" />
                  <Text minWidth="0" flexSize="grow" lineClamp={1} weight="semibold" size="inherit">
                    {product.name}
                  </Text>
                  <p className="text-2xl font-semibold tracking-[-0.03em] tabular-nums">
                    {counts.yes}
                    <Text tagName="span" size="small" weight="medium" tone="subtle">
                      /{counts.total}
                    </Text>
                  </p>
                </Row>
                <SupportBar supports={product.supports} />
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {SUPPORT_ORDER.filter((support) => counts[support] > 0).map((support) => (
                    <Row tagName="li" key={support} spacing="0.75u" alignY="center" width="auto">
                      <SupportIcon className="size-3.5" support={support} />
                      <Text
                        tagName="span"
                        weight="semibold"
                        tone="content"
                        numeric="tabular"
                        size="inherit"
                      >
                        {counts[support]}
                      </Text>
                      {copy.supportLabels[support]}
                    </Row>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>

        <ul className="mt-5 flex flex-col divide-y divide-border border-t border-border">
          {page.pillars.map((pillar) => {
            const pillarCompetitor = pillar.rows.map((row) => row.competitorSupport);
            return (
              <li key={pillar.key}>
                <a
                  className="group flex items-center gap-4 py-3 text-sm transition-colors hover:text-primary"
                  href={`#pillar-${pillar.key}`}
                >
                  <span className="w-24 shrink-0 font-medium sm:w-28">{pillar.title}</span>
                  <Box
                    tagName="span"
                    display="flex"
                    minWidth="0"
                    flexSize="grow"
                    flexDirection="column"
                    spacing="0.75u"
                  >
                    <SupportBar
                      className="h-1.5"
                      supports={pillar.rows.map(() => "yes" as const)}
                    />
                    <SupportBar className="h-1.5" supports={pillarCompetitor} />
                  </Box>
                  <ForwardIcon
                    aria-hidden
                    className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                  />
                </a>
              </li>
            );
          })}
        </ul>
        <SupportLegend className="mt-4" labels={copy.supportLabels} />
      </div>
    </Box>
  );
}

function DetailHero({
  page,
  copy,
  compareIndexHref,
  integrationHref,
}: {
  page: ComparePage;
  copy: CompareDetailCopy;
  compareIndexHref: string;
  integrationHref: string | null;
}) {
  const mesh = getCompareMesh(page.slug);

  return (
    <CompareHeroShell meshSrc={mesh.hero}>
      <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-14">
        <div className="flex flex-col gap-6 text-white">
          <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false}>
            <Link
              className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 py-1 ps-2 pe-3 text-xs font-medium text-white backdrop-blur-md transition-colors hover:bg-white/20"
              href={compareIndexHref}
            >
              <BackIcon aria-hidden className="size-3.5" />
              {copy.backToCompare}
            </Link>
            <p className="text-xs font-semibold tracking-[0.18em] text-white/75 uppercase">
              {page.categoryLabel}
            </p>
          </Row>

          <div className="flex w-fit items-center gap-3 rounded-2xl border border-white/20 bg-white/10 p-2 pe-4 backdrop-blur-md">
            <IntegrationLogoMark logoSrc={brandLogomarkSrc} name={COMPARE_BRAND_NAME} size="md" />
            <ArrowsLeftRightIcon aria-hidden className="size-4 text-white/70" />
            <IntegrationLogoMark logoSrc={page.logoSrc} name={page.competitorName} size="md" />
          </div>

          <h1 className="font-heading text-[clamp(2.4rem,4.8vw,4.25rem)] leading-[1.03] tracking-[-0.035em] text-balance">
            {page.headline}
          </h1>
          <p className="max-w-xl text-base leading-7 text-pretty text-white/80 sm:text-lg sm:leading-8">
            {page.subhead}
          </p>
          <div className="flex flex-col items-start gap-3 pt-1 sm:flex-row sm:items-center">
            <Button
              shape="pill"
              render={<a href={REQUEST_DEMO_URL} rel="noopener noreferrer" target="_blank" />}
              size="lg"
            >
              {copy.requestDemoCta}
            </Button>
            {integrationHref ? (
              <Button
                shape="pill"
                surface="dark"
                render={<Link href={integrationHref} />}
                size="lg"
                variant="outline"
              >
                {copy.integrationLink}
              </Button>
            ) : null}
          </div>
        </div>

        <CoverageScorecard copy={copy} page={page} />
      </div>
    </CompareHeroShell>
  );
}

function ShortAnswerSection({ page, copy }: { page: ComparePage; copy: CompareDetailCopy }) {
  const [lead, ...rest] = page.shortAnswer;

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-16">
      <Rows spacing="3u">
        <p className={COMPARE_EYEBROW_CLASS}>{copy.shortAnswerHeading}</p>
        {lead ? (
          <p className="font-heading text-[clamp(1.6rem,2.6vw,2.25rem)] leading-[1.2] tracking-[-0.025em] text-balance">
            {lead}
          </p>
        ) : null}
        {rest.map((paragraph) => (
          <p
            key={paragraph}
            className="text-base leading-7 text-pretty text-muted-foreground sm:text-lg"
          >
            {paragraph}
          </p>
        ))}
        <p className="flex gap-3 rounded-2xl border border-border bg-muted-faint p-4 text-sm leading-6 text-muted-foreground">
          <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" weight="fill" />
          {copy.biasNote}
        </p>
      </Rows>

      <Rows spacing="2u">
        <div
          className={cn(
            "relative isolate flex flex-col gap-4 overflow-hidden rounded-[1.75rem] border border-primary-border bg-background p-6 sm:p-7",
            BRAND_CARD_SHADOW,
          )}
        >
          <BrandTopBar />
          <DotGrid className="opacity-50" fade="radial" />
          <Row spacing="1.5u" alignY="center" width="auto">
            <IntegrationLogoMark logoSrc={brandLogomarkSrc} name={COMPARE_BRAND_NAME} size="md" />
            <Rows spacing="0">
              <span className="text-xs font-semibold text-primary">{copy.bestForLabel}</span>
              <Text tagName="span" weight="semibold" size="inherit">
                {COMPARE_BRAND_NAME}
              </Text>
            </Rows>
          </Row>
          <p className="text-[0.95rem] leading-7 font-medium">{page.hyperlocaliseBestFor}</p>
        </div>
        <div className="flex flex-col gap-4 rounded-[1.75rem] border border-border bg-muted-faint p-6 sm:p-7">
          <Row spacing="1.5u" alignY="center">
            <IntegrationLogoMark logoSrc={page.logoSrc} name={page.competitorName} size="md" />
            <Rows spacing="0">
              <Text tagName="span" size="xsmall" weight="semibold" tone="subtle">
                {copy.bestForLabel}
              </Text>
              <Text tagName="span" weight="semibold" size="inherit">
                {page.competitorName}
              </Text>
            </Rows>
          </Row>
          <p className="text-[0.95rem] leading-7 text-muted-foreground">{page.competitorBestFor}</p>
        </div>
      </Rows>
    </div>
  );
}

function PillarCard({
  pillar,
  index,
  copy,
  page,
  meshSrc,
}: {
  pillar: ComparePillar;
  index: number;
  copy: CompareDetailCopy;
  page: ComparePage;
  meshSrc: string;
}) {
  const competitorCounts = countSupport(pillar.rows.map((row) => row.competitorSupport));

  return (
    <section
      aria-labelledby={`pillar-${pillar.key}-title`}
      className={cn(
        "scroll-mt-24 overflow-hidden rounded-[1.75rem] border border-border bg-background",
        CARD_SHADOW,
      )}
      id={`pillar-${pillar.key}`}
    >
      <div className="flex flex-col gap-6 p-6 sm:p-8 lg:p-10">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
          <Row spacing="2u" width="auto">
            <MeshIconTile meshSrc={meshSrc}>
              <Text tagName="span" size="small" weight="semibold" numeric="tabular">
                {String(index + 1).padStart(2, "0")}
              </Text>
            </MeshIconTile>
            <div className="flex max-w-2xl flex-col gap-2">
              <h3
                className="text-2xl font-semibold tracking-[-0.03em] sm:text-[1.75rem]"
                id={`pillar-${pillar.key}-title`}
              >
                {pillar.title}
              </h3>
              <p className="text-[0.95rem] leading-7 text-muted-foreground">{pillar.summary}</p>
            </div>
          </Row>

          <div className="grid w-full shrink-0 grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 rounded-2xl border border-border bg-muted-faint p-4 text-sm lg:w-72">
            <IntegrationLogoMark logoSrc={brandLogomarkSrc} name={COMPARE_BRAND_NAME} size="sm" />
            <SupportBar supports={pillar.rows.map(() => "yes" as const)} />
            <Text tagName="span" weight="semibold" numeric="tabular" tone="positive" size="inherit">
              {pillar.rows.length}/{pillar.rows.length}
            </Text>
            <IntegrationLogoMark logoSrc={page.logoSrc} name={page.competitorName} size="sm" />
            <SupportBar supports={pillar.rows.map((row) => row.competitorSupport)} />
            <span
              className={cn(
                "font-semibold tabular-nums",
                competitorCounts.yes === competitorCounts.total
                  ? "text-success"
                  : competitorCounts.yes === 0
                    ? "text-destructive"
                    : "text-warning",
              )}
            >
              {competitorCounts.yes}/{competitorCounts.total}
            </span>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-muted-faint p-5 sm:p-6">
            <Row spacing="1.25u" alignY="center">
              <IntegrationLogoMark logoSrc={page.logoSrc} name={page.competitorName} size="sm" />
              <Text size="small" weight="semibold" tone="subtle">
                {copy.competitorHowLabel}
              </Text>
            </Row>
            <p className="text-[0.95rem] leading-7 text-muted-foreground">
              {pillar.competitorDiscussion}
            </p>
          </div>
          <div className="relative isolate flex flex-col gap-3 overflow-hidden rounded-2xl border border-primary-border bg-primary-solid/[0.03] p-5 sm:p-6">
            <BrandTopBar />
            <Row spacing="1.25u" alignY="center">
              <IntegrationLogoMark logoSrc={brandLogomarkSrc} name={COMPARE_BRAND_NAME} size="sm" />
              <p className="text-sm font-semibold text-primary">{copy.hyperlocaliseHowLabel}</p>
            </Row>
            <p className="text-[0.95rem] leading-7">{pillar.hyperlocaliseDiscussion}</p>
          </div>
        </div>
      </div>

      <Box overflow="scrollX" border="top">
        <table className="w-full min-w-[44rem] border-collapse text-start text-sm">
          <thead>
            <tr className="text-xs">
              <th
                className="w-[24%] bg-muted-faint px-6 py-4 text-start font-semibold text-muted-foreground sm:px-8 lg:px-10"
                scope="col"
              >
                {copy.capabilityColumn}
              </th>
              <th className="w-[38%] bg-primary-solid/[0.07] px-5 py-4 text-start" scope="col">
                <span className="flex items-center gap-2 text-sm font-semibold text-primary">
                  <IntegrationLogoMark
                    logoSrc={brandLogomarkSrc}
                    name={COMPARE_BRAND_NAME}
                    size="sm"
                  />
                  {COMPARE_BRAND_NAME}
                </span>
              </th>
              <th
                className="w-[38%] bg-muted-faint px-5 py-4 text-start sm:pe-8 lg:pe-10"
                scope="col"
              >
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <IntegrationLogoMark
                    logoSrc={page.logoSrc}
                    name={page.competitorName}
                    size="sm"
                  />
                  {page.competitorName}
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pillar.rows.map((row) => (
              <tr key={row.key} className="border-t border-border align-top">
                <th
                  className="px-6 py-5 text-start font-semibold text-foreground sm:px-8 lg:px-10"
                  scope="row"
                >
                  {row.label}
                </th>
                <td className="bg-primary-solid/[0.035] px-5 py-5">
                  <Rows spacing="1u">
                    <SupportChip label={copy.supportLabels.yes} support="yes" />
                    <span className="leading-6 text-foreground">{row.hyperlocalise}</span>
                  </Rows>
                </td>
                <td
                  className={cn(
                    "px-5 py-5 sm:pe-8 lg:pe-10",
                    SUPPORT_STYLES[row.competitorSupport].cell,
                  )}
                >
                  <Rows spacing="1u">
                    <SupportChip
                      label={copy.supportLabels[row.competitorSupport]}
                      support={row.competitorSupport}
                    />
                    <span className="leading-6 text-muted-foreground">{row.competitor}</span>
                  </Rows>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Box>

      <div className="relative isolate flex gap-4 overflow-hidden border-t border-primary-border bg-primary-solid/[0.06] px-6 py-5 sm:px-8 lg:px-10">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-solid text-primary-foreground">
          <LightbulbIcon aria-hidden className="size-4" weight="fill" />
        </span>
        <p className="text-[0.95rem] leading-7">
          <span className="font-semibold text-primary">{copy.takeawayLabel}: </span>
          {pillar.takeaway}
        </p>
      </div>
    </section>
  );
}

function StrengthsSection({ page, copy }: { page: ComparePage; copy: CompareDetailCopy }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="flex flex-col gap-6 rounded-[1.75rem] border border-border bg-muted-faint p-6 sm:p-8">
        <Row spacing="1.5u" alignY="center">
          <IntegrationLogoMark logoSrc={page.logoSrc} name={page.competitorName} size="md" />
          <h3 className="text-xl font-semibold tracking-[-0.02em]">
            {copy.competitorStrengthsHeading}
          </h3>
        </Row>
        <TitledItems icon="plus" items={page.competitorStrengths} />
      </div>
      <div
        className={cn(
          "relative isolate flex flex-col gap-6 overflow-hidden rounded-[1.75rem] border border-primary-border bg-background p-6 sm:p-8",
          BRAND_CARD_SHADOW,
        )}
      >
        <BrandTopBar />
        <DotGrid className="opacity-50" fade="radial" />
        <Row spacing="1.5u" alignY="center" width="auto">
          <IntegrationLogoMark logoSrc={brandLogomarkSrc} name={COMPARE_BRAND_NAME} size="md" />
          <h3 className="text-xl font-semibold tracking-[-0.02em]">
            {copy.hyperlocaliseStrengthsHeading}
          </h3>
        </Row>
        <TitledItems icon="check" items={page.hyperlocaliseStrengths} />
      </div>
    </div>
  );
}

function TitledItems({ items, icon }: { items: CompareTitledText[]; icon: "check" | "plus" }) {
  return (
    <ul className="flex flex-col gap-5">
      {items.map((item) => (
        <Row tagName="li" key={item.title} spacing="1.5u" width="auto">
          {icon === "check" ? (
            <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-success-solid text-white">
              <CheckIcon aria-hidden className="size-3.5" weight="bold" />
            </span>
          ) : (
            <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-foreground/70">
              <PlusIcon aria-hidden className="size-3.5" weight="bold" />
            </span>
          )}
          <Rows spacing="0.5u">
            <p className="font-semibold tracking-[-0.01em]">{item.title}</p>
            <Text lineHeight="loose" size="small" tone="subtle">
              {item.description}
            </Text>
          </Rows>
        </Row>
      ))}
    </ul>
  );
}

function CardGrid({
  items,
  meshSrc,
  Icon,
}: {
  items: CompareTitledText[];
  meshSrc: string;
  Icon: typeof InfoIcon;
}) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => (
        <li
          key={item.title}
          className="group relative isolate flex flex-col gap-4 overflow-hidden rounded-[1.5rem] border border-border bg-background p-6 transition-shadow duration-300 hover:shadow-floating"
        >
          <DotGrid
            className="opacity-0 transition-opacity duration-500 group-hover:opacity-100"
            fade="radial"
          />
          <MeshIconTile meshSrc={meshSrc}>
            <Icon aria-hidden className="size-5" weight="duotone" />
          </MeshIconTile>
          <h3 className="text-lg font-semibold tracking-[-0.02em]">{item.title}</h3>
          <Text lineHeight="loose" size="small" tone="subtle">
            {item.description}
          </Text>
        </li>
      ))}
    </ul>
  );
}

function TogetherSection({
  page,
  copy,
  integrationHref,
}: {
  page: ComparePage;
  copy: CompareDetailCopy;
  integrationHref: string | null;
}) {
  return (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
      <div className="flex flex-col gap-6 lg:sticky lg:top-28 lg:self-start">
        <div className="flex w-fit items-center gap-3 rounded-2xl border border-border bg-background p-2 pe-4 shadow-resting">
          <IntegrationLogoMark logoSrc={brandLogomarkSrc} name={COMPARE_BRAND_NAME} size="md" />
          <PlusIcon aria-hidden className="size-4 text-muted-foreground" weight="bold" />
          <IntegrationLogoMark logoSrc={page.logoSrc} name={page.competitorName} size="md" />
        </div>
        <SectionIntro body={copy.togetherIntro} title={copy.togetherHeading} />
        {integrationHref ? (
          <Link
            className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline"
            href={integrationHref}
          >
            {copy.integrationLink}
            <ForwardIcon aria-hidden className="size-3.5" />
          </Link>
        ) : null}
      </div>
      <ol className="relative flex flex-col gap-4 ps-10 before:absolute before:inset-y-4 before:start-[0.9375rem] before:w-px before:bg-gradient-to-b before:from-primary/60 before:via-border before:to-transparent">
        {page.togetherSteps.map((step, index) => (
          <li key={step.title} className="relative">
            <span
              aria-hidden
              className="absolute -start-10 top-5 flex size-8 items-center justify-center rounded-full border-4 border-background bg-primary-solid text-xs font-semibold text-primary-foreground tabular-nums"
            >
              {index + 1}
            </span>
            <div className="flex flex-col gap-2 rounded-2xl border border-border bg-background p-5 sm:p-6">
              <h3 className="text-lg font-semibold tracking-[-0.02em]">{step.title}</h3>
              <Text lineHeight="loose" size="small" tone="subtle">
                {step.description}
              </Text>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ChooseSection({
  page,
  copy,
  meshSrc,
}: {
  page: ComparePage;
  copy: CompareDetailCopy;
  meshSrc: string;
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
      <MeshPanel className="p-6 sm:p-10" meshSrc={meshSrc} overlayClassName="bg-black/45">
        <Rows spacing="3u">
          <Row spacing="1.5u" alignY="center">
            <IntegrationLogoMark logoSrc={brandLogomarkSrc} name={COMPARE_BRAND_NAME} size="md" />
            <h3 className="text-2xl font-semibold tracking-[-0.03em]">
              {copy.chooseHyperlocaliseHeading}
            </h3>
          </Row>
          <List spacing="2u">
            {page.chooseHyperlocalise.map((item) => (
              <li key={item} className="flex gap-3 text-[0.95rem] leading-7 font-medium">
                <span className="mt-1 flex size-5 shrink-0 items-center justify-center rounded-full bg-success-solid text-success">
                  <CheckIcon aria-hidden className="size-3" weight="bold" />
                </span>
                {item}
              </li>
            ))}
          </List>
        </Rows>
      </MeshPanel>
      <div className="flex flex-col gap-6 rounded-[1.75rem] border border-border bg-background p-6 sm:p-10">
        <Row spacing="1.5u" alignY="center">
          <IntegrationLogoMark logoSrc={page.logoSrc} name={page.competitorName} size="md" />
          <h3 className="text-2xl font-semibold tracking-[-0.03em]">
            {copy.chooseCompetitorHeading}
          </h3>
        </Row>
        <List spacing="2u">
          {page.chooseCompetitor.map((item) => (
            <li key={item} className="flex gap-3 text-[0.95rem] leading-7 text-muted-foreground">
              <span className="mt-1 flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-foreground/70">
                <CheckIcon aria-hidden className="size-3" weight="bold" />
              </span>
              {item}
            </li>
          ))}
        </List>
      </div>
    </div>
  );
}

function VerdictSection({ page, copy }: { page: ComparePage; copy: CompareDetailCopy }) {
  const [lead, ...rest] = page.verdict;
  return (
    <div className="mx-auto flex max-w-4xl flex-col items-center gap-6 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-primary-muted text-primary">
        <ScalesIcon aria-hidden className="size-6" weight="duotone" />
      </span>
      <p className={COMPARE_EYEBROW_CLASS}>{copy.verdictHeading}</p>
      {lead ? (
        <p className="font-heading text-[clamp(1.6rem,2.8vw,2.5rem)] leading-[1.2] tracking-[-0.03em] text-balance">
          {lead}
        </p>
      ) : null}
      {rest.map((paragraph) => (
        <p
          key={paragraph}
          className="max-w-2xl text-base leading-7 text-pretty text-muted-foreground sm:text-lg"
        >
          {paragraph}
        </p>
      ))}
    </div>
  );
}

function FaqSection({ page, copy }: { page: ComparePage; copy: CompareDetailCopy }) {
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] lg:gap-16">
      <div className="lg:sticky lg:top-28 lg:self-start">
        <SectionIntro title={copy.faqHeading} />
      </div>
      <Rows spacing="1.5u">
        {page.faqs.map((item) => (
          <details
            key={item.question}
            className="group rounded-2xl border border-border bg-background px-5 transition-shadow open:shadow-floating sm:px-6"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-base font-semibold tracking-[-0.01em] text-foreground marker:content-none [&::-webkit-details-marker]:hidden">
              {item.question}
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors group-open:bg-primary-solid group-open:text-primary-foreground">
                <CaretDownIcon
                  aria-hidden
                  className="size-4 transition-transform group-open:rotate-180"
                />
              </span>
            </summary>
            <p className="pb-5 text-[0.95rem] leading-7 text-muted-foreground">{item.answer}</p>
          </details>
        ))}
      </Rows>
    </div>
  );
}

function RelatedSection({
  pages,
  copy,
  locale,
}: {
  pages: ComparePage[];
  copy: CompareDetailCopy;
  locale: AppLocale;
}) {
  return (
    <div className="flex flex-col gap-10">
      <SectionIntro title={copy.relatedHeading} />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {pages.map((related) => {
          return (
            <li key={related.slug}>
              <Link
                className="group flex h-full flex-col gap-4 rounded-[1.5rem] border border-border bg-background p-5 transition-[box-shadow,transform] duration-300 hover:-translate-y-0.5 hover:shadow-floating"
                href={rewriteAppLocalePath(`/compare/${related.slug}`, locale)}
              >
                <Row spacing="1u" alignY="center" width="auto">
                  <IntegrationLogoMark
                    logoSrc={brandLogomarkSrc}
                    name={COMPARE_BRAND_NAME}
                    size="sm"
                  />
                  <ArrowsLeftRightIcon aria-hidden className="size-3.5 text-muted-foreground" />
                  <IntegrationLogoMark
                    logoSrc={related.logoSrc}
                    name={related.competitorName}
                    size="sm"
                  />
                </Row>
                <p className="font-semibold tracking-[-0.02em] text-balance">{related.headline}</p>
                <Text lineHeight="loose" lineClamp={3} size="small" tone="subtle">
                  {related.cardSummary}
                </Text>
                <div className="mt-auto flex flex-col gap-1.5">
                  <SupportBar className="h-1.5" supports={hyperlocaliseSupports(related.pillars)} />
                  <SupportBar className="h-1.5" supports={competitorSupports(related.pillars)} />
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function CompareDetailPage({ page, locale }: CompareDetailPageProps) {
  const capabilityTotal = page.pillars.reduce((total, pillar) => total + pillar.rows.length, 0);
  const copy = getCompareDetailCopy(locale, page.competitorName, capabilityTotal, page.reviewedOn);
  const ctaCopy = getCompareCtaCopy(locale);
  const mesh = getCompareMesh(page.slug);
  const compareIndexHref = rewriteAppLocalePath("/compare", locale);
  const integrationHref = page.integrationSlug
    ? rewriteAppLocalePath(`/integrations/${page.integrationSlug}`, locale)
    : null;
  const relatedPages = getRelatedComparePages(locale, page);
  const intl = getIntlShape(locale);
  const matrix = buildCompareMatrix(locale, getComparePages(locale), page.slug);
  // Dubbing and machine translation pages have one table, with every product of the same kind.
  const onPlatforms = matrix.hasSources;

  return (
    <Box minHeight="screen" background="canvas" textColor="foreground">
      <DetailHero
        compareIndexHref={compareIndexHref}
        copy={copy}
        integrationHref={integrationHref}
        page={page}
      />

      <CompareBand bordered={false} className="pt-6 lg:pt-10">
        <ShortAnswerSection copy={copy} page={page} />
      </CompareBand>

      <section className="scroll-mt-16" id={onPlatforms ? "features" : "comparison"}>
        <PictureWindow>
          <MatrixIntro
            body={
              onPlatforms ? intl.formatMessage(matrixPageCopy.platformLead) : copy.comparisonIntro
            }
            title={
              onPlatforms
                ? intl.formatMessage(matrixPageCopy.platformHeading, {
                    competitor: page.competitorName,
                  })
                : copy.comparisonHeading
            }
          />
          <CompareMatrix
            label={intl.formatMessage(matrixPageCopy.label)}
            locale={locale}
            matrix={matrix}
          />
        </PictureWindow>
      </section>

      {onPlatforms ? (
        <CompareBand className="bg-muted-faint" dots id="comparison">
          <div className="flex flex-col gap-10">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
              <SectionIntro body={copy.comparisonIntro} title={copy.comparisonHeading} />
              <SupportLegend className="lg:justify-end" labels={copy.supportLabels} />
            </div>
            <Rows spacing="3u">
              {page.pillars.map((pillar, index) => (
                <PillarCard
                  key={pillar.key}
                  copy={copy}
                  index={index}
                  meshSrc={mesh.hero}
                  page={page}
                  pillar={pillar}
                />
              ))}
            </Rows>
            <Link
              className="inline-flex w-fit items-center gap-1.5 self-center rounded-full border border-border bg-background px-4 py-2 text-sm font-semibold shadow-resting transition-colors hover:bg-muted"
              href={rewriteAppLocalePath("/iris", locale)}
            >
              {copy.irisLink}
              <ForwardIcon aria-hidden className="size-3.5" />
            </Link>
          </div>
        </CompareBand>
      ) : null}

      <CompareBand>
        <StrengthsSection copy={copy} page={page} />
      </CompareBand>

      {page.togetherSteps.length > 0 ? (
        <CompareBand className="bg-muted-faint">
          <TogetherSection copy={copy} integrationHref={integrationHref} page={page} />
        </CompareBand>
      ) : null}

      <CompareBand dots>
        <Rows spacing="6u">
          <SectionIntro title={copy.goodToKnowHeading} />
          <CardGrid Icon={InfoIcon} items={page.goodToKnow} meshSrc={mesh.hero} />
        </Rows>
      </CompareBand>

      <CompareBand className="bg-muted-faint">
        <Rows spacing="6u">
          <SectionIntro title={copy.considerationsHeading} />
          <CardGrid Icon={LightbulbIcon} items={page.considerations} meshSrc={mesh.accent} />
        </Rows>
      </CompareBand>

      <CompareBand>
        <div className="flex flex-col gap-20">
          <ChooseSection copy={copy} meshSrc={mesh.accent} page={page} />
          <VerdictSection copy={copy} page={page} />
        </div>
      </CompareBand>

      {page.faqs.length > 0 ? (
        <CompareBand className="bg-muted-faint" dots>
          <FaqSection copy={copy} page={page} />
        </CompareBand>
      ) : null}

      {relatedPages.length > 0 ? (
        <CompareBand>
          <RelatedSection copy={copy} locale={locale} pages={relatedPages} />
        </CompareBand>
      ) : null}

      <CompareBand bordered={false} className="pb-12 pt-4 lg:pt-4">
        <MeshPanel className="px-6 py-20 text-center sm:px-10 sm:py-24" meshSrc={mesh.accent}>
          <h2 className="mx-auto max-w-3xl font-heading text-4xl leading-[1.04] tracking-[-0.04em] text-balance sm:text-5xl">
            {ctaCopy.headline}
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-pretty text-white/80 sm:text-lg">
            {ctaCopy.description}
          </p>
          <MarketingConversionCtaButtons
            className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
            shape="pill"
            surface="dark"
          />
        </MeshPanel>
        <p className="mx-auto mt-8 max-w-3xl text-center text-xs leading-5 text-muted-foreground">
          {copy.reviewedNote}{" "}
          <Link
            className="underline underline-offset-4 hover:text-foreground"
            href={rewriteAppLocalePath(contactUrl, locale)}
          >
            {copy.correctionLink}
          </Link>
        </p>
      </CompareBand>

      <Box tagName="section" border="top">
        <div className={cn(COMPARE_SECTION_INNER_CLASS, "pt-16")}>
          <MarketingFooter columns={footerColumns} />
        </div>
      </Box>
    </Box>
  );
}
