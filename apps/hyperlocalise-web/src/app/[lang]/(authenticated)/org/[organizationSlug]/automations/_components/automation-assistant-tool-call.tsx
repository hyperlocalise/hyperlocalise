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
import { Shimmer } from "@/packages/chatting-with-ai/shimmer";
import { CaretDownIcon, CheckIcon, WarningIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/github-repository-automation-view-model.messages";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { AgentPulse } from "@/packages/chatting-with-ai/agent-pulse";
import type {
  AutomationAssistantCallSummary,
  AutomationAssistantChangeLine,
  AutomationAssistantPageEdit,
} from "@/lib/agents/automation-assistant-editors";
import type { WorkspaceAutomationTriggerSummary } from "@/lib/agents/workspace-automation-proposal-form";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import type { VisualCatalogType } from "@/lib/visual-workflows/schema/types";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { useAutomationAssistant } from "./automation-assistant-session-provider";
import { AUTOMATION_ASSISTANT_INTEGRATION_LABELS } from "./automation-assistant-summary";
import { visualWorkflowNodeTitleMessage } from "./visual-workflow-editor/visual-workflow-node-picker";
import { visualWorkflowSettingLabelMessage } from "./visual-workflow-editor/visual-workflow-setting-labels";
import { automationAssistantMessages as messages } from "./automation-assistant.messages";
import { workspaceAutomationFormMessages } from "./workspace-automation-form.messages";
import { workspaceAutomationTriggerMessages } from "./workspace-automation-trigger-settings.messages";

const ROW_CLASS = "flex items-center gap-1.5 text-xs text-muted-foreground";

function clockHour(hour: number | undefined): string {
  return `${String(hour ?? 0).padStart(2, "0")}:00`;
}

/** When the automation runs, in the words the trigger menu and the form's summary use. */
function describeTrigger(intl: IntlShape, trigger: WorkspaceAutomationTriggerSummary): string {
  switch (trigger.mode) {
    case "manual":
      return intl.formatMessage(workspaceAutomationTriggerMessages.manual);
    case "contentful":
      return intl.formatMessage(workspaceAutomationTriggerMessages.contentful);
    case "source_upload":
      return intl.formatMessage(workspaceAutomationTriggerMessages.sourceUpload);
    case "web_chat":
      return intl.formatMessage(workspaceAutomationTriggerMessages.webChat);
    case "google_drive":
      return intl.formatMessage(workspaceAutomationTriggerMessages.googleDrive);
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
          ? workspaceAutomationTriggerMessages.githubPushOrPullRequest
          : pullRequest
            ? workspaceAutomationTriggerMessages.githubPullRequest
            : workspaceAutomationTriggerMessages.githubPush,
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
function describeEdit(intl: IntlShape, edit: AutomationAssistantPageEdit): string {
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

/**
 * What the person changed on the page themselves before sending a message: one quiet line above
 * the message, which opens to list the changes. The assistant is told the same, so the line also
 * explains why its next reply may redo or leave out something an earlier reply described.
 */
export function AutomationAssistantPageEdits({ edits }: { edits: AutomationAssistantPageEdit[] }) {
  const intl = useIntl();
  const onWorkflow = useAutomationAssistant()?.mode === "visual_workflow";
  if (edits.length === 0) {
    return null;
  }
  return (
    <Collapsible className="flex flex-col items-end">
      <CollapsibleTrigger
        className={`group ${ROW_CLASS} -mx-1 cursor-pointer rounded-sm px-1 text-end transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none`}
      >
        <Text tagName="span" size="inherit">
          <FormattedMessage
            {...(onWorkflow ? messages.pageEditsCountWorkflow : messages.pageEditsCount)}
            values={{ count: edits.length }}
          />
        </Text>
        <CaretDownIcon className="size-3 shrink-0 transition-transform group-data-[panel-open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-1.5 flex flex-col gap-1 border-e-2 border-border pe-3 text-end text-xs leading-5 text-muted-foreground">
          {edits.map((edit, index) => (
            <Box tagName="li" key={index}>
              {describeEdit(intl, edit)}
            </Box>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

function Row({ icon, children, role }: { icon?: ReactNode; children: ReactNode; role?: "status" }) {
  return (
    <p className={ROW_CLASS} role={role}>
      {icon}
      {children}
    </p>
  );
}

/**
 * One call of the setup tool inside a reply: a line saying how it went, which opens to list what
 * the call changed on the page and what it left out. A call with nothing to list is a plain line.
 */
export function AutomationAssistantToolCall({
  summary,
}: {
  summary: AutomationAssistantCallSummary;
}) {
  const intl = useIntl();
  // The page's words for what the tool touched: the setup form or the workflow on the canvas.
  const onWorkflow = useAutomationAssistant()?.mode === "visual_workflow";

  if (summary.state === "running") {
    return (
      <Row icon={<AgentPulse />} role="status">
        <Shimmer as="span">
          {intl.formatMessage(onWorkflow ? messages.toolUpdatingWorkflow : messages.toolUpdating)}
        </Shimmer>
      </Row>
    );
  }
  if (summary.state === "failed") {
    return (
      <Row icon={<WarningIcon className="size-3.5 shrink-0" />}>
        <FormattedMessage {...(onWorkflow ? messages.toolFailedWorkflow : messages.toolFailed)} />
      </Row>
    );
  }
  if (summary.changes === null) {
    return (
      <Row icon={<CheckIcon className="size-3.5 shrink-0" />}>
        <FormattedMessage {...(onWorkflow ? messages.toolUpdatedWorkflow : messages.toolUpdated)} />
      </Row>
    );
  }

  const made = summary.changes.filter(
    (line) => line.kind !== "skill_not_added" && line.kind !== "rejected",
  ).length;
  const title =
    made > 0 ? (
      <FormattedMessage
        {...(onWorkflow ? messages.toolUpdatedWorkflowCount : messages.toolUpdatedCount)}
        values={{ count: made }}
      />
    ) : (
      <FormattedMessage
        {...(onWorkflow ? messages.toolNoChangesWorkflow : messages.toolNoChanges)}
      />
    );
  if (summary.changes.length === 0) {
    return <Row>{title}</Row>;
  }

  return (
    <Collapsible>
      <CollapsibleTrigger
        className={`group ${ROW_CLASS} -mx-1 cursor-pointer rounded-sm px-1 text-start transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none`}
      >
        {made > 0 ? <CheckIcon className="size-3.5 shrink-0" /> : null}
        <Text tagName="span" size="inherit">
          {title}
        </Text>
        <CaretDownIcon className="size-3 shrink-0 transition-transform group-data-[panel-open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-1.5 flex flex-col gap-1 border-s-2 border-border ps-3 text-xs leading-5 text-muted-foreground">
          {summary.changes.map((line, index) => (
            <li
              key={index}
              className={
                line.kind === "skill_not_added" || line.kind === "rejected" ? "text-foreground" : ""
              }
            >
              {describeLine(intl, line)}
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}
