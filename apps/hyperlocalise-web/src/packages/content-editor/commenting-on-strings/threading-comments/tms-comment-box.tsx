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
import { ArrowUpIcon, ChatTextIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/typography";
import { stringTextActionsMessages } from "@/packages/content-editor/changing-strings/string-actions.messages";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";
import type { IssueTypeValue } from "@/packages/queries/tracking-queries/issue-labels";
import { IssueTypePicker } from "@/packages/queries/tracking-queries/issue-type-picker";
import type { ContentEditorSegmentCommentType } from "@/packages/strings/describing-strings/string-types";

import { commentsMessages } from "../comments.messages";

/** Writes a plain comment or raises an issue in the connected TMS, which knows no mentions. */
export function TmsCommentBox({
  value,
  onChange,
  onSend,
  supportsIssueComments,
  type,
  onTypeChange,
  issueType,
  onIssueTypeChange,
  isPosting,
  isResolving,
  onOpenIssueSheet,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Leave it out while nobody can post. */
  onSend?: () => void;
  supportsIssueComments: boolean;
  type: ContentEditorSegmentCommentType;
  onTypeChange: (value: string) => void;
  issueType: IssueTypeValue;
  onIssueTypeChange: (value: IssueTypeValue) => void;
  isPosting: boolean;
  isResolving: boolean;
  /** Shows a button to the queries of the string. */
  onOpenIssueSheet?: () => void;
}) {
  const intl = useIntl();
  const isLocked = isPosting || isResolving;
  const isIssue = supportsIssueComments && type === "issue";
  const canSend = Boolean(onSend) && !isLocked && value.trim() !== "";

  return (
    <>
      <Box position="relative">
        <Textarea
          aria-label={intl.formatMessage(commentsMessages.commentPlaceholder)}
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
            event.preventDefault();
            event.stopPropagation();
            if (canSend) onSend?.();
          }}
          minHeight="medium"
          resize="vertical"
          placeholder={intl.formatMessage(commentsMessages.commentPlaceholder)}
          disabled={isLocked}
          data-cat-comment-input="true"
        />
        <ContentEditorShortcutHint shortcut="addComment" />
      </Box>
      {supportsIssueComments ? (
        <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
          <Tabs value={type} onValueChange={onTypeChange}>
            <TabsList size="small">
              <TabsTrigger value="comment">
                <FormattedMessage {...commentsMessages.commentTypeComment} />
              </TabsTrigger>
              <TabsTrigger value="issue">
                <FormattedMessage {...commentsMessages.commentTypeIssue} />
              </TabsTrigger>
            </TabsList>
          </Tabs>
          {isIssue ? (
            <Column minWidth="12rem" alignY="center">
              <Row spacing="1u" alignY="center">
                <Text tagName="span" size="xsmall" tone="subtlest">
                  <FormattedMessage {...commentsMessages.issueTypeLabel} />
                </Text>
                <IssueTypePicker
                  value={issueType}
                  onValueChange={onIssueTypeChange}
                  disabled={isLocked}
                  aria-label={intl.formatMessage(commentsMessages.issueTypeLabel)}
                />
              </Row>
            </Column>
          ) : null}
        </Row>
      ) : null}
      <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
        {onOpenIssueSheet ? (
          <Button variant="outline" size="sm" onClick={onOpenIssueSheet} disabled={isLocked}>
            <ChatTextIcon className="size-4" />
            <FormattedMessage {...stringTextActionsMessages.addToIssueSheet} />
          </Button>
        ) : (
          <Text tagName="span" size="inherit" />
        )}
        <Button
          size="sm"
          onClick={onSend}
          pending={isPosting}
          pendingLabel={<FormattedMessage {...commentsMessages.postingComment} />}
          disabled={!canSend && !isPosting}
        >
          <ArrowUpIcon weight="bold" data-icon="inline-start" />
          <FormattedMessage
            {...(isIssue ? commentsMessages.addIssue : commentsMessages.addComment)}
          />
        </Button>
      </Row>
    </>
  );
}
