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
import type { ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { FileProgress } from "@/components/ui/file-progress";
import { Button } from "@/components/ui/button";
import { useFailureNotice, type FailureNoticeState } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Rows } from "@/components/ui/layout/rows";
import { PageHeader } from "@/components/ui/page-header";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";

import { ImportProgress } from "./checking-changes/import-progress";
import { ImportReviewSteps } from "./checking-changes/import-review-steps";
import { ImportOutcome } from "./finishing-imports/import-outcome";
import type { MemoryImport, MemoryImportActions } from "./memory-import";
import { memoryImportReportMessages as messages } from "./memory-import-report.messages";
import {
  groupMemoryImportIssues,
  memoryImportOutcome,
  otherMemoryImportDiagnostics,
  readMemoryImportReview,
  readMemoryImportSaved,
  type MemoryImportDiagnostic,
} from "./memory-import-review";
import { ImportDetails, ImportedLanguages, ImportFailure } from "./reading-details/import-details";
import { ImportDiagnostics } from "./reading-details/import-diagnostics";
import { ImportResults } from "./reading-details/import-results";
import { ImportSamples, memoryImportSamples } from "./reading-details/import-samples";
import { ImportStatusBadge } from "./reading-details/import-status-badge";

/**
 * The page of one import or export. Before an import saves anything, people choose the languages and
 * review the changes here. After it, the page says what happened and what to fix.
 */
export function MemoryImportReport({
  memoryImport,
  diagnostics,
  memory,
  canImport,
  canConfirm,
  links,
  correctedProgress,
  onPreview,
  onConfirm,
  onCancel,
  onImportCorrected,
  onDownloadJson,
  onDownloadFile,
  onDownloadSkipped,
}: MemoryImportActions & {
  memoryImport: MemoryImport;
  diagnostics: MemoryImportDiagnostic[];
  /** Null while it loads. */
  memory: { name: string; localeCoverage: string[] } | null;
  /** Whether people may import into this memory. */
  canImport: boolean;
  /** Whether they may also finish this import, which only the person who started it can. */
  canConfirm: boolean;
  /** How far a corrected file is while `onImportCorrected` runs. */
  correctedProgress?: FileProgress;
  links: {
    memory: ReactElement;
    /** The entries this import added or changed. */
    entries: ReactElement;
    /** The imports and exports of the memory. */
    history: ReactElement;
  };
}) {
  const intl = useIntl();
  /** For the buttons in the header. */
  const headerFailure = useFailureNotice();
  /** For the buttons of the step or the result below it. */
  const stepFailure = useFailureNotice();
  const confirm = useAction({
    onStart: stepFailure.clear,
    run: () => onConfirm({}),
    onFail: (_, error) => stepFailure.show(intl.formatMessage(messages.importEntriesFailed), error),
  });
  const download = useAction({
    run: ({ run, failure }: { run: () => Promise<unknown>; failure: FailureNoticeState }) => {
      failure.clear();
      return run();
    },
    onFail: ({ failure }, error) =>
      failure.show(intl.formatMessage(messages.downloadFailed), error),
  });
  const downloading = download.isPending;

  const outcome = memoryImportOutcome(memoryImport);
  const issues = outcome
    ? groupMemoryImportIssues(
        memoryImport.status === "failed"
          ? null
          : (readMemoryImportReview(memoryImport.counts)?.summary ?? null),
        diagnostics,
      )
    : [];
  const listedDiagnostics = outcome
    ? otherMemoryImportDiagnostics(issues, diagnostics)
    : diagnostics;
  const savedNothing =
    outcome !== null &&
    Object.values(readMemoryImportSaved(memoryImport.counts)).every((n) => n === 0);
  const importReview =
    memoryImport.operation === "import" && memoryImport.status === "preview_completed" && canConfirm
      ? readMemoryImportReview(memoryImport.counts)
      : null;
  const samples = memoryImportSamples(memoryImport);
  const showSamples =
    (memoryImport.status === "completed" ||
      memoryImport.status === "partially_successful" ||
      memoryImport.status === "preview_completed") &&
    samples.length > 0;
  const filename =
    (memoryImport.operation === "export"
      ? memoryImport.resultFilename
      : memoryImport.sourceFilename) || intl.formatMessage(messages.unknown);
  /** A message below already says it, in more words than the badge. */
  const saysHowItWent =
    outcome !== null ||
    memoryImport.status === "failed" ||
    memoryImport.status === "partially_successful";
  const content = (
    <>
      {outcome ? (
        <ImportOutcome
          memoryImport={memoryImport}
          outcome={outcome}
          issues={issues}
          canImport={canImport}
          historyLink={links.history}
          downloading={downloading}
          correctedProgress={correctedProgress}
          onImportCorrected={onImportCorrected}
          onDownloadSkipped={() => download.start({ run: onDownloadSkipped, failure: stepFailure })}
          failure={stepFailure}
        />
      ) : null}

      {!outcome && memoryImport.status === "partially_successful" ? (
        <Alert intent="warning" announce="polite">
          <AlertTitle>
            <FormattedMessage {...messages.partiallySuccessful} />
          </AlertTitle>
          <AlertDescription>
            <FormattedMessage {...messages.partialNextStep} />
          </AlertDescription>
        </Alert>
      ) : null}

      {memoryImport.operation === "import" &&
      (memoryImport.status === "queued" || memoryImport.status === "running") ? (
        <ImportProgress
          isPreview={memoryImport.mode === "preview"}
          canCancel={canConfirm}
          onCancel={onCancel}
        />
      ) : null}

      {importReview ? (
        <ImportReviewSteps
          memoryImport={memoryImport}
          review={importReview}
          localeCoverage={memory?.localeCoverage ?? []}
          downloading={downloading}
          onPreview={onPreview}
          onConfirm={onConfirm}
          onCancel={onCancel}
          onDownloadReport={() => download.start({ run: onDownloadFile, failure: stepFailure })}
          failure={stepFailure}
        />
      ) : null}

      {memoryImport.operation === "import" &&
      memoryImport.status === "preview_completed" &&
      canConfirm &&
      !importReview ? (
        <Alert>
          <AlertTitle>
            <FormattedMessage {...messages.previewCompleted} />
          </AlertTitle>
          <AlertDescription layout="row">
            <Text tagName="span" size="inherit">
              <FormattedMessage {...messages.previewReadyBanner} />
            </Text>
            <Button
              type="button"
              disabled={confirm.isPending}
              onClick={() => confirm.start(undefined)}
            >
              <FormattedMessage {...messages.importEntries} />
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {importReview || outcome ? null : stepFailure.notice}

      {!outcome && memoryImport.status === "failed" ? (
        <ImportFailure
          operation={memoryImport.operation}
          failureCode={memoryImport.failureCode}
          failureMessage={memoryImport.failureMessage}
        />
      ) : null}

      {importReview || outcome || memoryImport.status === "failed" ? null : (
        <ImportResults memoryImport={memoryImport} />
      )}

      {showSamples && !importReview ? <ImportSamples samples={samples} /> : null}

      {memoryImport.operation === "import" && (!outcome || listedDiagnostics.length > 0) ? (
        <ImportDiagnostics memoryImport={memoryImport} diagnostics={listedDiagnostics} />
      ) : null}
    </>
  );

  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="wide"
      display="flex"
      flexDirection="column"
      spacing="3u"
      data-testid="page-translation-memory-import"
    >
      <PageHeader
        titleVisibility="visible"
        title={
          <FormattedMessage
            {...(memoryImport.operation === "export" ? messages.exportTitle : messages.title)}
          />
        }
        badge={saysHowItWent ? undefined : <ImportStatusBadge status={memoryImport.status} />}
        description={
          <Text tagName="span" size="inherit" tone="inherit" breakBehavior="anywhere">
            {filename}
          </Text>
        }
        actions={
          memoryImport.operation === "import" ? (
            <>
              {importReview ? null : (
                <Button
                  type="button"
                  variant="outline"
                  disabled={downloading}
                  onClick={() => download.start({ run: onDownloadJson, failure: headerFailure })}
                >
                  <FormattedMessage {...messages.download} />
                </Button>
              )}
              {(memoryImport.status === "completed" ||
                memoryImport.status === "partially_successful") &&
              !savedNothing ? (
                <Button render={links.entries}>
                  <FormattedMessage {...messages.affectedEntries} />
                </Button>
              ) : null}
            </>
          ) : memoryImport.status === "completed" && memoryImport.resultReady ? (
            <Button
              type="button"
              disabled={downloading}
              onClick={() => download.start({ run: onDownloadFile, failure: headerFailure })}
            >
              <FormattedMessage {...messages.downloadExport} />
            </Button>
          ) : null
        }
      />
      {headerFailure.notice}

      {importReview ? (
        content
      ) : (
        <Columns spacing="4u" collapseBelow="large">
          <Column width="fluid">
            <Rows spacing="4u">{content}</Rows>
          </Column>
          <Column width="19rem">
            <Rows spacing="3u">
              <ImportDetails
                memoryImport={memoryImport}
                memoryName={memory?.name ?? memoryImport.memoryId}
              />
              {memoryImport.operation === "import" ? (
                <ImportedLanguages memoryImport={memoryImport} />
              ) : null}
            </Rows>
          </Column>
        </Columns>
      )}
    </Box>
  );
}
