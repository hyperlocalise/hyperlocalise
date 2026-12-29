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
import { useRef, type ReactNode } from "react";
import { ChatCircleDotsIcon, ChatCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LoadError } from "@/components/ui/load-error";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadingValue } from "@/components/ui/loading-shapes";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title, TypographyMuted } from "@/components/ui/typography";
import { RelativeTime } from "@/components/ui/relative-time";

import {
  getSourceLabel,
  getStatusLabel,
  CONVERSATION_STATUS_KINDS,
  type Conversation,
  type LinkedJob,
} from "./conversation";
import { conversationPanelMessages } from "./conversation-panel.messages";

/** A request to the assistant that has no conversation yet. */
export function NewRequestPanel({
  composer,
  failure,
  onDraftChange,
  renderIntro,
}: {
  /** The box to write the request in. */
  composer: ReactNode;
  /** Says that the request was not sent. Shown above the message box. */
  failure?: ReactNode;
  onDraftChange: (draft: string) => void;
  /** What to ask for. `suggest` puts a text in the message box, ready to go on with. */
  renderIntro: (suggest: (prompt: string) => void) => ReactNode;
}) {
  const panelRef = useRef<HTMLElement>(null);

  return (
    <Box
      tagName="section"
      ref={panelRef}
      flexSize="fill"
      display="flex"
      height="full"
      flexDirection="column"
      overflow="hidden"
      background="canvas"
    >
      <Box tagName="header" border="bottom">
        <Box paddingX="3u" paddingY="1.5u" display="flex" alignItems="center">
          <Row spacing="1.5u" alignY="center">
            <ChatCircleIcon className="size-5 shrink-0 text-muted-foreground" />
            <Rows spacing="0.5u">
              <Title tagName="h2" typographyRole="section-title" lineClamp={1}>
                <FormattedMessage {...conversationPanelMessages.newRequestTitle} />
              </Title>
              <TypographyMuted size="xsmall">
                <FormattedMessage {...conversationPanelMessages.newRequestSubtitle} />
              </TypographyMuted>
            </Rows>
          </Row>
        </Box>
      </Box>

      <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column" overflow="hidden">
        {renderIntro((prompt) => {
          onDraftChange(prompt);
          requestAnimationFrame(() => {
            const textarea = panelRef.current?.querySelector("textarea");
            if (!textarea) {
              return;
            }
            textarea.focus();
            const cursor = textarea.value.length;
            textarea.setSelectionRange(cursor, cursor);
          });
        })}
        {failure ? (
          <Box paddingX="1.5u" paddingBottom="1.5u">
            <Box centered width="full" maxWidth="detail">
              {failure}
            </Box>
          </Box>
        ) : null}
        {composer}
      </Box>
    </Box>
  );
}

/** A conversation with its title, or why there is none to show. */
export function ConversationPanel({
  children,
  composer,
  conversation,
  conversationNotFound = false,
  failure,
  isLoading,
  jobs,
  jobsIsLoading,
  onRetryConversationLoad,
}: {
  /** What was said, or the approval request the conversation is about. */
  children: ReactNode;
  /** The box to answer in, for conversations that are answered here. */
  composer?: ReactNode;
  conversation: Conversation | undefined;
  /** The conversation asked for does not exist or the reader cannot open it. */
  conversationNotFound?: boolean;
  /** Says that a message was not sent or a reply not stopped. Shown above the message box. */
  failure?: ReactNode;
  isLoading: boolean;
  jobs: LinkedJob[];
  jobsIsLoading: boolean;
  /** Set when loading the conversation asked for failed: retries the load. */
  onRetryConversationLoad?: () => void;
}) {
  if (!conversation) {
    if (isLoading) {
      return <ConversationPanelSkeleton />;
    }

    if (onRetryConversationLoad) {
      return (
        <Box
          tagName="section"
          display="flex"
          height="full"
          minHeight="0"
          minWidth="0"
          flexDirection="column"
          overflow="hidden"
          background="canvas"
          data-testid="conversation-load-failed"
        >
          <LoadError
            frame="none"
            title={<FormattedMessage {...conversationPanelMessages.conversationLoadFailed} />}
            onRetry={onRetryConversationLoad}
          />
        </Box>
      );
    }

    if (conversationNotFound) {
      return (
        <Box
          tagName="section"
          display="flex"
          height="full"
          minHeight="0"
          minWidth="0"
          flexDirection="column"
          overflow="hidden"
          background="canvas"
          data-testid="conversation-not-found"
        >
          <Box
            display="flex"
            flexDirection="column"
            alignItems="center"
            justifyContent="center"
            gap="1u"
            height="full"
            background="canvas"
          >
            <Title tagName="h2" typographyRole="section-title">
              <FormattedMessage {...conversationPanelMessages.conversationNotFoundTitle} />
            </Title>
            <TypographyMuted>
              <FormattedMessage {...conversationPanelMessages.conversationNotFoundDescription} />
            </TypographyMuted>
          </Box>
        </Box>
      );
    }

    return (
      <Box
        tagName="section"
        display="flex"
        height="full"
        minHeight="0"
        minWidth="0"
        flexDirection="column"
        overflow="hidden"
        background="canvas"
      >
        <Box
          display="flex"
          alignItems="center"
          justifyContent="center"
          height="full"
          background="canvas"
        >
          <TypographyMuted>
            <FormattedMessage {...conversationPanelMessages.selectConversation} />
          </TypographyMuted>
        </Box>
      </Box>
    );
  }

  return (
    <Box
      tagName="section"
      flexSize="fill"
      display="flex"
      height="full"
      flexDirection="column"
      overflow="hidden"
      background="canvas"
    >
      <ConversationHeader conversation={conversation} jobs={jobs} jobsIsLoading={jobsIsLoading} />

      <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column" overflow="hidden">
        {children}

        {failure ? (
          <Box paddingX="1.5u" paddingBottom="1.5u">
            <Box centered width="full" maxWidth="detail">
              {failure}
            </Box>
          </Box>
        ) : null}
        {composer}
      </Box>
    </Box>
  );
}

function ConversationPanelSkeleton() {
  const intl = useIntl();

  return (
    <Box
      tagName="section"
      flexSize="fill"
      display="flex"
      height="full"
      flexDirection="column"
      overflow="hidden"
      background="canvas"
      aria-busy="true"
      aria-label={intl.formatMessage(conversationPanelMessages.loadingConversation)}
    >
      <Box tagName="header" border="bottom">
        <Box paddingX="3u" paddingY="1.5u">
          <Rows spacing="1u">
            <Skeleton height={5} width={52} />
            <Skeleton height={4} width={36} />
          </Rows>
        </Box>
      </Box>
      <Box
        display="flex"
        minHeight="0"
        flexSize="grow"
        flexDirection="column"
        spacing="2u"
        paddingX="3u"
        paddingY="2u"
      >
        {Array.from({ length: 3 }).map((_, index) => (
          <Row key={index} spacing="1.5u">
            <Skeleton shape="round" size={8} fixed />
            <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="1u">
              <Skeleton height={4} width={24} />
              <Skeleton height={3} width="full" />
              <Skeleton height={3} width="4/5" />
            </Box>
          </Row>
        ))}
      </Box>
    </Box>
  );
}

function ConversationHeader({
  conversation,
  jobs,
  jobsIsLoading,
}: {
  conversation: Conversation;
  jobs: LinkedJob[];
  jobsIsLoading: boolean;
}) {
  const intl = useIntl();

  return (
    <Box tagName="header" border="bottom">
      <Box paddingX="3u" paddingY="1.5u" display="flex" alignItems="center">
        <Row spacing="1.5u" alignY="start">
          <ChatCircleDotsIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          <Rows spacing="1u">
            <Title tagName="h2" typographyRole="section-title" lineClamp={1}>
              {conversation.title}
            </Title>
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
              <Badge variant="secondary">{getSourceLabel(conversation.source, intl)}</Badge>
              <StatusBadge status={CONVERSATION_STATUS_KINDS[conversation.status]}>
                {getStatusLabel(conversation.status, intl)}
              </StatusBadge>
              <Text tagName="span" size="xsmall" tone="subtle">
                <FormattedMessage
                  {...conversationPanelMessages.createdAt}
                  values={{
                    relativeTime: <RelativeTime value={conversation.createdAt} format="compact" />,
                  }}
                />
              </Text>
              {jobsIsLoading ? (
                <LoadingValue
                  label={<FormattedMessage {...conversationPanelMessages.checkingLinkedJobs} />}
                />
              ) : null}
              {!jobsIsLoading && jobs.length > 0 ? (
                <Text tagName="span" size="xsmall" tone="subtle">
                  <FormattedMessage
                    {...conversationPanelMessages.linkedJobsCount}
                    values={{ count: jobs.length }}
                  />
                </Text>
              ) : null}
            </Row>
          </Rows>
        </Row>
      </Box>
    </Box>
  );
}
