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

import type { OverviewAutomationItem } from "../overview";
import type { OverviewLinkRenderer } from "../overview-links";
import { overviewPageMessages as messages } from "../overview-page.messages";
import { OverviewListRow } from "./list-row";
import { RunStatus } from "./run-status";

const AUTOMATION_TRIGGER_SOURCE_MESSAGES = {
  manual: messages.triggerManual,
  scheduled: messages.triggerScheduled,
  github: messages.triggerGithub,
  contentful: messages.triggerContentful,
  source_upload: messages.triggerSourceUpload,
  web_chat: messages.triggerWebChat,
} as const;

function formatTriggerSource(triggerSource: string, intl: IntlShape) {
  const message =
    AUTOMATION_TRIGGER_SOURCE_MESSAGES[
      triggerSource as keyof typeof AUTOMATION_TRIGGER_SOURCE_MESSAGES
    ];
  return message ? intl.formatMessage(message) : triggerSource.replaceAll("_", " ");
}

export function OverviewAutomationRow({
  run,
  renderLink,
}: {
  run: OverviewAutomationItem;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();

  return (
    <OverviewListRow
      title={run.name}
      description={formatTriggerSource(run.triggerSource, intl)}
      badge={<RunStatus status={run.status} />}
      timestamp={run.updatedAt}
      href={run.href}
      renderLink={renderLink}
    />
  );
}
