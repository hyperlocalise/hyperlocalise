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
  COMPARE_CATEGORY_ORDER,
  getCompareCtaCopy,
  getCompareIndexCopy,
  type ComparePage,
} from "@/components/marketing/compare/compare-page-content";
import { IntegrationCtaSection } from "@/components/marketing/integrations/integration-cta-section";
import { IntegrationLogoMark } from "@/components/marketing/integrations/integration-logo-mark";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { footerColumns } from "@/components/marketing/marketing-page-content";
import { Badge } from "@/components/ui/badge";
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

type CompareIndexPageProps = {
  pages: ComparePage[];
  locale: AppLocale;
};

export function CompareIndexPage({ pages, locale }: CompareIndexPageProps) {
  const copy = getCompareIndexCopy(locale);
  const ctaCopy = getCompareCtaCopy(locale);
  const groups = COMPARE_CATEGORY_ORDER.map((category) => ({
    category,
    pages: pages.filter((page) => page.category === category),
  })).filter((group) => group.pages.length > 0);

  return (
    <Box background="canvas" width="full">
      <main className="mx-auto min-h-screen max-w-7xl text-foreground">
        <Rows spacing="0">
          <Box paddingX="3u" paddingTop="6u" paddingBottom="8u">
            <div className="mx-auto max-w-3xl">
              <Rows spacing="8u">
                <Rows spacing="2u">
                  <TypographyH1 size="large">{copy.headline}</TypographyH1>
                  <TypographyP size="large" tone="subtle">
                    {copy.subcopy}
                  </TypographyP>
                </Rows>

                <Rows spacing="3u">
                  <TypographyH2 className="pb-0" size="medium">
                    {copy.pillarsHeading}
                  </TypographyH2>
                  <div className="grid gap-6 sm:grid-cols-3">
                    {copy.pillars.map((pillar) => (
                      <Rows key={pillar.key} spacing="1u">
                        <TypographyP weight="medium">{pillar.title}</TypographyP>
                        <TypographyMuted size="small">{pillar.summary}</TypographyMuted>
                      </Rows>
                    ))}
                  </div>
                </Rows>

                {groups.map((group) => (
                  <Rows key={group.category} spacing="3u">
                    <TypographyH2 className="pb-0" size="medium">
                      {group.pages[0]?.categoryLabel ?? ""}
                    </TypographyH2>
                    <Rows spacing="0">
                      {group.pages.map((page) => (
                        <Link
                          key={page.slug}
                          className="flex items-start gap-3 border-t border-border py-5 first:border-t-0 first:pt-0 transition-colors hover:text-muted-foreground"
                          href={rewriteAppLocalePath(`/compare/${page.slug}`, locale)}
                        >
                          <IntegrationLogoMark
                            logoSrc={page.logoSrc}
                            name={page.competitorName}
                            size="sm"
                          />
                          <Rows spacing="0.5u">
                            <div className="flex flex-wrap items-center gap-2">
                              <TypographyH3 size="small">{page.headline}</TypographyH3>
                              {page.integrationSlug ? (
                                <Badge variant="outline">{copy.worksWithBadge}</Badge>
                              ) : null}
                            </div>
                            <TypographyMuted size="small">{page.cardSummary}</TypographyMuted>
                          </Rows>
                        </Link>
                      ))}
                    </Rows>
                  </Rows>
                ))}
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
