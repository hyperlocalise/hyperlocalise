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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useState } from "react";

import { ReportEmailsButton } from "@/packages/reports/emailing-reports/report-emails-button";
import { ReportEmailsDialog } from "@/packages/reports/emailing-reports/report-emails-dialog";
import {
  REPORT_EMAILS_HASH,
  type ReportEmailReport,
  reportEmailView,
} from "@/packages/reports/emailing-reports/report-email-view";
import type { ReportEmail } from "@/packages/reports/emailing-reports/report-email";
import type { ReportSettings } from "@/packages/reports/filtering-reports/report-settings";
import {
  buildReportsHref,
  type ReportsUrlState,
} from "@/packages/reports/filtering-reports/reports-url-state";

import { useReportEmails, useSaveReportEmail, useStopReportEmail } from "./reports-queries";
import { toReportRead } from "./to-report-read";

type EmailedReport = {
  organizationSlug: string;
  report: ReportEmailReport;
  state: ReportsUrlState;
  settings: ReportSettings;
};

/**
 * Opens the schedule for getting the open report by email. The link in each email ends in
 * `#report-emails`, which opens it with the page.
 */
export function WorkspaceReportEmailsButton(props: EmailedReport) {
  // Rendered once the page's settings have loaded, so never on the server.
  const [open, setOpen] = useState(
    () => typeof window !== "undefined" && window.location.hash === `#${REPORT_EMAILS_HASH}`,
  );

  function close() {
    setOpen(false);
    // Reloading or sharing the page afterwards should not open this again.
    if (window.location.hash === `#${REPORT_EMAILS_HASH}`)
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }

  return (
    <ReportEmailsButton
      onOpen={() => setOpen(true)}
      renderDialog={(onScheduled) =>
        open ? (
          // A link in the list opens another report behind the dialog, which then starts from that
          // report's own schedule.
          <WorkspaceReportEmailsDialog
            key={`${props.report}?${reportEmailView(props.report, props.state)}`}
            {...props}
            onScheduled={onScheduled}
            onClose={close}
          />
        ) : null
      }
    />
  );
}

function WorkspaceReportEmailsDialog({
  organizationSlug,
  settings,
  ...dialog
}: EmailedReport & { onScheduled: (saved: ReportEmail) => void; onClose: () => void }) {
  const save = useSaveReportEmail(organizationSlug);
  const stop = useStopReportEmail(organizationSlug);
  return (
    <ReportEmailsDialog
      {...dialog}
      emails={toReportRead(useReportEmails(organizationSlug))}
      projects={settings.projects}
      renderReportLink={(state, name) => (
        <OrgNavLink
          className="underline-offset-4 hover:underline"
          href={buildReportsHref(`/org/${organizationSlug}/reports`, state)}
        >
          {name}
        </OrgNavLink>
      )}
      onSave={(schedule) => save.mutateAsync(schedule)}
      onStop={(id, onStopped) => stop.mutateAsync({ id, onStopped })}
    />
  );
}
