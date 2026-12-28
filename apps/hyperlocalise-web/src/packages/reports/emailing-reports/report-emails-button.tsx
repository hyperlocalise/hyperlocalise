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
import { EnvelopeIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";

import type { ReportEmail } from "./report-email";
import { nextDate } from "./report-email-date";
import { reportEmailsMessages as messages } from "./report-emails.messages";

/** Opens the schedule for getting the open report by email, and says once it is scheduled. */
export function ReportEmailsButton({
  onOpen,
  renderDialog,
}: {
  onOpen: () => void;
  /** The open dialog (`ReportEmailsDialog`), or nothing while it is closed. */
  renderDialog: (onScheduled: (saved: ReportEmail) => void) => ReactNode;
}) {
  const intl = useIntl();
  const scheduledMark = useDoneMark();
  return (
    <>
      {scheduledMark.markAt()}
      <Button variant="outline" size="sm" onClick={onOpen}>
        <EnvelopeIcon data-icon="inline-start" />
        {intl.formatMessage(messages.open)}
      </Button>
      {renderDialog((saved) =>
        scheduledMark.show(intl.formatMessage(messages.scheduled, { date: nextDate(intl, saved) })),
      )}
    </>
  );
}
