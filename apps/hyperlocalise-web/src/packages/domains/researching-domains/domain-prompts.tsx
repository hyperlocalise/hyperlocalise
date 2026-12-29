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
import { wordsMatcher } from "@/components/ui/search-match-ranges";
import { SearchMatch, SearchMatchProvider } from "@/components/ui/search-match";
import { List, ListItem } from "@/components/ui/list";
import { StatusBadge } from "@/components/ui/status-badge";
import { FormattedMessage, useIntl } from "react-intl";

import { Grid } from "@/components/ui/layout/grid";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";

import { domainPromptsMessages as messages } from "./domain-prompts.messages";
import type { PromptAnswer } from "./domain-research";
import { DomainResearchEmpty } from "./domain-research-empty";
import { aiEngineMessages } from "./naming-engines/ai-engine.messages";
import { aiEngineName } from "./naming-engines/ai-engine-name";

/** What each AI assistant answers to a prompt, and whether the answer names the brand. */
export function DomainPrompts({
  prompt,
  brand,
  answers,
}: {
  /** The prompt that the answers belong to. */
  prompt: string;
  /** The name that is marked in the answers. */
  brand: string;
  answers: readonly PromptAnswer[];
}) {
  const intl = useIntl();

  if (answers.length === 0) {
    return (
      <DomainResearchEmpty
        title={<FormattedMessage {...messages.emptyTitle} />}
        description={<FormattedMessage {...messages.emptyDescription} />}
      />
    );
  }

  return (
    <Rows spacing="2u">
      <Rows spacing="0.5u">
        <Title tagName="h2" typographyRole="section-title">
          <FormattedMessage {...messages.promptTitle} values={{ prompt }} />
        </Title>
        <Text size="small" tone="subtle">
          <FormattedMessage
            {...messages.mentionCount}
            values={{
              mentioned: answers.filter(({ mentioned }) => mentioned).length,
              total: answers.length,
            }}
          />
        </Text>
      </Rows>

      <SearchMatchProvider matcher={wordsMatcher(brand)}>
        <List variant="divided" frame="none" aria-label={intl.formatMessage(messages.answersLabel)}>
          {answers.map((answer) => (
            <ListItem key={answer.engine}>
              <Grid
                columns={{ base: 1, medium: ["7rem", "8rem", "fill"] }}
                spacingX="2u"
                spacingY="0.5u"
              >
                <Text size="small" weight="medium">
                  {aiEngineName(intl, answer.engine)}
                </Text>
                <StatusBadge status={answer.mentioned ? "done" : "stopped"}>
                  <FormattedMessage
                    {...(answer.mentioned
                      ? aiEngineMessages.mentioned
                      : aiEngineMessages.notMentioned)}
                  />
                </StatusBadge>
                <Text size="small" dir="auto" lang="">
                  <SearchMatch text={answer.excerpt} />
                </Text>
              </Grid>
            </ListItem>
          ))}
        </List>
      </SearchMatchProvider>
    </Rows>
  );
}
