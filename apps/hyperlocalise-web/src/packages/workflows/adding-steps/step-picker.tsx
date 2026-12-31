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
import { PlugIcon } from "@phosphor-icons/react";
import { IconTile } from "@/components/ui/icon-tile";
import { createElement, useMemo, useState } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SearchField } from "@/components/ui/search-field";
import {
  VISUAL_CATALOG_CATEGORY_ORDER,
  isTmsStepType,
  VISUAL_NODE_CATALOG,
  type VisualNodeCatalogItem,
} from "@/lib/visual-workflows/catalog/node-catalog";
import { VISUAL_WORKFLOW_NODE_DRAG_MIME } from "@/lib/visual-workflows/editor/visual-workflow-node-drag";
import type { VisualCatalogCategory, VisualCatalogType } from "@/lib/visual-workflows/schema/types";
import { cn } from "@/lib/primitives/cn";

import { addingStepsMessages as messages } from "./adding-steps.messages";

export function StepPicker({
  queryFilter,
  disableTriggers,
  allowedTypes,
  missesTms = false,
  heading,
  autoFocusSearch = false,
  onPick,
}: {
  queryFilter?: string;
  disableTriggers: boolean;
  allowedTypes?: readonly VisualCatalogType[];
  /** No external TMS is connected, so its steps say that they need one. */
  missesTms?: boolean;
  heading?: MessageDescriptor;
  autoFocusSearch?: boolean;
  onPick: (type: VisualCatalogType) => void;
}) {
  const intl = useIntl();
  const [query, setQuery] = useState(queryFilter ?? "");
  const normalized = query.trim().toLowerCase();

  const grouped = useMemo(() => {
    const allowed = allowedTypes ? new Set(allowedTypes) : null;
    const matches = VISUAL_NODE_CATALOG.filter((item) => {
      if (allowed && !allowed.has(item.type)) {
        return false;
      }
      const title = intl.formatMessage(titleFor(item.type));
      const hint = intl.formatMessage(hintFor(item.type));
      if (!normalized) {
        return true;
      }
      return `${title} ${hint} ${item.type}`.toLowerCase().includes(normalized);
    });

    return VISUAL_CATALOG_CATEGORY_ORDER.flatMap((category) => {
      const items = matches.filter((item) => item.category === category);
      return items.length > 0 ? [{ category, items }] : [];
    });
  }, [allowedTypes, intl, normalized]);

  return (
    <Box display="flex" height="full" minHeight="0" flexSize="grow" flexDirection="column">
      <Box
        display="flex"
        flexDirection="column"
        spacing="1.5u"
        border="bottom"
        paddingX="2u"
        paddingY="1.5u"
      >
        <Title tagName="h2" typographyRole="group-title" tone="content">
          <FormattedMessage {...(heading ?? messages.pickerTitle)} />
        </Title>
        <Box>
          <SearchField
            value={query}
            onValueChange={setQuery}
            placeholder={intl.formatMessage(messages.pickerSearch)}
            autoFocus={autoFocusSearch}
            label={intl.formatMessage(messages.pickerSearch)}
          />
        </Box>
      </Box>
      <ScrollArea height="fill">
        <Box display="flex" flexDirection="column" spacing="2u" padding="1.5u">
          {grouped.length === 0 ? (
            <Box tagName="p" paddingX="0.5u" textSize="small" textTone="subtle">
              <FormattedMessage {...messages.pickerEmpty} />
            </Box>
          ) : (
            grouped.map((group) => (
              <Box tagName="section" key={group.category} display="grid" spacing="1u">
                <Box paddingX="0.5u">
                  <Title
                    tagName="h3"
                    typographyRole="label-title"
                    tone="subtle"
                    capitalization="label"
                  >
                    {intl.formatMessage(categoryMessage(group.category))}
                  </Title>
                </Box>
                {group.items.map((item) => (
                  <PickerRow
                    key={item.type}
                    item={item}
                    needsConnection={missesTms && isTmsStepType(item.type)}
                    disabled={!item.enabled || (disableTriggers && item.category === "trigger")}
                    onPick={onPick}
                  />
                ))}
              </Box>
            ))
          )}
        </Box>
      </ScrollArea>
    </Box>
  );
}

function PickerRow({
  item,
  disabled,
  needsConnection,
  onPick,
}: {
  item: VisualNodeCatalogItem;
  /** It can be added, and runs once its service is connected. */
  needsConnection: boolean;
  disabled: boolean;
  onPick: (type: VisualCatalogType) => void;
}) {
  const intl = useIntl();
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onPick(item.type)}
      draggable={!disabled}
      onDragStart={(event) => {
        event.dataTransfer.setData(VISUAL_WORKFLOW_NODE_DRAG_MIME, item.type);
        event.dataTransfer.setData("text/plain", item.type);
        event.dataTransfer.effectAllowed = "copy";
      }}
      className={cn(
        "flex w-full items-start gap-3 rounded-lg border border-transparent px-2 py-2 text-start hover:border-border hover:bg-accent-muted",
        disabled
          ? "cursor-not-allowed disabled:opacity-50 hover:border-transparent hover:bg-transparent"
          : null,
      )}
    >
      <IconTile tone="content" align="text">
        {createElement(item.icon, { className: "size-4" })}
      </IconTile>
      <Box tagName="span" minWidth="0">
        <Text tagName="span" display="block" size="small" weight="medium" tone="content">
          {intl.formatMessage(titleFor(item.type))}
        </Text>
        <Text tagName="span" display="block" size="xsmall" tone="subtle">
          {disabled && !item.enabled
            ? intl.formatMessage(messages.comingSoon)
            : intl.formatMessage(hintFor(item.type))}
        </Text>
        {needsConnection ? (
          <Text tagName="span" display="block" size="xsmall" weight="medium" tone="content">
            <PlugIcon className="me-1 inline size-3.5 align-text-bottom" aria-hidden />
            {intl.formatMessage(
              item.type.startsWith("action.crowdin_") ? messages.needsCrowdin : messages.needsTms,
            )}
          </Text>
        ) : null}
      </Box>
    </button>
  );
}

function titleFor(type: VisualCatalogType) {
  switch (type) {
    case "trigger.manual":
      return messages.nodeManualTrigger;
    case "trigger.scheduled":
      return messages.nodeScheduledTrigger;
    case "trigger.github":
      return messages.nodeGithubTrigger;
    case "trigger.source_upload":
      return messages.nodeSourceUploadTrigger;
    case "trigger.webhook":
      return messages.nodeWebhookTrigger;
    case "trigger.job_changed":
      return messages.nodeJobChangedTrigger;
    case "action.http":
      return messages.nodeHttp;
    case "action.content_sync":
      return messages.nodeContentSync;
    case "action.create_pull_request":
      return messages.nodeCreatePullRequest;
    case "action.machine_translate":
      return messages.nodeMachineTranslate;
    case "action.create_translation_job":
      return messages.nodeCreateTranslationJob;
    case "action.create_task":
      return messages.nodeCreateTask;
    case "action.apply_job_template":
      return messages.nodeApplyJobTemplate;
    case "action.check_progress":
      return messages.nodeCheckProgress;
    case "action.run_qa":
      return messages.nodeRunQa;
    case "action.translation_as_source":
      return messages.nodeTranslationAsSource;
    case "action.find_string_context":
      return messages.nodeFindStringContext;
    case "action.list_source_files":
      return messages.nodeListSourceFiles;
    case "action.list_review_work":
      return messages.nodeListReviewWork;
    case "action.promote_to_master_tm":
      return messages.nodePromoteToMasterTm;
    case "action.file_read":
      return messages.nodeFileRead;
    case "action.file_write":
      return messages.nodeFileWrite;
    case "action.file_convert":
      return messages.nodeFileConvert;
    case "action.update_job":
      return messages.nodeUpdateJob;
    case "action.pick_assignee":
      return messages.nodePickAssignee;
    case "action.crowdin_pre_translate":
      return messages.nodeCrowdinPreTranslate;
    case "action.crowdin_create_task":
      return messages.nodeCrowdinCreateTask;
    case "action.crowdin_check_progress":
      return messages.nodeCrowdinCheckProgress;
    case "action.tms_create_job":
      return messages.nodeTmsCreateJob;
    case "action.tms_check_progress":
      return messages.nodeTmsCheckProgress;
    case "action.tms_get_translations":
      return messages.nodeTmsGetTranslations;
    case "action.notify_slack":
      return messages.nodeNotifySlack;
    case "action.notify_email":
      return messages.nodeNotifyEmail;
    case "action.create_issue":
      return messages.nodeCreateIssue;
    case "logic.if":
      return messages.nodeIf;
    case "logic.switch":
      return messages.nodeSwitch;
    case "logic.set":
      return messages.nodeSet;
    case "logic.create_object":
      return messages.nodeCreateObject;
    case "logic.merge_objects":
      return messages.nodeMergeObjects;
    case "logic.select_path":
      return messages.nodeSelectPath;
    case "logic.coalesce":
      return messages.nodeCoalesce;
    case "logic.compare":
      return messages.nodeCompare;
    case "logic.text_template":
      return messages.nodeTextTemplate;
    case "logic.concatenate":
      return messages.nodeConcatenate;
    case "logic.json_parse":
      return messages.nodeJsonParse;
    case "logic.json_stringify":
      return messages.nodeJsonStringify;
    case "logic.schema_validate":
      return messages.nodeSchemaValidate;
    case "ai.agent":
      return messages.nodeAi;
    case "ai.decide":
      return messages.nodeDecide;
    case "logic.for_each":
      return messages.nodeLoop;
    case "logic.array_transform":
      return messages.nodeArrayTransform;
    case "logic.retry":
      return messages.nodeRetry;
    case "flow.human_approval":
      return messages.nodeHumanApproval;
    case "flow.wait":
      return messages.nodeWait;
    case "flow.stop":
      return messages.nodeStop;
    case "flow.return":
      return messages.nodeReturn;
    case "flow.fail":
      return messages.nodeFail;
    case "logic.merge":
      return messages.nodeMerge;
    case "logic.sequence":
      return messages.nodeSequence;
    case "logic.try_catch":
      return messages.nodeTryCatch;
    case "flow.call_workflow":
      return messages.nodeCallWorkflow;
  }
}

function hintFor(type: VisualCatalogType) {
  switch (type) {
    case "trigger.manual":
      return messages.nodeManualTriggerHint;
    case "trigger.scheduled":
      return messages.nodeScheduledTriggerHint;
    case "trigger.github":
      return messages.nodeGithubTriggerHint;
    case "trigger.source_upload":
      return messages.nodeSourceUploadTriggerHint;
    case "trigger.webhook":
      return messages.nodeWebhookTriggerHint;
    case "trigger.job_changed":
      return messages.nodeJobChangedTriggerHint;
    case "action.http":
      return messages.nodeHttpHint;
    case "action.content_sync":
      return messages.nodeContentSyncHint;
    case "action.create_pull_request":
      return messages.nodeCreatePullRequestHint;
    case "action.machine_translate":
      return messages.nodeMachineTranslateHint;
    case "action.create_translation_job":
      return messages.nodeCreateTranslationJobHint;
    case "action.create_task":
      return messages.nodeCreateTaskHint;
    case "action.apply_job_template":
      return messages.nodeApplyJobTemplateHint;
    case "action.check_progress":
      return messages.nodeCheckProgressHint;
    case "action.run_qa":
      return messages.nodeRunQaHint;
    case "action.translation_as_source":
      return messages.nodeTranslationAsSourceHint;
    case "action.find_string_context":
      return messages.nodeFindStringContextHint;
    case "action.list_source_files":
      return messages.nodeListSourceFilesHint;
    case "action.list_review_work":
      return messages.nodeListReviewWorkHint;
    case "action.promote_to_master_tm":
      return messages.nodePromoteToMasterTmHint;
    case "action.file_read":
      return messages.nodeFileReadHint;
    case "action.file_write":
      return messages.nodeFileWriteHint;
    case "action.file_convert":
      return messages.nodeFileConvertHint;
    case "action.update_job":
      return messages.nodeUpdateJobHint;
    case "action.pick_assignee":
      return messages.nodePickAssigneeHint;
    case "action.crowdin_pre_translate":
      return messages.nodeCrowdinPreTranslateHint;
    case "action.crowdin_create_task":
      return messages.nodeCrowdinCreateTaskHint;
    case "action.crowdin_check_progress":
      return messages.nodeCrowdinCheckProgressHint;
    case "action.tms_create_job":
      return messages.nodeTmsCreateJobHint;
    case "action.tms_check_progress":
      return messages.nodeTmsCheckProgressHint;
    case "action.tms_get_translations":
      return messages.nodeTmsGetTranslationsHint;
    case "action.notify_slack":
      return messages.nodeNotifySlackHint;
    case "action.notify_email":
      return messages.nodeNotifyEmailHint;
    case "action.create_issue":
      return messages.nodeCreateIssueHint;
    case "logic.if":
      return messages.nodeIfHint;
    case "logic.switch":
      return messages.nodeSwitchHint;
    case "logic.set":
      return messages.nodeSetHint;
    case "logic.create_object":
      return messages.nodeCreateObjectHint;
    case "logic.merge_objects":
      return messages.nodeMergeObjectsHint;
    case "logic.select_path":
      return messages.nodeSelectPathHint;
    case "logic.coalesce":
      return messages.nodeCoalesceHint;
    case "logic.compare":
      return messages.nodeCompareHint;
    case "logic.text_template":
      return messages.nodeTextTemplateHint;
    case "logic.concatenate":
      return messages.nodeConcatenateHint;
    case "logic.json_parse":
      return messages.nodeJsonParseHint;
    case "logic.json_stringify":
      return messages.nodeJsonStringifyHint;
    case "logic.schema_validate":
      return messages.nodeSchemaValidateHint;
    case "ai.agent":
      return messages.nodeAiHint;
    case "ai.decide":
      return messages.nodeDecideHint;
    case "logic.for_each":
      return messages.nodeLoopHint;
    case "logic.array_transform":
      return messages.nodeArrayTransformHint;
    case "logic.retry":
      return messages.nodeRetryHint;
    case "flow.human_approval":
      return messages.nodeHumanApprovalHint;
    case "flow.wait":
      return messages.nodeWaitHint;
    case "flow.stop":
      return messages.nodeStopHint;
    case "flow.return":
      return messages.nodeReturnHint;
    case "flow.fail":
      return messages.nodeFailHint;
    case "logic.merge":
      return messages.nodeMergeHint;
    case "logic.sequence":
      return messages.nodeSequenceHint;
    case "logic.try_catch":
      return messages.nodeTryCatchHint;
    case "flow.call_workflow":
      return messages.nodeCallWorkflowHint;
  }
}

function categoryMessage(category: VisualCatalogCategory) {
  switch (category) {
    case "trigger":
      return messages.categoryTrigger;
    case "action":
      return messages.categoryAction;
    case "localization":
      return messages.categoryLocalization;
    case "logic":
      return messages.categoryLogic;
    case "ai":
      return messages.categoryAi;
    case "flow":
      return messages.categoryFlow;
  }
}

/** The catalogue title of a node type, for places that name nodes outside the picker. */
export { titleFor as stepTitleMessage, hintFor as stepHintMessage };
