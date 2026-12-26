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
import { Grid } from "@/components/ui/layout/grid";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { useIntl } from "react-intl";
import { QuestionIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { multilingualMessages as messages } from "../all-languages.messages";
import { savedStatusMessages } from "@/packages/strings/describing-strings/saved-status.messages";
import { type CellStatus } from "../showing-cells/cell-status";
import { ContentEditorMultilingualStatusIcon } from "../showing-cells/status-icon";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const LEGEND_STATUSES = [
  { status: "approved", message: savedStatusMessages.approved },
  { status: "needs_review", message: savedStatusMessages.statusNeedsReview },
  { status: "draft", message: savedStatusMessages.statusDraft },
  { status: "rejected", message: savedStatusMessages.statusRejected },
  { status: "unsaved", message: messages.statusUnsaved },
] as const satisfies readonly { status: CellStatus; message: unknown }[];

const SHORTCUTS = [
  { message: messages.shortcutEdit, keys: null },
  { message: messages.shortcutDown, keys: ["Enter"] },
  { message: messages.shortcutAcross, keys: ["Tab"] },
  { message: messages.shortcutNewLine, keys: ["Shift", "Enter"] },
  { message: messages.shortcutCancel, keys: ["Esc"] },
] as const;

/** The keys that work in the table, and what the marks in its cells mean. */
export function MultilingualHelpPopover() {
  const intl = useIntl();
  const label = intl.formatMessage(messages.shortcuts);
  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label={label} />} />
          }
        >
          <QuestionIcon className="size-4" aria-hidden />
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" spacing="1.5u">
        <Text size="xsmall" weight="medium" tone="subtle">
          {intl.formatMessage(messages.shortcutsTitle)}
        </Text>
        <DescriptionList layout="spread" labelTone="content">
          {SHORTCUTS.map((shortcut) => (
            <DescriptionItem key={shortcut.message.id} label={intl.formatMessage(shortcut.message)}>
              <KbdGroup>
                {shortcut.keys ? (
                  shortcut.keys.map((key) => <Kbd key={key}>{key}</Kbd>)
                ) : (
                  <Kbd>{intl.formatMessage(messages.shortcutEditKey)}</Kbd>
                )}
              </KbdGroup>
            </DescriptionItem>
          ))}
        </DescriptionList>
        <Text size="xsmall" weight="medium" tone="subtle">
          {intl.formatMessage(messages.legendTitle)}
        </Text>
        <Grid tagName="ul" columns={2} spacingX="2u" spacingY="0.5u" textSize="small">
          {LEGEND_STATUSES.map((item) => (
            <Row tagName="li" key={item.status} spacing="1u" alignY="center" width="auto">
              <ContentEditorMultilingualStatusIcon status={item.status} />
              {intl.formatMessage(item.message)}
            </Row>
          ))}
        </Grid>
      </PopoverContent>
    </Popover>
  );
}
