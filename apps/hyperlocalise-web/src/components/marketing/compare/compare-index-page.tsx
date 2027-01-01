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
import { TourfinderTestimonialSection } from "@/components/marketing/tourfinder-testimonial-section";
import { buildPlatformMatrix } from "@/components/marketing/compare/matrix/build-compare-matrix";
import { matrixPageCopy } from "@/components/marketing/compare/matrix/compare-matrix.copy";
import { CompareMethod } from "@/components/marketing/compare/matrix/compare-method";
import { CompareScene } from "@/components/marketing/compare/matrix/compare-scene";
import { MatrixIntro } from "@/components/marketing/compare/matrix/matrix-intro";
import { getIntlShape } from "@/lib/app-i18n/intl";
import Link from "next/link";
import { ArrowsLeftRightIcon, PlugsConnectedIcon } from "@phosphor-icons/react/ssr";

import {
  COMPARE_CATEGORY_ORDER,
  getCompareCtaCopy,
  getCompareIndexCopy,
  type ComparePage,
} from "@/components/marketing/compare/compare-page-content";
import {
  COMPARE_BRAND_NAME,
  COMPARE_SECTION_INNER_CLASS,
  CompareBand,
  MeshPanel,
  SectionIntro,
  SupportBar,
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
  const intl = getIntlShape(locale);
  const matrix = buildPlatformMatrix(locale);
  const mesh = getCompareMesh();
  const groups = COMPARE_CATEGORY_ORDER.map((category) => ({
    category,
    pages: pages.filter((page) => page.category === category),
  })).filter((group) => group.pages.length > 0);

  return (
    <Box minHeight="screen" background="canvas" textColor="foreground">
      <CompareScene
        intro={
          <MatrixIntro
            body={intl.formatMessage(matrixPageCopy.indexLead, {
              features: matrix.groups
                .flatMap((group) => group.rows)
                .filter((row) => row.us === "yes").length,
              platforms: matrix.columns.length,
            })}
            title={intl.formatMessage(matrixPageCopy.indexHeading)}
          />
        }
        label={intl.formatMessage(matrixPageCopy.label)}
        locale={locale}
        matrix={matrix}
      />

      <TourfinderTestimonialSection />

      <CompareMethod locale={locale} />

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
            shape="pill"
            surface="dark"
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
