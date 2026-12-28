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
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { savedStatusMessages } from "@/packages/strings/describing-strings/saved-status.messages";

const VERSION_STATUSES: Record<string, { kind: StatusKind; label: MessageDescriptor }> = {
  draft: { kind: "queued", label: savedStatusMessages.statusDraft },
  needs_review: { kind: "waiting", label: savedStatusMessages.statusNeedsReview },
  approved: { kind: "done", label: savedStatusMessages.approved },
  rejected: { kind: "failed", label: savedStatusMessages.statusRejected },
};

/** The review status a version was saved with. */
export function VersionStatus({ status }: { status: string }) {
  const known = VERSION_STATUSES[status];
  return known ? (
    <StatusBadge status={known.kind}>
      <FormattedMessage {...known.label} />
    </StatusBadge>
  ) : null;
}
