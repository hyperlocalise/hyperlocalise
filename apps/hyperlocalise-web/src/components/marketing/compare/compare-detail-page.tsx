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
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CaretDownIcon,
  CheckCircleIcon,
  CircleHalfIcon,
  MinusCircleIcon,
} from "@phosphor-icons/react/ssr";

import {
  getCompareCtaCopy,
  getCompareDetailCopy,
  getRelatedComparePages,
  type ComparePage,
  type ComparePillar,
  type CompareSupport,
  type CompareTitledText,
} from "@/components/marketing/compare/compare-page-content";
import { IntegrationCtaSection } from "@/components/marketing/integrations/integration-cta-section";
import { IntegrationLogoMark } from "@/components/marketing/integrations/integration-logo-mark";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { contactUrl, footerColumns } from "@/components/marketing/marketing-page-content";
import { REQUEST_DEMO_URL } from "@/components/marketing/request-demo";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Separator } from "@/components/ui/separator";
import {
  TypographyH1,
  TypographyH2,
  TypographyH3,
  TypographyMuted,
  TypographyP,
} from "@/components/ui/typography";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";
import { brandLogomarkSrc } from "@/lib/brand/brand-assets";

const BRAND_NAME = "Hyperlocalise";

type CompareDetailPageProps = {
  page: ComparePage;
  locale: AppLocale;
};

type CompareDetailCopy = ReturnType<typeof getCompareDetailCopy>;

function SectionHeading({ children }: { children: string }) {
  return (
    <TypographyH2 className="pb-0" size="medium">
      {children}
    </TypographyH2>
  );
}

function TitledList({ items }: { items: CompareTitledText[] }) {
  return (
    <Rows spacing="0">
      {items.map((item) => (
        <div key={item.title} className="border-t border-border py-4 first:border-t-0 first:pt-0">
          <Rows spacing="1u">
            <TypographyP weight="medium">{item.title}</TypographyP>
            <TypographyMuted size="small">{item.description}</TypographyMuted>
          </Rows>
        </div>
      ))}
    </Rows>
  );
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground marker:text-border">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

function ProductSummaryCard({
  name,
  logoSrc,
  bestForLabel,
  bestFor,
}: {
  name: string;
  logoSrc?: string;
  bestForLabel: string;
  bestFor: string;
}) {
  return (
    <div className="rounded-lg border border-border p-5">
      <Rows spacing="2u">
        <div className="flex items-center gap-3">
          <IntegrationLogoMark logoSrc={logoSrc} name={name} size="sm" />
          <TypographyP weight="medium">{name}</TypographyP>
        </div>
        <Rows spacing="0.5u">
          <TypographyMuted size="small">{bestForLabel}</TypographyMuted>
          <TypographyP>{bestFor}</TypographyP>
        </Rows>
      </Rows>
    </div>
  );
}

function SupportMark({ support, label }: { support: CompareSupport; label: string }) {
  const className = "mt-0.5 size-4 shrink-0";
  const icon =
    support === "yes" ? (
      <CheckCircleIcon aria-hidden className={`${className} text-foreground`} weight="fill" />
    ) : support === "partial" ? (
      <CircleHalfIcon aria-hidden className={`${className} text-muted-foreground`} weight="fill" />
    ) : (
      <MinusCircleIcon aria-hidden className={`${className} text-muted-foreground/60`} />
    );

  return (
    <>
      {icon}
      <span className="sr-only">{label}: </span>
    </>
  );
}

function PillarSection({
  pillar,
  copy,
  competitorName,
}: {
  pillar: ComparePillar;
  copy: CompareDetailCopy;
  competitorName: string;
}) {
  return (
    <section aria-labelledby={`pillar-${pillar.key}`}>
      <Rows spacing="3u">
        <Rows spacing="1u">
          <TypographyH3 id={`pillar-${pillar.key}`} size="small">
            {pillar.title}
          </TypographyH3>
          <TypographyMuted size="small">{pillar.summary}</TypographyMuted>
        </Rows>

        <div className="grid gap-6 sm:grid-cols-2">
          <Rows spacing="1u">
            <TypographyP size="small" weight="medium">
              {copy.competitorHowLabel}
            </TypographyP>
            <TypographyMuted size="small">{pillar.competitorDiscussion}</TypographyMuted>
          </Rows>
          <Rows spacing="1u">
            <TypographyP size="small" weight="medium">
              {copy.hyperlocaliseHowLabel}
            </TypographyP>
            <TypographyMuted size="small">{pillar.hyperlocaliseDiscussion}</TypographyMuted>
          </Rows>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="w-1/4 py-3 pr-4 font-medium" scope="col">
                  {copy.capabilityColumn}
                </th>
                <th className="w-[37.5%] py-3 pr-4 font-medium text-foreground" scope="col">
                  {BRAND_NAME}
                </th>
                <th className="w-[37.5%] py-3 font-medium" scope="col">
                  {competitorName}
                </th>
              </tr>
            </thead>
            <tbody>
              {pillar.rows.map((row) => (
                <tr key={row.key} className="border-b border-border align-top">
                  <th className="py-4 pr-4 font-medium text-foreground" scope="row">
                    {row.label}
                  </th>
                  <td className="py-4 pr-4 text-foreground">
                    <div className="flex gap-2">
                      <SupportMark label={copy.supportLabels.yes} support="yes" />
                      <span>{row.hyperlocalise}</span>
                    </div>
                  </td>
                  <td className="py-4 text-muted-foreground">
                    <div className="flex gap-2">
                      <SupportMark
                        label={copy.supportLabels[row.competitorSupport]}
                        support={row.competitorSupport}
                      />
                      <span>{row.competitor}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="border-l-2 border-foreground pl-4 text-sm text-foreground">
          <span className="font-medium">{copy.takeawayLabel}: </span>
          {pillar.takeaway}
        </p>
      </Rows>
    </section>
  );
}

export function CompareDetailPage({ page, locale }: CompareDetailPageProps) {
  const copy = getCompareDetailCopy(locale, page.competitorName);
  const ctaCopy = getCompareCtaCopy(locale);
  const compareIndexHref = rewriteAppLocalePath("/compare", locale);
  const integrationHref = page.integrationSlug
    ? rewriteAppLocalePath(`/integrations/${page.integrationSlug}`, locale)
    : null;
  const relatedPages = getRelatedComparePages(locale, page);

  return (
    <Box background="canvas" width="full">
      <main className="mx-auto min-h-screen max-w-7xl text-foreground">
        <Rows spacing="0">
          <Box paddingX="3u" paddingTop="6u" paddingBottom="8u">
            <div className="mx-auto max-w-3xl">
              <Rows spacing="12u">
                <Rows spacing="4u">
                  <Link
                    className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
                    href={compareIndexHref}
                  >
                    <ArrowLeftIcon className="size-4" />
                    {copy.backToCompare}
                  </Link>

                  <Rows spacing="3u">
                    <div className="flex flex-wrap items-center gap-3">
                      <IntegrationLogoMark
                        logoSrc={page.logoSrc}
                        name={page.competitorName}
                        size="sm"
                      />
                      <TypographyMuted>{page.categoryLabel}</TypographyMuted>
                    </div>

                    <Rows spacing="2u">
                      <TypographyH1 className="max-w-3xl" size="large">
                        {page.headline}
                      </TypographyH1>
                      <TypographyP size="large" tone="subtle">
                        {page.subhead}
                      </TypographyP>
                    </Rows>

                    <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-4">
                      <Button
                        nativeButton={false}
                        render={
                          <a href={REQUEST_DEMO_URL} rel="noopener noreferrer" target="_blank" />
                        }
                      >
                        {copy.requestDemoCta}
                      </Button>
                      {integrationHref ? (
                        <Link
                          className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                          href={integrationHref}
                        >
                          {copy.integrationLink}
                        </Link>
                      ) : null}
                    </div>
                  </Rows>
                </Rows>

                <Rows spacing="3u">
                  <SectionHeading>{copy.shortAnswerHeading}</SectionHeading>
                  <Rows spacing="2u">
                    {page.shortAnswer.map((paragraph) => (
                      <TypographyP key={paragraph}>{paragraph}</TypographyP>
                    ))}
                  </Rows>
                  <TypographyMuted size="small">{copy.biasNote}</TypographyMuted>
                </Rows>

                <Rows spacing="3u">
                  <SectionHeading>{copy.atAGlanceHeading}</SectionHeading>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <ProductSummaryCard
                      bestFor={page.hyperlocaliseBestFor}
                      bestForLabel={copy.bestForLabel}
                      logoSrc={brandLogomarkSrc}
                      name={BRAND_NAME}
                    />
                    <ProductSummaryCard
                      bestFor={page.competitorBestFor}
                      bestForLabel={copy.bestForLabel}
                      logoSrc={page.logoSrc}
                      name={page.competitorName}
                    />
                  </div>
                </Rows>

                <Rows spacing="4u">
                  <Rows spacing="1u">
                    <SectionHeading>{copy.comparisonHeading}</SectionHeading>
                    <TypographyP tone="subtle">{copy.comparisonIntro}</TypographyP>
                    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
                      {(["yes", "partial", "no"] as const).map((support) => (
                        <li key={support} className="flex items-center gap-1.5">
                          <SupportMark label={copy.supportLabels[support]} support={support} />
                          <span aria-hidden>{copy.supportLabels[support]}</span>
                        </li>
                      ))}
                    </ul>
                  </Rows>
                  <Rows spacing="8u">
                    {page.pillars.map((pillar) => (
                      <PillarSection
                        key={pillar.key}
                        competitorName={page.competitorName}
                        copy={copy}
                        pillar={pillar}
                      />
                    ))}
                  </Rows>
                  <Link
                    className="inline-flex items-center gap-1 text-sm text-foreground underline underline-offset-4"
                    href={rewriteAppLocalePath("/iris", locale)}
                  >
                    {copy.irisLink}
                    <ArrowRightIcon className="size-3.5" />
                  </Link>
                </Rows>

                <div className="grid gap-8 sm:grid-cols-2">
                  <Rows spacing="3u">
                    <TypographyH3 size="small">{copy.competitorStrengthsHeading}</TypographyH3>
                    <TitledList items={page.competitorStrengths} />
                  </Rows>
                  <Rows spacing="3u">
                    <TypographyH3 size="small">{copy.hyperlocaliseStrengthsHeading}</TypographyH3>
                    <TitledList items={page.hyperlocaliseStrengths} />
                  </Rows>
                </div>

                <Rows spacing="3u">
                  <SectionHeading>{copy.goodToKnowHeading}</SectionHeading>
                  <TitledList items={page.goodToKnow} />
                </Rows>

                {page.togetherSteps.length > 0 ? (
                  <Rows spacing="3u">
                    <Rows spacing="1u">
                      <SectionHeading>{copy.togetherHeading}</SectionHeading>
                      <TypographyP tone="subtle">{copy.togetherIntro}</TypographyP>
                    </Rows>
                    <ol className="list-none p-0">
                      {page.togetherSteps.map((step, index) => (
                        <li
                          key={step.title}
                          className="flex gap-4 border-t border-border py-5 first:border-t-0 first:pt-0"
                        >
                          <div className="min-w-8 shrink-0 tabular-nums">
                            <TypographyMuted>{String(index + 1).padStart(2, "0")}</TypographyMuted>
                          </div>
                          <Rows spacing="1u">
                            <TypographyP weight="medium">{step.title}</TypographyP>
                            <TypographyMuted size="small">{step.description}</TypographyMuted>
                          </Rows>
                        </li>
                      ))}
                    </ol>
                    {integrationHref ? (
                      <Link
                        className="text-sm text-foreground underline underline-offset-4"
                        href={integrationHref}
                      >
                        {copy.integrationLink}
                      </Link>
                    ) : null}
                  </Rows>
                ) : null}

                <Rows spacing="3u">
                  <SectionHeading>{copy.considerationsHeading}</SectionHeading>
                  <TitledList items={page.considerations} />
                </Rows>

                <div className="grid gap-8 sm:grid-cols-2">
                  <Rows spacing="2u">
                    <TypographyH3 size="small">{copy.chooseHyperlocaliseHeading}</TypographyH3>
                    <BulletList items={page.chooseHyperlocalise} />
                  </Rows>
                  <Rows spacing="2u">
                    <TypographyH3 size="small">{copy.chooseCompetitorHeading}</TypographyH3>
                    <BulletList items={page.chooseCompetitor} />
                  </Rows>
                </div>

                <Rows spacing="3u">
                  <SectionHeading>{copy.verdictHeading}</SectionHeading>
                  <Rows spacing="2u">
                    {page.verdict.map((paragraph) => (
                      <TypographyP key={paragraph}>{paragraph}</TypographyP>
                    ))}
                  </Rows>
                </Rows>

                {page.faqs.length > 0 ? (
                  <Rows spacing="3u">
                    <SectionHeading>{copy.faqHeading}</SectionHeading>
                    <div>
                      {page.faqs.map((item) => (
                        <details
                          key={item.question}
                          className="group border-t border-border py-5 first:border-t-0 first:pt-0"
                        >
                          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-base font-medium text-foreground marker:content-none [&::-webkit-details-marker]:hidden">
                            {item.question}
                            <CaretDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                          </summary>
                          <TypographyMuted className="pt-2" size="small">
                            {item.answer}
                          </TypographyMuted>
                        </details>
                      ))}
                    </div>
                  </Rows>
                ) : null}

                {relatedPages.length > 0 ? (
                  <Rows spacing="3u">
                    <SectionHeading>{copy.relatedHeading}</SectionHeading>
                    <Rows spacing="0">
                      {relatedPages.map((related) => (
                        <Link
                          key={related.slug}
                          className="flex items-start gap-3 border-t border-border py-4 first:border-t-0 first:pt-0 transition-colors hover:text-muted-foreground"
                          href={rewriteAppLocalePath(`/compare/${related.slug}`, locale)}
                        >
                          <IntegrationLogoMark
                            logoSrc={related.logoSrc}
                            name={related.competitorName}
                            size="sm"
                          />
                          <Rows spacing="0.5u">
                            <TypographyP weight="medium">{related.headline}</TypographyP>
                            <TypographyMuted size="small">{related.cardSummary}</TypographyMuted>
                          </Rows>
                        </Link>
                      ))}
                    </Rows>
                  </Rows>
                ) : null}

                <TypographyMuted size="small">
                  {copy.reviewedNote}{" "}
                  <Link
                    className="underline underline-offset-4 hover:text-foreground"
                    href={rewriteAppLocalePath(contactUrl, locale)}
                  >
                    {copy.correctionLink}
                  </Link>
                </TypographyMuted>
              </Rows>
            </div>
          </Box>

          <Separator />
          <IntegrationCtaSection
            description={ctaCopy.description}
            headline={ctaCopy.headline}
            primaryCtaLabel={ctaCopy.primaryCtaLabel}
          />

          <Separator />
          <Box paddingX="3u" paddingTop="6u">
            <MarketingFooter columns={footerColumns} />
          </Box>
        </Rows>
      </main>
    </Box>
  );
}
