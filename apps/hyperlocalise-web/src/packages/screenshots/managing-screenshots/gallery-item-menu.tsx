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
import { DotsThreeIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  galleryItemName,
  type GalleryItem,
} from "@/packages/screenshots/describing-screenshots/gallery";

import { screenshotsPageMessages as messages } from "./screenshots-page.messages";

/** What people can do with one item, on its card and in its details. */
export function GalleryItemMenu({
  item,
  canChange,
  isBusy,
  isMatching,
  onOpen,
  onTagStrings,
  onRename,
  onMatch,
  onDelete,
  children,
}: {
  item: GalleryItem;
  canChange: boolean;
  /** Something runs over several items. */
  isBusy: boolean;
  isMatching: boolean;
  /** Leave it out where the details are open already. */
  onOpen?: () => void;
  onTagStrings: () => void;
  onRename: () => void;
  onMatch: () => void;
  onDelete: () => void;
  /** More choices before "Delete". */
  children?: ReactNode;
}) {
  const intl = useIntl();
  const name = galleryItemName(item) || intl.formatMessage(messages.untitled);
  const screenshot = item.type === "screenshot" ? item.screenshot : null;
  const figmaUrl = screenshot?.figmaUrl;
  if (!onOpen && !canChange && !figmaUrl) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={intl.formatMessage(messages.actionsFor, { name })}
          />
        }
      >
        <DotsThreeIcon weight="bold" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {onOpen ? (
          <DropdownMenuItem onClick={onOpen}>
            <FormattedMessage {...messages.openDetails} />
          </DropdownMenuItem>
        ) : null}
        {screenshot && canChange ? (
          <DropdownMenuItem onClick={onTagStrings}>
            <FormattedMessage {...messages.tagStrings} />
          </DropdownMenuItem>
        ) : null}
        {figmaUrl ? (
          <DropdownMenuItem onClick={() => window.open(figmaUrl, "_blank", "noopener,noreferrer")}>
            <FormattedMessage {...messages.openInFigma} />
          </DropdownMenuItem>
        ) : null}
        {screenshot && canChange ? (
          <>
            <DropdownMenuItem onClick={onRename}>
              <FormattedMessage {...messages.rename} />
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onMatch} disabled={isBusy || isMatching}>
              <FormattedMessage {...messages.matchOne} />
            </DropdownMenuItem>
          </>
        ) : null}
        {canChange ? (
          <>
            <DropdownMenuSeparator />
            {children}
            <DropdownMenuItem variant="destructive" disabled={isBusy} onClick={onDelete}>
              <FormattedMessage {...messages.deleteOne} />
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
