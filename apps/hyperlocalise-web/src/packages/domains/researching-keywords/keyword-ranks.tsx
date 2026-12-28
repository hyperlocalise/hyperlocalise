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
import { CellText } from "@/components/ui/cell-text";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { RowName } from "@/components/ui/row-name";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { Text } from "@/components/ui/typography";

import { useTableLayout } from "@/components/ui/use-table-layout";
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

/** How many places a keyword went up, or 0 while there is nothing to compare. */
const rankChange = ({ position, previousPosition }: KeywordRank) =>
  position !== null && previousPosition !== null ? previousPosition - position : 0;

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
  const table = useTableLayout("keyword-ranks");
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

  const columns: GroupedTableColumn<KeywordRank>[] = [
    {
      id: "keyword",
      label: intl.formatMessage(messages.columnKeyword),
      primary: true,
      sortValue: ({ keyword }) => keyword,
      cell: ({ keyword }) => (
        <RowName name={keyword} fullName={keyword} mark={done.markAt(rowPlace(keyword))} />
      ),
    },
    {
      id: "url",
      label: intl.formatMessage(messages.columnUrl),
      width: "text",
      minRem: 10,
      sortValue: ({ url }) => url,
      cell: ({ url }) =>
        url && (
          <CellText tone="subtle" font="mono">
            {url}
          </CellText>
        ),
    },
    {
      id: "device",
      label: intl.formatMessage(messages.columnDevice),
      kind: "choice",
      width: "compact",
      minRem: 6.5,
      sortValue: ({ device }) => device ?? "desktop",
      cell: ({ device }) => (
        <FormattedMessage
          {...(device === "mobile" ? messages.deviceMobile : messages.deviceDesktop)}
        />
      ),
    },
    {
      id: "position",
      label: intl.formatMessage(messages.columnPosition),
      numeric: true,
      width: "narrow",
      minRem: 6,
      sortValue: ({ position }) => position,
      cell: ({ position }) => position ?? <NoValue label={intl.formatMessage(messages.unranked)} />,
    },
    {
      id: "change",
      label: intl.formatMessage(messages.columnChange),
      numeric: true,
      width: "narrow",
      minRem: 6,
      sortValue: rankChange,
      cell: (rank) => {
        const change = rankChange(rank);
        return (
          <Text
            tagName="span"
            size="inherit"
            tone={change > 0 ? "positive" : change < 0 ? "critical" : "subtle"}
          >
            {formatSignedDelta(change)}
          </Text>
        );
      },
    },
    {
      id: "volume",
      label: intl.formatMessage(messages.columnVolume),
      numeric: true,
      width: "narrow",
      minRem: 6,
      // A keyword that was typed in has no volume until its research is saved.
      sortValue: ({ volume }) => (volume > 0 ? volume : null),
      cell: ({ volume }) => (volume > 0 ? <Estimate value={volume} precision="exact" /> : null),
    },
  ];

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
        {ranks.length > 0 ? <TableColumnsMenu columns={columns} table={table} /> : null}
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
        <ListTable
          ariaLabel={intl.formatMessage(messages.ranksTable)}
          columns={columns}
          table={table}
          rows={ranks}
          getRowId={({ id }) => id}
          isNewRow={({ keyword }) => done.labelAt(rowPlace(keyword)) !== null}
        />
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
        required={intl.formatMessage(messages.addRequired)}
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
