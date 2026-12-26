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
import { ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getCatShortcutLabel } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";

import { stringHeaderMessages } from "./string-header.messages";

/** To the string before and after this one: in its header, or beside Approve on a phone. */
export function StringArrows({
  hasPrevious,
  hasNext,
  isMac,
  disabled = false,
  onPrevious,
  onNext,
}: {
  hasPrevious: boolean;
  hasNext: boolean;
  isMac: boolean;
  disabled?: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const intl = useIntl();
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"

              onClick={onPrevious}
              disabled={disabled || !hasPrevious}
              aria-label={intl.formatMessage(stringHeaderMessages.previousSegmentAria)}
            />
          }
        >
          <ArrowLeftIcon className="size-4 rtl:rotate-180" />
          <ContentEditorShortcutHint shortcut="previous" placement="below" />
        </TooltipTrigger>
        <TooltipContent>
          {intl.formatMessage(stringHeaderMessages.previousSegmentTitle, {
            shortcut: getCatShortcutLabel(isMac, "previous"),
          })}
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"

              onClick={onNext}
              disabled={disabled || !hasNext}
              aria-label={intl.formatMessage(stringHeaderMessages.nextSegmentAria)}
            />
          }
        >
          <ArrowRightIcon className="size-4 rtl:rotate-180" />
          <ContentEditorShortcutHint shortcut="next" placement="below" />
        </TooltipTrigger>
        <TooltipContent>
          {intl.formatMessage(stringHeaderMessages.nextSegmentTitle, {
            shortcut: getCatShortcutLabel(isMac, "next"),
          })}
        </TooltipContent>
      </Tooltip>
    </>
  );
}
