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
import { CaretDownIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";
import type { UIMessage } from "ai";
import type { ComponentProps } from "react";
import { useCallback } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { StickToBottom, useStickToBottomContext } from "use-stick-to-bottom";
import { Text, TypographyH3, TypographyP } from "@/components/ui/typography";

import { conversationMessages } from "./conversation.messages";

export type ConversationProps = ComponentProps<typeof StickToBottom>;

export const Conversation = ({ className, ...props }: ConversationProps) => (
  <StickToBottom
    className={cn("relative flex-1 overflow-y-hidden", className)}
    initial="smooth"
    resize="smooth"
    role="log"
    {...props}
  />
);

export type ConversationContentProps = ComponentProps<typeof StickToBottom.Content>;

export const ConversationContent = ({ className, ...props }: ConversationContentProps) => (
  <StickToBottom.Content className={cn("flex flex-col gap-8 p-4", className)} {...props} />
);

export type ConversationEmptyStateProps = ComponentProps<"div"> & {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
};

export const ConversationEmptyState = ({
  className,
  title,
  description,
  icon,
  children,
  ...props
}: ConversationEmptyStateProps) => {
  const intl = useIntl();
  const resolvedTitle = title ?? intl.formatMessage(conversationMessages.noMessagesYet);
  const resolvedDescription =
    description ?? intl.formatMessage(conversationMessages.startConversation);

  return (
    <div
      className={cn(
        "flex size-full flex-col items-center justify-center gap-3 p-8 text-center",
        className,
      )}
      {...props}
    >
      {children ?? (
        <>
          {icon && (
            <Text tagName="div" tone="subtle" size="inherit">
              {icon}
            </Text>
          )}
          <Rows spacing="0.5u">
            <TypographyH3 className="md:text-sm" weight="medium" size="small">
              {resolvedTitle}
            </TypographyH3>
            {resolvedDescription && (
              <TypographyP tone="subtle" size="small">
                {resolvedDescription}
              </TypographyP>
            )}
          </Rows>
        </>
      )}
    </div>
  );
};

export type ConversationScrollButtonProps = ComponentProps<typeof Button>;

export const ConversationScrollButton = ({
  className,
  ...props
}: ConversationScrollButtonProps) => {
  const intl = useIntl();
  const { isAtBottom, scrollToBottom } = useStickToBottomContext();

  const handleScrollToBottom = useCallback(() => {
    void scrollToBottom();
  }, [scrollToBottom]);

  return (
    !isAtBottom && (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={intl.formatMessage(conversationMessages.scrollToBottomAria)}
              className={cn(
                "absolute bottom-4 start-[50%] z-10 translate-x-[-50%] rounded-full shadow-floating rtl:-translate-x-[-50%]",
                className,
              )}
              onClick={handleScrollToBottom}
              size="icon"
              type="button"
              variant="secondary"
              {...props}
            >
              <CaretDownIcon className="size-4" />
            </Button>
          }
        />
        <TooltipContent side="top">
          <FormattedMessage {...conversationMessages.scrollToBottomAria} />
        </TooltipContent>
      </Tooltip>
    )
  );
};

const getMessageText = (message: UIMessage): string =>
  message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");

export type ConversationDownloadProps = Omit<ComponentProps<typeof Button>, "onClick"> & {
  messages: UIMessage[];
  filename?: string;
  formatMessage?: (message: UIMessage, index: number) => string;
};

const defaultFormatMessage = (message: UIMessage): string => {
  const roleLabel = message.role.charAt(0).toUpperCase() + message.role.slice(1);
  return `**${roleLabel}:** ${getMessageText(message)}`;
};

export const messagesToMarkdown = (
  messages: UIMessage[],
  formatMessage: (message: UIMessage, index: number) => string = defaultFormatMessage,
): string => messages.map((msg, i) => formatMessage(msg, i)).join("\n\n");

export const ConversationDownload = ({
  messages,
  filename = "conversation.md",
  formatMessage = defaultFormatMessage,
  className,
  children,
  ...props
}: ConversationDownloadProps) => {
  const intl = useIntl();
  const handleDownload = useCallback(() => {
    const markdown = messagesToMarkdown(messages, formatMessage);
    const blob = new Blob([markdown], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, [messages, filename, formatMessage]);

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={intl.formatMessage(conversationMessages.downloadConversationAria)}
            className={cn(
              "absolute top-4 end-4 rounded-full dark:bg-background dark:hover:bg-muted",
              className,
            )}
            onClick={handleDownload}
            size="icon"
            type="button"
            variant="outline"
            {...props}
          >
            {children ?? <DownloadSimpleIcon className="size-4" />}
          </Button>
        }
      />
      <TooltipContent side="bottom" align="end">
        <FormattedMessage {...conversationMessages.downloadConversationAria} />
      </TooltipContent>
    </Tooltip>
  );
};
