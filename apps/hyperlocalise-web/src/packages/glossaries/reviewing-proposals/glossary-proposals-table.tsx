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
import { CheckIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";
import { TIME_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import { useSelectionResult } from "@/components/ui/selection-result";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { PersonAvatar } from "@/components/ui/person-avatar";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { LoadError } from "@/components/ui/load-error";
import { readableEnumLabel } from "@/packages/glossaries/describing-terms/glossary-term-property-pickers";

import { CellText } from "@/components/ui/cell-text";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { Button } from "@/components/ui/button";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import { DoneIcon, FailedIcon } from "@/components/ui/app-icons";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { RowName } from "@/components/ui/row-name";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { glossaryTermUsageStatus } from "@/lib/glossary/glossary-term-properties";
import { RelativeTime } from "@/components/ui/relative-time";
import { Language } from "@/components/ui/language";

import { usageStatusMessages } from "@/packages/glossaries/describing-terms/term-usage-status";
import { RejectProposalsPopover } from "./rejecting-proposals/reject-proposals-popover";
import type {
  GlossaryProposal,
  GlossaryProposalReview,
  GlossaryProposalSource,
} from "./glossary-proposal";
import { glossaryProposalsMessages as messages } from "./glossary-proposals.messages";

const SOURCE_MESSAGES: Record<GlossaryProposalSource, MessageDescriptor> = {
  contributor: messages.sourceContributor,
  content_editor: messages.sourceContentEditor,
  qa_check: messages.sourceQaCheck,
  import: messages.sourceImport,
};

/** What approving a proposal does to the glossary. */
function proposalEffect(proposal: GlossaryProposal, intl: IntlShape) {
  if (proposal.kind === "new_concept") {
    return intl.formatMessage(messages.addsConcept, { concept: proposal.primaryTerm });
  }
  const usage = glossaryTermUsageStatus(proposal);
  if (!usage && proposal.status === "draft") {
    return intl.formatMessage(messages.addsDraftTerm, { concept: proposal.primaryTerm });
  }
  return intl.formatMessage(messages.addsTerm, {
    concept: proposal.primaryTerm,
    status: usage
      ? intl.formatMessage(usageStatusMessages[usage])
      : readableEnumLabel(proposal.status),
  });
}

const proposalKey = (proposal: GlossaryProposal) => proposal.termId;

/** Terms waiting for a glossary manager to approve or reject them. */
export function GlossaryProposalsTable({
  proposals,
  status,
  loadError,
  retrying,
  onRetry,
  canReview,
  hasMore,
  loadingMore,
  onLoadMore,
  onReview,
}: {
  proposals: readonly GlossaryProposal[];
  status: "loading" | "failed" | "ready";
  /** What went wrong, when the status is "failed". */
  loadError?: string;
  retrying: boolean;
  onRetry: () => void;
  canReview: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  /** Rejects with an error whose message says why. A skipped term was reviewed by someone else. */
  onReview: (
    review: GlossaryProposalReview,
  ) => Promise<{ reviewedTermIds: readonly string[]; skippedTermIds: readonly string[] }>;
}) {
  const intl = useIntl();
  const table = useTableLayout("glossary-proposals");
  const failure = useFailureNotice();
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [reviewing, setReviewing] = useState(false);
  /** The terms of the last decision, to show its failure in their row or in the bar. */
  const [reviewedIds, setReviewedIds] = useState<readonly string[]>([]);
  const selected = proposals.filter(({ termId }) => selectedIds.has(termId));

  const reviewedRow = useRemovedRow(proposals, proposalKey);
  const result = useSelectionResult();

  const showReviewed = (
    { decision, termIds }: GlossaryProposalReview,
    reviewedTermIds: readonly string[],
    skipped: number,
  ) => {
    const approved = decision === "approve";
    const proposal = proposals.find(({ termId }) => termId === reviewedTermIds[0]);
    // A decision made in a row shows on that row. The bar shows one for selected terms.
    if (proposal && termIds.length === 1 && !selectedIds.has(proposal.termId)) {
      reviewedRow.remove(
        proposal,
        intl.formatMessage(approved ? messages.approvedMark : messages.rejectedMark),
      );
      return;
    }
    setSelectedIds(new Set());
    const reviewed = reviewedTermIds.length;
    result.show({
      title:
        reviewed > 0
          ? intl.formatMessage(approved ? messages.approved : messages.rejected, {
              count: reviewed,
            })
          : undefined,
      reasons: skipped > 0 ? [intl.formatMessage(messages.skipped, { count: skipped })] : [],
    });
  };

  const review = async (request: GlossaryProposalReview) => {
    failure.clear();
    result.clear();
    setReviewedIds(request.termIds);
    setReviewing(true);
    try {
      const { reviewedTermIds, skippedTermIds } = await onReview(request);
      showReviewed(request, reviewedTermIds, skippedTermIds.length);
    } catch (error) {
      const title = intl.formatMessage(messages.reviewFailed);
      failure.show(title, error instanceof Error ? error.message : title);
    }
    setReviewing(false);
  };

  const selectAll = () => setSelectedIds(new Set(proposals.map(({ termId }) => termId)));
  const clearSelection = () => {
    setSelectedIds(new Set());
    failure.clear();
  };
  /** The row to show a failure in. The bar shows it for selected terms. */
  const failedTermId =
    reviewedIds.length === 1 && !selectedIds.has(reviewedIds[0]!) ? reviewedIds[0] : null;
  if (status === "loading") {
    return (
      <Box display="grid" spacing="1u" aria-busy="true">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} height={14} width="full" />
        ))}
      </Box>
    );
  }
  if (status === "failed") {
    return (
      <LoadError
        title={<FormattedMessage {...messages.loadFailed} />}
        description={loadError}
        onRetry={onRetry}
        retrying={retrying}
      />
    );
  }
  const rows = reviewedRow.rows;
  // The bar still says what happened to the last terms.
  if (rows.length === 0 && !result.shown) {
    return (
      <Empty size="compact" frame="dashed">
        <EmptyHeader>
          <EmptyTitle>
            <FormattedMessage {...messages.emptyTitle} />
          </EmptyTitle>
          <EmptyDescription>
            <FormattedMessage {...messages.emptyDescription} />
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const termIds = selected.map(({ termId }) => termId);

  const sourceOf = ({ source }: GlossaryProposal) =>
    intl.formatMessage(SOURCE_MESSAGES[source] ?? messages.sourceContributor);
  const proposerOf = ({ proposedBy }: GlossaryProposal) =>
    proposedBy?.displayName ?? intl.formatMessage(messages.someone);
  const columns: GroupedTableColumn<GlossaryProposal>[] = [
    {
      id: "term",
      label: intl.formatMessage(messages.columnTerm),
      primary: true,
      sortValue: ({ term }) => term,
      cell: ({ term, locale }) => (
        <RowName name={term} fullName={term} detail={<Language locale={locale} show="name" />} />
      ),
    },
    {
      id: "adds",
      label: intl.formatMessage(messages.columnAdds),
      width: "wide",
      minRem: 12,
      maxRem: 24,
      sortValue: (proposal) => proposalEffect(proposal, intl),
      cell: (proposal) => <CellText>{proposalEffect(proposal, intl)}</CellText>,
    },
    {
      id: "reason",
      label: intl.formatMessage(messages.columnReason),
      width: "text",
      minRem: 12,
      maxRem: 40,
      sortValue: ({ reason }) => reason,
      cell: ({ reason }) => reason && <CellText lang="">{reason}</CellText>,
    },
    {
      id: "source",
      label: intl.formatMessage(messages.columnSource),
      kind: "choice",
      width: "compact",
      minRem: 6.5,
      sortValue: sourceOf,
      cell: sourceOf,
    },
    {
      id: "proposed-by",
      label: intl.formatMessage(messages.columnProposed),
      width: "medium",
      minRem: 8.5,
      sortValue: proposerOf,
      cell: (proposal) => (
        <Row spacing="1u" alignY="center" constrainChildren={false}>
          <PersonAvatar
            name={proposerOf(proposal)}
            userId={proposal.proposedBy?.userId}
            avatarUrl={proposal.proposedBy?.avatarUrl}
          />
          <CellText tone="subtle">{proposerOf(proposal)}</CellText>
        </Row>
      ),
    },
    {
      id: "proposed",
      label: intl.formatMessage(messages.columnDate),
      kind: "date",
      ...TIME_COLUMN_SIZE,
      sortValue: ({ createdAt }) => Date.parse(createdAt),
      cell: ({ createdAt }) => <RelativeTime value={createdAt} />,
    },
    ...(canReview
      ? [
          {
            id: "actions",
            label: intl.formatMessage(messages.columnActions),
            hideLabel: true,
            actions: true,
            align: "end",
            width: "medium",
            cell: ({ termId, term }: GlossaryProposal) => (
              <Row spacing="1u" alignX="end" alignY="center" constrainChildren={false}>
                {reviewedRow.markAt(termId) ?? (
                  <>
                    <RejectProposalsPopover
                      count={1}
                      disabled={reviewing}
                      trigger={
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          aria-label={intl.formatMessage(messages.rejectTerm, { term })}
                        >
                          <XIcon data-icon="inline-start" />
                          <FormattedMessage {...messages.reject} />
                        </Button>
                      }
                      onReject={(rejection) =>
                        void review({ termIds: [termId], decision: "reject", ...rejection })
                      }
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={reviewing}
                      aria-label={intl.formatMessage(messages.approveTerm, { term })}
                      onClick={() => void review({ termIds: [termId], decision: "approve" })}
                    >
                      <CheckIcon data-icon="inline-start" />
                      <FormattedMessage {...messages.approve} />
                    </Button>
                  </>
                )}
              </Row>
            ),
          } satisfies GroupedTableColumn<GlossaryProposal>,
        ]
      : []),
  ];

  return (
    <Rows tagName="section" spacing="2u" aria-labelledby="glossary-proposals-heading">
      <VisuallyHidden tagName="h2" id="glossary-proposals-heading">
        <FormattedMessage {...messages.heading} />
      </VisuallyHidden>
      <Rows spacing="1u">
        <Row spacing="0" alignX="end">
          <TableColumnsMenu columns={columns} table={table} />
        </Row>
        <ListTable
          ariaLabel={intl.formatMessage(messages.heading)}
          columns={columns}
          table={table}
          rows={rows}
          isPartial={hasMore}
          getRowId={proposalKey}
          rowFailure={({ termId }) => (termId === failedTermId ? failure.notice : null)}
          selection={
            canReview
              ? {
                  selectedIds,
                  onSelect: (ids, checked) =>
                    setSelectedIds((current) => {
                      const next = new Set(current);
                      for (const id of ids) {
                        if (checked) next.add(id);
                        else next.delete(id);
                      }
                      return next;
                    }),
                  label: ({ term }) => intl.formatMessage(messages.selectTerm, { term }),
                  allLabel: intl.formatMessage(messages.selectAll),
                  disabled: reviewing,
                  isRowDisabled: ({ termId }) => reviewedRow.markAt(termId) !== null,
                }
              : undefined
          }
        />
      </Rows>
      {hasMore ? (
        <Button
          type="button"
          variant="outline"
          selfAlign="center"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          <FormattedMessage {...messages.loadMore} />
        </Button>
      ) : null}
      {canReview ? (
        <SelectionBar
          count={selected.length}
          total={proposals.length}
          scope={hasMore ? "loaded" : "list"}
          onSelectAll={selectAll}
          onClear={clearSelection}
          busy={reviewing}
          failure={failedTermId ? null : failure.notice}
          result={result}
        >
          <SelectionBarAction
            icon={<DoneIcon />}
            tone="success"
            onClick={() => void review({ termIds, decision: "approve" })}
          >
            <FormattedMessage {...messages.approveSelected} />
          </SelectionBarAction>
          <RejectProposalsPopover
            count={selected.length}
            disabled={reviewing}
            trigger={
              <SelectionBarAction icon={<FailedIcon />} tone="critical" opensMenu>
                <FormattedMessage {...messages.rejectSelected} />
              </SelectionBarAction>
            }
            onReject={(rejection) => void review({ termIds, decision: "reject", ...rejection })}
          />
        </SelectionBar>
      ) : null}
    </Rows>
  );
}
