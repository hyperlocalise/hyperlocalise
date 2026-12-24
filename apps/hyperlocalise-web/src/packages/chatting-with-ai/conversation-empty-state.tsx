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
import { Rows } from "@/components/ui/layout/rows";
import { cn } from "@/lib/primitives/cn";
import type { ComponentProps } from "react";
import { useIntl } from "react-intl";
import { Text, TypographyH3, TypographyP } from "@/components/ui/typography";

import { conversationMessages } from "./conversation-empty-state.messages";

export type ConversationEmptyStateProps = ComponentProps<"div"> & {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
};

/** Fills a conversation that has no messages yet. For an empty list or page, use `Empty`. */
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
