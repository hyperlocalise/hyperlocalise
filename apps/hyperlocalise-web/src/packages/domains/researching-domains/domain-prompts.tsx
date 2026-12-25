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
import { useId, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Grid } from "@/components/ui/layout/grid";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Textarea } from "@/components/ui/textarea";
import { TypographyP } from "@/components/ui/typography";

import { domainPromptsMessages as messages } from "./domain-prompts.messages";
import type { PromptAnswer } from "./domain-research";
import { DomainResearchEmpty } from "./domain-research-empty";
import { aiEngineMessages } from "./naming-engines/ai-engine.messages";
import { aiEngineName } from "./naming-engines/ai-engine-name";

/** What each AI assistant answers to a prompt, and whether the answer names the brand. */
export function DomainPrompts({
  prompt: savedPrompt,
  answers,
  onRun,
}: {
  /** The prompt that the answers belong to. */
  prompt: string;
  answers: readonly PromptAnswer[];
  onRun: (prompt: string) => void;
}) {
  const intl = useIntl();
  const promptId = useId();
  const done = useDoneMark();
  const [prompt, setPrompt] = useState(savedPrompt);

  if (answers.length === 0) {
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
          onRun(prompt);
          done.show(intl.formatMessage(doneMarkMessages.updated));
        }}
      >
        <Field>
          <FieldLabel htmlFor={promptId}>
            <FormattedMessage {...messages.promptLabel} />
          </FieldLabel>
          <Textarea
            id={promptId}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            minHeight="medium"
          />
        </Field>
        <Row spacing="0" alignX="end" width="auto">
          <Button type="submit" size="sm" done={done.labelAt()}>
            <FormattedMessage {...messages.run} />
          </Button>
        </Row>
      </form>

      <Grid tagName="section" columns={{ medium: 2, base: 1 }} spacing="1.5u">
        {answers.map((answer) => (
          <Card key={answer.engine} size="sm" background="muted">
            <CardHeader>
              <Row spacing="1.5u" alignX="spaceBetween" alignY="center" width="auto">
                <CardTitle>{aiEngineName(intl, answer.engine)}</CardTitle>
                <Badge variant={answer.mentioned ? "success" : "outline"}>
                  <FormattedMessage
                    {...(answer.mentioned
                      ? aiEngineMessages.mentioned
                      : aiEngineMessages.notMentioned)}
                  />
                </Badge>
              </Row>
            </CardHeader>
            <CardContent>
              <TypographyP size="small" tone="subtle">
                {answer.excerpt}
              </TypographyP>
            </CardContent>
          </Card>
        ))}
      </Grid>
    </Box>
  );
}
