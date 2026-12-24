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
import { PersonAvatar } from "@/components/ui/person-avatar";
import { toast } from "sonner";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { LoadError } from "@/components/ui/load-error";
import { readableEnumLabel } from "@/components/glossary/glossary-term-property-pickers";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Row } from "@/components/ui/layout/row";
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
import { glossaryTermUsageStatus } from "@/lib/glossary/glossary";
import type {
  GlossaryProposal,
  GlossaryProposalSource,
  ReviewGlossaryProposalsBody,
} from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { RelativeTime } from "@/components/ui/relative-time";
import { Language } from "@/components/ui/language";

import { usageStatusMessages } from "./glossary-concept-status-table";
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

  const review = useMutation({
    mutationFn: (body: ReviewGlossaryProposalsBody) =>
      goSvcClient.glossary.proposals.review(organizationSlug, glossaryId, body),
    onSuccess: ({ reviewedTermIds, skippedTermIds }, { decision }) => {
      setSelectedIds(new Set());
      const skipped = skippedTermIds.length;
      toast.success(
        intl.formatMessage(decision === "approve" ? messages.approved : messages.rejected, {
          count: reviewedTermIds.length,
        }),
        skipped > 0
          ? { description: intl.formatMessage(messages.skipped, { count: skipped }) }
          : undefined,
      );
    },
    onError: (error) =>
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.reviewFailed))),
    // After a failure too: someone else may have reviewed these terms first.
    onSettled: () => invalidateGlossaryContents(queryClient, organizationSlug, glossaryId),
  });

  const toggle = (termId: string) =>
    setSelectedIds((current) => {
      const next = new Set(current);
      if (!next.delete(termId)) next.add(termId);
      return next;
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
  if (proposals.length === 0) {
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

  const allSelected = selected.length === proposals.length;
  const termIds = selected.map(({ termId }) => termId);

  return (
    <Box
      tagName="section"
      display="grid"
      spacing="1.5u"
      aria-labelledby="glossary-proposals-heading"
    >
      <VisuallyHidden tagName="h2" id="glossary-proposals-heading">
        <FormattedMessage {...messages.heading} />
      </VisuallyHidden>
      {selected.length > 0 ? (
        <Box
          display="flex"
          flexWrap="wrap"
          alignY="center"
          spacing="1u"
          borderRadius="medium"
          border="standard"
          borderTone="primary"
          background="primary"
          paddingX="1.5u"
          paddingY="1u"
          textSize="small"
        >
          <Text tagName="span" weight="medium" size="inherit" role="status">
            <FormattedMessage {...messages.selected} values={{ count: selected.length }} />
          </Text>
          <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
            <FormattedMessage {...messages.clearSelection} />
          </Button>
          <Row spacing="1u" pushToEnd alignY="center" width="auto">
            <GlossaryProposalRejectPopover
              count={selected.length}
              disabled={review.isPending}
              trigger={
                <Button type="button" variant="outline" size="sm">
                  <FormattedMessage {...messages.rejectSelected} />
                </Button>
              }
              onReject={(rejection) => review.mutate({ termIds, decision: "reject", ...rejection })}
            />
            <Button
              type="button"
              size="sm"
              disabled={review.isPending}
              onClick={() => review.mutate({ termIds, decision: "approve" })}
            >
              <FormattedMessage {...messages.approveSelected} />
            </Button>
          </Row>
        </Box>
      ) : null}

      <Table minWidth="xlarge" frame="outline">
        <TableHeader>
          <TableRow>
            {canReview ? (
              <TableHead width="icon">
                <Checkbox
                  checked={allSelected || (selected.length > 0 && "indeterminate")}
                  onCheckedChange={() =>
                    setSelectedIds(
                      allSelected ? new Set() : new Set(proposals.map(({ termId }) => termId)),
                    )
                  }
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
          {proposals.map((proposal) => {
            const isSelected = selectedIds.has(proposal.termId);
            const name = proposal.proposedBy?.displayName ?? intl.formatMessage(messages.someone);
            return (
              <TableRow key={proposal.termId} selected={isSelected} alignY="top">
                {canReview ? (
                  <TableCell>
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={() => toggle(proposal.termId)}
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
    </Box>
  );
}

function ColumnHeader({ message }: { message: MessageDescriptor }) {
  return (
    <TableHead>
      <FormattedMessage {...message} />
    </TableHead>
  );
}
