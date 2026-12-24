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
import { Column } from "@/components/ui/layout/column";
import { useEffect, useMemo, useState } from "react";
import { XIcon, CheckCircleIcon, CheckIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Grid } from "@/components/ui/layout/grid";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text, TypographyH2 } from "@/components/ui/typography";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type {
  AgentRunProposalItem,
  AgentRunProposalReviewState,
  AgentRunProposalWarningKind,
} from "@/lib/providers/agent-runs/agent-run-proposals";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";
import { List, ListItem } from "@/components/ui/list";
import { SearchField } from "@/components/ui/search-field";

import type { SemanticIntent } from "@/components/ui/semantic-intent";

import { GlossaryMatchBadges, GlossaryMatchesDetail } from "./job-agent-run-glossary";
import {
  TranslationMemoryMatchBadges,
  TranslationMemoryMatchesDetail,
} from "./job-agent-run-translation-memory";
import type { AgentRunRecord } from "./job-provider-detail-section";
import {
  activeWarningKinds,
  collectProposalLocales,
  filterProposalItems,
  listReviewableAgentRuns,
  getWarningLabel,
  paginateProposalItems,
  parseProposalItemsForRun,
  proposalReviewPageSize,
  summarizeProposalReview,
  type ProposalReviewFilter,
} from "./job-agent-run-diff-review-model";
import { jobAgentRunDiffReviewSectionMessages as messages } from "./job-agent-run-diff-review-section.messages";

function reviewStateTone(state: AgentRunProposalReviewState): SemanticIntent {
  switch (state) {
    case "accepted":
      return "success";
    case "rejected":
      return "destructive";
    default:
      return "warning";
  }
}

function actionErrorMessage(error: unknown, fallback: string) {
  if (error instanceof GoSvcClientError && error.status !== null) {
    const detail = error.message || error.code;
    return detail ? `${fallback}: ${detail}` : `${fallback} (${error.status})`;
  }
  return fallback;
}

function WarningBadges({ item }: { item: AgentRunProposalItem }) {
  const intl = useIntl();
  const kinds = activeWarningKinds(item);
  if (kinds.length === 0) {
    return null;
  }

  return (
    <Row spacing="0.75u" wrap="wrap" constrainChildren={false} width="auto">
      {kinds.map((kind) => (
        <Badge key={kind} intent="warning" appearance="muted">
          {getWarningLabel(kind, intl)}
        </Badge>
      ))}
    </Row>
  );
}

function ProposalDiffRow({
  item,
  selected,
  onToggle,
  onAccept,
  onReject,
  disabled,
}: {
  item: AgentRunProposalItem;
  selected: boolean;
  onToggle: (itemId: string, checked: boolean) => void;
  onAccept: (itemId: string) => void;
  onReject: (itemId: string) => void;
  disabled: boolean;
}) {
  const intl = useIntl();

  return (
    <ListItem>
      <Box borderRadius="standard" border="standard" paddingX="1.5u" paddingY="1.5u">
        <Row spacing="1.5u" alignY="start" wrap="wrap" constrainChildren={false}>
          <label className="mt-0.5 flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              className="size-4 rounded-sm border-input accent-foreground"
              checked={selected}
              disabled={disabled}
              onChange={(event) => onToggle(item.itemId, event.currentTarget.checked)}
            />
          </label>
          <Box display="flex" flexDirection="column" spacing="1.5u" flexSize="grow" minWidth="0">
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
              <Text font="mono" size="small" weight="medium" tone="content">
                {item.key}
              </Text>
              <Badge variant="outline" capitalization="uppercase">
                {item.locale}
              </Badge>
              <Badge
                intent={reviewStateTone(item.reviewState)}
                appearance="muted"
                capitalization="capitalize"
              >
                {item.reviewState}
              </Badge>
              {item.changedFields.length > 0 ? (
                <Badge variant="outline">
                  <FormattedMessage
                    {...messages.changedFields}
                    values={{ fields: item.changedFields.join(", ") }}
                  />
                </Badge>
              ) : null}
            </Row>
            <WarningBadges item={item} />
            <GlossaryMatchBadges matches={item.glossaryMatchesUsed ?? []} />
            <TranslationMemoryMatchBadges matches={item.translationMemoryMatchesUsed ?? []} />
            <Grid columns={{ base: 1, large: 3 }} spacing="1.5u">
              <Box
                borderRadius="standard"
                border="standard"
                background="muted"
                padding="1.5u"
                display="flex"
                flexDirection="column"
                spacing="0.5u"
              >
                <Text size="xsmall" weight="medium" tone="subtle" capitalization="label">
                  <FormattedMessage {...messages.source} />
                </Text>
                <Text size="small" preserveWhitespace tone="subtlest">
                  {item.sourceText}
                </Text>
              </Box>
              <Box
                borderRadius="standard"
                border="standard"
                background="muted"
                padding="1.5u"
                display="flex"
                flexDirection="column"
                spacing="0.5u"
              >
                <Text size="xsmall" weight="medium" tone="subtle" capitalization="label">
                  <FormattedMessage {...messages.currentProviderTarget} />
                </Text>
                <Text size="small" preserveWhitespace tone="subtlest">
                  {item.from || intl.formatMessage(messages.emptyValue)}
                </Text>
              </Box>
              <div className="space-y-1 rounded-md border border-destructive-border bg-destructive-muted p-3">
                <Text size="xsmall" weight="medium" tone="subtle" capitalization="label">
                  <FormattedMessage {...messages.agentProposal} />
                </Text>
                <Text size="small" preserveWhitespace tone="content">
                  {item.to}
                </Text>
              </div>
            </Grid>
            <GlossaryMatchesDetail matches={item.glossaryMatchesUsed ?? []} />
            <TranslationMemoryMatchesDetail matches={item.translationMemoryMatchesUsed ?? []} />
            <Row spacing="1u" wrap="wrap" constrainChildren={false}>
              <Button
                size="sm"
                variant="outline"
                disabled={disabled || item.reviewState === "accepted"}
                onClick={() => onAccept(item.itemId)}
              >
                <CheckIcon />
                <FormattedMessage {...messages.accept} />
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={disabled || item.reviewState === "rejected"}
                onClick={() => onReject(item.itemId)}
              >
                <XIcon />
                <FormattedMessage {...messages.reject} />
              </Button>
            </Row>
          </Box>
        </Row>
      </Box>
    </ListItem>
  );
}

export function JobAgentRunDiffReviewSection({
  jobId,
  organizationSlug,
  agentRuns,
  agentRunsLoading,
}: {
  jobId: string;
  organizationSlug: string;
  agentRuns: AgentRunRecord[] | undefined;
  agentRunsLoading: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const agentRunsQueryKey = ["job-agent-runs", organizationSlug, jobId] as const;

  const reviewableRuns = useMemo(() => listReviewableAgentRuns(agentRuns), [agentRuns]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [localeFilter, setLocaleFilter] = useState("all");
  const [reviewFilter, setReviewFilter] = useState<ProposalReviewFilter>("pending");
  const [warningFilter, setWarningFilter] = useState<AgentRunProposalWarningKind | "all">("all");
  const [page, setPage] = useState(1);
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!selectedRunId && reviewableRuns.length > 0) {
      setSelectedRunId(reviewableRuns[0]!.id);
    }
  }, [reviewableRuns, selectedRunId]);

  useEffect(() => {
    setPage(1);
    setSelectedItemIds(new Set());
  }, [selectedRunId, search, localeFilter, reviewFilter, warningFilter]);

  const selectedRun =
    reviewableRuns.find((run) => run.id === selectedRunId) ?? reviewableRuns[0] ?? null;
  const allItems = useMemo(
    () => (selectedRun ? parseProposalItemsForRun(selectedRun) : []),
    [selectedRun],
  );
  const filteredItems = useMemo(
    () =>
      filterProposalItems(allItems, {
        search,
        locale: localeFilter,
        reviewFilter,
        warningFilter,
      }),
    [allItems, localeFilter, reviewFilter, search, warningFilter],
  );
  const pagination = useMemo(
    () => paginateProposalItems(filteredItems, page, proposalReviewPageSize),
    [filteredItems, page],
  );
  const reviewSummary = useMemo(() => summarizeProposalReview(allItems), [allItems]);
  const locales = useMemo(() => collectProposalLocales(allItems), [allItems]);

  const reviewMutation = useMutation({
    mutationFn: async (body: {
      updates?: Array<{ itemId: string; reviewState: "accepted" | "rejected" }>;
      bulk?: {
        reviewState: "accepted" | "rejected";
        itemIds?: string[];
        scope?: "pending" | "all" | "filtered";
        itemIdsFilter?: string[];
      };
    }) => {
      if (!selectedRun) {
        throw new Error(intl.formatMessage(messages.noAgentRunSelected));
      }

      try {
        return await goSvcClient.job.reviewAgentRun<AgentRunRecord>(
          organizationSlug,
          jobId,
          selectedRun.id,
          body,
        );
      } catch (error) {
        throw new Error(
          actionErrorMessage(error, intl.formatMessage(messages.failedToUpdateProposalReview)),
          { cause: error },
        );
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: agentRunsQueryKey });
      setSelectedItemIds(new Set());
      toast.success(intl.formatMessage(messages.proposalReviewSaved));
    },
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(messages.failedToUpdateProposalReview),
      );
    },
  });

  const toggleItem = (itemId: string, checked: boolean) => {
    setSelectedItemIds((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(itemId);
      } else {
        next.delete(itemId);
      }
      return next;
    });
  };

  const togglePageSelection = (checked: boolean) => {
    setSelectedItemIds((current) => {
      const next = new Set(current);
      for (const item of pagination.pageItems) {
        if (checked) {
          next.add(item.itemId);
        } else {
          next.delete(item.itemId);
        }
      }
      return next;
    });
  };

  const applyUpdates = (
    updates: Array<{ itemId: string; reviewState: "accepted" | "rejected" }>,
  ) => {
    if (updates.length === 0) {
      return;
    }
    reviewMutation.mutate({ updates });
  };

  const applyBulk = (
    reviewState: "accepted" | "rejected",
    scope: "pending" | "all" | "filtered",
  ) => {
    reviewMutation.mutate({
      bulk: {
        reviewState,
        scope,
        ...(scope === "filtered" ? { itemIdsFilter: [...selectedItemIds] } : {}),
      },
    });
  };

  if (agentRunsLoading) {
    return null;
  }

  if (reviewableRuns.length === 0) {
    return null;
  }

  return (
    <Box
      tagName="section"
      borderRadius="medium"
      border="standard"
      background="muted"
      padding="2.5u"
    >
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
      >
        <TypographyH2 className="font-heading md:text-lg" weight="medium" tone="content">
          <FormattedMessage {...messages.agentProposalReviewHeading} />
        </TypographyH2>
        <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
          <Badge intent="warning" appearance="muted">
            <FormattedMessage
              {...messages.pendingCount}
              values={{ count: reviewSummary.pending }}
            />
          </Badge>
          <Badge intent="success" appearance="muted">
            <FormattedMessage
              {...messages.acceptedCount}
              values={{ count: reviewSummary.accepted }}
            />
          </Badge>
          <Badge intent="destructive" appearance="muted">
            <FormattedMessage
              {...messages.rejectedCount}
              values={{ count: reviewSummary.rejected }}
            />
          </Badge>
        </Row>
      </Row>

      <Box tagName="p" textSize="small" textTone="subtle" paddingTop="1u">
        <FormattedMessage {...messages.sectionDescription} />
      </Box>

      {reviewableRuns.length > 1 ? (
        <div className="mt-4 max-w-sm">
          <Select
            value={selectedRun?.id || null}
            onValueChange={(value) => setSelectedRunId(value)}
          >
            <SelectTrigger aria-label={intl.formatMessage(messages.selectAgentRunPlaceholder)}>
              <SelectValue placeholder={intl.formatMessage(messages.selectAgentRunPlaceholder)} />
            </SelectTrigger>
            <SelectContent>
              {reviewableRuns.map((run) => {
                const label = intl.formatMessage(messages.agentRunOption, {
                  kind: run.kind.replaceAll("_", " "),
                  createdAt: formatTimestamp(run.createdAt, intl),
                });
                return (
                  <SelectItem key={run.id} value={run.id} label={label}>
                    {label}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <Box display="flex" flexWrap="wrap" spacing="1u" paddingTop="2u">
        <Column minWidth="12rem" alignY="start">
          <SearchField
            value={search}
            onValueChange={setSearch}
            label={intl.formatMessage(messages.searchPlaceholder)}
            placeholder={intl.formatMessage(messages.searchPlaceholder)}
          />
        </Column>
        <Select value={localeFilter} onValueChange={(value) => setLocaleFilter(value ?? "all")}>
          <SelectTrigger aria-label={intl.formatMessage(messages.localePlaceholder)} width="xs">
            <SelectValue placeholder={intl.formatMessage(messages.localePlaceholder)} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">
              <FormattedMessage {...messages.allLocales} />
            </SelectItem>
            {locales.map((locale) => (
              <SelectItem key={locale} value={locale}>
                {locale}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={reviewFilter}
          onValueChange={(value) => value && setReviewFilter(value as ProposalReviewFilter)}
        >
          <SelectTrigger
            aria-label={intl.formatMessage(messages.reviewStatePlaceholder)}
            width="xs"
          >
            <SelectValue placeholder={intl.formatMessage(messages.reviewStatePlaceholder)} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">
              <FormattedMessage {...messages.allStates} />
            </SelectItem>
            <SelectItem value="pending">
              <FormattedMessage {...messages.pending} />
            </SelectItem>
            <SelectItem value="accepted">
              <FormattedMessage {...messages.accepted} />
            </SelectItem>
            <SelectItem value="rejected">
              <FormattedMessage {...messages.rejected} />
            </SelectItem>
            <SelectItem value="has_warnings">
              <FormattedMessage {...messages.hasWarnings} />
            </SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={warningFilter}
          onValueChange={(value) =>
            value && setWarningFilter(value as AgentRunProposalWarningKind | "all")
          }
        >
          <SelectTrigger
            aria-label={intl.formatMessage(messages.warningTypePlaceholder)}
            width="xs"
          >
            <SelectValue placeholder={intl.formatMessage(messages.warningTypePlaceholder)} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">
              <FormattedMessage {...messages.allWarnings} />
            </SelectItem>
            <SelectItem value="glossary">
              <FormattedMessage {...messages.warningGlossary} />
            </SelectItem>
            <SelectItem value="placeholder">
              <FormattedMessage {...messages.warningPlaceholder} />
            </SelectItem>
            <SelectItem value="format">
              <FormattedMessage {...messages.warningFormat} />
            </SelectItem>
            <SelectItem value="confidence">
              <FormattedMessage {...messages.warningConfidence} />
            </SelectItem>
          </SelectContent>
        </Select>
      </Box>

      <Box display="flex" flexWrap="wrap" spacing="1u" paddingTop="2u">
        <Button
          size="sm"
          disabled={reviewMutation.isPending}
          onClick={() => applyBulk("accepted", "pending")}
        >
          <CheckCircleIcon />
          <FormattedMessage {...messages.acceptAllPending} />
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={reviewMutation.isPending}
          onClick={() => applyBulk("rejected", "pending")}
        >
          <FormattedMessage {...messages.rejectAllPending} />
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={reviewMutation.isPending || selectedItemIds.size === 0}
          onClick={() => applyBulk("accepted", "filtered")}
        >
          <FormattedMessage {...messages.acceptSelected} />
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={reviewMutation.isPending || selectedItemIds.size === 0}
          onClick={() => applyBulk("rejected", "filtered")}
        >
          <FormattedMessage {...messages.rejectSelected} />
        </Button>
      </Box>

      <Box
        display="flex"
        flexWrap="wrap"
        alignY="center"
        alignX="spaceBetween"
        spacing="1u"
        textSize="small"
        textTone="subtle"
        paddingTop="2u"
      >
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="size-4 rounded-sm border-input accent-foreground"
            checked={
              pagination.pageItems.length > 0 &&
              pagination.pageItems.every((item) => selectedItemIds.has(item.itemId))
            }
            onChange={(event) => togglePageSelection(event.currentTarget.checked)}
          />
          <FormattedMessage {...messages.selectPage} />
        </label>
        <Text size="inherit">
          <FormattedMessage
            {...messages.showingFiltered}
            values={{
              pageCount: pagination.pageItems.length,
              filteredCount: pagination.totalCount,
              totalCount: allItems.length,
            }}
          />
        </Text>
      </Box>

      {pagination.pageItems.length > 0 ? (
        <Box paddingTop="1.5u">
          <List spacing="1u">
            {pagination.pageItems.map((item) => (
              <ProposalDiffRow
                key={item.itemId}
                item={item}
                selected={selectedItemIds.has(item.itemId)}
                disabled={reviewMutation.isPending}
                onToggle={toggleItem}
                onAccept={(itemId) => applyUpdates([{ itemId, reviewState: "accepted" }])}
                onReject={(itemId) => applyUpdates([{ itemId, reviewState: "rejected" }])}
              />
            ))}
          </List>
        </Box>
      ) : (
        <Box tagName="p" textSize="small" textTone="subtle" paddingTop="2u">
          <FormattedMessage {...messages.noProposalsMatchFilters} />
        </Box>
      )}

      {pagination.totalPages > 1 ? (
        <Box
          display="flex"
          flexWrap="wrap"
          alignY="center"
          alignX="spaceBetween"
          spacing="1u"
          paddingTop="2u"
        >
          <Button
            size="sm"
            variant="outline"
            disabled={pagination.currentPage <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            <FormattedMessage {...messages.previous} />
          </Button>
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...messages.pageOf}
              values={{
                currentPage: pagination.currentPage,
                totalPages: pagination.totalPages,
              }}
            />
          </Text>
          <Button
            size="sm"
            variant="outline"
            disabled={pagination.currentPage >= pagination.totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            <FormattedMessage {...messages.next} />
          </Button>
        </Box>
      ) : null}
    </Box>
  );
}
