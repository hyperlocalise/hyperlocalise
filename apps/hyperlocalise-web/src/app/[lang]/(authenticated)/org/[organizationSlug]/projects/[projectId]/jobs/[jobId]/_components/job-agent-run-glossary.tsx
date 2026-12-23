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
import { useIntl } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { Badge } from "@/components/ui/badge";
import type { AgentRunGlossaryMatchUsage } from "@/lib/translation/glossary-match";
import {
  formatGlossaryMatchSourceLabel,
  formatGlossaryResourceLabel,
  formatGlossaryTermStatusLabel,
} from "@/lib/translation/agent-run-glossary";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { List, ListItem } from "@/components/ui/list";

import { toneClass } from "../../../../../_components/workspace-resource-shared";
import { jobAgentRunGlossaryMessages as messages } from "./job-agent-run-glossary.messages";

function matchSourceTone(matchSource: AgentRunGlossaryMatchUsage["matchSource"]) {
  return matchSource === "synced_database" ? "safe" : "info";
}

function termStatusTone(match: AgentRunGlossaryMatchUsage) {
  if (match.forbidden) {
    return "risk";
  }

  if (match.preferred) {
    return "safe";
  }

  return "watch";
}

export function GlossaryMatchBadges({
  matches,
  className,
}: {
  matches: AgentRunGlossaryMatchUsage[];
  className?: string;
}) {
  const intl = useIntl();

  if (matches.length === 0) {
    return null;
  }

  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {matches.map((match, index) => (
        <Badge
          key={`${match.glossaryId}:${match.targetLocale}:${index}`}
          variant="outline"
          className={cn("rounded-full", toneClass(matchSourceTone(match.matchSource)))}
          title={intl.formatMessage(messages.glossaryMatchTitle, {
            glossaryName: match.glossaryName,
            sourceTerm: match.sourceTerm,
            targetTerm: match.targetTerm,
            status: formatGlossaryTermStatusLabel(match),
          })}
        >
          {intl.formatMessage(messages.glossaryBadgeLabel, {
            source: formatGlossaryMatchSourceLabel(match),
            glossaryName: match.glossaryName,
            status: formatGlossaryTermStatusLabel(match),
          })}
        </Badge>
      ))}
    </div>
  );
}

export function GlossaryMatchesDetail({ matches }: { matches: AgentRunGlossaryMatchUsage[] }) {
  const intl = useIntl();

  if (matches.length === 0) {
    return null;
  }

  return (
    <Box
      borderRadius="standard"
      border="standard"
      background="muted"
      padding="1.5u"
      display="flex"
      flexDirection="column"
      spacing="1u"
    >
      <Text size="xsmall" weight="medium" tone="subtle" capitalization="label">
        {intl.formatMessage(messages.glossaryTermsUsed)}
      </Text>
      <List spacing="1u">
        {matches.map((match, index) => (
          <ListItem key={`${match.glossaryId}:${match.targetLocale}:${index}`}>
            <Rows spacing="0.5u" textSize="small" textTone="subtlest">
              <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                <Text tagName="span" weight="medium" tone="content" size="inherit">
                  {match.glossaryName}
                </Text>
                <Badge
                  variant="outline"
                  className={cn("rounded-full", toneClass(matchSourceTone(match.matchSource)))}
                >
                  {formatGlossaryResourceLabel(match)}
                </Badge>
                <Badge
                  variant="outline"
                  className={cn("rounded-full", toneClass(termStatusTone(match)))}
                >
                  {formatGlossaryTermStatusLabel(match)}
                </Badge>
              </Row>
              <Text size="xsmall" preserveWhitespace tone="subtle">
                {intl.formatMessage(messages.glossaryTermPair, {
                  sourceTerm: match.sourceTerm,
                  targetTerm: match.targetTerm,
                  targetLocale: match.targetLocale,
                })}
              </Text>
            </Rows>
          </ListItem>
        ))}
      </List>
    </Box>
  );
}
