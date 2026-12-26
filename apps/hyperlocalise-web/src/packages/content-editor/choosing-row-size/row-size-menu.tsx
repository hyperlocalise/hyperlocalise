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
import { RowsIcon } from "@phosphor-icons/react";
import { FormattedMessage, FormattedNumber, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import {
  isContentEditorDensity,
  type ContentEditorDensity,
} from "@/packages/content-editor/browsing-strings/row-density";
import { contentEditorRowSizeMessages as messages } from "./row-size.messages";
import {
  CONTENT_EDITOR_TEXT_SIZES,
  isContentEditorTextSize,
  type ContentEditorTextSize,
} from "./text-size";

/** Row size, text size, One line per string, and the columns that people can add. */
export function ContentEditorRowSizeMenu({
  rowSize,
  onRowSizeChange,
  textSize,
  onTextSizeChange,
  oneLine,
  onOneLineChange,
  showSpaces,
  onShowSpacesChange,
  showContextNotes,
  onShowContextNotesChange,
  matchColumn,
  screenshotColumn,
  nearbyStrings,
}: {
  rowSize: ContentEditorDensity;
  onRowSizeChange: (rowSize: ContentEditorDensity) => void;
  textSize: ContentEditorTextSize;
  onTextSizeChange: (textSize: ContentEditorTextSize) => void;
  oneLine: boolean;
  onOneLineChange: (oneLine: boolean) => void;
  /** Marks ordinary spaces and line breaks in the texts. */
  showSpaces: boolean;
  onShowSpacesChange: (shown: boolean) => void;
  /** Shows each string's context note under its source text. */
  showContextNotes: boolean;
  onShowContextNotesChange: (shown: boolean) => void;
  /** Left out where the strings have no memory matches. */
  matchColumn?: { shown: boolean; onChange: (shown: boolean) => void };
  /** Left out where the list can't show the screenshots of its strings. */
  screenshotColumn?: { shown: boolean; onChange: (shown: boolean) => void };
  /** The strings around each string of a filtered list. Left out where they can't be loaded. */
  nearbyStrings?: { shown: boolean; onChange: (shown: boolean) => void };
}) {
  const intl = useIntl();
  const label = intl.formatMessage(messages.menuTrigger);

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button type="button" variant="outline" size="icon-compact" aria-label={label} />
              }
            />
          }
        >
          <RowsIcon className="size-3.5" aria-hidden />
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" width="sm">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...messages.rowSizeGroup} />
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={rowSize}
            onValueChange={(value) => {
              const next = String(value);
              if (isContentEditorDensity(next)) {
                onRowSizeChange(next);
              }
            }}
          >
            <DropdownMenuRadioItem value="comfortable" closeOnSelect>
              <FormattedMessage {...messages.comfortable} />
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="compact" closeOnSelect>
              <FormattedMessage {...messages.compact} />
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...messages.textSize} />
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={String(textSize)}
            onValueChange={(value) => {
              const next = Number(value);
              if (isContentEditorTextSize(next)) {
                onTextSizeChange(next);
              }
            }}
          >
            {CONTENT_EDITOR_TEXT_SIZES.map((size) => (
              <DropdownMenuRadioItem key={size} value={String(size)}>
                <FormattedNumber value={size / 100} style="percent" />
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem checked={oneLine} onCheckedChange={onOneLineChange}>
          <FormattedMessage {...messages.oneLine} />
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem checked={showSpaces} onCheckedChange={onShowSpacesChange}>
          <FormattedMessage {...messages.showSpaces} />
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={showContextNotes}
          onCheckedChange={onShowContextNotesChange}
        >
          <FormattedMessage {...messages.contextNotes} />
        </DropdownMenuCheckboxItem>
        {matchColumn ? (
          <DropdownMenuCheckboxItem
            checked={matchColumn.shown}
            onCheckedChange={matchColumn.onChange}
          >
            <FormattedMessage {...messages.tmMatchColumn} />
          </DropdownMenuCheckboxItem>
        ) : null}
        {screenshotColumn ? (
          <DropdownMenuCheckboxItem
            checked={screenshotColumn.shown}
            onCheckedChange={screenshotColumn.onChange}
          >
            <FormattedMessage {...messages.screenshotColumn} />
          </DropdownMenuCheckboxItem>
        ) : null}
        {nearbyStrings ? (
          <DropdownMenuCheckboxItem
            checked={nearbyStrings.shown}
            onCheckedChange={nearbyStrings.onChange}
          >
            <FormattedMessage {...messages.nearbyStrings} />
          </DropdownMenuCheckboxItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
