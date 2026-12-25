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
import { List } from "@/components/ui/list";
import { Shimmer } from "@/packages/ai/chatting-with-ai/shimmer";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import Link from "next/link";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { AgentPulse } from "@/packages/ai/chatting-with-ai/agent-pulse";
import type { WorkspaceAutomationSetupStep } from "@/lib/agents/workspace-automation-setup-steps";
import type { WorkspaceAutomationSkillIntegration } from "@/lib/agents/workspace-automation-skills";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { automationAssistantMessages as messages } from "./automation-assistant.messages";
import { useAutomationAssistant } from "./automation-assistant-provider";
import { workspaceAutomationFormMessages } from "./workspace-automation-form.messages";

export const AUTOMATION_ASSISTANT_INTEGRATION_LABELS: Record<
  WorkspaceAutomationSkillIntegration,
  MessageDescriptor
> = {
  github: workspaceAutomationFormMessages.skillIntegrationGithub,
  crowdin: workspaceAutomationFormMessages.skillIntegrationCrowdin,
  contentful: workspaceAutomationFormMessages.skillIntegrationContentful,
  intercom: workspaceAutomationFormMessages.skillIntegrationIntercom,
  sanity: workspaceAutomationFormMessages.skillIntegrationSanity,
  webflow: workspaceAutomationFormMessages.skillIntegrationWebflow,
  storyblok: workspaceAutomationFormMessages.skillIntegrationStoryblok,
  zendesk: workspaceAutomationFormMessages.skillIntegrationZendesk,
  notion: workspaceAutomationFormMessages.skillIntegrationNotion,
  google_drive: workspaceAutomationFormMessages.skillIntegrationGoogleDrive,
  braze: workspaceAutomationFormMessages.skillIntegrationBraze,
  customer_io: workspaceAutomationFormMessages.skillIntegrationCustomerIo,
  iterable: workspaceAutomationFormMessages.skillIntegrationIterable,
  loops: workspaceAutomationFormMessages.skillIntegrationLoops,
  hubspot: workspaceAutomationFormMessages.skillIntegrationHubspot,
  mailchimp: workspaceAutomationFormMessages.skillIntegrationMailchimp,
  slack: workspaceAutomationFormMessages.skillIntegrationSlack,
  email: workspaceAutomationFormMessages.skillIntegrationEmail,
};

function setupStepKey(step: WorkspaceAutomationSetupStep): string {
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
export function AutomationAssistantSummary({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const assistant = useAutomationAssistant();
  if (!assistant || (assistant.appliedCallCount === 0 && !assistant.working)) {
    return null;
  }

  const header =
    assistant.mode === "detail"
      ? messages.headerUpdatedAutomation
      : assistant.appliedCallCount === 1
        ? messages.headerCreated
        : messages.headerUpdatedSetup;

  const describeStep = (step: WorkspaceAutomationSetupStep): ReactNode => {
    switch (step.kind) {
      case "connect":
        return (
          <FormattedMessage
            {...messages.connectIntegration}
            values={{
              integration: intl.formatMessage(
                AUTOMATION_ASSISTANT_INTEGRATION_LABELS[step.integration],
              ),
              link: (chunks) => (
                <Link
                  href={`/org/${organizationSlug}/integrations`}
                  target="_blank"
                  className="underline"
                >
                  {chunks}
                </Link>
              ),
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
      {assistant.working && assistant.appliedCallCount === 0 ? (
        <Row tagName="p" role="status" spacing="1u" alignY="center" textTone="subtle">
          <AgentPulse />
          <Shimmer as="span">
            {intl.formatMessage(
              assistant.mode === "detail" ? messages.workingSettings : messages.workingSetup,
            )}
          </Shimmer>
        </Row>
      ) : null}
      {assistant.appliedCallCount > 0 ? (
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
              <FormattedMessage
                {...messages.changeCount}
                values={{ count: assistant.appliedChangeCount }}
              />
            </Text>
          </Row>
          {assistant.steps.length > 0 ? (
            <>
              <Text size="xsmall" weight="medium" tone="subtle">
                <FormattedMessage {...messages.stillNeeded} />
              </Text>
              <List marker="disc" spacing="0.5u">
                {assistant.steps.map((step) => (
                  <Box tagName="li" key={setupStepKey(step)}>
                    {describeStep(step)}
                  </Box>
                ))}
              </List>
            </>
          ) : (
            <Text tone="subtle" size="inherit">
              <FormattedMessage
                {...(assistant.mode === "create"
                  ? messages.nothingNeededCreate
                  : messages.nothingNeededSave)}
              />
            </Text>
          )}
        </>
      ) : null}
    </Box>
  );
}
