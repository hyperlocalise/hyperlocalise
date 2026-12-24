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

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ContentEditorEditorShortcutKbd } from "@/components/content-editor/editor/content-editor-editor-shortcut-kbd";
import { contentEditorFindContextMessages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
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
  const isUnavailable = !canLookupFreshContext && !canTriggerFindContext;
  const title = intl.formatMessage(
    isRefreshMode
      ? contentEditorEditorPanelMessages.refreshContextTitle
      : contentEditorEditorPanelMessages.findContextTitle,
  );

  return (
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
            pendingLabel={<FormattedMessage {...contentEditorEditorPanelMessages.findingContext} />}
            disabled={!canTriggerFindContext}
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
            <FormattedMessage {...contentEditorEditorPanelMessages.findContext} />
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
                ? contentEditorEditorPanelMessages.findContextNoRepositoryTitle
                : contentEditorEditorPanelMessages.findContextUnavailableTitle,
            )
          : title}
      </TooltipContent>
    </Tooltip>
  );
}
