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
import { DueDate } from "@/components/ui/due-date";
import { Text } from "@/components/ui/typography";

import { isClosedJobStatus } from "../job-status";
import type { TrackedJob } from "../tracked-job";

/** When a job is due. A finished or cancelled job shows its date without a warning. */
export function JobDueDate({
  job,
  now,
}: {
  job: Pick<TrackedJob, "dueDate" | "status">;
  now?: number;
}) {
  return (
    <Text tagName="span" flexSize="fixed" size="xsmall" tone="subtle">
      <DueDate value={job.dueDate} closed={isClosedJobStatus(job.status)} now={now} />
    </Text>
  );
}
