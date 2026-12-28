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
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { Grid } from "@/components/ui/layout/grid";
import { DownloadSimpleIcon, StopCircleIcon } from "@phosphor-icons/react";
import type {
  DynamicToolUIPart,
  ReasoningUIPart,
  SourceDocumentUIPart,
  SourceUrlUIPart,
  ToolUIPart,
  UIMessage,
} from "ai";
import { memo, useState, type ComponentProps, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { ConversationEmptyState } from "@/packages/ai/chatting-with-ai/conversation-empty-state";
import {
  AgentTodoProgress,
  getAgentTodoItems,
} from "@/packages/ai/chatting-with-ai/agent-todo-progress";
import { AgentMessageHead } from "@/packages/ai/chatting-with-ai/agent-message-head";
import { AiElementErrorBoundary } from "@/packages/ai/chatting-with-ai/ai-element-error-boundary";
import { MessageResponse } from "@/packages/ai/chatting-with-ai/message-response";
import {
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
} from "@/packages/ai/chatting-with-ai/reasoning";
import {
  Source,
  Sources,
  SourcesContent,
  SourcesTrigger,
} from "@/packages/ai/chatting-with-ai/sources";
import { ExploreToolActivity } from "@/packages/ai/chatting-with-ai/explore-tool-activity";
import {
  getImageToolOutput,
  serializeToolJson,
  Tool,
  ToolContent,
  ToolHeader,
  ToolInput,
  ToolOutput,
} from "@/packages/ai/chatting-with-ai/tool";
import { groupToolActivityBlocks } from "@/packages/ai/chatting-with-ai/tool-activity";
import { EmptyScene } from "@/components/ui/empty-scene";
import { PersonAvatar, type Person } from "@/components/ui/person-avatar";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Message,
  MessageAvatar,
  MessageBubble,
  MessageContent,
  MessageFooter,
} from "@/components/ui/message";
import { MessageReaction } from "@/components/ui/message-reaction";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyMuted, TypographyP, TypographySmall } from "@/components/ui/typography";
import type {
  InboxChatClarificationData,
  InboxChatStatusData,
  InboxChatToolOutputTruncatedData,
  InboxChatToolProgressData,
} from "@/lib/agent-contracts/inbox-chat-message";
import { cn } from "@/lib/primitives/cn";
import { RelativeTime } from "@/components/ui/relative-time";

import {
  agentReaction,
  agentReactionLabel,
  isReactionOnly,
  isReactionToolPart,
} from "./agent-reaction";
import { conversationMessageListMessages } from "./conversation-message-list.messages";
import {
  conversationPerson,
  type ConversationMessage,
  type ConversationMessageAttachment,
  type InboxCurrentUser,
  type StreamedAssistantMessage,
} from "./conversation";

/** The tool result to load, by the stored message it is in. */
export type StoredToolCall = { conversationId: string; messageId: string; toolCallId: string };
export type LoadFullToolOutput = (call: StoredToolCall) => Promise<unknown>;
type OnRenderError = (error: unknown) => void;

type SourcePart = SourceUrlUIPart | SourceDocumentUIPart;
type ToolPart = ToolUIPart | DynamicToolUIPart;

function toAssistantUIMessage(message: ConversationMessage): UIMessage {
  return {
    id: message.id,
    role: "assistant",
    parts:
      message.parts && message.parts.length > 0
        ? message.parts
        : message.text
          ? [{ type: "text", text: message.text, state: "done" }]
          : [],
  };
}

export function ConversationMessageList({
  conversationId,
  currentUser,
  isLoading,
  isStreaming,
  messages,
  onSelectClarificationOption,
  loadFullToolOutput,
  creditExhaustedNotice,
  onRenderError,
  streamedAssistant,
}: {
  conversationId: string;
  currentUser: InboxCurrentUser;
  isLoading: boolean;
  isStreaming: boolean;
  messages: ConversationMessage[];
  /** Answers the assistant's question with one of the options it offered. */
  onSelectClarificationOption?: (option: string) => void;
  /** Loads the whole result of a tool whose stored copy was shortened. Without it, only the copy shows. */
  loadFullToolOutput?: LoadFullToolOutput;
  /** Says that a reply was refused because the workspace's AI credit is used up. */
  creditExhaustedNotice: ReactNode;
  /** Part of a reply could not be drawn. The rest of the conversation still shows. */
  onRenderError: OnRenderError;
  streamedAssistant: StreamedAssistantMessage | null;
}) {
  const intl = useIntl();
  const activeStream =
    streamedAssistant?.conversationId === conversationId ? streamedAssistant : null;

  return (
    <MessageScrollerProvider
      autoScroll
      defaultScrollPosition="last-anchor"
      scrollPreviousItemPeek={64}
    >
      <MessageScroller>
        <MessageScrollerViewport>
          <MessageScrollerContent>
            {isLoading ? (
              <MessageScrollerItem messageId="loading">
                <MessageListSkeleton />
              </MessageScrollerItem>
            ) : messages.length === 0 && !activeStream ? (
              <MessageScrollerItem messageId="empty">
                <ConversationEmptyState
                  className="min-h-96"
                  icon={<EmptyScene scene="hello" />}
                  title={intl.formatMessage(conversationMessageListMessages.emptyTitle)}
                  description={intl.formatMessage(conversationMessageListMessages.emptyDescription)}
                />
              </MessageScrollerItem>
            ) : (
              renderMessageItems({
                activeStream,
                conversationId,
                currentUser,
                isStreaming,
                messages,
                onSelectClarificationOption,
                loadFullToolOutput,
                creditExhaustedNotice,
                onRenderError,
              })
            )}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  );
}

// The scroller re-anchors to an unseen user message whenever the item count stays the same
// but children change, so a streamed reply must keep its DOM node when it becomes persisted.
// Rows must stay in one keyed array for React to carry that node across.
function renderMessageItems({
  activeStream,
  conversationId,
  currentUser,
  isStreaming,
  messages,
  onSelectClarificationOption,
  loadFullToolOutput,
  creditExhaustedNotice,
  onRenderError,
}: {
  activeStream: StreamedAssistantMessage | null;
  conversationId: string;
  currentUser: InboxCurrentUser;
  isStreaming: boolean;
  messages: ConversationMessage[];
  onSelectClarificationOption?: (option: string) => void;
  loadFullToolOutput?: LoadFullToolOutput;
  creditExhaustedNotice: ReactNode;
  onRenderError: OnRenderError;
}) {
  let renderedStream = false;
  let keptFailedReply = false;
  const isActiveStreamStreaming = isStreaming && activeStream?.status === "streaming";

  const items = messages.flatMap((message, index) => {
    const previousMessage = messages[index - 1];
    const itemKey = getMessageItemKey(message, previousMessage);

    const isStreamedReply =
      activeStream !== null &&
      message.senderType === "agent" &&
      activeStream.responseToMessageId === previousMessage?.id;
    if (isStreamedReply && activeStream.status === "error") {
      // What the reply had before it failed stays, and the error goes below it.
      keptFailedReply = true;
    } else if (isStreamedReply) {
      renderedStream = true;
      if (!isActiveStreamStreaming && isReactionOnly(activeStream.message.parts)) return [];
      return (
        <MessageScrollerItem key={itemKey} messageId={message.id}>
          <AssistantStreamMessage
            message={activeStream.message}
            isStreaming={isActiveStreamStreaming}
            hasFailed={false}
            createdAt={message.createdAt}
            creditExhaustedNotice={activeStream.aiCreditExhausted ? creditExhaustedNotice : null}
            onRenderError={onRenderError}
          />
        </MessageScrollerItem>
      );
    }

    if (message.senderType === "agent" && isReactionOnly(message.parts)) return [];

    const nextMessage = messages[index + 1];
    const isAnswered = activeStream?.responseToMessageId === message.id;
    return (
      <MessageScrollerItem
        key={itemKey}
        messageId={message.id}
        scrollAnchor={message.senderType === "user"}
      >
        <PersistedMessage
          conversationId={conversationId}
          currentUser={currentUser}
          message={message}
          replyParts={
            isAnswered && activeStream.status !== "error"
              ? activeStream.message.parts
              : nextMessage?.senderType === "agent"
                ? nextMessage.parts
                : null
          }
          isAnswering={isAnswered && isActiveStreamStreaming}
          // Only the latest reply's question is still open.
          onSelectClarificationOption={
            index === messages.length - 1 && !activeStream ? onSelectClarificationOption : undefined
          }
          loadFullToolOutput={loadFullToolOutput}
          onRenderError={onRenderError}
        />
      </MessageScrollerItem>
    );
  });

  const answeredMessage = messages.at(keptFailedReply ? -2 : -1);
  if (
    activeStream &&
    !renderedStream &&
    answeredMessage?.id === activeStream.responseToMessageId &&
    (isActiveStreamStreaming ||
      activeStream.status === "error" ||
      !isReactionOnly(activeStream.message.parts))
  ) {
    const replyKey = replyItemKey(activeStream.responseToMessageId);
    items.push(
      <MessageScrollerItem
        key={keptFailedReply ? `${replyKey}-error` : replyKey}
        messageId={activeStream.message.id}
      >
        <AssistantStreamMessage
          message={activeStream.message}
          isStreaming={isActiveStreamStreaming}
          hasFailed={activeStream.status === "error"}
          createdAt={null}
          creditExhaustedNotice={activeStream.aiCreditExhausted ? creditExhaustedNotice : null}
          onRenderError={onRenderError}
        />
      </MessageScrollerItem>,
    );
  }

  return items;
}

function replyItemKey(userMessageId: string) {
  return `reply-${userMessageId}`;
}

function getMessageItemKey(
  message: ConversationMessage,
  previousMessage: ConversationMessage | undefined,
) {
  return message.senderType === "agent" && previousMessage?.senderType === "user"
    ? replyItemKey(previousMessage.id)
    : message.id;
}

function MessageListSkeleton() {
  return (
    <Rows spacing="2u">
      {Array.from({ length: 3 }).map((_, index) => (
        <Row key={index} spacing="1.5u">
          <Skeleton shape="round" size={8} fixed />
          <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="1u">
            <Skeleton height={4} width={24} />
            <Skeleton height={3} width="full" />
          </Box>
        </Row>
      ))}
    </Rows>
  );
}

// Memoized to prevent re-rendering historical messages while a new message is streaming
const PersistedMessage = memo(function PersistedMessage({
  conversationId,
  currentUser,
  message,
  replyParts,
  isAnswering,
  onSelectClarificationOption,
  loadFullToolOutput,
  onRenderError,
}: {
  conversationId: string;
  currentUser: InboxCurrentUser;
  message: ConversationMessage;
  /** The agent's reply to this message, which says what mark it gets. */
  replyParts?: UIMessage["parts"] | null;
  /** That reply is being written now. */
  isAnswering: boolean;
  onSelectClarificationOption?: (option: string) => void;
  loadFullToolOutput?: LoadFullToolOutput;
  onRenderError: OnRenderError;
}) {
  const intl = useIntl();
  const role = message.senderType === "user" ? "user" : "assistant";
  const sender =
    message.senderType === "user"
      ? conversationPerson(message.senderEmail, currentUser, intl)
      : null;
  const reaction = role === "user" ? agentReaction(replyParts, { isAnswering }) : null;

  return (
    <MessageFrame
      role={role}
      sender={sender}
      createdAt={message.createdAt}
      reaction={
        <MessageReaction
          reaction={reaction}
          label={agentReactionLabel(reaction, intl)}
          announce={isAnswering}
        />
      }
    >
      <Rows spacing="1.5u">
        {message.senderType === "user" ? (
          <TypographyP preserveWhitespace lineHeight="relaxed" tone="inherit" wrapStyle="pretty">
            {message.text}
          </TypographyP>
        ) : message.parts && message.parts.length > 0 ? (
          <AssistantMessageParts
            storedIn={{ conversationId, messageId: message.id }}
            loadFullToolOutput={loadFullToolOutput}
            onRenderError={onRenderError}
            isStreaming={false}
            message={toAssistantUIMessage(message)}
            onSelectClarificationOption={onSelectClarificationOption}
          />
        ) : (
          <AiElementErrorBoundary
            onError={onRenderError}
            scope="message"
            resetKeys={[message.id, message.text]}
          >
            <MessageResponse>{message.text}</MessageResponse>
          </AiElementErrorBoundary>
        )}
        <MessageAttachments
          attachments={message.attachments}
          inverted={message.senderType === "user"}
        />
      </Rows>
    </MessageFrame>
  );
});

function MessageAttachments({
  attachments,
  inverted = false,
}: {
  attachments: ConversationMessage["attachments"];
  inverted?: boolean;
}) {
  if (!attachments?.length) {
    return null;
  }

  const imageAttachments = attachments.filter(isImageAttachment);
  const fileAttachments = attachments.filter((attachment) => !isImageAttachment(attachment));
  const tileClassName = inverted
    ? "border-primary-foreground/20 bg-primary-foreground/10"
    : "border-border bg-muted-faint";
  const filenameClassName = inverted
    ? "border-primary-foreground/20 text-primary-foreground"
    : "border-border text-muted-foreground group-hover:text-foreground";
  const fileLinkClassName = inverted
    ? "border-primary-foreground/20 bg-primary-foreground/10 text-primary-foreground hover:bg-primary-foreground/15"
    : "border-border bg-muted-faint text-foreground hover:bg-accent-muted";
  const iconClassName = inverted ? "text-primary-foreground" : "text-muted-foreground";

  return (
    <Rows spacing="1u">
      {imageAttachments.length > 0 ? (
        <Grid columns={{ base: 1, small: 2 }} spacing="1u">
          {imageAttachments.map((attachment) => (
            <a
              key={attachment.id}
              href={attachment.url}
              target="_blank"
              rel="noreferrer"
              className={cn("group overflow-hidden rounded-md border", tileClassName)}
            >
              <img
                src={attachment.url}
                alt={attachment.filename}
                className="aspect-video w-full object-contain"
              />
              <span
                className={cn("block truncate border-t px-2 py-1.5 text-xs", filenameClassName)}
              >
                {attachment.filename}
              </span>
            </a>
          ))}
        </Grid>
      ) : null}
      {fileAttachments.map((attachment) => (
        <a
          key={attachment.id}
          href={attachment.url}
          target="_blank"
          rel="noreferrer"
          className={cn(
            "flex max-w-full items-center gap-2 rounded-md border px-3 py-2 text-sm",
            fileLinkClassName,
          )}
        >
          <FileKindIcon path={attachment.filename} />
          <Text tagName="span" minWidth="0" flexSize="grow" size="inherit">
            <MiddleCutText>{attachment.filename}</MiddleCutText>
          </Text>
          <DownloadSimpleIcon className={cn("size-4 shrink-0", iconClassName)} />
        </a>
      ))}
    </Rows>
  );
}

function isImageAttachment(attachment: ConversationMessageAttachment) {
  return attachment.contentType.toLowerCase().startsWith("image/");
}

function AssistantStreamMessage({
  createdAt,
  creditExhaustedNotice,
  hasFailed,
  isStreaming,
  message,
  onRenderError,
}: {
  createdAt: string | null;
  /** Set when the reply was refused for used-up credit, and shown instead of it. */
  creditExhaustedNotice: ReactNode;
  hasFailed: boolean;
  isStreaming: boolean;
  message: UIMessage;
  onRenderError: OnRenderError;
}) {
  const statusText = message.parts.findLast(isStatusPart)?.data.message;
  const status = {
    key: statusText ?? "working",
    text: statusText ?? <FormattedMessage {...conversationMessageListMessages.workingMarker} />,
  };

  return (
    <MessageFrame
      role="assistant"
      createdAt={createdAt}
      isWorking={isStreaming}
      status={isStreaming && !hasReplyStarted(message.parts) ? status : null}
      hasFailed={hasFailed || message.parts.some((part) => part.type === "data-interrupted")}
    >
      {creditExhaustedNotice ?? (
        <AssistantMessageParts
          message={message}
          isStreaming={isStreaming}
          onRenderError={onRenderError}
        />
      )}
    </MessageFrame>
  );
}

function MessageFrame({
  sender,
  children,
  createdAt,
  role,
  reaction,
  isWorking = false,
  status,
  hasFailed,
}: {
  /** Who wrote it. The agent has none. */
  sender?: Person | null;
  children: ReactNode;
  createdAt: string | null;
  role: "user" | "assistant";
  /** What the agent put on a person's message. */
  reaction?: ReactNode;
  isWorking?: boolean;
  /** What the agent does, until its reply starts. */
  status?: ComponentProps<typeof AgentMessageHead>["status"];
  hasFailed?: boolean;
}) {
  const [sentAt] = useState(() => Date.now());
  // A message being written has no time yet.
  const timestamp = <RelativeTime value={createdAt ?? new Date(sentAt)} format="compact" />;

  if (role === "assistant") {
    return (
      <Message>
        <MessageContent>
          <AgentMessageHead
            isWorking={isWorking}
            status={status}
            time={isWorking ? null : timestamp}
            failed={hasFailed}
          />
          {children}
        </MessageContent>
      </Message>
    );
  }

  return (
    <Message align="end">
      {sender ? (
        <MessageAvatar>
          <PersonAvatar {...sender} size="default" alone />
        </MessageAvatar>
      ) : null}
      <MessageContent>
        <MessageBubble>{children}</MessageBubble>
        <MessageFooter>
          {reaction}
          <TypographyMuted size="xsmall">{timestamp}</TypographyMuted>
        </MessageFooter>
      </MessageContent>
    </Message>
  );
}

function AssistantMessageParts({
  storedIn,
  loadFullToolOutput,
  isStreaming,
  message,
  onRenderError,
  onSelectClarificationOption,
}: {
  /** The stored message these parts are of. A reply still being written has none. */
  storedIn?: Omit<StoredToolCall, "toolCallId">;
  loadFullToolOutput?: LoadFullToolOutput;
  isStreaming: boolean;
  message: UIMessage;
  onRenderError: OnRenderError;
  onSelectClarificationOption?: (option: string) => void;
}) {
  const reasoningParts = message.parts.filter(isReasoningPart);
  const sourceParts = message.parts.filter(isSourcePart);
  const toolParts = message.parts.filter(isVisibleToolPart);
  const latestTodoCallId = toolParts.findLast(isTodoWritePart)?.toolCallId;
  const visibleToolParts = toolParts.filter(
    (part) => !isTodoWritePart(part) || part.toolCallId === latestTodoCallId,
  );
  const toolBlocks = groupToolActivityBlocks(visibleToolParts);
  const toolProgressByCallId = new Map(
    message.parts
      .filter(isToolProgressPart)
      .map((part) => [part.data.toolCallId, part.data.message]),
  );
  const truncatedToolCallIds = new Set(
    message.parts.filter(isToolOutputTruncatedPart).map((part) => part.data.toolCallId),
  );
  const clarification = message.parts.findLast(isClarificationPart)?.data;
  const interrupted = message.parts.some((part) => part.type === "data-interrupted");
  const text = message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text ?? "")
    .join("");
  const renderToolPart = (part: ToolPart, key?: string) => (
    <AssistantToolPart
      key={key}
      loadFullOutput={
        storedIn && loadFullToolOutput && truncatedToolCallIds.has(part.toolCallId)
          ? () => loadFullToolOutput({ ...storedIn, toolCallId: part.toolCallId })
          : undefined
      }
      onRenderError={onRenderError}
      part={part}
      progressMessage={toolProgressByCallId.get(part.toolCallId)}
    />
  );

  return (
    <>
      {sourceParts.length > 0 ? (
        <AiElementErrorBoundary
          onError={onRenderError}
          scope="sources"
          resetKeys={sourceParts.map((part) =>
            part.type === "source-url"
              ? `${part.sourceId}:${part.url}:${part.title ?? ""}`
              : `${part.sourceId}:${part.title ?? ""}:${part.filename ?? ""}:${part.mediaType ?? ""}`,
          )}
        >
          <AssistantSources parts={sourceParts} />
        </AiElementErrorBoundary>
      ) : null}
      {reasoningParts.map((part, index) =>
        part.text?.trim() ? (
          <AiElementErrorBoundary
            onError={onRenderError}
            key={`${part.type}-${index}`}
            scope="reasoning"
            resetKeys={[part.text, part.state]}
          >
            <Reasoning isStreaming={isStreaming || part.state === "streaming"}>
              <ReasoningTrigger />
              <ReasoningContent>{part.text}</ReasoningContent>
            </Reasoning>
          </AiElementErrorBoundary>
        ) : null,
      )}
      {toolBlocks.map((block, blockIndex) => {
        if (block.kind === "explore") {
          return (
            <AiElementErrorBoundary
              onError={onRenderError}
              key={`explore-${block.parts[0]?.toolCallId ?? blockIndex}`}
              scope="tool"
              resetKeys={block.parts.flatMap((part) => [
                part.type,
                part.state,
                part.toolCallId,
                serializeToolJson(part.input),
                serializeToolJson(part.output),
                part.errorText ?? "",
              ])}
            >
              <ExploreToolActivity
                parts={block.parts}
                renderToolPart={(part, index) =>
                  renderToolPart(part, `${part.toolCallId}-${index}`)
                }
              />
            </AiElementErrorBoundary>
          );
        }

        const part = block.part;
        const todoItems = isTodoWritePart(part)
          ? (getAgentTodoItems(part.output) ?? getAgentTodoItems(part.input))
          : null;

        return (
          <AiElementErrorBoundary
            onError={onRenderError}
            key={`${part.type}-${part.toolCallId}-${blockIndex}`}
            scope="tool"
            resetKeys={[
              part.type,
              part.state,
              part.toolCallId,
              serializeToolJson(part.input),
              serializeToolJson(part.output),
              part.errorText ?? "",
            ]}
          >
            {todoItems ? <AgentTodoProgress items={todoItems} /> : renderToolPart(part)}
          </AiElementErrorBoundary>
        );
      })}
      {text ? (
        <AiElementErrorBoundary
          onError={onRenderError}
          scope="message"
          resetKeys={[text, isStreaming]}
        >
          <MessageResponse isAnimating={isStreaming}>{text}</MessageResponse>
        </AiElementErrorBoundary>
      ) : null}
      {clarification && clarification.options.length > 0 && onSelectClarificationOption ? (
        <ClarificationOptions
          options={clarification.options}
          onSelect={onSelectClarificationOption}
        />
      ) : null}
      {interrupted ? (
        <TypographyMuted size="xsmall">
          <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
            <StopCircleIcon className="size-3.5" aria-hidden />
            <FormattedMessage {...conversationMessageListMessages.stoppedMarker} />
          </Row>
        </TypographyMuted>
      ) : null}
    </>
  );
}

function ClarificationOptions({
  onSelect,
  options,
}: {
  onSelect: (option: string) => void;
  options: string[];
}) {
  const intl = useIntl();

  return (
    <Row
      role="group"
      aria-label={intl.formatMessage(conversationMessageListMessages.clarificationOptions)}
      spacing="1u"
      wrap="wrap"
      constrainChildren={false}
      width="auto"
    >
      {options.map((option) => (
        <Button
          key={option}
          type="button"
          size="sm"
          variant="outline"
          shape="pill"
          onClick={() => onSelect(option)}
        >
          {option}
        </Button>
      ))}
    </Row>
  );
}

function AssistantToolPart({
  loadFullOutput,
  onRenderError,
  part,
  progressMessage,
}: {
  /** Set when this tool's stored result is a shortened copy that can be loaded in full. */
  loadFullOutput?: () => Promise<unknown>;
  onRenderError: OnRenderError;
  part: ToolPart;
  progressMessage?: string;
}) {
  const fullOutput = useFullToolOutput(loadFullOutput);
  const output = fullOutput.output ?? part.output;
  const isDynamic = part.type === "dynamic-tool";
  const headerProps = isDynamic
    ? {
        type: part.type,
        state: part.state,
        toolName: part.toolName,
      }
    : {
        type: part.type,
        state: part.state,
      };
  const hasImageOutput = Boolean(getImageToolOutput(output));
  const hasFailed = part.state === "output-error" || part.state === "output-denied";
  // null = follow image default; once the user toggles, keep their choice — except
  // failures always win so a collapse during flight cannot hide later error details.
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = hasFailed || (userOpen ?? hasImageOutput);
  const isRunning = part.state === "input-streaming" || part.state === "input-available";

  return (
    <Tool open={open} onOpenChange={setUserOpen}>
      <ToolHeader
        {...headerProps}
        input={part.input}
        detail={isRunning ? progressMessage : undefined}
      />
      <ToolContent>
        {hasImageOutput ? (
          <>
            <ToolOutput
              onRenderError={onRenderError}
              output={output}
              errorText={part.errorText}
              defaultOpen={false}
            />
            <ToolInput onRenderError={onRenderError} input={part.input} defaultOpen={false} />
          </>
        ) : (
          <>
            <ToolInput onRenderError={onRenderError} input={part.input} />
            <ToolOutput onRenderError={onRenderError} output={output} errorText={part.errorText} />
          </>
        )}
        {loadFullOutput && fullOutput.output === undefined ? (
          <Box
            display="flex"
            flexDirection="column"
            alignY="start"
            spacing="0.5u"
            paddingX="2u"
            paddingBottom="1.5u"
          >
            <Button
              type="button"
              size="xs"
              variant="outline"
              pending={fullOutput.isLoading}
              pendingLabel={
                <FormattedMessage {...conversationMessageListMessages.loadingFullOutput} />
              }
              onClick={fullOutput.load}
            >
              <FormattedMessage {...conversationMessageListMessages.showFullOutput} />
            </Button>
            {fullOutput.failed ? (
              <TypographyMuted size="xsmall" tone="critical">
                <FormattedMessage {...conversationMessageListMessages.fullOutputFailed} />
              </TypographyMuted>
            ) : null}
          </Box>
        ) : null}
      </ToolContent>
    </Tool>
  );
}

/** Loads a tool's full stored result on request. `output` stays undefined until it arrives. */
function useFullToolOutput(loadFullOutput: (() => Promise<unknown>) | undefined) {
  const [state, setState] = useState<{ output?: unknown; isLoading: boolean; failed: boolean }>({
    isLoading: false,
    failed: false,
  });

  const load = () => {
    if (!loadFullOutput || state.isLoading) {
      return;
    }
    setState({ isLoading: true, failed: false });
    loadFullOutput().then(
      (output) => setState({ output, isLoading: false, failed: false }),
      () => setState({ isLoading: false, failed: true }),
    );
  };

  return { ...state, load };
}

function AssistantSources({ parts }: { parts: SourcePart[] }) {
  const intl = useIntl();
  const documentFallback = intl.formatMessage(conversationMessageListMessages.documentFallback);

  return (
    <Sources>
      <SourcesTrigger count={parts.length} />
      <SourcesContent>
        {parts.map((part) =>
          part.type === "source-url" ? (
            <Source key={part.sourceId} href={part.url} title={getSourceTitle(part)} />
          ) : (
            <Box
              key={part.sourceId}
              display="flex"
              alignY="center"
              spacing="1u"
              borderRadius="standard"
              background="muted"
              paddingX="1u"
              paddingY="0.5u"
              textSize="xsmall"
            >
              <TypographySmall size="xsmall">
                {part.title || part.filename || documentFallback}
              </TypographySmall>
              <Text tagName="span" tone="subtle" size="inherit">
                {part.mediaType}
              </Text>
            </Box>
          ),
        )}
      </SourcesContent>
    </Sources>
  );
}

function isReasoningPart(part: UIMessage["parts"][number]): part is ReasoningUIPart {
  return part.type === "reasoning";
}

/** A reaction shows on the message it answers, not in the reply. */
function isVisibleToolPart(part: UIMessage["parts"][number]): part is ToolPart {
  return isToolPart(part) && !isReactionToolPart(part);
}

/** There is something to read, so the agent's name takes the place of what it does. */
function hasReplyStarted(parts: UIMessage["parts"]) {
  return parts.some(
    (part) =>
      isReasoningPart(part) ||
      isVisibleToolPart(part) ||
      (part.type === "text" && part.text.length > 0),
  );
}

function isStatusPart(part: UIMessage["parts"][number]): part is UIMessage["parts"][number] & {
  type: "data-status";
  data: InboxChatStatusData;
} {
  return part.type === "data-status";
}

function isClarificationPart(
  part: UIMessage["parts"][number],
): part is UIMessage["parts"][number] & {
  type: "data-clarification";
  data: InboxChatClarificationData;
} {
  return part.type === "data-clarification";
}

function isToolOutputTruncatedPart(
  part: UIMessage["parts"][number],
): part is UIMessage["parts"][number] & {
  type: "data-toolOutputTruncated";
  data: InboxChatToolOutputTruncatedData;
} {
  return part.type === "data-toolOutputTruncated";
}

function isToolProgressPart(
  part: UIMessage["parts"][number],
): part is UIMessage["parts"][number] & {
  type: "data-toolProgress";
  data: InboxChatToolProgressData;
} {
  return part.type === "data-toolProgress";
}

function isSourcePart(part: UIMessage["parts"][number]): part is SourcePart {
  return part.type === "source-url" || part.type === "source-document";
}

function isToolPart(part: UIMessage["parts"][number]): part is ToolPart {
  return part.type === "dynamic-tool" || part.type.startsWith("tool-");
}

function isTodoWritePart(part: ToolPart) {
  return (
    part.type === "tool-todoWrite" ||
    (part.type === "dynamic-tool" && part.toolName === "todoWrite")
  );
}

function getSourceTitle(part: SourceUrlUIPart) {
  if (part.title) return part.title;

  try {
    return new URL(part.url).hostname;
  } catch {
    return part.url;
  }
}
