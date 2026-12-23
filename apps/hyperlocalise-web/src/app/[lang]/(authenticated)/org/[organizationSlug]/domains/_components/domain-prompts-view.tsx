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
import { useId, useLayoutEffect } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Grid } from "@/components/ui/layout/grid";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Textarea } from "@/components/ui/textarea";
import { TypographyP } from "@/components/ui/typography";
import { useDomainResearchCatalog } from "./domain-research-context";

import { DomainResearchEmpty } from "./domain-research-empty";
import { formatBrandEngine } from "./domain-research-format";
import { domainResearchSharedMessages as sharedMessages } from "./domain-research-shared.messages";
import { domainPromptsViewMessages as messages } from "./domain-prompts-view.messages";
import { useDomainResearchShellStore } from "../store/domains-store-context";

export const DomainPromptsView = observer(function DomainPromptsView({
  linkedDomainId,
}: {
  linkedDomainId: string;
}) {
  const intl = useIntl();
  const promptId = useId();
  const catalog = useDomainResearchCatalog(linkedDomainId);
  const { ui } = useDomainResearchShellStore();

  useLayoutEffect(() => {
    if (!catalog) {
      return;
    }
    ui.syncPrompt(catalog.market.id, catalog.prompt);
  }, [catalog, ui]);

  if (!catalog) {
    return null;
  }

  if (catalog.promptResults.length === 0) {
    return (
      <DomainResearchEmpty
        firstUse
        title={<FormattedMessage {...messages.emptyTitle} />}
        description={<FormattedMessage {...messages.emptyDescription} />}
      />
    );
  }

  return (
    <Box display="grid" spacing="3u">
      <form
        className="grid gap-3 rounded-lg border border-border p-4"
        onSubmit={(event) => {
          event.preventDefault();
          toast.success(intl.formatMessage(messages.ran));
        }}
      >
        <Field>
          <FieldLabel htmlFor={promptId}>
            <FormattedMessage {...messages.promptLabel} />
          </FieldLabel>
          <Textarea
            id={promptId}
            value={ui.prompt}
            onChange={(event) => ui.setPrompt(event.target.value)}
            className="min-h-20"
          />
        </Field>
        <Row spacing="0" alignX="end" width="auto">
          <Button type="submit" size="sm">
            <FormattedMessage {...messages.run} />
          </Button>
        </Row>
      </form>

      <Grid tagName="section" columns={{ medium: 2, base: 1 }} spacing="1.5u">
        {catalog.promptResults.map((result) => (
          <Card
            key={result.engine}
            className="rounded-lg border border-border bg-muted py-0 ring-0"
          >
            <CardHeader className="px-5 py-4">
              <Row spacing="1.5u" alignX="spaceBetween" alignY="center" width="auto">
                <CardTitle className="text-base">
                  {formatBrandEngine(intl, result.engine)}
                </CardTitle>
                <Badge variant={result.mentioned ? "success" : "outline"}>
                  <FormattedMessage
                    {...(result.mentioned ? sharedMessages.mentioned : sharedMessages.notMentioned)}
                  />
                </Badge>
              </Row>
            </CardHeader>
            <CardContent className="px-5 pb-5">
              <TypographyP size="small" tone="subtle">
                {result.excerpt}
              </TypographyP>
            </CardContent>
          </Card>
        ))}
      </Grid>
    </Box>
  );
});
