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
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";
import { useSelectionResult } from "@/components/ui/selection-result";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { PersonAvatar } from "@/components/ui/person-avatar";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { LoadError } from "@/components/ui/load-error";
import { readableEnumLabel } from "@/packages/glossaries/describing-terms/glossary-term-property-pickers";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import { useRangeSelection } from "@/hooks/use-range-selection";
import { DoneIcon, FailedIcon } from "@/components/ui/app-icons";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { glossaryTermUsageStatus } from "@/lib/glossary/glossary-term-properties";
import type {
  GlossaryProposal,
  GlossaryProposalSource,
  ReviewGlossaryProposalsBody,
} from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { RelativeTime } from "@/components/ui/relative-time";
import { Language } from "@/components/ui/language";

import { usageStatusMessages } from "@/packages/glossaries/describing-terms/term-usage-status";
import { GlossaryProposalRejectPopover } from "./glossary-proposal-reject-popover";
import { glossaryProposalsMessages as messages } from "./glossary-proposals.messages";
import { invalidateGlossaryContents } from "./invalidate-glossary";

const PAGE_SIZE = 50;

const SOURCE_MESSAGES: Record<GlossaryProposalSource, MessageDescriptor> = {
  contributor: messages.sourceContributor,
  content_editor: messages.sourceContentEditor,
  qa_check: messages.sourceQaCheck,
  import: messages.sourceImport,
};

/** What approving a proposal does to the glossary. */
export function glossaryProposalEffect(proposal: GlossaryProposal, intl: IntlShape) {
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
export function GlossaryProposalsTab({
  organizationSlug,
  glossaryId,
  canReview,
}: {
  organizationSlug: string;
  glossaryId: string;
  canReview: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());

  const proposalsQuery = useInfiniteQuery({
    queryKey: ["glossary-proposals", organizationSlug, glossaryId],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      goSvcClient.glossary.proposals.list(
        organizationSlug,
        glossaryId,
        { limit: PAGE_SIZE, offset: pageParam },
        { signal },
      ),
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((total, page) => total + page.proposals.length, 0);
      return lastPage.proposals.length > 0 && loaded < lastPage.total ? loaded : undefined;
    },
  });
  const proposals = proposalsQuery.data?.pages.flatMap((page) => page.proposals) ?? [];
  const selected = proposals.filter(({ termId }) => selectedIds.has(termId));

  const reviewedRow = useRemovedRow(proposals, proposalKey);
  const result = useSelectionResult();

  const review = useMutation({
    onMutate: () => {
      failure.clear();
      result.clear();
    },
    mutationFn: (body: ReviewGlossaryProposalsBody) =>
      goSvcClient.glossary.proposals.review(organizationSlug, glossaryId, body),
    onSuccess: ({ reviewedTermIds, skippedTermIds }, { decision, termIds }) => {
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
      const skipped = skippedTermIds.length;
      result.show({
        title:
          reviewed > 0
            ? intl.formatMessage(approved ? messages.approved : messages.rejected, {
                count: reviewed,
              })
            : undefined,
        reasons: skipped > 0 ? [intl.formatMessage(messages.skipped, { count: skipped })] : [],
      });
    },
    onError: (error) => {
      const title = intl.formatMessage(messages.reviewFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
    // After a failure too: someone else may have reviewed these terms first.
    onSettled: () => invalidateGlossaryContents(queryClient, organizationSlug, glossaryId),
  });

  const selectAll = () => setSelectedIds(new Set(proposals.map(({ termId }) => termId)));
  const clearSelection = () => {
    setSelectedIds(new Set());
    failure.clear();
  };
  const reviewedIds = review.variables?.termIds ?? [];
  /** The row to show a failure in. The bar shows it for selected terms. */
  const failedTermId =
    reviewedIds.length === 1 && !selectedIds.has(reviewedIds[0]!) ? reviewedIds[0] : null;
  const select = useRangeSelection({
    ids: proposals.map(({ termId }) => termId),
    selectedCount: selected.length,
    onSelect: (termIds, checked) =>
      setSelectedIds((current) => {
        const next = new Set(current);
        for (const termId of termIds) {
          if (checked) next.add(termId);
          else next.delete(termId);
        }
        return next;
      }),
  });

  if (proposalsQuery.isPending) {
    return (
      <Box display="grid" spacing="1u" aria-busy="true">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} height={14} width="full" />
        ))}
      </Box>
    );
  }
  if (proposalsQuery.isError) {
    return (
      <LoadError
        title={<FormattedMessage {...messages.loadFailed} />}
        description={proposalsQuery.error?.message}
        onRetry={() => void proposalsQuery.refetch()}
        retrying={proposalsQuery.isFetching}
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

  const allSelected = proposals.length > 0 && selected.length === proposals.length;
  const termIds = selected.map(({ termId }) => termId);

  return (
    <Rows tagName="section" spacing="1.5u" aria-labelledby="glossary-proposals-heading">
      <VisuallyHidden tagName="h2" id="glossary-proposals-heading">
        <FormattedMessage {...messages.heading} />
      </VisuallyHidden>
      <Table minWidth="xlarge" frame="outline">
        <TableHeader>
          <TableRow>
            {canReview ? (
              <TableHead width="icon">
                <Checkbox
                  checked={allSelected || (selected.length > 0 && "indeterminate")}
                  disabled={review.isPending}
                  onCheckedChange={allSelected ? clearSelection : selectAll}
                  aria-label={intl.formatMessage(messages.selectAll)}
                />
              </TableHead>
            ) : null}
            <ColumnHeader message={messages.columnTerm} />
            <ColumnHeader message={messages.columnAdds} />
            <ColumnHeader message={messages.columnSource} />
            <ColumnHeader message={messages.columnProposed} />
            {canReview ? (
              <TableHead hideLabel>
                <FormattedMessage {...messages.columnActions} />
              </TableHead>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((proposal) => {
            const reviewedMark = reviewedRow.markAt(proposal.termId);
            const isSelected = selectedIds.has(proposal.termId);
            const name = proposal.proposedBy?.displayName ?? intl.formatMessage(messages.someone);
            return (
              <TableRow key={proposal.termId} selected={isSelected} alignY="top">
                {canReview ? (
                  <TableCell>
                    <Checkbox
                      checked={isSelected}
                      disabled={review.isPending || reviewedMark !== null}
                      onCheckedChange={(checked, { shiftKey }) =>
                        select(proposal.termId, checked === true, shiftKey)
                      }
                      aria-label={intl.formatMessage(messages.selectTerm, {
                        term: proposal.term,
                      })}
                    />
                  </TableCell>
                ) : null}
                <TableCell maxWidth="medium">
                  <Text weight="medium" breakBehavior="anywhere" size="inherit">
                    {proposal.term}
                  </Text>
                  <Text tagName="span" size="xsmall" tone="subtle">
                    <Language locale={proposal.locale} show="name" />
                  </Text>
                </TableCell>
                <TableCell maxWidth="large">
                  <Text breakBehavior="anywhere" size="inherit">
                    {glossaryProposalEffect(proposal, intl)}
                  </Text>
                  {proposal.reason ? (
                    <Box paddingTop="0.25u">
                      <Text
                        tagName="p"
                        size="small"
                        tone="subtle"
                        wrapStyle="pretty"
                        breakBehavior="anywhere"
                      >
                        {proposal.reason}
                      </Text>
                    </Box>
                  ) : null}
                  {proposal.termId === failedTermId && failure.notice ? (
                    <Box paddingTop="1u">{failure.notice}</Box>
                  ) : null}
                </TableCell>
                <TableCell tone="subtle">
                  <FormattedMessage
                    {...(SOURCE_MESSAGES[proposal.source] ?? messages.sourceContributor)}
                  />
                </TableCell>
                <TableCell>
                  <Row tagName="span" spacing="1u" alignY="center" textTone="subtle" width="auto">
                    <PersonAvatar
                      name={name}
                      userId={proposal.proposedBy?.userId}
                      avatarUrl={proposal.proposedBy?.avatarUrl}
                    />
                    <Text tagName="span" size="inherit">
                      <FormattedMessage
                        {...messages.meta}
                        values={{ name, time: <RelativeTime value={proposal.createdAt} /> }}
                      />
                    </Text>
                  </Row>
                </TableCell>
                {canReview ? (
                  <TableCell>
                    <Row spacing="1u" alignX="end" width="auto">
                      {reviewedMark ?? (
                        <>
                          <GlossaryProposalRejectPopover
                            count={1}
                            disabled={review.isPending}
                            trigger={
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={intl.formatMessage(messages.rejectTerm, {
                                  term: proposal.term,
                                })}
                              >
                                <XIcon data-icon="inline-start" />
                                <FormattedMessage {...messages.reject} />
                              </Button>
                            }
                            onReject={(rejection) =>
                              review.mutate({
                                termIds: [proposal.termId],
                                decision: "reject",
                                ...rejection,
                              })
                            }
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={review.isPending}
                            aria-label={intl.formatMessage(messages.approveTerm, {
                              term: proposal.term,
                            })}
                            onClick={() =>
                              review.mutate({ termIds: [proposal.termId], decision: "approve" })
                            }
                          >
                            <CheckIcon data-icon="inline-start" />
                            <FormattedMessage {...messages.approve} />
                          </Button>
                        </>
                      )}
                    </Row>
                  </TableCell>
                ) : null}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {proposalsQuery.hasNextPage ? (
        <Button
          type="button"
          variant="outline"
          selfAlign="center"
          disabled={proposalsQuery.isFetchingNextPage}
          onClick={() => void proposalsQuery.fetchNextPage()}
        >
          <FormattedMessage {...messages.loadMore} />
        </Button>
      ) : null}
      {canReview ? (
        <SelectionBar
          count={selected.length}
          total={proposals.length}
          scope={proposalsQuery.hasNextPage ? "loaded" : "list"}
          onSelectAll={selectAll}
          onClear={clearSelection}
          busy={review.isPending}
          failure={failedTermId ? null : failure.notice}
          result={result}
        >
          <SelectionBarAction
            icon={<DoneIcon />}
            tone="success"
            onClick={() => review.mutate({ termIds, decision: "approve" })}
          >
            <FormattedMessage {...messages.approveSelected} />
          </SelectionBarAction>
          <GlossaryProposalRejectPopover
            count={selected.length}
            disabled={review.isPending}
            trigger={
              <SelectionBarAction icon={<FailedIcon />} tone="critical" opensMenu>
                <FormattedMessage {...messages.rejectSelected} />
              </SelectionBarAction>
            }
            onReject={(rejection) => review.mutate({ termIds, decision: "reject", ...rejection })}
          />
        </SelectionBar>
      ) : null}
    </Rows>
  );
}

function ColumnHeader({ message }: { message: MessageDescriptor }) {
  return (
    <TableHead>
      <FormattedMessage {...message} />
    </TableHead>
  );
}
