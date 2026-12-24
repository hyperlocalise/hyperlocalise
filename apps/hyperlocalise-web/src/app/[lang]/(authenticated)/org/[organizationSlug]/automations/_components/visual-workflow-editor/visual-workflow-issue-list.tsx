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
import { StatusDot } from "@/components/ui/status-dot";
import { CaretLeftIcon, CaretRightIcon, CrosshairSimpleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import type {
  VisualWorkflowRfNode,
  VisualWorkflowValidationIssue,
} from "@/lib/visual-workflows/schema/types";
import type { VisualWorkflowV3ValidationIssue } from "@/lib/visual-workflows/validation/validate-workflow-v3";
import { Box } from "@/components/ui/layout/box";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text, Title } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { visualWorkflowEditorMessages as messages } from "./visual-workflow-editor.messages";
import { visualWorkflowNodeTitleMessage } from "./visual-workflow-node-picker";
import { visualWorkflowSettingLabelMessage } from "./visual-workflow-setting-labels";
import { workWhatMessages } from "./work-what.messages";

type VisualWorkflowIssue = VisualWorkflowValidationIssue | VisualWorkflowV3ValidationIssue;

/** One place the pager stops at: a step with everything wrong with it, or one issue about no step. */
type IssueStop = {
  key: string;
  node: VisualWorkflowRfNode | null;
  issues: VisualWorkflowIssue[];
};

function issueKey(issue: VisualWorkflowIssue) {
  return `${issue.code}-${issue.nodeId ?? issue.edgeId ?? "all"}-${issue.field ?? ""}-${issue.reason ?? ""}`;
}

function stopKeyForNode(nodeId: string) {
  return `step-${nodeId}`;
}

function listIssueStops(
  issues: readonly VisualWorkflowIssue[],
  nodes: readonly VisualWorkflowRfNode[],
): IssueStop[] {
  const stops = new Map<string, IssueStop>();
  // The validators can report one problem with one step more than once.
  for (const issue of new Map(issues.map((entry) => [issueKey(entry), entry])).values()) {
    const node = issue.nodeId ? nodes.find((entry) => entry.id === issue.nodeId) : undefined;
    const key = node ? stopKeyForNode(node.id) : issueKey(issue);
    const stop = stops.get(key) ?? { key, node: node ?? null, issues: [] };
    stop.issues.push(issue);
    stops.set(key, stop);
  }
  return [...stops.values()];
}

/** A setting as its step's panel names it, or its key when the panel gives it no label. */
function fieldLabel(intl: IntlShape, field: string, node: VisualWorkflowRfNode | null) {
  const label = node ? visualWorkflowSettingLabelMessage(node.data.catalogType, field) : null;
  return label ? intl.formatMessage(label) : field;
}

function issueText(intl: IntlShape, issue: VisualWorkflowIssue, node: VisualWorkflowRfNode | null) {
  if (issue.reason === "literal_credential") {
    return intl.formatMessage(messages.issueLiteralCredential);
  }
  // The check is that some rule, or Everyone else, lists a person, not that a rule exists.
  if (
    node?.data.catalogType === "action.pick_assignee" &&
    issue.field === "rules" &&
    issue.reason === "required"
  ) {
    return intl.formatMessage(messages.issuePickAssigneeNobody);
  }
  if (
    node?.data.catalogType === "action.create_task" &&
    issue.field === "rules" &&
    issue.reason === "required"
  ) {
    return intl.formatMessage(workWhatMessages.rulesNobody);
  }
  if (issue.field === "scope" && issue.reason === "invalid") {
    return intl.formatMessage(workWhatMessages.whatInvalid);
  }
  if (issue.field && issue.reason === "required") {
    return intl.formatMessage(messages.issueFieldRequired, {
      field: fieldLabel(intl, issue.field, node),
    });
  }
  if (issue.field && issue.reason === "unreadable_reference") {
    return intl.formatMessage(messages.issueFieldUnreadableReference, {
      field: fieldLabel(intl, issue.field, node),
    });
  }
  if (issue.field && issue.reason === "invalid") {
    return intl.formatMessage(messages.issueFieldInvalid, {
      field: fieldLabel(intl, issue.field, node),
    });
  }
  return intl.formatMessage(issueMessage(issue.code));
}

/**
 * What stops the workflow from being published, one step at a time: the step's name with what is
 * wrong with it and, where the validator knows it, the setting at fault. With more than one stop,
 * arrows move between them and select the step they land on; when `onSelectNode` is given, the
 * stop itself is a button that selects its step, and when `onShowNode` is given a button beside it
 * brings the step into view on the canvas.
 */
export function VisualWorkflowIssueList({
  issues,
  nodes,
  selectedNodeId,
  onSelectNode,
  onShowNode,
}: {
  issues: readonly VisualWorkflowIssue[];
  nodes: readonly VisualWorkflowRfNode[];
  /** The step whose settings are open, which the pager starts at and follows. */
  selectedNodeId?: string | null;
  onSelectNode?: (nodeId: string) => void;
  onShowNode?: (nodeId: string) => void;
}) {
  const intl = useIntl();
  const stops = listIssueStops(issues, nodes);
  const selectedStopKey = selectedNodeId ? stopKeyForNode(selectedNodeId) : null;
  // The stop by its key, and its place for when a fix takes that stop away.
  const [position, setPosition] = useState({ key: selectedStopKey, index: 0 });
  const [followedNodeId, setFollowedNodeId] = useState(selectedNodeId);
  if (followedNodeId !== selectedNodeId) {
    setFollowedNodeId(selectedNodeId);
    const index = stops.findIndex((stop) => stop.key === selectedStopKey);
    if (index >= 0) {
      setPosition({ key: selectedStopKey, index });
    }
  }

  if (stops.length === 0) {
    return null;
  }

  const found = stops.findIndex((stop) => stop.key === position.key);
  const index = found >= 0 ? found : Math.min(position.index, stops.length - 1);
  const stop = stops[index]!;
  const go = (offset: number) => {
    const nextIndex = (index + offset + stops.length) % stops.length;
    const next = stops[nextIndex]!;
    setPosition({ key: next.key, index: nextIndex });
    if (next.node) {
      onSelectNode?.(next.node.id);
    }
  };
  const node = stop.node;
  const lines = stop.issues.map((issue) => (
    <Text tagName="span" size="inherit" key={issueKey(issue)}>
      {issueText(intl, issue, node)}
    </Text>
  ));

  return (
    <Box
      data-testid="visual-workflow-validation-issues"
      border="top"
      paddingX="2u"
      paddingY="1.5u"
      textSize="small"
      textTone="critical"
    >
      {stops.length > 1 ? (
        <Box display="flex" alignX="spaceBetween" alignY="center" spacing="1u" paddingBottom="0.5u">
          <Text tagName="span" size="xsmall" weight="medium">
            <FormattedMessage
              {...messages.issuePosition}
              values={{ current: index + 1, total: stops.length }}
            />
          </Text>
          <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={intl.formatMessage(messages.previousIssue)}
              onClick={() => go(-1)}
            >
              <CaretLeftIcon />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={intl.formatMessage(messages.nextIssue)}
              onClick={() => go(1)}
            >
              <CaretRightIcon />
            </Button>
          </Row>
        </Box>
      ) : null}
      {!node ? (
        <Rows tagName="p" spacing="0">
          {lines}
        </Rows>
      ) : (
        <Row spacing="0.5u" alignY="start">
          {onSelectNode ? (
            <button
              type="button"
              className="-ms-2 flex min-w-0 flex-1 flex-col rounded-lg border border-transparent px-2 py-1 text-start hover:border-destructive-border hover:bg-destructive-muted"
              onClick={() => onSelectNode(node.id)}
            >
              <Text tagName="span" weight="medium" size="inherit">
                {intl.formatMessage(visualWorkflowNodeTitleMessage(node.data.catalogType))}
              </Text>
              {lines}
            </button>
          ) : (
            <Box
              tagName="p"
              display="flex"
              minWidth="0"
              flexSize="grow"
              flexDirection="column"
              paddingY="0.5u"
            >
              <Text tagName="span" weight="medium" size="inherit">
                {intl.formatMessage(visualWorkflowNodeTitleMessage(node.data.catalogType))}
              </Text>
              {lines}
            </Box>
          )}
          {onShowNode ? (
            <Box paddingTop="0.5u">
              {" "}
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={intl.formatMessage(messages.showStepOnCanvas)}
                      onClick={() => onShowNode(node.id)}
                    />
                  }
                >
                  <CrosshairSimpleIcon />
                </TooltipTrigger>
                <TooltipContent>{intl.formatMessage(messages.showStepOnCanvas)}</TooltipContent>
              </Tooltip>
            </Box>
          ) : null}
        </Row>
      )}
    </Box>
  );
}

function issueMessage(code: VisualWorkflowIssue["code"]) {
  switch (code) {
    case "missing_trigger":
      return messages.missingTrigger;
    case "multiple_triggers":
      return messages.multipleTriggers;
    case "orphan_node":
      return messages.orphanNode;
    case "invalid_edge":
      return messages.invalidEdge;
    case "invalid_trigger_config":
      return messages.invalidTriggerConfig;
    case "invalid_node_config":
      return messages.invalidNodeConfig;
    case "nested_for_each":
      return messages.nestedForEach;
    case "nested_retry":
      return messages.nestedRetry;
    case "invalid_retry":
      return messages.invalidRetry;
    case "retry_foreach_nesting":
      return messages.retryForEachNesting;
    case "non_idempotent_retry":
      return messages.nonIdempotentRetry;
    case "trigger_project_required":
      return messages.triggerProjectRequired;
    case "translation_as_source_same_project":
      return messages.translationAsSourceSameProject;
    case "invalid_retry_policy":
      return messages.invalidRetryPolicy;
    case "invalid_try_catch_region":
      return messages.invalidTryCatchRegion;
    case "overlapping_try_catch_region":
      return messages.overlappingTryCatchRegion;
    default:
      return messages.invalidNodeConfig;
  }
}

/**
 * What is left to set before the workflow can be published, as a checklist: one line per step,
 * which selects it. Shown while no step is selected, such as when a template has just opened.
 */
export function VisualWorkflowSetupChecklist({
  issues,
  nodes,
  onSelectNode,
}: {
  issues: readonly VisualWorkflowIssue[];
  nodes: readonly VisualWorkflowRfNode[];
  onSelectNode: (nodeId: string) => void;
}) {
  const intl = useIntl();
  const stops = listIssueStops(issues, nodes);
  if (stops.length === 0) {
    return null;
  }

  return (
    <section
      data-testid="visual-workflow-validation-issues"
      aria-labelledby="vw-setup-checklist-title"
      className="flex max-h-[45%] shrink-0 flex-col border-b border-border"
    >
      <ScrollArea>
        <Box display="flex" flexDirection="column" spacing="1u" paddingX="2u" paddingY="1.5u">
          <Rows spacing="0.25u">
            <Title tagName="h2" id="vw-setup-checklist-title" typographyRole="group-title">
              <FormattedMessage {...messages.setupChecklistTitle} />
            </Title>
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.setupChecklistHint} values={{ count: stops.length }} />
            </Text>
          </Rows>
          <List spacing="0.5u">
            {stops.map((stop) => {
              const lines = stop.issues.map((issue) => (
                <Text tagName="span" key={issueKey(issue)} display="block" size="inherit">
                  {issueText(intl, issue, stop.node)}
                </Text>
              ));
              return (
                <ListItem key={stop.key}>
                  {stop.node ? (
                    <button
                      type="button"
                      className="flex w-full items-start gap-2 rounded-lg border border-border px-3 py-2 text-start text-sm hover:bg-accent-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none"
                      onClick={() => onSelectNode(stop.node!.id)}
                    >
                      <StatusDot tone="destructive" appearance="ring" align="text" />
                      <Rows tagName="span" spacing="0" minWidth="0">
                        <Text tagName="span" weight="medium" size="inherit">
                          {intl.formatMessage(
                            visualWorkflowNodeTitleMessage(stop.node.data.catalogType),
                          )}
                        </Text>
                        <Text tagName="span" size="xsmall" tone="subtle">
                          {lines}
                        </Text>
                      </Rows>
                    </button>
                  ) : (
                    <Box
                      tagName="p"
                      display="flex"
                      alignY="start"
                      spacing="1u"
                      borderRadius="medium"
                      border="standard"
                      paddingX="1.5u"
                      paddingY="1u"
                      textSize="small"
                    >
                      <StatusDot tone="destructive" appearance="ring" align="text" />
                      <Text tagName="span" size="xsmall" tone="subtle">
                        {lines}
                      </Text>
                    </Box>
                  )}
                </ListItem>
              );
            })}
          </List>
        </Box>
      </ScrollArea>
    </section>
  );
}
