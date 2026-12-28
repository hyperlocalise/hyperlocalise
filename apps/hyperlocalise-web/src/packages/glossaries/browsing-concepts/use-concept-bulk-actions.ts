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
import { useIntl } from "react-intl";

import { bulkSelectionResult, useSelectionResult } from "@/components/ui/selection-result";
import { useBulkRun } from "@/hooks/use-bulk-run";
import type { GlossaryTermUsageStatus } from "@/lib/glossary/glossary-term-properties";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import type { ConceptListStore } from "./concept-list-store";
import type { GlossaryConceptSummary } from "./glossary-concept";
import { glossaryConceptListMessages as messages } from "./glossary-concept-list.messages";

/** Requests a bulk action sends at once, so a large selection doesn't flood the server. */
const BULK_ACTION_CONCURRENCY = 4;

type TermToChange = { conceptId: string; termId: string };

/**
 * Deletes the selected concepts, or changes the status of their terms, one request each. It keeps
 * the progress and the result for `GlossaryConceptList`.
 */
export function useConceptBulkActions({
  store,
  onDeleteConcept,
  onChangeTermStatus,
  onChanged,
}: {
  store: ConceptListStore;
  onDeleteConcept: (conceptId: string) => Promise<unknown>;
  onChangeTermStatus: (term: TermToChange, status: GlossaryTermUsageStatus) => Promise<unknown>;
  /** Loads the concepts again. The result shows once this is done. */
  onChanged: () => Promise<unknown>;
}) {
  const intl = useIntl();
  const bulkRun = useBulkRun<"delete" | "status">();
  /** What the delete in progress covers, so the dialog's list and count hold still. */
  const [deletingConcepts, setDeletingConcepts] = useState<readonly GlossaryConceptSummary[]>([]);
  const [changingLocale, setChangingLocale] = useState("");
  const result = useSelectionResult();

  const deleteConcepts = async (conceptsToDelete: readonly GlossaryConceptSummary[]) => {
    result.clear();
    setDeletingConcepts(conceptsToDelete);
    const run = await bulkRun.run("delete", {
      items: conceptsToDelete,
      run: ([concept]) => onDeleteConcept(concept.id),
      concurrency: BULK_ACTION_CONCURRENCY,
    });
    store.setDeleteDialogOpen(false);
    store.deselect(run.succeeded.map((concept) => concept.id));
    await onChanged();
    const shown = bulkSelectionResult(intl, run, {
      success: (count) => intl.formatMessage(messages.conceptsDeleted, { count }),
      partial: (counts) => intl.formatMessage(messages.partlyDeleted, counts),
      failure: (count) => intl.formatMessage(messages.deleteFailed, { count }),
      stopped: (counts) => intl.formatMessage(messages.deleteStopped, counts),
      onRetry: (failed) => void deleteConcepts(failed),
    });
    if (shown) result.show(shown);
  };

  const changeTermStatus = async (input: {
    locale: string;
    status: GlossaryTermUsageStatus;
    terms: TermToChange[];
    /** Alternative terms, which keep their own statuses. */
    alternativesKept: number;
  }) => {
    result.clear();
    const language = formatLocaleDisplayName(intl, input.locale);
    if (input.terms.length === 0) {
      result.show({
        reasons: [intl.formatMessage(messages.noTermsToChange, { language })],
      });
      return;
    }
    setChangingLocale(input.locale);
    const run = await bulkRun.run("status", {
      items: input.terms,
      run: ([term]) => onChangeTermStatus(term, input.status),
      concurrency: BULK_ACTION_CONCURRENCY,
    });
    // After a full run the selection stays, so the same concepts can get another change.
    if (run.failed.length + run.skipped.length > 0) {
      store.deselect(run.succeeded.map((term) => term.conceptId));
    }
    await onChanged();
    const shown = bulkSelectionResult(intl, run, {
      success: (count) => intl.formatMessage(messages.statusChanged, { count, language }),
      successDetail:
        input.alternativesKept > 0
          ? intl.formatMessage(messages.alternativeTermsKept, {
              count: input.alternativesKept,
            })
          : undefined,
      partial: (counts) =>
        intl.formatMessage(messages.statusPartlyChanged, { ...counts, language }),
      failure: (count) => intl.formatMessage(messages.changeStatusFailed, { count, language }),
      stopped: (counts) =>
        intl.formatMessage(messages.statusChangeStopped, { ...counts, language }),
      onRetry: (failed) => void changeTermStatus({ ...input, terms: failed }),
    });
    if (shown) result.show(shown);
  };

  const isDeleting = bulkRun.action === "delete";
  return {
    busy: bulkRun.isRunning,
    /** The concepts being deleted, or null while none are. */
    deleting: isDeleting ? deletingConcepts : null,
    progress:
      bulkRun.progress && bulkRun.progress.total > 1
        ? {
            label: isDeleting
              ? intl.formatMessage(messages.deleting)
              : intl.formatMessage(messages.changingStatus, {
                  language: formatLocaleDisplayName(intl, changingLocale),
                }),
            ...bulkRun.progress,
            onStop: bulkRun.stop,
            isStopping: bulkRun.isStopping,
          }
        : null,
    result,
    deleteConcepts,
    changeTermStatus,
  };
}

export type ConceptBulkActions = ReturnType<typeof useConceptBulkActions>;
