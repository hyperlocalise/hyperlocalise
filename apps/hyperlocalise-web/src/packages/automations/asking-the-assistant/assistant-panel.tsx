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
import { ArrowCounterClockwiseIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Rows } from "@/components/ui/layout/rows";
import { LoadingText } from "@/components/ui/loading-shapes";
import { Text, TypographyMuted } from "@/components/ui/typography";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import { askingTheAssistantMessages as messages } from "./asking-the-assistant.messages";
import { OwnEdits } from "./assistant-changes";
import {
  replySize,
  type AssistantConversationMessage,
  type AssistantMode,
  type AssistantReplyPart,
} from "./assistant-conversation";
import type { AssistantPromptWords } from "./assistant-prompt";
import { Reply } from "./writing-replies/reply";
import { useFollowReply } from "./writing-replies/use-follow-reply";

/** The assistant's conversation for a page: its messages, the reply as it streams, a box to write in. */
export function AssistantPanel({
  mode,
  automationName,
  conversation,
  streaming,
  loading = false,
  working = false,
  hasChangesOnPage = false,
  referenceLabel = null,
  renderPrompt,
  onStartOver,
  onClose,
}: {
  mode: AssistantMode;
  /** The name of what the page edits. */
  automationName: string;
  conversation: readonly AssistantConversationMessage[];
  /** The reply as it streams, or null between turns. */
  streaming: readonly AssistantReplyPart[] | null;
  /** The saved conversation is not here yet. */
  loading?: boolean;
  /** The assistant is on a request. */
  working?: boolean;
  /** The page holds changes of the assistant that are not saved. */
  hasChangesOnPage?: boolean;
  /** What a `{{ }}` field reference reads as, on a page whose fields are read that way. */
  referenceLabel?: ((reference: string) => string | null) | null;
  /** The box to write in, given the words for this place. */
  renderPrompt: (words: AssistantPromptWords) => ReactNode;
  /** Left out while there is no conversation to end. */
  onStartOver?: () => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const { listRef, contentRef } = useFollowReply(
    conversation.length,
    replySize(streaming),
    working,
  );

  return (
    <section
      aria-label={intl.formatMessage(messages.title)}
      className="flex h-full min-h-0 flex-1 flex-col bg-background"
    >
      <Box
        tagName="header"
        display="flex"
        alignY="center"
        spacing="1u"
        border="bottom"
        paddingY="1u"
        paddingStart="2u"
        paddingEnd="1.5u"
      >
        <UnicornIcon className="size-4 shrink-0" />
        <Column alignY="center">
          <Text lineClamp={1} size="small" weight="medium">
            <FormattedMessage {...messages.title} />
          </Text>
          {automationName.trim() ? (
            <TypographyMuted lineClamp={1} size="xsmall">
              {automationName}
            </TypographyMuted>
          ) : null}
        </Column>
        {onStartOver ? (
          <Button type="button" variant="ghost" size="sm" disabled={working} onClick={onStartOver}>
            <ArrowCounterClockwiseIcon />
            <FormattedMessage {...messages.startOver} />
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={intl.formatMessage(messages.close)}
          onClick={onClose}
        >
          <XIcon />
        </Button>
      </Box>
      <Box
        ref={listRef}
        display="flex"
        minHeight="0"
        flexSize="grow"
        flexDirection="column"
        overflow="scrollY"
        paddingX="2u"
        paddingY="2u"
      >
        <Rows ref={contentRef} spacing="3u">
          {/* A saved conversation is not known to be empty until it has loaded. */}
          {conversation.length === 0 && loading ? <LoadingText lines={4} /> : null}
          {conversation.length === 0 && !loading && !working ? (
            <TypographyMuted size="small">
              <FormattedMessage
                {...(mode === "visual_workflow" ? messages.emptyWorkflow : messages.empty)}
              />
            </TypographyMuted>
          ) : null}
          {conversation.map((message) =>
            message.from === "person" ? (
              <Rows key={message.id} spacing="1u" alignX="end">
                <OwnEdits edits={message.ownEdits} mode={mode} />
                <div className="max-w-[85%] rounded-2xl bg-primary-solid px-4 py-2.5 text-sm leading-6 text-primary-foreground whitespace-pre-wrap">
                  {message.text}
                </div>
                {message.failure ? (
                  <p role="alert" className="max-w-[85%] text-end text-xs text-destructive">
                    {message.failure}
                  </p>
                ) : null}
              </Rows>
            ) : (
              <Reply
                key={message.id}
                parts={message.parts}
                mode={mode}
                referenceLabel={referenceLabel}
              />
            ),
          )}
          {streaming || working ? (
            <Reply parts={streaming ?? []} pending mode={mode} referenceLabel={referenceLabel} />
          ) : null}
          {hasChangesOnPage && !working ? (
            <Box border="top" paddingTop="1.5u">
              <TypographyMuted size="xsmall">
                <FormattedMessage
                  {...(mode === "create"
                    ? messages.changesOnPageCreate
                    : mode === "visual_workflow"
                      ? messages.changesOnCanvas
                      : messages.changesOnPageSave)}
                />
              </TypographyMuted>
            </Box>
          ) : null}
        </Rows>
      </Box>
      <Box
        tagName="footer"
        display="flex"
        flexDirection="column"
        spacing="1u"
        border="top"
        padding="1.5u"
      >
        {renderPrompt({
          label: intl.formatMessage(messages.composerLabel),
          placeholder: intl.formatMessage(
            mode === "visual_workflow"
              ? messages.composerPlaceholderWorkflow
              : messages.composerPlaceholder,
          ),
          submitLabel: intl.formatMessage(messages.composerSend),
          compact: true,
        })}
      </Box>
    </section>
  );
}
