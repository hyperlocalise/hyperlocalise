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
import { CaretDownIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { OperationProgress } from "@/components/ui/operation-progress";
import type { QaExportFormat } from "@/lib/qa/qa-scorecard";

import { qaMessages } from "./qa.messages";

export function triggerQaExportDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export type QaExportProgress = { completed: number; total: number };

export function QaExportMenu({
  label,
  exportingLabel,
  isExporting,
  progress,
  onExport,
}: {
  label: string;
  exportingLabel: string;
  isExporting?: boolean;
  /** Findings read so far. Unset until the first page says how many there are. */
  progress?: QaExportProgress | null;
  onExport: (format: QaExportFormat) => void;
}) {
  const intl = useIntl();

  return (
    <>
      {isExporting ? (
        <OperationProgress layout="inline" label={exportingLabel} {...progress} />
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button type="button" size="xs" variant="ghost" pending={isExporting} />}
        >
          <DownloadSimpleIcon data-icon="inline-start" />
          {label}
          <CaretDownIcon className="size-3" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-28">
          <DropdownMenuItem onClick={() => onExport("csv")}>
            {intl.formatMessage(qaMessages.exportCsv)}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onExport("xlsx")}>
            {intl.formatMessage(qaMessages.exportXlsx)}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
