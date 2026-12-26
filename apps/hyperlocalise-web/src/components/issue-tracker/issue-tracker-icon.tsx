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
import { siJira, siLinear } from "simple-icons";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";

const ICONS = { jira: siJira, linear: siLinear };

export type IssueTrackerName = keyof typeof ICONS;

/** The logo of Linear or Jira, next to text that names it. */
export function IssueTrackerIcon({
  tracker,
  size = "medium",
}: {
  tracker: IssueTrackerName;
  /** `small` is for badges. */
  size?: "small" | "medium";
}) {
  return (
    <SimpleBrandIcon
      icon={ICONS[tracker]}
      colored
      className={size === "small" ? "size-3" : "size-3.5"}
      data-icon="inline-start"
    />
  );
}
