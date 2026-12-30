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
import { FormattedMessage } from "react-intl";

import { StatusBadge } from "@/components/ui/status-badge";
import type { MemoryImportStatus } from "@/packages/memories/tracking-imports/memory-import-attempt";
import { MEMORY_IMPORT_STATUS_KINDS } from "@/packages/memories/tracking-imports/memory-import-status";

import { memoryImportReportMessages as messages } from "../memory-import-report.messages";

/** Where an import or export is. */
export function ImportStatusBadge({ status }: { status: MemoryImportStatus }) {
  const message =
    status === "upload_pending"
      ? messages.uploadPending
      : status === "queued"
        ? messages.queued
        : status === "preview_completed"
          ? messages.previewCompleted
          : status === "running"
            ? messages.running
            : status === "completed"
              ? messages.completed
              : status === "partially_successful"
                ? messages.partiallySuccessful
                : messages.failed;

  return (
    <StatusBadge status={MEMORY_IMPORT_STATUS_KINDS[status]}>
      <FormattedMessage {...message} />
    </StatusBadge>
  );
}
