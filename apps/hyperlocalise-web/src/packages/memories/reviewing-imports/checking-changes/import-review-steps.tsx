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
import { useState } from "react";
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Section } from "@/components/ui/section";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import {
  DEFAULT_MEMORY_IMPORT_OPTIONS,
  type MemoryImportOptions,
} from "@/packages/memories/importing-entries/memory-import-options";

import { MapLocalesStep } from "../mapping-locales/map-locales-step";
import type { MemoryImport, MemoryImportActions } from "../memory-import";
import { memoryImportReportMessages } from "../memory-import-report.messages";
import { readMemoryImportLocaleMapping, type MemoryImportReview } from "../memory-import-review";
import { memoryImportReviewMessages as messages } from "../memory-import-review.messages";
import { ImportSampleChanges, ImportSkippedReasons, ImportSummaryStats } from "./import-changes";
import { useCancelImport } from "./use-cancel-import";

/** The options the last preview ran with. */
function previewedOptions(options: Record<string, unknown>): MemoryImportOptions {
  return {
    reviewStatus:
      options.reviewStatus === "approved" ? "approved" : DEFAULT_MEMORY_IMPORT_OPTIONS.reviewStatus,
    conflictMode:
      options.conflictMode === "overwrite"
        ? "overwrite"
        : DEFAULT_MEMORY_IMPORT_OPTIONS.conflictMode,
  };
}

/**
 * The two steps between uploading a file and saving it: choose the languages, then review what the
 * import changes. Every choice runs a new preview, so what people confirm is what they saw.
 */
export function ImportReviewSteps({
  memoryImport,
  review,
  localeCoverage,
  downloading,
  onPreview,
  onConfirm,
  onCancel,
  onDownloadReport,
  failure,
}: Pick<MemoryImportActions, "onPreview" | "onConfirm" | "onCancel"> & {
  memoryImport: MemoryImport;
  review: MemoryImportReview;
  localeCoverage: string[];
  downloading: boolean;
  onDownloadReport: () => void;
  /** Holds what failed on this step, the report download included. */
  failure: FailureNoticeState;
}) {
  const intl = useIntl();
  const chosenMapping = readMemoryImportLocaleMapping(memoryImport.options);
  const [mappingAgain, setMappingAgain] = useState(false);
  const cancel = useCancelImport(onCancel, failure);
  const preview = useAction({
    onStart: failure.clear,
    run: onPreview,
    onDone: () => setMappingAgain(false),
    onFail: (_, error) => failure.show(intl.formatMessage(messages.previewFailed), error),
  });
  const { completedAt } = memoryImport;
  const confirm = useAction({
    onStart: failure.clear,
    run: () => onConfirm(completedAt ? { previewedAt: completedAt } : {}),
    onFail: (_, error) =>
      failure.show(intl.formatMessage(memoryImportReportMessages.importEntriesFailed), error),
  });

  // A file whose every row was refused has no languages to map, only reasons to show.
  const hasLocales = review.locales.length > 0;
  if (hasLocales && (!chosenMapping || mappingAgain)) {
    return (
      <MapLocalesStep
        locales={review.locales}
        localeCoverage={localeCoverage}
        chosenMapping={chosenMapping}
        initialOptions={previewedOptions(memoryImport.options)}
        previewing={preview.isPending}
        cancelling={cancel.isPending || cancel.isCancelled}
        onPreview={(choices) => preview.start(choices)}
        onCancel={() => cancel.start()}
        failure={failure.notice}
      />
    );
  }

  const { summary } = review;
  const busy = confirm.isPending || cancel.isPending || cancel.isCancelled;
  return (
    <Rows spacing="4u">
      <Section
        title={<FormattedMessage {...messages.reviewTitle} />}
        description={
          <FormattedMessage
            {...(previewedOptions(memoryImport.options).reviewStatus === "approved"
              ? messages.reviewApproved
              : messages.reviewPending)}
          />
        }
        actions={
          <Text tagName="span" size="small" tone="subtle">
            <FormattedMessage {...messages.stepReview} />
          </Text>
        }
      >
        <ImportSummaryStats summary={summary} />
      </Section>
      <ImportSkippedReasons summary={summary} />
      <ImportSampleChanges samples={review.sampleChanges} />
      {failure.notice}
      <Row spacing="1u" wrap="wrap" constrainChildren={false} alignY="center">
        <Button
          type="button"
          pending={confirm.isPending}
          disabled={busy || summary.new + summary.updated + summary.unchanged === 0}
          onClick={() => confirm.start(undefined)}
        >
          <FormattedMessage {...memoryImportReportMessages.importEntries} />
        </Button>
        {hasLocales ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              failure.clear();
              setMappingAgain(true);
            }}
          >
            <FormattedMessage {...messages.back} />
          </Button>
        ) : null}
        {review.reportReady ? (
          <Button type="button" variant="outline" pending={downloading} onClick={onDownloadReport}>
            <DownloadSimpleIcon data-icon="inline-start" />
            <FormattedMessage {...messages.downloadReport} />
          </Button>
        ) : null}
        <Button
          type="button"
          variant="quiet"
          pending={cancel.isPending}
          disabled={busy}
          onClick={() => cancel.start()}
        >
          <FormattedMessage {...messages.cancel} />
        </Button>
      </Row>
    </Rows>
  );
}
