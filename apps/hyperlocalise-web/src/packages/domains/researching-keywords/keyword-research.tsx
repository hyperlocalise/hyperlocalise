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
import { useFailureNotice } from "@/components/ui/failure-notice";
import { GroupedTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { Grid } from "@/components/ui/layout/grid";
import { useEffect, useState } from "react";
import { observer } from "mobx-react-lite";
import { BookmarkIcon, ChartLineUpIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useSelectionResult } from "@/components/ui/selection-result";

import { Button } from "@/components/ui/button";
import { NoValue } from "@/components/ui/no-value";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RowName } from "@/components/ui/row-name";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { NothingFound } from "@/components/ui/nothing-found";
import { SearchMatch, SearchMatchProvider } from "@/components/ui/search-match";
import { phraseMatcher } from "@/components/ui/search-match-ranges";

import { keywordIdeasCsv, type KeywordSort } from "./keyword-filters";
import type { KeywordCatalog, KeywordIdea } from "./keyword-idea";
import { formatKeywordIntent } from "./keyword-intent";
import type { KeywordResearchApi } from "./keyword-research-api";
import { keywordResearchMessages as shared } from "./keyword-research.messages";
import { keywordScreenMessages as messages } from "./keyword-screen.messages";
import { KeywordAnalysis } from "./showing-results/keyword-analysis";
import { KeywordsController, type KeywordsPorts } from "./store/keywords-controller";
import { KeywordsStore } from "./store/keywords-store";

/**
 * Finds keywords for a domain in one market, shows how hard each is to rank for, and saves the
 * good ones. Give it a new `key` for another market, so it starts fresh.
 */
export const KeywordResearch = observer(function KeywordResearch({
  catalog,
  api,
}: {
  catalog: KeywordCatalog;
  /** The requests of a linked domain, or null for a preview domain, which only shows its catalog. */
  api: KeywordResearchApi | null;
}) {
  const live = api !== null;
  const intl = useIntl();
  const searchFailure = useFailureNotice();
  const serpFailure = useFailureNotice();
  const saveFailure = useFailureNotice();
  const saveResult = useSelectionResult();
  const done = useDoneMark();
  const t = intl.formatMessage;
  const ports: KeywordsPorts = {
    api,
    onExpanded: () => done.show(t(doneMarkMessages.updated)),
    onExpandFailed: (error) => searchFailure.show(t(shared.seedError), error),
    onSerpFailed: (error) => serpFailure.show(t(shared.serpError), error),
    onSaved: (destination, count) =>
      saveResult.show({
        title: t(destination === "keywords" ? shared.savedCount : shared.sentToRanksCount, {
          count,
        }),
      }),
    onSaveFailed: (destination, error) =>
      saveFailure.show(t(destination === "keywords" ? shared.saveError : shared.ranksError), error),
  };
  const [store] = useState(() => new KeywordsStore({ activeId: catalog.keywords[0]?.id ?? null }));
  const [controller] = useState(() => new KeywordsController(store, ports));
  useEffect(() => {
    controller.configure(ports);
  });
  useEffect(() => () => controller.dispose(), [controller]);

  const keywords = store.sourceKeywords(catalog);
  const rows = store.rows(catalog, live);
  const active = store.active(catalog, live);
  const selectedRows = store.selectedRows(catalog, live);
  const activeFilterCount = store.activeFilterCount;
  const table = useTableLayout("keyword-ideas");
  const metrics = [
    { field: "volume", label: shared.columnVolume, help: messages.volumeHelp },
    { field: "kd", label: shared.columnKd, help: messages.kdHelp },
    { field: "cpc", label: shared.columnCpc, help: messages.cpcHelp },
    { field: "competition", label: messages.competition, help: messages.competitionHelp },
  ] as const;
  const serpResults = store.serpResults(catalog, live);

  function exportCsv(exported: KeywordIdea[]) {
    const csv = keywordIdeasCsv(exported, catalog.cpcCurrency);
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `keywords-${catalog.domain.domainKey}-${catalog.market.id}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function metric(row: KeywordIdea, field: "volume" | "kd" | "cpc" | "competition") {
    const value = row[field];
    if (value == null) return null;
    return (
      <Estimate
        value={value}
        precision="exact"
        format={
          field === "cpc"
            ? { style: "currency", currency: catalog.cpcCurrency || "USD" }
            : { maximumFractionDigits: 2 }
        }
      />
    );
  }
  const columns: GroupedTableColumn<KeywordIdea>[] = [
    {
      id: "keyword",
      label: t(shared.columnKeyword),
      primary: true,
      cell: (row) => (
        <RowName
          name={
            <Button
              type="button"
              variant="link"
              align="start"
              width="shrink"
              height="content"
              tone="content"
              aria-pressed={active?.id === row.id}
              onClick={() => {
                serpFailure.clear();
                void controller.showKeyword(catalog, row);
              }}
            >
              <Text tagName="span" size="inherit" weight="medium" lineClamp={1}>
                <SearchMatch text={row.keyword} />
              </Text>
            </Button>
          }
          fullName={row.keyword}
        />
      ),
    },
    {
      id: "intent",
      label: t(shared.columnIntent),
      kind: "choice",
      width: "compact",
      minRem: 7.5,
      cell: ({ intent }) => <Badge variant="outline">{formatKeywordIntent(intl, intent)}</Badge>,
    },
    ...metrics.map(({ field, label, help }): GroupedTableColumn<KeywordIdea> => ({
      id: field,
      label: t(label),
      help: t(help),
      numeric: true,
      width: "narrow",
      minRem: 6,
      cell: (row) => metric(row, field),
    })),
  ];
  return (
    <Rows spacing="2u" minWidth="0">
      <form
        className="flex flex-wrap items-end gap-3 rounded-lg border border-border p-4"
        onSubmit={(event) => {
          event.preventDefault();
          searchFailure.clear();
          serpFailure.clear();
          void controller.search(catalog);
        }}
      >
        <Field width="fill">
          <FieldLabel htmlFor="keyword-query">{t(messages.query)}</FieldLabel>
          <Input
            id="keyword-query"
            value={store.query}
            onChange={(event) => store.setQuery(event.target.value)}
            placeholder={catalog.keywords[0]?.keyword ?? t(messages.query)}
            disabled={store.isExpanding}
          />
        </Field>
        <Button type="submit" pending={store.isExpanding}>
          {t(messages.search)}
        </Button>
      </form>
      {searchFailure.notice}
      <Text size="xsmall" tone="subtle">
        {t(live ? messages.live : messages.preview)}
      </Text>
      <Grid
        columns={{ base: 1, extraLarge: ["3fr", { min: "18rem", max: "2fr" }] }}
        spacing="2u"
        alignY="start"
      >
        <SearchMatchProvider matcher={phraseMatcher(store.search)}>
          <Rows spacing="2u" minWidth="0">
            {active ? (
              <Box
                tagName="section"
                aria-label={active.keyword}
                border="standard"
                borderRadius="medium"
                paddingX="2u"
                paddingY="1.5u"
              >
                <Row
                  spacing="3u"
                  spacingY="1.5u"
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                  width="auto"
                >
                  <Box minWidth="0">
                    <Rows spacing="0.5u" align="start">
                      <Title tagName="h2" breakBehavior="word" typographyRole="card-title">
                        {active.keyword}
                      </Title>
                      <Badge variant="outline">{formatKeywordIntent(intl, active.intent)}</Badge>
                    </Rows>
                  </Box>
                  <dl className="flex flex-wrap gap-4">
                    {metrics.map(({ field, label }) => (
                      <Box key={field}>
                        <dt className="text-xs text-muted-foreground">{t(label)}</dt>
                        <dd className="mt-1 text-sm font-medium tabular-nums">
                          {metric(active, field) ?? <NoValue />}
                        </dd>
                      </Box>
                    ))}
                  </dl>
                </Row>
              </Box>
            ) : null}
            <Rows spacing="1u" minWidth="0">
              <Box display="flex" flexWrap="wrap" alignY="center" spacing="1u">
                <Button
                  size="sm"
                  variant="outline"
                  aria-expanded={store.showFilters}
                  aria-controls="keyword-filters"
                  onClick={() => store.toggleFilters()}
                >
                  {t(messages.filters)}
                  {activeFilterCount ? ` (${activeFilterCount})` : ""}
                </Button>
                <Text tagName="span" size="xsmall" tone="subtle">
                  {t(messages.results, { count: rows.length })}
                </Text>
                {done.markAt()}
                <Row spacing="1u" pushToEnd alignY="center" width="auto">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!rows.length}
                    onClick={() => exportCsv(rows)}
                  >
                    {t(messages.export)}
                  </Button>
                  <TableColumnsMenu columns={columns} table={table} />
                </Row>
              </Box>
              {store.showFilters ? (
                <Box
                  id="keyword-filters"
                  border="standard"
                  borderRadius="panel"
                  background="faint"
                  padding="2u"
                >
                  <Grid columns={{ base: 1, small: 2 }} spacing="1.5u">
                    {(
                      [
                        "include",
                        "exclude",
                        "minVolume",
                        "maxVolume",
                        "minKd",
                        "maxKd",
                        "minCpc",
                        "maxCpc",
                      ] as const
                    ).map((name) => (
                      <Field key={name}>
                        <FieldLabel htmlFor={`keyword-${name}`}>{t(messages[name])}</FieldLabel>
                        <Input
                          id={`keyword-${name}`}
                          type={name === "include" || name === "exclude" ? "text" : "number"}
                          min={0}
                          step={name.endsWith("Cpc") ? "0.01" : "1"}
                          value={store.filters[name]}
                          onChange={(event) => store.patchFilter(name, event.target.value)}
                        />
                      </Field>
                    ))}
                    <Field>
                      <FieldLabel htmlFor="keyword-intent">{t(shared.columnIntent)}</FieldLabel>
                      <Select
                        value={store.filters.intent}
                        items={[
                          { value: "all", label: t(messages.allIntents) },
                          ...(
                            [
                              "informational",
                              "commercial",
                              "transactional",
                              "navigational",
                            ] as const
                          ).map((intent) => ({
                            value: intent,
                            label: formatKeywordIntent(intl, intent),
                          })),
                        ]}
                        onValueChange={(value) => {
                          if (value) store.patchFilter("intent", value);
                        }}
                      >
                        <SelectTrigger id="keyword-intent">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            <SelectItem value="all">{t(messages.allIntents)}</SelectItem>
                            {(
                              [
                                "informational",
                                "commercial",
                                "transactional",
                                "navigational",
                              ] as const
                            ).map((intent) => (
                              <SelectItem key={intent} value={intent}>
                                {formatKeywordIntent(intl, intent)}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>
                    <Box display="flex" alignY="end">
                      <Button
                        variant="ghost"
                        size="sm"

                        onClick={() => store.clearFilters()}
                      >
                        {t(messages.clear)}
                      </Button>
                    </Box>
                  </Grid>
                </Box>
              ) : null}
              <GroupedTable
                ariaLabel={t(shared.columnKeyword)}
                columns={columns}
                table={table}
                showGroupHeaders={false}
                groups={[
                  {
                    id: "keywords",
                    title: t(shared.columnKeyword),
                    count: rows.length,
                    items: rows,
                    query: { isLoading: false, isError: false, isSuccess: true, error: null },
                    emptyTitle: t(shared.emptyDescription),
                    isFiltered: !(live && keywords.length === 0 && !store.search),
                    noResults: (
                      <NothingFound
                        things="keywords"
                        size="compact"
                        query={store.search}
                        isFiltered={store.activeFilterCount > 0}
                        onClearSearch={() => controller.reset()}
                        onClearFilters={() => store.clearFilters()}
                      />
                    ),
                    emptyAction: (
                      <Button size="sm" variant="outline" onClick={() => controller.reset()}>
                        {t(messages.resetSearch)}
                      </Button>
                    ),
                  },
                ]}
                getRowId={({ id }) => id}
                isCurrentRow={({ id }) => id === active?.id}
                onPhones="columns"
                // The controller exports, saves and opens the first keyword in this order too.
                serverSort={{
                  columnIds: columns.map(({ id }) => id),
                  sort: { columnId: store.sort.field, descending: store.sort.direction === "desc" },
                  onSortChange: (sort) =>
                    store.setSort(
                      sort && {
                        field: sort.columnId as KeywordSort["field"],
                        direction: sort.descending ? "desc" : "asc",
                      },
                    ),
                }}
                selection={{
                  selectedIds: new Set(store.selected),
                  onSelect: (ids, selected) => {
                    for (const id of ids) store.toggleSelected(id, selected);
                  },
                  label: ({ keyword }) => t(shared.selectKeyword, { keyword }),
                  allLabel: t(messages.selectAll),
                }}
              />
            </Rows>
            {live && rows.length > 0 ? (
              <NumberSource kind="estimated">{t(messages.numbersSource)}</NumberSource>
            ) : null}
            <SelectionBar
              count={selectedRows.length}
              total={rows.length}
              onSelectAll={() => store.setSelectedIds(rows.map((row) => row.id))}
              onClear={() => store.clearSelection()}
              busy={store.isSaving}
              failure={saveFailure.notice}
              result={saveResult}
            >
              <SelectionBarAction
                icon={<BookmarkIcon />}
                onClick={() => {
                  saveFailure.clear();
                  saveResult.clear();
                  void controller.saveSelected(catalog, "keywords");
                }}
              >
                {t(shared.save)}
              </SelectionBarAction>
              <SelectionBarAction
                icon={<ChartLineUpIcon />}
                tone="success"
                onClick={() => {
                  saveFailure.clear();
                  saveResult.clear();
                  void controller.saveSelected(catalog, "ranks");
                }}
              >
                {t(shared.sendToRanks)}
              </SelectionBarAction>
              <SelectionBarAction
                icon={<DownloadSimpleIcon />}
                onClick={() => exportCsv(selectedRows)}
              >
                {t(messages.exportSelected)}
              </SelectionBarAction>
            </SelectionBar>
          </Rows>
        </SearchMatchProvider>
        <KeywordAnalysis
          keyword={active}
          sample={!live}
          results={serpResults}
          loading={store.isLoadingSerp}
          failure={serpFailure.notice}
        />
      </Grid>
    </Rows>
  );
});
