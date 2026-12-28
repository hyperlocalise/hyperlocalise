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
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { OperationProgress } from "@/components/ui/operation-progress";
import type { SpreadsheetFormat } from "@/lib/spreadsheet/spreadsheet-file";

import { jobsDownloadMessages as messages } from "./jobs-download.messages";

/** The shown list as a file. The app reads the jobs and saves the file. */
export type JobsDownload = {
  onDownload: (format: SpreadsheetFormat) => void;
  /** The jobs read so far, while a file is being made. */
  readCount: number | null;
  /** Why there is no file. */
  notice?: ReactNode;
};

/** Downloads the jobs that match, with the columns that are on, as CSV or Excel. */
export function JobsDownloadMenu({
  download: { onDownload, readCount },
  disabled,
  size = "compact",
}: {
  download: JobsDownload;
  disabled: boolean;
  /** The size of the buttons beside it. */
  size?: "compact" | "sm";
}) {
  const isRunning = readCount !== null;
  return (
    <>
      {isRunning ? (
        <OperationProgress
          layout="inline"
          label={<FormattedMessage {...messages.preparing} />}
          completed={readCount}
        />
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="quiet"
              size={size}
              shape="pill"
              disabled={disabled || isRunning}
              // The focus comes back here when the menu closes.
              focusableWhenDisabled={isRunning}
            />
          }
        >
          <DownloadSimpleIcon data-icon="inline-start" />
          <FormattedMessage {...messages.download} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" width="sm">
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              <FormattedMessage {...messages.hint} />
            </DropdownMenuLabel>
            <DropdownMenuItem onClick={() => onDownload("csv")}>
              <FormattedMessage {...messages.csv} />
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onDownload("xlsx")}>
              <FormattedMessage {...messages.excel} />
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
