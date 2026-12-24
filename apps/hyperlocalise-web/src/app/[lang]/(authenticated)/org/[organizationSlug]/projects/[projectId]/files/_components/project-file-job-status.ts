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
import type { IntlShape } from "react-intl";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";

import { getJobStatusMessage } from "../../../../jobs/_components/jobs-page-view.messages";

export type ProjectFileJobStatus = NonNullable<ProjectFileRecord["latestJob"]>["status"];

/** The Jobs page's status colors, for file tree marks, which take a CSS color and no class. */
const JOB_STATUS_COLORS: Record<ProjectFileJobStatus, string | undefined> = {
  queued: undefined,
  running: "var(--info)",
  waiting_for_review: "var(--warning)",
  succeeded: "var(--success)",
  failed: "var(--destructive)",
  cancelled: undefined,
};

/** The same colors for a `Badge`. */
export const JOB_STATUS_INTENTS = {
  queued: "neutral",
  running: "info",
  waiting_for_review: "warning",
  succeeded: "success",
  failed: "destructive",
  cancelled: "neutral",
} as const satisfies Record<ProjectFileJobStatus, string>;

/** A file's latest job status, in the words and color the Jobs page uses. */
export function projectFileJobStatusMark(
  status: ProjectFileJobStatus,
  intl: IntlShape,
): { text: string; color?: string } {
  const text = intl.formatMessage(getJobStatusMessage(status));
  const color = JOB_STATUS_COLORS[status];
  return color ? { text, color } : { text };
}
