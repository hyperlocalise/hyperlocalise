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
import { useState } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { Stat } from "@/components/ui/stat";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Grid } from "@/components/ui/layout/grid";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Title } from "@/components/ui/typography";

import { AddLinesDialog } from "./add-lines-dialog";
import { domainBrandMessages as messages } from "./domain-brand.messages";
import type { AiEngine, BrandCompetitor } from "./domain-research";
import { DomainResearchEmpty } from "./domain-research-empty";
import { aiEngineName } from "./naming-engines/ai-engine-name";

const ENGINES: AiEngine[] = ["chatgpt", "claude", "gemini", "perplexity"];

function sentimentMessage(sentiment: BrandCompetitor["sentiment"]) {
  switch (sentiment) {
    case "positive":
      return messages.sentimentPositive;
    case "mixed":
      return messages.sentimentMixed;
    case "negative":
      return messages.sentimentNegative;
  }
}

/** How often AI assistants name the brand, and how it compares with its competitors. */
export function DomainBrand({
  engineMentions,
  competitors,
  onAddCompetitors,
}: {
  /** The share of answers that name the brand, from 0 to 100. */
  engineMentions: Record<AiEngine, number>;
  competitors: readonly BrandCompetitor[];
  /** Gets the competitors as they were typed, one on each line. */
  onAddCompetitors: (lines: string) => void;
}) {
  const intl = useIntl();
  const [addOpen, setAddOpen] = useState(false);
  const done = useDoneMark();

  return (
    <Box display="grid" spacing="3u">
      <Row spacing="0" alignX="end" width="auto">
        <Button size="sm" variant="outline" done={done.labelAt()} onClick={() => setAddOpen(true)}>
          <PlusIcon />
          <FormattedMessage {...messages.addCta} />
        </Button>
      </Row>

      <Box tagName="section" display="grid" spacing="1.5u">
        <Title tagName="h2" typographyRole="section-title">
          <FormattedMessage {...messages.enginesHeading} />
        </Title>
        <Grid columns={{ small: 2, extraLarge: 4, base: 1 }} spacing="1.5u">
          {ENGINES.map((engine) => (
            <Card key={engine} size="sm" background="muted">
              <CardContent>
                <Stat
                  featured
                  label={aiEngineName(intl, engine)}
                  value={intl.formatNumber(engineMentions[engine] / 100, {
                    style: "percent",
                  })}
                />
              </CardContent>
            </Card>
          ))}
        </Grid>
      </Box>

      {competitors.length === 0 ? (
        <DomainResearchEmpty
          firstUse
          title={<FormattedMessage {...messages.emptyTitle} />}
          description={<FormattedMessage {...messages.emptyDescription} />}
          action={
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <FormattedMessage {...messages.addCta} />
            </Button>
          }
        />
      ) : (
        <Table
          frame="outline"
          layout="fixed"
          minWidth="small"
          aria-label={intl.formatMessage(messages.competitorsTable)}
        >
          <TableHeader background="muted">
            <TableRow>
              <TableHead>
                <FormattedMessage {...messages.columnCompetitor} />
              </TableHead>
              <TableHead numeric width="narrow">
                <FormattedMessage {...messages.columnMentions} />
              </TableHead>
              <TableHead>
                <FormattedMessage {...messages.columnSentiment} />
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {competitors.map((row) => (
              <TableRow key={row.id}>
                <TableRowHeader overflow="truncate">{row.name}</TableRowHeader>
                <TableCell numeric tone="subtle">
                  {intl.formatNumber(row.mentions)}
                </TableCell>
                <TableCell>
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
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <AddLinesDialog
        open={addOpen}
        title={intl.formatMessage(messages.addTitle)}
        description={intl.formatMessage(messages.addDescription)}
        label={intl.formatMessage(messages.addLabel)}
        placeholder={intl.formatMessage(messages.addPlaceholder)}
        submitLabel={intl.formatMessage(messages.addSubmit)}
        countLabel={(count) => intl.formatMessage(messages.addCount, { count })}
        onOpenChange={setAddOpen}
        onSubmit={(lines) => {
          onAddCompetitors(lines);
          done.show(intl.formatMessage(doneMarkMessages.added));
        }}
      />
    </Box>
  );
}
