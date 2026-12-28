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

import { UrgentIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";

import { isUrgentJob } from "./job-order";
import type { TrackedJob } from "./tracked-job";
import { urgentBadgeMessages as messages } from "./urgent-badge.messages";

export function UrgentBadge({ fileCount }: { fileCount?: number }) {
  return (
    <Badge intent="warning" appearance="muted" size="xs">
      <UrgentIcon aria-hidden weight="fill" />
      {fileCount ? (
        <FormattedMessage {...messages.urgentFiles} values={{ count: fileCount }} />
      ) : (
        <FormattedMessage {...messages.urgent} />
      )}
    </Badge>
  );
}

/** Says that a job is urgent, or how many of its files are. Nothing on a finished job. */
export function JobUrgentBadge({
  job,
}: {
  job: Pick<TrackedJob, "status" | "urgent" | "urgentFileCount">;
}) {
  if (!isUrgentJob(job)) return null;
  return <UrgentBadge fileCount={job.urgent ? undefined : job.urgentFileCount} />;
}
