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
import { PlusIcon, ArrowClockwiseIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { useDomainResearchCatalog } from "./domain-research-context";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { DomainResearchEmpty } from "./domain-research-empty";
import { formatSignedDelta } from "./domain-research-format";
import { DomainResearchTextareaDialog } from "./domain-research-textarea-dialog";
import { domainRanksViewMessages as messages } from "./domain-ranks-view.messages";
import { liveDomainResearchQueryKey, useLiveDomainResearch } from "./use-live-domain-research";

/** Where a keyword's mark shows. The server may answer with another letter case. */
const rowPlace = (keyword: string) => `keyword:${keyword.toLowerCase()}`;

function parseKeywordLines(value: string) {
  const unique = new Map<string, string>();
  for (const line of value.split(/\n/)) {
    const keyword = line.trim();
    if (!keyword) {
      continue;
    }
    unique.set(keyword.toLowerCase(), keyword);
  }
  return [...unique.values()].map((keyword) => ({ keyword }));
}

export function DomainRanksView({
  linkedDomainId,
  organizationSlug,
}: {
  linkedDomainId: string;
  organizationSlug?: string;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const catalog = useDomainResearchCatalog(linkedDomainId);
  const liveResearch = useLiveDomainResearch(organizationSlug, linkedDomainId);
  const [addOpen, setAddOpen] = useState(false);
  const marketId = catalog?.market.id;

  function reloadResearch() {
    return queryClient.invalidateQueries({
      queryKey: liveDomainResearchQueryKey(organizationSlug ?? "", linkedDomainId),
    });
  }

  const done = useDoneMark();
  const addFailure = useFailureNotice();
  const refreshFailure = useFailureNotice();

  const addKeywordsMutation = useMutation({
    onMutate: addFailure.clear,
    mutationFn: async (keywords: { keyword: string }[]) => {
      await goSvcClient.domains.trackRanks(organizationSlug!, linkedDomainId, {
        marketId: marketId!,
        keywords,
      });
      await reloadResearch();
    },
    onSuccess: (_result, keywords) =>
      done.show(
        intl.formatMessage(doneMarkMessages.added),
        keywords.map(({ keyword }) => rowPlace(keyword)),
      ),
    onError: (error) => {
      const title = intl.formatMessage(messages.addError);
      addFailure.show(title, goSvcErrorMessage(error, title));
    },
  });
  const refreshMutation = useMutation({
    onMutate: refreshFailure.clear,
    mutationFn: async () => {
      await goSvcClient.domains.refreshRanks(organizationSlug!, linkedDomainId);
      await reloadResearch();
    },
    onSuccess: () => done.show(intl.formatMessage(doneMarkMessages.updated), "refresh"),
    onError: (error) => {
      const title = intl.formatMessage(messages.refreshError);
      refreshFailure.show(title, goSvcErrorMessage(error, title));
    },
  });

  if (!catalog) {
    return null;
  }

  const ranks = catalog.ranks;

  async function addKeywords(value: string) {
    const keywords = parseKeywordLines(value);
    if (keywords.length === 0) {
      return false;
    }
    if (!organizationSlug || !liveResearch.live) {
      done.show(intl.formatMessage(doneMarkMessages.added), "add");
      return true;
    }
    try {
      await addKeywordsMutation.mutateAsync(keywords);
      return true;
    } catch {
      return false;
    }
  }

  return (
    <Box display="grid" spacing="2u">
      <Row spacing="1u" alignX="end" wrap="wrap" constrainChildren={false} width="auto">
        {liveResearch.live ? (
          <Button
            size="sm"
            variant="outline"
            pending={refreshMutation.isPending}
            done={done.labelAt("refresh")}
            disabled={ranks.length === 0}
            onClick={() => {
              refreshMutation.mutate();
            }}
          >
            <ArrowClockwiseIcon data-icon="inline-start" />
            <FormattedMessage {...messages.refreshCta} />
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          done={done.labelAt("add")}
          onClick={() => setAddOpen(true)}
        >
          <PlusIcon />
          <FormattedMessage {...messages.addCta} />
        </Button>
      </Row>
      {refreshFailure.notice}

      {ranks.length === 0 ? (
        <DomainResearchEmpty
          firstUse
          title={<FormattedMessage {...messages.emptyTitle} />}
          description={<FormattedMessage {...messages.emptyDescription} />}
          action={
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <FormattedMessage {...messages.addCta} />
            </Button>
          }
        />
      ) : (
        <Table
          frame="outline"
          layout="fixed"
          minWidth="xlarge"
          stackBelow="small"
          aria-label={intl.formatMessage(messages.ranksTable)}
        >
          <TableHeader background="muted">
            <TableRow>
              <TableHead>
                <FormattedMessage {...messages.columnKeyword} />
              </TableHead>
              <TableHead numeric width="narrow">
                <FormattedMessage {...messages.columnPosition} />
              </TableHead>
              <TableHead numeric width="narrow">
                <FormattedMessage {...messages.columnChange} />
              </TableHead>
              <TableHead>
                <FormattedMessage {...messages.columnUrl} />
              </TableHead>
              <TableHead numeric width="narrow">
                <FormattedMessage {...messages.columnVolume} />
              </TableHead>
              <TableHead numeric width="narrow">
                <FormattedMessage {...messages.columnDevice} />
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ranks.map((row) => {
              const delta =
                row.position != null && row.previousPosition != null
                  ? row.previousPosition - row.position
                  : 0;
              return (
                <TableRow key={row.id} flash={done.labelAt(rowPlace(row.keyword)) !== null}>
                  <TableRowHeader overflow="truncate">
                    <Row spacing="1u" alignY="center">
                      <Text tagName="span" size="inherit" weight="medium" lineClamp={1}>
                        {row.keyword}
                      </Text>
                      {done.markAt(rowPlace(row.keyword))}
                    </Row>
                  </TableRowHeader>
                  <TableCell
                    label={<FormattedMessage {...messages.columnPosition} />}
                    numeric
                    tone="subtle"
                  >
                    {row.position ?? intl.formatMessage(messages.unranked)}
                  </TableCell>
                  <TableCell label={<FormattedMessage {...messages.columnChange} />} numeric>
                    <Text
                      tagName="span"
                      size="inherit"
                      tone={delta > 0 ? "positive" : delta < 0 ? "critical" : "subtle"}
                    >
                      {formatSignedDelta(delta)}
                    </Text>
                  </TableCell>
                  <TableCell
                    label={<FormattedMessage {...messages.columnUrl} />}
                    mono
                    overflow="truncate"
                    tone="subtle"
                  >
                    {row.url}
                  </TableCell>
                  <TableCell
                    label={<FormattedMessage {...messages.columnVolume} />}
                    numeric
                    tone="subtle"
                  >
                    {/* A keyword that was typed in has no volume until its research is saved. */}
                    {row.volume > 0
                      ? intl.formatNumber(row.volume)
                      : intl.formatMessage(messages.unranked)}
                  </TableCell>
                  <TableCell
                    label={<FormattedMessage {...messages.columnDevice} />}
                    align="end"
                    tone="subtle"
                  >
                    <FormattedMessage
                      {...(row.device === "mobile"
                        ? messages.deviceMobile
                        : messages.deviceDesktop)}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <DomainResearchTextareaDialog
        open={addOpen}
        title={intl.formatMessage(messages.addTitle)}
        description={intl.formatMessage(messages.addDescription)}
        label={intl.formatMessage(messages.addLabel)}
        placeholder={intl.formatMessage(messages.addPlaceholder)}
        submitLabel={intl.formatMessage(messages.addSubmit)}
        countLabel={(count) => intl.formatMessage(messages.addCount, { count })}
        pending={addKeywordsMutation.isPending}
        failure={addFailure.notice}
        onOpenChange={(open) => {
          setAddOpen(open);
          addFailure.clear();
        }}
        onSubmit={addKeywords}
      />
    </Box>
  );
}
