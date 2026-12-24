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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Section } from "@/components/ui/section";
import { Text } from "@/components/ui/typography";
import type { MemoryInterchangeAttempt } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  readMemoryImportLocaleMapping,
  type MemoryImportReview,
} from "@/lib/memory/memory-import-review";

import {
  DEFAULT_TM_IMPORT_OPTIONS,
  type TmImportOptions,
} from "../../../_components/tm-import-options";
import { tmImportAttemptDetailMessages } from "./tm-import-attempt-detail.messages";
import {
  TmImportSampleChanges,
  TmImportSkippedReasons,
  TmImportSummaryStats,
} from "./tm-import-changes";
import { TmImportMapStep, type TmImportChoices } from "./tm-import-map-step";
import { tmImportReviewMessages as messages } from "./tm-import-review.messages";
import { useTmImportCancel } from "./use-tm-import-cancel";

/** The options the last preview ran with. */
function previewedOptions(options: Record<string, unknown>): TmImportOptions {
  return {
    reviewStatus:
      options.reviewStatus === "approved" ? "approved" : DEFAULT_TM_IMPORT_OPTIONS.reviewStatus,
    conflictMode:
      options.conflictMode === "overwrite" ? "overwrite" : DEFAULT_TM_IMPORT_OPTIONS.conflictMode,
  };
}

/**
 * The two steps between uploading a file and saving it: choose the languages, then review what the
 * import changes. Every choice runs a new preview, so what people confirm is what they saw.
 */
export function TmImportReview({
  organizationSlug,
  memoryId,
  attempt,
  review,
  localeCoverage,
  downloading,
  onDownloadReport,
  onChanged,
  failure,
}: {
  organizationSlug: string;
  memoryId: string;
  attempt: MemoryInterchangeAttempt;
  review: MemoryImportReview;
  localeCoverage: string[];
  downloading: boolean;
  onDownloadReport: () => void;
  /** Reads the attempt again. */
  onChanged: () => Promise<unknown>;
  /** Holds what failed on this step, the report download included. */
  failure: FailureNoticeState;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const chosenMapping = readMemoryImportLocaleMapping(attempt.options);
  const [mappingAgain, setMappingAgain] = useState(false);
  const cancel = useTmImportCancel({
    organizationSlug,
    memoryId,
    attemptId: attempt.id,
    failure,
  });

  const preview = useMutation({
    onMutate: failure.clear,
    mutationFn: async (choices: TmImportChoices) => {
      try {
        return await client.memory.entries.queueImport(organizationSlug, memoryId, {
          attemptId: attempt.id,
          mode: "preview",
          ...choices,
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.previewFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async () => {
      setMappingAgain(false);
      await onChanged();
    },
    onError: (error) => failure.show(intl.formatMessage(messages.previewFailed), error),
  });
  const confirm = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      try {
        return await client.memory.entries.queueImport(organizationSlug, memoryId, {
          attemptId: attempt.id,
          mode: "apply",
          // Another tab may have run the preview again with other choices.
          ...(attempt.completedAt ? { previewedAt: attempt.completedAt } : {}),
        });
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(tmImportAttemptDetailMessages.importEntriesFailed),
          ),
          { cause: error },
        );
      }
    },
    onError: (error) =>
      failure.show(intl.formatMessage(tmImportAttemptDetailMessages.importEntriesFailed), error),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] });
      return onChanged();
    },
  });

  // A file whose every row was refused has no languages to map, only reasons to show.
  const hasLocales = review.locales.length > 0;
  if (hasLocales && (!chosenMapping || mappingAgain)) {
    return (
      <TmImportMapStep
        locales={review.locales}
        localeCoverage={localeCoverage}
        chosenMapping={chosenMapping}
        initialOptions={previewedOptions(attempt.options)}
        previewing={preview.isPending}
        cancelling={cancel.isPending || cancel.isSuccess}
        onPreview={(choices) => preview.mutate(choices)}
        onCancel={() => cancel.mutate()}
        failure={failure.notice}
      />
    );
  }

  const { summary } = review;
  const busy = confirm.isPending || cancel.isPending || cancel.isSuccess;
  return (
    <Rows spacing="4u">
      <Section
        title={<FormattedMessage {...messages.reviewTitle} />}
        description={
          <FormattedMessage
            {...(previewedOptions(attempt.options).reviewStatus === "approved"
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
        <TmImportSummaryStats summary={summary} />
      </Section>
      <TmImportSkippedReasons summary={summary} />
      <TmImportSampleChanges samples={review.sampleChanges} />
      {failure.notice}
      <Row spacing="1u" wrap="wrap" constrainChildren={false} alignY="center">
        <Button
          type="button"
          pending={confirm.isPending}
          disabled={busy || summary.new + summary.updated + summary.unchanged === 0}
          onClick={() => confirm.mutate()}
        >
          <FormattedMessage {...tmImportAttemptDetailMessages.importEntries} />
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
          onClick={() => cancel.mutate()}
        >
          <FormattedMessage {...messages.cancel} />
        </Button>
      </Row>
    </Rows>
  );
}
