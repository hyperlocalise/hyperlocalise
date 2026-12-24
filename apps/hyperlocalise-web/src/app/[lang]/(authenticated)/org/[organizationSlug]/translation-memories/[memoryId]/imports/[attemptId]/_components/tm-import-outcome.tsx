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
import type { ReactNode } from "react";
import { DownloadSimpleIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FilePickerButton } from "@/components/ui/file-drop-area";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import type { MemoryInterchangeAttempt } from "@/lib/go-svc/go-svc-client.types";
import { MEMORY_IMPORT_ACCEPT, MEMORY_IMPORT_MAX_BYTES } from "@/lib/memory/interchange-formats";
import {
  readMemoryImportReview,
  readMemoryImportSaved,
  type MemoryImportIssue,
  type MemoryImportOutcome,
} from "@/lib/memory/memory-import-review";

import { tmImportHistoryHref } from "../../../_components/tm-import-history";
import { useTmImport } from "../../../_components/use-tm-import";
import { tmImportAttemptDetailMessages } from "./tm-import-attempt-detail.messages";
import { TmImportSummaryStats } from "./tm-import-changes";
import { TmImportIssues } from "./tm-import-issues";
import { tmImportOutcomeMessages as messages } from "./tm-import-outcome.messages";

const INTENTS = {
  cancelled: "neutral",
  failed: "destructive",
  nothing: "destructive",
  unchanged: "neutral",
  partial: "warning",
  complete: "success",
} as const satisfies Record<MemoryImportOutcome, string>;

/** How a finished import ended: what it saved, what it left out, and what to do about it. */
export function TmImportOutcome({
  organizationSlug,
  memoryId,
  attempt,
  outcome,
  issues,
  canImport,
  downloading,
  onDownloadSkipped,
  failure,
}: {
  organizationSlug: string;
  memoryId: string;
  attempt: MemoryInterchangeAttempt;
  outcome: MemoryImportOutcome;
  issues: MemoryImportIssue[];
  /** Whether the person may import into this memory. */
  canImport: boolean;
  downloading: boolean;
  onDownloadSkipped: () => void;
  /** Holds what failed here, the download included. */
  failure: FailureNoticeState;
}) {
  const intl = useIntl();
  const startImport = useTmImport({ organizationSlug, memoryId, failure });
  const review = attempt.status === "failed" ? null : readMemoryImportReview(attempt.counts);
  const summary = review?.summary;
  const saved = readMemoryImportSaved(attempt.counts);
  // A copy from a TMS has no file that a person could correct.
  const fromTms = attempt.options.regionalLocales === true;
  const canCorrect =
    canImport &&
    !fromTms &&
    (outcome === "failed" || outcome === "nothing" || outcome === "partial");
  const reviewStates = (
    [
      [messages.statePending, saved.pending],
      [messages.stateApproved, saved.approved],
      [messages.stateRejected, saved.rejected],
    ] as const
  ).flatMap(([message, count]) => (count ? [intl.formatMessage(message, { count })] : []));
  const savedUnits = (summary?.new ?? 0) + (summary?.updated ?? 0);

  const text: Record<MemoryImportOutcome, { title: ReactNode; description: ReactNode }> = {
    cancelled: {
      title: <FormattedMessage {...messages.cancelledTitle} />,
      description: <FormattedMessage {...messages.cancelledDescription} />,
    },
    failed: {
      title: <FormattedMessage {...messages.nothingTitle} />,
      description: <FormattedMessage {...tmImportAttemptDetailMessages.failedNextStep} />,
    },
    nothing: {
      title: <FormattedMessage {...messages.nothingTitle} />,
      description: <FormattedMessage {...messages.nothingDescription} />,
    },
    unchanged: {
      title: <FormattedMessage {...messages.unchangedTitle} />,
      description: <FormattedMessage {...messages.unchangedDescription} />,
    },
    partial: {
      title: <FormattedMessage {...messages.partialTitle} />,
      description: (
        <FormattedMessage
          {...messages.partialDescription}
          values={{ skipped: summary?.skipped ?? 0 }}
        />
      ),
    },
    complete: {
      title: <FormattedMessage {...messages.completeTitle} />,
      description: (
        <FormattedMessage {...messages.completeDescription} values={{ saved: savedUnits }} />
      ),
    },
  };

  return (
    <Rows spacing="3u">
      <Alert intent={INTENTS[outcome]} announce="polite">
        <AlertDescription>
          <Text size="inherit" tone="inherit" weight="medium">
            {text[outcome].title}
          </Text>
          <Text size="inherit" tone="inherit">
            {text[outcome].description}
          </Text>
        </AlertDescription>
      </Alert>
      {summary ? (
        <Rows spacing="1u">
          <TmImportSummaryStats summary={summary} />
          {reviewStates.length > 0 ? (
            <Text size="small" tone="subtle">
              <FormattedMessage
                {...messages.reviewState}
                values={{ states: intl.formatList(reviewStates, { type: "unit" }) }}
              />
            </Text>
          ) : null}
        </Rows>
      ) : null}
      {outcome === "cancelled" ? null : <TmImportIssues issues={issues} format={attempt.format} />}
      {failure.notice}
      <Row spacing="1u" wrap="wrap" constrainChildren={false}>
        {canCorrect ? (
          <FilePickerButton
            size="default"
            accept={MEMORY_IMPORT_ACCEPT}
            maxSize={MEMORY_IMPORT_MAX_BYTES}
            disabled={startImport.isPending}
            onFiles={([file]) => {
              if (file) {
                startImport.mutate({ file, newMemory: attempt.options.newMemory === true });
              }
            }}
          >
            <UploadSimpleIcon data-icon="inline-start" />
            <FormattedMessage {...messages.importCorrected} />
          </FilePickerButton>
        ) : null}
        {review?.skippedReportReady ? (
          <Button type="button" variant="outline" pending={downloading} onClick={onDownloadSkipped}>
            <DownloadSimpleIcon data-icon="inline-start" />
            <FormattedMessage {...messages.downloadSkipped} />
          </Button>
        ) : null}
        <Button
          variant="quiet"
          render={<OrgNavLink href={tmImportHistoryHref(organizationSlug, memoryId)} />}
        >
          <FormattedMessage {...messages.history} />
        </Button>
      </Row>
    </Rows>
  );
}
