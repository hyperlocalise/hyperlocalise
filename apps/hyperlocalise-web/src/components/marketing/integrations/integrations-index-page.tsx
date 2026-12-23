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
import { useDeferredValue, useMemo, useState } from "react";

import type {
  IntegrationCategory,
  MarketingIntegration,
} from "@/components/marketing/integrations/integrations-page-content";
import {
  getCategoryLabelForIntegration,
  getIntegrationCtaCopy,
  getIntegrationsIndexCopy,
} from "@/components/marketing/integrations/integrations-page-content";
import { IntegrationCard } from "@/components/marketing/integrations/integration-card";
import { IntegrationCtaSection } from "@/components/marketing/integrations/integration-cta-section";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { footerColumns } from "@/components/marketing/marketing-page-content";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { TypographyH1, TypographyMuted, TypographyP } from "@/components/ui/typography";

type IntegrationsIndexPageProps = {
  integrations: MarketingIntegration[];
  lang: string;
  categoryLabels: { id: IntegrationCategory; label: string }[];
};

/** Category filter pill; the chosen category is filled with the foreground colour. */
const INTEGRATION_FILTER_PILL_CLASS =
  "aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90";

export function IntegrationsIndexPage({
  integrations,
  lang,
  categoryLabels,
}: IntegrationsIndexPageProps) {
  const copy = getIntegrationsIndexCopy(lang);
  const ctaCopy = getIntegrationCtaCopy(lang);
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<IntegrationCategory | "all">("all");
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());

  const filteredIntegrations = useMemo(() => {
    return integrations.filter((integration) => {
      const matchesCategory =
        activeCategory === "all" ? true : integration.category === activeCategory;
      const haystack = [integration.name, integration.tagline, integration.category]
        .join(" ")
        .toLowerCase();

      return matchesCategory && haystack.includes(deferredQuery);
    });
  }, [activeCategory, deferredQuery, integrations]);

  return (
    <Box background="canvas" width="full">
      <Box
        tagName="main"
        centered
        minHeight="screen"
        maxWidth="page"
        textColor="foreground"
        data-testid="page-integrations"
      >
        <Rows spacing="0">
          <Box paddingX="3u" paddingTop="6u" paddingBottom="4u">
            <Rows spacing="2u">
              <Rows spacing="1u">
                <TypographyH1>{copy.headline}</TypographyH1>
                <TypographyP size="large" tone="subtle">
                  {copy.subcopy}
                </TypographyP>
              </Rows>

              <div className="max-w-md">
                <Input
                  aria-label={copy.searchPlaceholder}
                  onChange={(event) => setQuery(event.currentTarget.value)}
                  placeholder={copy.searchPlaceholder}
                  value={query}
                />
              </div>

              <Row spacing="1u" wrap="wrap" width="content" alignX="start" alignY="center">
                <Button
                  variant="pill"
                  size="sm"
                  aria-pressed={activeCategory === "all"}
                  className={`${INTEGRATION_FILTER_PILL_CLASS} h-auto min-h-8`}
                  onClick={() => setActiveCategory("all")}
                >
                  {copy.filterAll}
                </Button>
                {categoryLabels.map((category) => (
                  <Button
                    key={category.id}
                    variant="pill"
                    size="sm"
                    aria-pressed={activeCategory === category.id}
                    className={`${INTEGRATION_FILTER_PILL_CLASS} h-auto min-h-8`}
                    onClick={() => setActiveCategory(category.id)}
                  >
                    {category.label}
                  </Button>
                ))}
              </Row>
            </Rows>
          </Box>

          <Box paddingX="3u" paddingBottom="8u">
            {filteredIntegrations.length > 0 ? (
              // Below medium, keep 3u between cards and 4u after every third card.
              <div className="max-md:[&>[data-slot=grid]]:gap-y-6">
                <Grid columns={{ base: 1, medium: 3 }} spacingX="3u" spacingY="4u">
                  {filteredIntegrations.map((integration) => (
                    <div key={integration.slug} className="max-md:nth-[3n+4]:pt-2">
                      <IntegrationCard
                        categoryLabel={getCategoryLabelForIntegration(lang, integration.category)}
                        comingSoonLabel={copy.comingSoon}
                        integration={integration}
                        lang={lang}
                      />
                    </div>
                  ))}
                </Grid>
              </div>
            ) : (
              <TypographyMuted alignment="center" size="medium">
                {copy.emptyState}
              </TypographyMuted>
            )}
          </Box>

          <Separator />
          <IntegrationCtaSection
            description={ctaCopy.description}
            headline={ctaCopy.headline}
            primaryCtaLabel={ctaCopy.primaryCtaLabel}
            secondaryCtaLabel={ctaCopy.secondaryCtaLabel}
          />

          <Separator />
          <Box paddingX="3u" paddingTop="6u">
            <MarketingFooter columns={footerColumns} />
          </Box>
        </Rows>
      </Box>
    </Box>
  );
}
