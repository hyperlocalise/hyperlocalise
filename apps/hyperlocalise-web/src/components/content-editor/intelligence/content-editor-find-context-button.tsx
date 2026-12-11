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
import type { ComponentProps } from "react";
import { ArrowClockwiseIcon, ListMagnifyingGlassIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ContentEditorEditorShortcutKbd } from "@/components/content-editor/editor/content-editor-editor-shortcut-kbd";
import { contentEditorFindContextMessages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { useIsMac } from "@/hooks/use-is-mac";

/**
 * Looks up where the string is used in code. Once that has run it refreshes the lookup
 * instead, and it shows progress while the lookup runs.
 */
export function ContentEditorFindContextButton({
  isLookingUpContext = false,
  isRefreshMode,
  canLookupFreshContext = true,
  canTriggerFindContext = false,
  onFindContext,
  onRefreshContext,
  variant = "outline",
  size = "sm",
  className,
}: {
  isLookingUpContext?: boolean;
  /** Whether a lookup already ran, so the button refreshes it. */
  isRefreshMode: boolean;
  canLookupFreshContext?: boolean;
  canTriggerFindContext?: boolean;
  onFindContext: () => void;
  onRefreshContext?: () => void;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  className?: string;
}) {
  const intl = useIntl();
  const isMac = useIsMac();
  const title = intl.formatMessage(
    isRefreshMode
      ? contentEditorEditorPanelMessages.refreshContextTitle
      : canLookupFreshContext
        ? contentEditorEditorPanelMessages.findContextTitle
        : contentEditorEditorPanelMessages.findContextUnavailableTitle,
  );

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      onClick={isRefreshMode ? onRefreshContext : onFindContext}
      disabled={!canTriggerFindContext}
      title={title}
    >
      {isLookingUpContext ? (
        <>
          <Spinner className="size-3.5" />
          <FormattedMessage {...contentEditorEditorPanelMessages.findingContext} />
        </>
      ) : isRefreshMode ? (
        <>
          <ArrowClockwiseIcon className="size-3.5" />
          <FormattedMessage {...contentEditorFindContextMessages.refreshContext} />
        </>
      ) : (
        <>
          <ListMagnifyingGlassIcon className="size-3.5" />
          <FormattedMessage {...contentEditorEditorPanelMessages.findContext} />
          <ContentEditorEditorShortcutKbd shortcut="findContext" isMac={isMac} />
        </>
      )}
    </Button>
  );
}
