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
import {
  FileMagnifyingGlassIcon,
  ImageIcon,
  FileVideoIcon,
  type Icon,
} from "@phosphor-icons/react";
import { FormattedMessage, type MessageDescriptor, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { EmptyScene } from "@/components/ui/empty-scene";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { chatDockMessages } from "./chat-dock.messages";
import type { ChatDockPageContext } from "./store/chat-dock-store";
import { createElement } from "react";

type Suggestion = {
  id: string;
  icon: Icon;
  label: string;
  prompt: string;
};

type FormatMessage = (descriptor: MessageDescriptor, values?: Record<string, string>) => string;

const SOURCE_LABEL_MAX_LENGTH = 36;

function truncateLabel(value: string, maxLength: number) {
  const trimmed = value.trim();
  const segments = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const prefix: string[] = [];
  for (const { segment } of segments.segment(trimmed)) {
    if (prefix.length === maxLength) {
      return prefix.slice(0, -1).join("") + "…";
    }
    prefix.push(segment);
  }
  return trimmed;
}

export function buildChatDockSuggestions(
  pageContext: ChatDockPageContext | null,
  formatMessage: FormatMessage,
): Suggestion[] {
  if (pageContext?.kind === "content-editor-segment") {
    const sourceLabel = truncateLabel(pageContext.sourceText, SOURCE_LABEL_MAX_LENGTH);
    return [
      {
        id: "segment-context",
        icon: FileMagnifyingGlassIcon,
        label: formatMessage(chatDockMessages.suggestionSegmentContext, {
          source: sourceLabel,
        }),
        prompt: formatMessage(chatDockMessages.promptSegmentContext, {
          source: pageContext.sourceText,
        }),
      },
    ];
  }

  return [
    {
      id: "find-context",
      icon: FileMagnifyingGlassIcon,
      label: formatMessage(chatDockMessages.suggestionFindContext),
      // Trailing space lets the user finish typing the string.
      prompt: `${formatMessage(chatDockMessages.promptFindContext)} `,
    },
    {
      id: "localize-image",
      icon: ImageIcon,
      label: formatMessage(chatDockMessages.suggestionLocalizeImage),
      prompt: `${formatMessage(chatDockMessages.promptLocalizeImage)} `,
    },
    {
      id: "localize-video",
      icon: FileVideoIcon,
      label: formatMessage(chatDockMessages.suggestionLocalizeVideo),
      prompt: `${formatMessage(chatDockMessages.promptLocalizeVideo)} `,
    },
  ];
}

export function ChatDockEmptyState({
  pageContext = null,
  onSelectSuggestion,
}: {
  pageContext?: ChatDockPageContext | null;
  onSelectSuggestion: (prompt: string) => void;
}) {
  const intl = useIntl();
  const suggestions = buildChatDockSuggestions(pageContext, intl.formatMessage);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="flex min-h-full flex-col items-center justify-center gap-6 px-6 py-8 text-center wrap-anywhere">
        <EmptyScene scene="hello" size="small" />

        <Rows spacing="0.5u" align="center">
          <h2 className="max-w-sm text-balance text-sm font-semibold text-foreground">
            <FormattedMessage {...chatDockMessages.emptyTitle} />
          </h2>
          <p className="max-w-sm text-pretty text-sm text-muted-foreground">
            <FormattedMessage {...chatDockMessages.emptySubtitle} />
          </p>
        </Rows>

        <Box
          display="flex"
          flexWrap="wrap"
          alignItems="center"
          justifyContent="center"
          gap="1u"
          width="full"
        >
          {suggestions.map((suggestion) => (
            <Tooltip key={suggestion.id}>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    shape="pill"
                    className="h-auto min-h-8 max-w-full gap-1.5 bg-background py-1 text-xs font-medium whitespace-normal"
                    onClick={() => onSelectSuggestion(suggestion.prompt)}
                  />
                }
              >
                {createElement(suggestion.icon, { className: "size-3.5" })}
                <Text tagName="span" minWidth="0" breakBehavior="anywhere" size="inherit">
                  {suggestion.label}
                </Text>
              </TooltipTrigger>
              <TooltipContent>{suggestion.prompt}</TooltipContent>
            </Tooltip>
          ))}
        </Box>
      </div>
    </div>
  );
}
