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
import { LoadingText } from "@/components/ui/loading-shapes";
import { contentLang } from "@/lib/i18n/content-language";
import { XIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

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
import type { SavedVersion } from "@/packages/content-editor/viewing-activity/saved-version";
import { RevisionDiffText } from "@/packages/strings/showing-messages/changed-message-text";

import {
  CONTENT_EDITOR_CHANGES_BASELINES,
  findChangesBaseline,
  isContentEditorChangesBaseline,
  type ContentEditorChangesBaseline,
} from "./changes-baseline";
import { contentEditorTranslationChangesMessages as messages } from "./translation-changes.messages";

const BASELINE_MESSAGES: Record<
  ContentEditorChangesBaseline,
  { option: MessageDescriptor; missing: MessageDescriptor }
> = {
  before_edits: { option: messages.baselineBeforeEdits, missing: messages.noEarlierText },
  approved: { option: messages.baselineApproved, missing: messages.noApprovedText },
  machine: { option: messages.baselineMachine, missing: messages.noMachineText },
};

/** Marks what differs between the text in the editor, saved or not, and an earlier version. */
export function TranslationChanges({
  targetText,
  targetLocale,
  versions,
  failed = false,
  olderNotice,
  onRetry,
  baseline,
  onBaselineChange,
  onHide,
}: {
  targetText: string;
  targetLocale: string;
  /** Newest first; undefined while they load. */
  versions: readonly SavedVersion[] | undefined;
  /** The versions could not be loaded. */
  failed?: boolean;
  /** Why older versions are not in `versions`. It stands where the earlier text would be. */
  olderNotice?: ReactNode;
  onRetry: () => void;
  baseline: ContentEditorChangesBaseline;
  onBaselineChange: (baseline: ContentEditorChangesBaseline) => void;
  onHide: () => void;
}) {
  const intl = useIntl();
  const compared = versions
    ? findChangesBaseline(versions, baseline, targetText, Boolean(olderNotice))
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
              <XIcon aria-hidden />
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
                time: <RelativeTime inSentence value={compared.createdAt} />,
              }}
            />
          </Text>
        ) : null}
        {compared === undefined ? (
          failed ? (
            <Row role="alert" spacing="1u" alignY="center" textSize="xsmall">
              <FormattedMessage {...messages.changesLoadError} />
              <Button size="xs" variant="outline" onClick={onRetry}>
                <FormattedMessage {...messages.retry} />
              </Button>
            </Row>
          ) : (
            <LoadingText
              label={<FormattedMessage {...messages.loadingChanges} />}
              lines={1}
              size="xsmall"
            />
          )
        ) : compared === null && olderNotice ? (
          olderNotice
        ) : compared === null || compared.text === targetText ? (
          <Text size="xsmall" tone="subtle">
            <FormattedMessage
              {...(compared === null ? BASELINE_MESSAGES[baseline].missing : messages.noChanges)}
            />
          </Text>
        ) : (
          <Text size="editor" dir="auto" lang={contentLang(targetLocale)} wrapStyle="pretty">
            <RevisionDiffText before={compared.text} after={targetText} locale={targetLocale} />
          </Text>
        )}
      </Rows>
    </Box>
  );
}
