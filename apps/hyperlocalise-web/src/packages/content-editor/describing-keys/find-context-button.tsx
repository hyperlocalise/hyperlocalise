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
import { createContext, use, type ComponentProps } from "react";
import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { aiCostHint, isOutOfCredit, NoAiCredit } from "@/components/ui/ai-cost";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useSmallAiCost } from "@/packages/ai/pricing-small-actions/small-ai-costs";
import { ContentEditorEditorShortcutKbd } from "@/packages/content-editor/using-shortcuts/shortcut-kbd";
import { contentEditorFindContextMessages } from "./find-context-button.messages";
import { findContextButtonMessages } from "./find-context-button.messages";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { useIsMac } from "@/hooks/use-is-mac";

/** Whether lookups are off because the project has no code repository, which people can change. */
export const ContentEditorRepositoryMissingContext = createContext(false);

/**
 * Looks up where the string is used in code. Once that has run it refreshes the lookup
 * instead, and it shows progress while the lookup runs.
 */
export function ContentEditorFindContextButton({
  isLookingUpContext = false,
  isRefreshMode,
  isRetry = false,
  canLookupFreshContext = true,
  canTriggerFindContext = false,
  onFindContext,
  onRefreshContext,
  variant = "outline",
  size = "sm",
  width,
  showShortcut = true,
}: {
  isLookingUpContext?: boolean;
  /** Whether a lookup already ran, so the button refreshes it. */
  isRefreshMode: boolean;
  /** The last lookup failed, so the button says "Try again". */
  isRetry?: boolean;
  canLookupFreshContext?: boolean;
  canTriggerFindContext?: boolean;
  onFindContext: () => void;
  onRefreshContext?: () => void;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  width?: ComponentProps<typeof Button>["width"];
  /** Turn off where there is no room for it. */
  showShortcut?: boolean;
}) {
  const intl = useIntl();
  const isMac = useIsMac();
  const isRepositoryMissing = use(ContentEditorRepositoryMissingContext);
  const cost = useSmallAiCost("context");
  const isUnavailable = !canLookupFreshContext && !canTriggerFindContext;
  const title = intl.formatMessage(
    isRefreshMode
      ? findContextButtonMessages.refreshContextTitle
      : findContextButtonMessages.findContextTitle,
  );

  const button = (
    <Tooltip toggleable={isUnavailable}>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant={variant}
            size={size}
            width={width}
            onClick={isRefreshMode ? onRefreshContext : onFindContext}
            pending={isLookingUpContext}
            pendingLabel={<FormattedMessage {...findContextButtonMessages.findingContext} />}
            disabled={!canTriggerFindContext || isOutOfCredit(cost)}
            focusableWhenDisabled={isUnavailable}
          />
        }
      >
        {isRetry || isRefreshMode ? (
          <>
            <ArrowClockwiseIcon className="size-3.5" />
            <FormattedMessage
              {...(isRetry
                ? contentEditorFindContextMessages.retryContext
                : contentEditorFindContextMessages.refreshContext)}
            />
          </>
        ) : (
          <>
            <UnicornIcon className="size-3.5" />
            <FormattedMessage {...findContextButtonMessages.findContext} />
            {showShortcut ? (
              <ContentEditorEditorShortcutKbd shortcut="findContext" isMac={isMac} />
            ) : null}
          </>
        )}
      </TooltipTrigger>
      <TooltipContent keepMounted={isUnavailable}>
        {isUnavailable
          ? intl.formatMessage(
              isRepositoryMissing
                ? findContextButtonMessages.findContextNoRepositoryTitle
                : findContextButtonMessages.findContextUnavailableTitle,
            )
          : null}
        {isUnavailable ? null : (
          <Rows spacing="0.25u">
            {title}
            {aiCostHint(cost)}
          </Rows>
        )}
      </TooltipContent>
    </Tooltip>
  );
  if (isUnavailable || !isOutOfCredit(cost)) return button;
  return (
    <Rows spacing="0.5u">
      {button}
      <Text tagName="div" size="xsmall">
        <NoAiCredit cost={cost} />
      </Text>
    </Rows>
  );
}
