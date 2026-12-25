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
import { XIcon } from "@phosphor-icons/react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { RevisionDiffText } from "@/components/content-editor/activity-log/content-editor-revision-diff-text";
import { segmentRevisionsQueryKey } from "@/components/content-editor/activity-log/content-editor-segment-revisions-query-key";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import {
  CONTENT_EDITOR_CHANGES_BASELINES,
  isContentEditorChangesBaseline,
  type ContentEditorChangesBaseline,
} from "@/components/content-editor/workspace/content-editor-density";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { RelativeTime } from "@/components/ui/relative-time";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { withCatBranch } from "@/lib/go-svc/go-svc-cat-api";

import type { ContentEditorSavedVersions } from "./content-editor-saved-versions-context";
import { contentEditorTranslationChangesMessages as messages } from "./content-editor-translation-changes.messages";
import { findChangesBaseline } from "./translation-changes";

/** The newest versions, in one request: older ones are in the string's history. */
const COMPARED_VERSIONS = 100;

const BASELINE_MESSAGES: Record<
  ContentEditorChangesBaseline,
  { option: MessageDescriptor; missing: MessageDescriptor }
> = {
  before_edits: { option: messages.baselineBeforeEdits, missing: messages.noEarlierText },
  approved: { option: messages.baselineApproved, missing: messages.noApprovedText },
  machine: { option: messages.baselineMachine, missing: messages.noMachineText },
};

/** Marks what differs between the text in the editor, saved or not, and an earlier version. */
export const ContentEditorTranslationChanges = observer(function ContentEditorTranslationChanges({
  segment,
  versions,
  baseline,
  onBaselineChange,
  onHide,
}: {
  segment: ContentEditorSegment;
  versions: ContentEditorSavedVersions;
  baseline: ContentEditorChangesBaseline;
  onBaselineChange: (baseline: ContentEditorChangesBaseline) => void;
  onHide: () => void;
}) {
  const intl = useIntl();
  // Read here, not in a callback: the text of a segment changes in place.
  const { targetText, targetLocale, status } = segment;
  const savedText = useOptionalCatWorkspace()?.segments.drafts.get(segment.id)?.savedTargetText;
  const sourcePath = segment.sourcePath ?? versions.sourcePath;
  const { organizationSlug, projectId, branch } = versions;
  const revisions = useQuery({
    // The saved text and status, so that a save, also a colleague's, reads the versions again.
    queryKey: [
      ...segmentRevisionsQueryKey({
        organizationSlug,
        projectId,
        segmentId: segment.id,
        sourcePath,
        targetLocale,
      }),
      "changes",
      branch ?? null,
      savedText ?? null,
      status,
    ],
    queryFn: ({ signal }) =>
      versions.client.cat.segmentRevisions(
        organizationSlug,
        projectId,
        segment.id,
        { sourcePath, targetLocale, limit: COMPARED_VERSIONS },
        { ...withCatBranch(branch), signal },
      ),
    placeholderData: keepPreviousData,
    select: (page) => page.revisions,
  });
  const compared = revisions.data
    ? findChangesBaseline(revisions.data, baseline, targetText)
    : undefined;
  const closeLabel = intl.formatMessage(messages.hideChanges);

  return (
    <Box
      borderRadius="medium"
      background="faint"
      paddingX="1.5u"
      paddingY="1u"
      role="group"
      aria-label={intl.formatMessage(messages.changesLabel)}
      data-translation-changes=""
    >
      <Rows spacing="0.5u">
        <Row spacing="1u" alignX="spaceBetween" alignY="center">
          <Select
            value={baseline}
            items={CONTENT_EDITOR_CHANGES_BASELINES.map((value) => ({
              value,
              label: intl.formatMessage(BASELINE_MESSAGES[value].option),
            }))}
            onValueChange={(value) => {
              if (isContentEditorChangesBaseline(value)) onBaselineChange(value);
            }}
          >
            <SelectTrigger
              size="compact"
              variant="ghost"
              aria-label={intl.formatMessage(messages.baselineLabel)}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="start" alignItemWithTrigger={false} width="content">
              {CONTENT_EDITOR_CHANGES_BASELINES.map((value) => (
                <SelectItem key={value} value={value}>
                  <FormattedMessage {...BASELINE_MESSAGES[value].option} />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={closeLabel}
                  onClick={onHide}
                />
              }
            >
              <XIcon className="size-3" aria-hidden />
            </TooltipTrigger>
            <TooltipContent>{closeLabel}</TooltipContent>
          </Tooltip>
        </Row>
        {compared ? (
          <Text size="xsmall" tone="subtle">
            <FormattedMessage
              {...messages.comparedWith}
              values={{
                name: compared.actor.displayName,
                time: <RelativeTime value={compared.createdAt} />,
              }}
            />
          </Text>
        ) : null}
        {compared === undefined ? (
          revisions.isError ? (
            <Row role="alert" spacing="1u" alignY="center" textSize="xsmall">
              <FormattedMessage {...messages.changesLoadError} />
              <Button size="xs" variant="outline" onClick={() => void revisions.refetch()}>
                <FormattedMessage {...messages.retry} />
              </Button>
            </Row>
          ) : (
            <Text size="xsmall" tone="subtle" role="status">
              <FormattedMessage {...messages.loadingChanges} />
            </Text>
          )
        ) : compared === null || compared.text === targetText ? (
          <Text size="xsmall" tone="subtle">
            <FormattedMessage
              {...(compared === null ? BASELINE_MESSAGES[baseline].missing : messages.noChanges)}
            />
          </Text>
        ) : (
          <Text size="editor" dir="auto" lang={targetLocale} wrapStyle="pretty">
            <RevisionDiffText before={compared.text} after={targetText} locale={targetLocale} />
          </Text>
        )}
      </Rows>
    </Box>
  );
});
