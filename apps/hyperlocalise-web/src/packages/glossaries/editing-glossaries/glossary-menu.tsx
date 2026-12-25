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
import type { ReactElement } from "react";
import {
  ClockCounterClockwiseIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  TrashIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { glossaryHeaderMessages as messages } from "./glossary-header.messages";

/** What people who manage a glossary can do to all of it: import, export, delete. */
export function GlossaryMenu({
  historyLink,
  exporting,
  deleting,
  onImport,
  onExport,
  onDelete,
}: {
  /** An empty link to the earlier imports and exports, which the menu fills. */
  historyLink: ReactElement;
  exporting: boolean;
  deleting: boolean;
  /** Left out for a glossary that can't take a file. */
  onImport?: () => void;
  onExport: () => void;
  onDelete: () => void;
}) {
  const intl = useIntl();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="pill"
            size="icon-sm"
            aria-label={intl.formatMessage(messages.moreActions)}
          />
        }
      >
        <DotsThreeIcon className="size-4" weight="bold" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" minWidth="xs">
        {onImport ? (
          <DropdownMenuItem onClick={onImport} disabled={exporting}>
            <UploadSimpleIcon />
            <FormattedMessage {...messages.importGlossary} />
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={onExport} disabled={exporting}>
          <DownloadSimpleIcon />
          <FormattedMessage {...messages.exportGlossary} />
        </DropdownMenuItem>
        <DropdownMenuItem render={historyLink}>
          <ClockCounterClockwiseIcon />
          <FormattedMessage {...messages.glossaryInterchangeHistory} />
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={onDelete} disabled={deleting}>
          <TrashIcon />
          <FormattedMessage {...messages.deleteGlossary} />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
