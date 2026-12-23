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
import type { AgentRunTranslationMemoryMatchUsage } from "@/lib/translation/translation-memory-match";
import {
  formatTranslationMemoryMatchSourceLabel,
  formatTranslationMemoryResourceLabel,
} from "@/lib/translation/agent-run-translation-memory";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { List, ListItem } from "@/components/ui/list";

import { toneClass } from "../../../../../_components/workspace-resource-shared";
import { jobAgentRunTranslationMemoryMessages as messages } from "./job-agent-run-translation-memory.messages";

function matchSourceTone(matchSource: AgentRunTranslationMemoryMatchUsage["matchSource"]) {
  return matchSource === "synced_database" ? "safe" : "info";
}

export function TranslationMemoryMatchBadges({
  matches,
  className,
}: {
  matches: AgentRunTranslationMemoryMatchUsage[];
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
          key={`${match.memoryId}:${match.targetLocale}:${index}`}
          variant="outline"
          className={cn("rounded-full", toneClass(matchSourceTone(match.matchSource)))}
          title={
            match.matchScore !== null
              ? intl.formatMessage(messages.tmMatchTitleWithScore, {
                  memoryName: match.memoryName,
                  sourceText: match.sourceText,
                  targetText: match.targetText,
                  matchScore: match.matchScore,
                })
              : intl.formatMessage(messages.tmMatchTitle, {
                  memoryName: match.memoryName,
                  sourceText: match.sourceText,
                  targetText: match.targetText,
                })
          }
        >
          {match.matchScore !== null
            ? intl.formatMessage(messages.tmBadgeLabelWithScore, {
                source: formatTranslationMemoryMatchSourceLabel(match),
                memoryName: match.memoryName,
                matchScore: match.matchScore,
              })
            : intl.formatMessage(messages.tmBadgeLabel, {
                source: formatTranslationMemoryMatchSourceLabel(match),
                memoryName: match.memoryName,
              })}
        </Badge>
      ))}
    </div>
  );
}

export function TranslationMemoryMatchesDetail({
  matches,
}: {
  matches: AgentRunTranslationMemoryMatchUsage[];
}) {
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
        {intl.formatMessage(messages.translationMemoryUsed)}
      </Text>
      <List spacing="1u">
        {matches.map((match, index) => (
          <ListItem key={`${match.memoryId}:${match.targetLocale}:${index}`}>
            <Rows spacing="0.5u" textSize="small" textTone="subtlest">
              <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                <Text tagName="span" weight="medium" tone="content" size="inherit">
                  {match.memoryName}
                </Text>
                <Badge
                  variant="outline"
                  className={cn("rounded-full", toneClass(matchSourceTone(match.matchSource)))}
                >
                  {formatTranslationMemoryResourceLabel(match)}
                </Badge>
                {match.matchScore !== null ? (
                  <Text tagName="span" size="xsmall" tone="subtle">
                    {intl.formatMessage(messages.matchScorePercent, {
                      matchScore: match.matchScore,
                    })}
                  </Text>
                ) : null}
              </Row>
              <Text size="xsmall" preserveWhitespace tone="subtle">
                {intl.formatMessage(messages.tmTextPair, {
                  sourceText: match.sourceText,
                  targetText: match.targetText,
                })}
              </Text>
            </Rows>
          </ListItem>
        ))}
      </List>
    </Box>
  );
}
