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
import { SlidersHorizontalIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import {
  CONTENT_EDITOR_TM_MATCH_DETAILS,
  type ContentEditorTmMatchDetail,
} from "./tm-match-details";
import { tmMatchDetailsMessages as messages } from "./tm-match-details-menu.messages";

/** Chooses which details every memory match shows. It stays open, so people can change several. */
export function ContentEditorTmMatchDetailsMenu({
  hidden,
  onShownChange,
}: {
  hidden: readonly ContentEditorTmMatchDetail[];
  onShownChange: (detail: ContentEditorTmMatchDetail, shown: boolean) => void;
}) {
  const intl = useIntl();
  const label = intl.formatMessage(messages.trigger);

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={<Button type="button" variant="ghost" size="icon-xs" aria-label={label} />}
            />
          }
        >
          <SlidersHorizontalIcon aria-hidden />
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" width="sm">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...messages.group} />
          </DropdownMenuLabel>
          {CONTENT_EDITOR_TM_MATCH_DETAILS.map((detail) => (
            <DropdownMenuCheckboxItem
              key={detail}
              checked={!hidden.includes(detail)}
              onCheckedChange={(shown) => onShownChange(detail, shown)}
            >
              <FormattedMessage {...messages[detail]} />
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
