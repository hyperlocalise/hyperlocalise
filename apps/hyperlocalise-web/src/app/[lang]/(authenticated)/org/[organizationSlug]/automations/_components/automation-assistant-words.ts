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
import type { UIMessage } from "ai";
import type { IntlShape, MessageDescriptor } from "react-intl";

import { AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/github-repository-automation-view-model.messages";
import {
  summarizeAutomationAssistantCall,
  type AutomationAssistantCallSummary,
  type AutomationAssistantChangeLine,
  type AutomationAssistantPageEdit,
} from "@/lib/agents/automation-assistant-editors";
import type { WorkspaceAutomationTriggerSummary } from "@/lib/agents/workspace-automation-proposal-form";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import type { VisualCatalogType } from "@/lib/visual-workflows/schema/types";

import { visualWorkflowNodeTitleMessage } from "./visual-workflow-editor/visual-workflow-node-picker";
import { visualWorkflowSettingLabelMessage } from "./visual-workflow-editor/visual-workflow-setting-labels";
import { automationAssistantMessages as messages } from "./automation-assistant.messages";
import { workspaceAutomationFormMessages } from "./workspace-automation-form.messages";
import { choosingTriggersMessages } from "@/packages/automations/choosing-triggers/choosing-triggers.messages";

import type { WorkspaceAutomationSkillIntegration } from "@/lib/agents/workspace-automation-skills";
import type {
  AssistantCall,
  AssistantReplyPart,
} from "@/packages/automations/asking-the-assistant/assistant-conversation";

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

function clockHour(hour: number | undefined): string {
  return `${String(hour ?? 0).padStart(2, "0")}:00`;
}

/** When the automation runs, in the words the trigger menu and the form's summary use. */
function describeTrigger(intl: IntlShape, trigger: WorkspaceAutomationTriggerSummary): string {
  switch (trigger.mode) {
    case "manual":
      return intl.formatMessage(choosingTriggersMessages.manual);
    case "contentful":
      return intl.formatMessage(choosingTriggersMessages.contentful);
    case "source_upload":
      return intl.formatMessage(choosingTriggersMessages.sourceUpload);
    case "web_chat":
      return intl.formatMessage(choosingTriggersMessages.webChat);
    case "google_drive":
      return intl.formatMessage(choosingTriggersMessages.googleDrive);
    case "scheduled": {
      if (trigger.cadence === "hourly") {
        return intl.formatMessage(workspaceAutomationFormMessages.scheduledTriggerHourly);
      }
      const time = clockHour(trigger.hour);
      if (trigger.cadence === "weekly") {
        const weekday =
          AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE[
            trigger.dayOfWeek as keyof typeof AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE
          ] ?? AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE[1];
        return intl.formatMessage(workspaceAutomationFormMessages.scheduledTriggerWeekly, {
          weekday: intl.formatMessage(weekday),
          time,
          timezone: trigger.timeZone,
        });
      }
      return intl.formatMessage(workspaceAutomationFormMessages.scheduledTriggerDaily, {
        time,
        timezone: trigger.timeZone,
      });
    }
    case "github": {
      const push = trigger.events.includes("push");
      const pullRequest = trigger.events.includes("pull_request");
      const event = intl.formatMessage(
        push && pullRequest
          ? choosingTriggersMessages.githubPushOrPullRequest
          : pullRequest
            ? choosingTriggersMessages.githubPullRequest
            : choosingTriggersMessages.githubPush,
      );
      return trigger.branches.length > 0
        ? intl.formatMessage(messages.toolLineTriggerBranches, {
            trigger: event,
            branches: trigger.branches.join(", "),
          })
        : event;
    }
    default:
      return assertNever(trigger);
  }
}

const REJECTED_LINE_MESSAGES = {
  add_node: messages.toolLineRejectedAdd,
  remove_node: messages.toolLineRejectedRemove,
  connect: messages.toolLineRejectedConnect,
  disconnect: messages.toolLineRejectedDisconnect,
  configure_node: messages.toolLineRejectedConfigure,
  rename_workflow: messages.toolLineRejectedRename,
} as const;

/** A step by its type's title, or by its id where an older line has no type. */
function stepName(intl: IntlShape, id: string, type: VisualCatalogType | undefined): string {
  return type ? intl.formatMessage(visualWorkflowNodeTitleMessage(type)) : id;
}

/** The changed settings of a step by their labels, with those that have none counted. */
function settingNames(intl: IntlShape, type: VisualCatalogType, keys: readonly string[]) {
  const labels = keys.flatMap((key) => {
    const label = visualWorkflowSettingLabelMessage(type, key);
    return label ? [intl.formatMessage(label)] : [];
  });
  const others = keys.length - labels.length;
  return others > 0 && labels.length > 0
    ? [...labels, intl.formatMessage(messages.toolLineOtherSettings, { count: others })]
    : labels;
}

function describeLine(intl: IntlShape, line: AutomationAssistantChangeLine): string {
  switch (line.kind) {
    case "name":
      return intl.formatMessage(messages.toolLineName, { name: line.name });
    case "instructions":
      return intl.formatMessage(
        line.cleared
          ? messages.toolLineInstructionsCleared
          : messages.toolLineInstructionsRewritten,
      );
    case "trigger":
      return intl.formatMessage(messages.toolLineTrigger, {
        trigger: describeTrigger(intl, line.trigger),
      });
    case "skill_added":
      return intl.formatMessage(messages.toolLineSkillAdded, { skill: line.skillName });
    case "skill_removed":
      return intl.formatMessage(messages.toolLineSkillRemoved, { skill: line.skillName });
    case "skill_not_added":
      return line.reason === "needs_connection" && line.integrations.length > 0
        ? intl.formatMessage(messages.toolLineSkillNeedsConnection, {
            skill: line.skillName,
            integrations: intl.formatList(
              line.integrations.map((integration) =>
                intl.formatMessage(AUTOMATION_ASSISTANT_INTEGRATION_LABELS[integration]),
              ),
              { type: "conjunction" },
            ),
          })
        : intl.formatMessage(messages.toolLineSkillWrongTrigger, { skill: line.skillName });
    case "node_added":
      return intl.formatMessage(messages.toolLineNodeAdded, {
        node: intl.formatMessage(visualWorkflowNodeTitleMessage(line.type)),
      });
    case "node_removed":
      return intl.formatMessage(messages.toolLineNodeRemoved, {
        node: intl.formatMessage(visualWorkflowNodeTitleMessage(line.type)),
      });
    case "node_configured": {
      const node = intl.formatMessage(visualWorkflowNodeTitleMessage(line.type));
      const names = settingNames(intl, line.type, line.fields);
      return names.length > 0
        ? intl.formatMessage(messages.toolLineNodeConfigured, {
            node,
            fields: intl.formatList(names, { type: "conjunction" }),
          })
        : intl.formatMessage(messages.toolLineNodeConfiguredSettings, { node });
    }
    case "edge_added":
      return intl.formatMessage(messages.toolLineEdgeAdded, {
        source: stepName(intl, line.source, line.sourceType),
        target: stepName(intl, line.target, line.targetType),
      });
    case "edge_removed":
      return intl.formatMessage(messages.toolLineEdgeRemoved, {
        source: stepName(intl, line.source, line.sourceType),
        target: stepName(intl, line.target, line.targetType),
      });
    case "workflow_renamed":
      return intl.formatMessage(messages.toolLineWorkflowRenamed, { name: line.name });
    case "rejected":
      return intl.formatMessage(REJECTED_LINE_MESSAGES[line.op]);
    default:
      return assertNever(line);
  }
}

/** A change the person made on the page themselves, in the words a call's change is listed in. */
export function describeAssistantEdit(intl: IntlShape, edit: AutomationAssistantPageEdit): string {
  switch (edit.kind) {
    case "name":
      return edit.name
        ? describeLine(intl, edit)
        : intl.formatMessage(messages.pageEditNameCleared);
    case "instructions":
    case "trigger":
    case "skill_added":
    case "skill_removed":
      return describeLine(intl, edit);
    case "status":
      return intl.formatMessage(
        edit.active ? messages.pageEditSwitchedOn : messages.pageEditSwitchedOff,
      );
    case "other":
      return intl.formatMessage(messages.pageEditOther);
    case "workflow_renamed":
      return edit.name
        ? describeLine(intl, edit)
        : intl.formatMessage(messages.pageEditWorkflowNameCleared);
    case "node_added":
    case "node_removed":
    case "node_configured":
    case "edge_added":
    case "edge_removed":
      return describeLine(intl, edit);
    default:
      return assertNever(edit);
  }
}

/** What a call of the tool did, in the page's words. */
export function describeAssistantCall(
  intl: IntlShape,
  summary: AutomationAssistantCallSummary,
): AssistantCall {
  if (summary.state !== "done") {
    return { state: summary.state };
  }
  return {
    state: "done",
    changes:
      summary.changes?.map((line) => ({
        text: describeLine(intl, line),
        leftOut: line.kind === "skill_not_added" || line.kind === "rejected",
      })) ?? null,
  };
}

/** Text and tool calls of a saved or streamed reply, in order, with everything else left out. */
export function describeAssistantReply(
  intl: IntlShape,
  parts: UIMessage["parts"],
): AssistantReplyPart[] {
  return parts.flatMap((part): AssistantReplyPart[] => {
    if (part.type === "text") {
      return [{ kind: "text", text: part.text }];
    }
    const summary = summarizeAutomationAssistantCall(part);
    return summary ? [{ kind: "call", call: describeAssistantCall(intl, summary) }] : [];
  });
}
