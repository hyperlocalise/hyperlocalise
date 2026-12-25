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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List } from "@/components/ui/list";
import { Text } from "@/components/ui/typography";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { AgentPulse } from "@/packages/ai/chatting-with-ai/agent-pulse";
import { Shimmer } from "@/packages/ai/chatting-with-ai/shimmer";

import { askingTheAssistantMessages as messages } from "./asking-the-assistant.messages";
import type { AssistantMode } from "./assistant-conversation";

/** One thing left to do before the automation can be saved and can run. */
export type AssistantNextStep =
  /** `integration` is the name of the service. */
  | { kind: "connect"; integration: string }
  | { kind: "field"; field: string; message: string }
  | { kind: "repository_for_github_trigger" }
  | { kind: "contentful_tool_for_contentful_trigger" }
  | { kind: "nothing_to_deliver" };

function setupStepKey(step: AssistantNextStep): string {
  switch (step.kind) {
    case "connect":
      return `connect:${step.integration}`;
    case "field":
      return `field:${step.field}`;
    case "repository_for_github_trigger":
    case "contentful_tool_for_contentful_trigger":
    case "nothing_to_deliver":
      return step.kind;
    default:
      return assertNever(step);
  }
}

/**
 * One notice above the form about what the assistant did to it. Until a change lands it says the
 * assistant is working; from then on it says what happened, how many changes were made and what
 * the setup still needs before it can be saved. It is about the form, so it stops saying
 * "working" the moment the form has changed, though the reply in the panel is still being written.
 */
export function AssistantSummary({
  mode,
  working,
  callCount,
  changeCount,
  nextSteps,
  renderIntegrationsLink,
}: {
  mode: AssistantMode;
  working: boolean;
  /** Calls that changed the page and are not saved, and the changes they made in all. */
  callCount: number;
  changeCount: number;
  /** What the setup still needs before it can be saved and can run. */
  nextSteps: readonly AssistantNextStep[];
  /** Links to where services are connected. */
  renderIntegrationsLink: (words: ReactNode) => ReactNode;
}) {
  const intl = useIntl();
  if (callCount === 0 && !working) {
    return null;
  }

  const header =
    mode === "detail"
      ? messages.headerUpdatedAutomation
      : callCount === 1
        ? messages.headerCreated
        : messages.headerUpdatedSetup;

  const describeStep = (step: AssistantNextStep): ReactNode => {
    switch (step.kind) {
      case "connect":
        return (
          <FormattedMessage
            {...messages.connectIntegration}
            values={{
              integration: step.integration,
              link: renderIntegrationsLink,
            }}
          />
        );
      case "field":
        return step.message;
      case "repository_for_github_trigger":
        return <FormattedMessage {...messages.repositoryForGithubTrigger} />;
      case "contentful_tool_for_contentful_trigger":
        return <FormattedMessage {...messages.contentfulToolForContentfulTrigger} />;
      case "nothing_to_deliver":
        return <FormattedMessage {...messages.nothingToDeliver} />;
      default:
        return assertNever(step);
    }
  };

  return (
    <Box
      tagName="section"
      aria-live="polite"
      display="flex"
      flexDirection="column"
      spacing="1u"
      borderRadius="panel"
      border="standard"
      background="muted"
      paddingX="2u"
      paddingY="1.5u"
      textSize="small"
    >
      {working && callCount === 0 ? (
        <Row tagName="p" role="status" spacing="1u" alignY="center" textTone="subtle">
          <AgentPulse />
          <Shimmer as="span">
            {intl.formatMessage(
              mode === "detail" ? messages.workingSettings : messages.workingSetup,
            )}
          </Shimmer>
        </Row>
      ) : null}
      {callCount > 0 ? (
        <>
          <Row
            spacing="1.5u"
            spacingY="1u"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
            width="auto"
          >
            <Row tagName="p" spacing="1u" alignY="center" textWeight="medium" width="auto">
              <UnicornIcon className="size-4 shrink-0" />
              <FormattedMessage {...header} />
            </Row>
            <Box
              tagName="span"
              borderRadius="full"
              border="standard"
              background="canvas"
              paddingX="1u"
              paddingY="0.25u"
              textSize="xsmall"
              textTone="subtle"
            >
              <FormattedMessage {...messages.notSavedYet} />
            </Box>
            <Text tagName="span" size="xsmall" tone="subtle">
              <FormattedMessage {...messages.changeCount} values={{ count: changeCount }} />
            </Text>
          </Row>
          {nextSteps.length > 0 ? (
            <>
              <Text size="xsmall" weight="medium" tone="subtle">
                <FormattedMessage {...messages.stillNeeded} />
              </Text>
              <List marker="disc" spacing="0.5u">
                {nextSteps.map((step) => (
                  <Box tagName="li" key={setupStepKey(step)}>
                    {describeStep(step)}
                  </Box>
                ))}
              </List>
            </>
          ) : (
            <Text tone="subtle" size="inherit">
              <FormattedMessage
                {...(mode === "create" ? messages.nothingNeededCreate : messages.nothingNeededSave)}
              />
            </Text>
          )}
        </>
      ) : null}
    </Box>
  );
}
