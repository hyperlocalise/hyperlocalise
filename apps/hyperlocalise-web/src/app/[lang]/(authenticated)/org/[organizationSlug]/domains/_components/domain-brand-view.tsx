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
import { observer } from "mobx-react-lite";
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Grid } from "@/components/ui/layout/grid";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, TypographyH2, TypographyP } from "@/components/ui/typography";
import type { BrandEngine, BrandSentiment } from "@/lib/domains/research-prototype";
import { useDomainResearchCatalog } from "./domain-research-context";
import { cn } from "@/lib/primitives/cn";

import { DomainResearchEmpty } from "./domain-research-empty";
import { formatBrandEngine } from "./domain-research-format";
import { DomainResearchTextareaDialog } from "./domain-research-textarea-dialog";
import { domainBrandViewMessages as messages } from "./domain-brand-view.messages";
import { useDomainResearchShellStore } from "../store/domains-store-context";

const ENGINES: BrandEngine[] = ["chatgpt", "claude", "gemini", "perplexity"];
const COMPETITOR_GRID =
  "grid grid-cols-[minmax(10rem,1.2fr)_minmax(5rem,0.4fr)_minmax(6rem,0.5fr)] items-center gap-3 px-3 py-2.5";

function sentimentMessage(sentiment: BrandSentiment) {
  switch (sentiment) {
    case "positive":
      return messages.sentimentPositive;
    case "mixed":
      return messages.sentimentMixed;
    case "negative":
      return messages.sentimentNegative;
  }
}

export const DomainBrandView = observer(function DomainBrandView({
  linkedDomainId,
}: {
  linkedDomainId: string;
}) {
  const intl = useIntl();
  const catalog = useDomainResearchCatalog(linkedDomainId);
  const { ui } = useDomainResearchShellStore();

  if (!catalog) {
    return null;
  }

  return (
    <Box display="grid" spacing="3u">
      <Row spacing="0" alignX="end" width="auto">
        <Button size="sm" variant="outline" onClick={() => ui.setBrandAddOpen(true)}>
          <PlusIcon />
          <FormattedMessage {...messages.addCta} />
        </Button>
      </Row>

      <Box tagName="section" display="grid" spacing="1.5u">
        <TypographyH2 className="pb-0" size="xlarge">
          <FormattedMessage {...messages.enginesHeading} />
        </TypographyH2>
        <Grid columns={{ small: 2, extraLarge: 4, base: 1 }} spacing="1.5u">
          {ENGINES.map((engine) => (
            <Card
              key={engine}
              size="sm"
              className="rounded-lg border border-border bg-muted py-0 ring-0"
            >
              <CardContent className="px-4 py-4">
                <TypographyP size="small" tone="subtle">
                  {formatBrandEngine(intl, engine)}
                </TypographyP>
                <TypographyP className="mt-2 font-heading text-3xl" weight="medium">
                  {intl.formatNumber(catalog.engineMentions[engine] / 100, {
                    style: "percent",
                  })}
                </TypographyP>
              </CardContent>
            </Card>
          ))}
        </Grid>
      </Box>

      {catalog.competitors.length === 0 ? (
        <DomainResearchEmpty
          firstUse
          title={<FormattedMessage {...messages.emptyTitle} />}
          description={<FormattedMessage {...messages.emptyDescription} />}
          action={
            <Button size="sm" onClick={() => ui.setBrandAddOpen(true)}>
              <FormattedMessage {...messages.addCta} />
            </Button>
          }
        />
      ) : (
        <Box overflow="scrollX" borderRadius="medium" border="standard">
          <div
            className={cn(
              COMPETITOR_GRID,
              "border-b border-border bg-muted-faint text-xs font-medium text-muted-foreground",
            )}
          >
            <Text tagName="span" size="inherit">
              <FormattedMessage {...messages.columnCompetitor} />
            </Text>
            <Text tagName="span" alignment="end" size="inherit">
              <FormattedMessage {...messages.columnMentions} />
            </Text>
            <Text tagName="span" size="inherit">
              <FormattedMessage {...messages.columnSentiment} />
            </Text>
          </div>
          <Rows spacing="0" dividers>
            {catalog.competitors.map((row) => (
              <div key={row.id} className={COMPETITOR_GRID}>
                <Text tagName="span" weight="medium" size="inherit">
                  {row.name}
                </Text>
                <Text tagName="span" alignment="end" numeric="tabular" size="small" tone="subtle">
                  {intl.formatNumber(row.mentions)}
                </Text>
                <Badge
                  variant={
                    row.sentiment === "positive"
                      ? "success"
                      : row.sentiment === "negative"
                        ? "destructive"
                        : "outline"
                  }
                >
                  <FormattedMessage {...sentimentMessage(row.sentiment)} />
                </Badge>
              </div>
            ))}
          </Rows>
        </Box>
      )}

      <DomainResearchTextareaDialog
        open={ui.brandAddOpen}
        title={intl.formatMessage(messages.addTitle)}
        description={intl.formatMessage(messages.addDescription)}
        label={intl.formatMessage(messages.addLabel)}
        placeholder={intl.formatMessage(messages.addPlaceholder)}
        submitLabel={intl.formatMessage(messages.addSubmit)}
        onOpenChange={(open) => ui.setBrandAddOpen(open)}
        onSubmit={() => {
          toast.success(intl.formatMessage(messages.addSuccess));
        }}
      />
    </Box>
  );
});
