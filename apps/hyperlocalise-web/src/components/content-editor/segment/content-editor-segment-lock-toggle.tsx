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
import { LockSimpleOpenIcon, LockSimpleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { useContentEditorFailures } from "@/components/content-editor/failures/content-editor-failures";
import { contentEditorLockedStringMessages as messages } from "@/components/content-editor/shared/content-editor.messages";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * Toggles the lock on one string. Shows a pending state while the request runs
 * and says under the string when that fails.
 */
export function ContentEditorSegmentLockToggle({
  segmentId,
  isLocked,
  onToggle,
  disabled = false,
  showLabel = false,
  size = "icon-sm",
}: {
  segmentId: string;
  isLocked: boolean;
  onToggle: () => void | Promise<void>;
  disabled?: boolean;
  showLabel?: boolean;
  /** `icon-2xs` for a condensed row. */
  size?: "icon-sm" | "icon-2xs";
}) {
  const intl = useIntl();
  const failures = useContentEditorFailures();
  const [isPending, setIsPending] = useState(false);
  const label = intl.formatMessage(isLocked ? messages.unlockTooltip : messages.lockTooltip);
  const Icon = isLocked ? LockSimpleIcon : LockSimpleOpenIcon;

  const handleClick = async () => {
    if (isPending) {
      return;
    }
    setIsPending(true);
    await failures.attempt(
      segmentId,
      intl.formatMessage(isLocked ? messages.unlockFailed : messages.lockFailed),
      onToggle,
    );
    setIsPending(false);
  };

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant={isLocked ? "secondary" : "ghost"}
            size={showLabel ? "xs" : size}
            disabled={disabled || isPending}
            aria-pressed={isLocked}
            aria-label={label}
            onClick={() => void handleClick()}
          />
        }
      >
        {isPending ? (
          <Spinner size="sm" />
        ) : (
          <Icon className="size-4" weight={isLocked ? "fill" : "regular"} aria-hidden />
        )}
        {showLabel ? <FormattedMessage {...(isLocked ? messages.unlock : messages.lock)} /> : null}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
