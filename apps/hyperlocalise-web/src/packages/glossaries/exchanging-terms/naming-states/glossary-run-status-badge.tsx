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

import { glossaryRunMessages as messages } from "../glossary-runs.messages";

/** Where an import or export is, as an icon and a word. */
export function GlossaryRunStatusBadge({ status }: { status: string }) {
  const message =
    status === "completed"
      ? messages.completed
      : status === "failed"
        ? messages.failed
        : status === "upload_pending"
          ? messages.uploadPending
          : messages.running;
  const kind =
    status === "completed"
      ? "done"
      : status === "failed"
        ? "failed"
        : status === "upload_pending"
          ? "queued"
          : "running";
  return (
    <StatusBadge status={kind}>
      <FormattedMessage {...message} />
    </StatusBadge>
  );
}
