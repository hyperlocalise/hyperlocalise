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
import { useIntl, type IntlShape } from "react-intl";

import type { OverviewActivityItem } from "../overview";
import type { OverviewJobNames, OverviewLinkRenderer } from "../overview-links";
import { overviewPageMessages as messages } from "../overview-page.messages";
import { OverviewListRow } from "./list-row";
import { RunStatus } from "./run-status";

function formatOverviewActivitySubtitle(
  item: OverviewActivityItem,
  jobNames: OverviewJobNames,
  intl: IntlShape,
) {
  if (item.kind === "automation") {
    return intl.formatMessage(messages.automationActivityKind);
  }

  const projectName = item.projectName ?? intl.formatMessage(messages.workspaceFallbackProject);
  const jobKindLabel = jobNames.kind(item.jobKind, item.jobType);
  return [projectName, jobKindLabel].filter(Boolean).join(" · ");
}

export function OverviewActivityRow({
  item,
  jobNames,
  renderLink,
}: {
  item: OverviewActivityItem;
  jobNames: OverviewJobNames;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  return (
    <OverviewListRow
      title={jobNames.title(item.title)}
      description={formatOverviewActivitySubtitle(item, jobNames, intl)}
      badge={<RunStatus status={item.status} />}
      timestamp={item.updatedAt}
      href={item.href}
      renderLink={renderLink}
    />
  );
}
