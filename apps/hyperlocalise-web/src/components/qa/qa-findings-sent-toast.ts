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
import type { IntlShape, MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import type { QaFindingIssues } from "@/lib/go-svc/go-svc-dev-tools-api";

/** Says how many findings got an issue, with a link to the first, and returns those that have one. */
export function toastFindingsSent(
  intl: IntlShape,
  messages: Record<"sent" | "partlySent" | "alreadySent" | "openIssue", MessageDescriptor>,
  destination: string,
  { issues, alreadySent = [], failedCount, skippedCount }: QaFindingIssues,
) {
  const missed = failedCount + skippedCount;
  const first = issues[0] ?? alreadySent[0];
  const values = { count: issues.length, total: issues.length + missed, destination };
  toast.success(
    issues.length === 0 && missed === 0
      ? intl.formatMessage(messages.alreadySent, { count: alreadySent.length })
      : intl.formatMessage(missed > 0 ? messages.partlySent : messages.sent, values),
    first
      ? {
          action: {
            label: intl.formatMessage(messages.openIssue, { identifier: first.identifier }),
            onClick: () => window.open(first.url, "_blank", "noopener,noreferrer"),
          },
        }
      : undefined,
  );
  return [...issues, ...alreadySent].map((issue) => issue.findingId);
}
