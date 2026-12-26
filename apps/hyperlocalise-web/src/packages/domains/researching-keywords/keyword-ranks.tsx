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
import { Estimate, NumberSource } from "@/components/ui/estimate";
import { NoValue } from "@/components/ui/no-value";
import { useState } from "react";
import { PlusIcon, ArrowClockwiseIcon } from "@phosphor-icons/react";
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

import { useAction } from "@/hooks/use-action";
import { AddLinesDialog } from "@/packages/domains/researching-domains/add-lines-dialog";
import { DomainResearchEmpty } from "@/packages/domains/researching-domains/domain-research-empty";

import { keywordRanksMessages as messages } from "./keyword-ranks.messages";

export type KeywordRank = {
  id: string;
  keyword: string;
  /** Null when the domain is not in the results. */
  position: number | null;
  previousPosition: number | null;
  url: string;
  volume: number;
  device?: "desktop" | "mobile";
};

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
  return [...unique.values()];
}

function formatSignedDelta(value: number) {
  return value > 0 ? `+${value}` : String(value);
}

/** Where a domain ranks for the keywords people track, and how that changed. */
export function KeywordRanks({
  ranks,
  onAdd,
  onRefresh,
}: {
  ranks: readonly KeywordRank[];
  /** Done once the list has the new keywords. */
  onAdd: (keywords: string[]) => Promise<unknown>;
  /** Left out for a preview domain. Done once the list has the new positions. */
  onRefresh?: () => Promise<unknown>;
}) {
  const intl = useIntl();
  const [addOpen, setAddOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const done = useDoneMark();
  const addFailure = useFailureNotice();
  const refreshFailure = useFailureNotice();
  const refresh = useAction({
    onStart: refreshFailure.clear,
    run: async () => onRefresh?.(),
    onDone: () => done.show(intl.formatMessage(doneMarkMessages.updated), "refresh"),
    onFail: (_input, error) =>
      refreshFailure.show(intl.formatMessage(messages.refreshError), error),
  });

  async function addKeywords(lines: string) {
    const keywords = parseKeywordLines(lines);
    if (keywords.length === 0) {
      return false;
    }
    addFailure.clear();
    setIsAdding(true);
    try {
      await onAdd(keywords);
      done.show(
        intl.formatMessage(doneMarkMessages.added),
        onRefresh ? keywords.map(rowPlace) : "add",
      );
      return true;
    } catch (error) {
      addFailure.show(intl.formatMessage(messages.addError), error);
      return false;
    } finally {
      setIsAdding(false);
    }
  }

  return (
    <Box display="grid" spacing="2u">
      <Row spacing="1u" alignX="end" wrap="wrap" constrainChildren={false} width="auto">
        {onRefresh ? (
          <Button
            size="sm"
            variant="outline"
            pending={refresh.isPending}
            done={done.labelAt("refresh")}
            disabled={ranks.length === 0}
            onClick={() => {
              refresh.start(undefined);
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
                    {row.position ?? <NoValue label={intl.formatMessage(messages.unranked)} />}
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
                    {row.volume > 0 ? (
                      <Estimate value={row.volume} precision="exact" />
                    ) : (
                      <NoValue />
                    )}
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
      {onRefresh && ranks.some((row) => row.volume > 0) ? (
        <NumberSource kind="estimated">
          <FormattedMessage {...messages.volumeSource} />
        </NumberSource>
      ) : null}

      <AddLinesDialog
        open={addOpen}
        title={intl.formatMessage(messages.addTitle)}
        description={intl.formatMessage(messages.addDescription)}
        label={intl.formatMessage(messages.addLabel)}
        placeholder={intl.formatMessage(messages.addPlaceholder)}
        submitLabel={intl.formatMessage(messages.addSubmit)}
        countLabel={(count) => intl.formatMessage(messages.addCount, { count })}
        pending={isAdding}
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
