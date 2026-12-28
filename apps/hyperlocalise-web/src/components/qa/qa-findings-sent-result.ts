import type { IntlShape, MessageDescriptor } from "react-intl";

import type { SelectionResult } from "@/components/ui/selection-result";
import type { QaFindingIssues } from "@/lib/go-svc/go-svc-dev-tools-api";

/** Says how many findings got an issue, with a button that opens the first. */
export function findingsSentResult(
  intl: IntlShape,
  messages: Record<"sent" | "partlySent" | "alreadySent" | "openIssue", MessageDescriptor>,
  destination: string,
  { issues, alreadySent = [], failedCount, skippedCount }: QaFindingIssues,
): SelectionResult {
  const missed = failedCount + skippedCount;
  const first = issues[0] ?? alreadySent[0];
  const values = { count: issues.length, total: issues.length + missed, destination };
  return {
    title:
      missed > 0
        ? undefined
        : issues.length === 0
          ? intl.formatMessage(messages.alreadySent, { count: alreadySent.length })
          : intl.formatMessage(messages.sent, values),
    reasons: missed > 0 ? [intl.formatMessage(messages.partlySent, values)] : [],
    action: first
      ? {
          label: intl.formatMessage(messages.openIssue, { identifier: first.identifier }),
          onClick: () => window.open(first.url, "_blank", "noopener,noreferrer"),
        }
      : undefined,
  };
}
