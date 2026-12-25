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
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";

import type { ReportFile } from "./report-read";
import { reportSectionMessages as messages } from "./report-section.messages";
import { saveReportFile } from "./save-report-file";

/**
 * A button that downloads a table as CSV. The file is fetched with the viewer's sign-in and
 * then saved, so a report that is refused or cannot finish in time says so instead.
 */
export function DownloadCsvButton({ download }: { download: () => Promise<ReportFile> }) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [pending, setPending] = useState(false);
  const run = async () => {
    failure.clear();
    setPending(true);
    try {
      saveReportFile(await download());
    } catch (error) {
      failure.show(intl.formatMessage(messages.downloadFailed), error);
    } finally {
      setPending(false);
    }
  };
  return (
    <>
      <Button variant="ghost" size="sm" pending={pending} onClick={() => void run()}>
        <DownloadSimpleIcon
          data-icon="inline-start"
          aria-hidden
          className="size-3.5 text-muted-foreground"
        />
        <FormattedMessage {...messages.downloadCsv} />
      </Button>
      {/* As wide as the row of actions, so it goes on a line under them. */}
      {failure.notice ? <Box width="full">{failure.notice}</Box> : null}
    </>
  );
}
