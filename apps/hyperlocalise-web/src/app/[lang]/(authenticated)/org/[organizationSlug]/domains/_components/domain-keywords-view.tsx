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
import { useFailureNotice, type FailureNoticeState } from "@/components/ui/failure-notice";
import { Grid } from "@/components/ui/layout/grid";
import { useDomainResearchCatalog } from "./domain-research-context";
import { useEffect, useState } from "react";
import { observer } from "mobx-react-lite";
import { useQueryClient } from "@tanstack/react-query";
import { BookmarkIcon, ChartLineUpIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useSelectionResult } from "@/components/ui/selection-result";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import { useRangeSelection } from "@/hooks/use-range-selection";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableStateRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  isLiveDomainResearchId,
  type DomainResearchCatalog,
  type KeywordIdea,
} from "@/lib/domains/research-prototype";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatKeywordIntent } from "./domain-research-format";
import { domainKeywordsViewMessages as shared } from "./domain-keywords-view.messages";
import { keywordScreenMessages as messages } from "./domain-keyword-screen.messages";
import { DomainKeywordAnalysis } from "./domain-keyword-analysis";
import { keywordIdeasCsv } from "@/lib/domains/keyword-screen";
import { liveDomainResearchQueryKey } from "./use-live-domain-research";
import {
  DomainKeywordsController,
  type DomainKeywordsPorts,
} from "../store/domain-keywords-controller";
import { DomainKeywordsStore } from "../store/domain-keywords-store";

export function DomainKeywordsView({
  linkedDomainId,
  organizationSlug,
}: {
  linkedDomainId: string;
  organizationSlug?: string;
}) {
  const catalog = useDomainResearchCatalog(linkedDomainId);
  const live = Boolean(organizationSlug && isLiveDomainResearchId(linkedDomainId));
  return catalog ? (
    <KeywordScreen
      catalog={catalog}
      linkedDomainId={linkedDomainId}
      organizationSlug={organizationSlug}
      live={live}
    />
  ) : null;
}

const KeywordScreen = observer(function KeywordScreen({
  catalog,
  linkedDomainId,
  organizationSlug,
  live,
}: {
  catalog: DomainResearchCatalog;
  linkedDomainId: string;
  organizationSlug?: string;
  live: boolean;
}) {
  const intl = useIntl();
  const searchFailure = useFailureNotice();
  const serpFailure = useFailureNotice();
  const saveFailure = useFailureNotice();
  const saveResult = useSelectionResult();
  const done = useDoneMark();
  const t = intl.formatMessage;
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const researchKey = liveDomainResearchQueryKey(organizationSlug ?? "", linkedDomainId);
  const { domains } = goSvcClient;
  const showFailure = (place: FailureNoticeState, title: string, error: unknown) =>
    place.show(title, goSvcErrorMessage(error, title));
  const ports: DomainKeywordsPorts = {
    api:
      organizationSlug && live
        ? {
            expandKeywords: (input, options) =>
              domains.expandKeywords(organizationSlug, linkedDomainId, input, options),
            inspectSerp: (input, options) =>
              domains.inspectSerp(organizationSlug, linkedDomainId, input, options),
            saveKeywords: (input) => domains.saveKeywords(organizationSlug, linkedDomainId, input),
            trackRanks: (input) => domains.trackRanks(organizationSlug, linkedDomainId, input),
            reloadResearch: () => queryClient.invalidateQueries({ queryKey: researchKey }),
          }
        : null,
    onExpanded: () => done.show(t(doneMarkMessages.updated)),
    onExpandFailed: (error) => showFailure(searchFailure, t(shared.seedError), error),
    onSerpFailed: (error) => showFailure(serpFailure, t(shared.serpError), error),
    onSaved: (destination, count) =>
      saveResult.show({
        title: t(destination === "keywords" ? shared.savedCount : shared.sentToRanksCount, {
          count,
        }),
      }),
    onSaveFailed: (destination, error) =>
      showFailure(
        saveFailure,
        t(destination === "keywords" ? shared.saveError : shared.ranksError),
        error,
      ),
  };
  // The page mounts this again for another locale, so the store starts fresh there.
  const [store] = useState(
    () => new DomainKeywordsStore({ activeId: catalog.keywords[0]?.id ?? null }),
  );
  const [controller] = useState(() => new DomainKeywordsController(store, ports));
  useEffect(() => {
    controller.configure(ports);
  });
  useEffect(() => () => controller.dispose(), [controller]);

  const keywords = store.sourceKeywords(catalog);
  const rows = store.rows(catalog, live);
  const active = store.active(catalog, live);
  const selectedRows = store.selectedRows(catalog, live);
  const allSelected = store.allSelected(catalog, live);
  const select = useRangeSelection({
    ids: rows.map((row) => row.id),
    selectedCount: selectedRows.length,
    onSelect: (ids, selected) => {
      for (const id of ids) store.toggleSelected(id, selected);
    },
  });
  const activeFilterCount = store.activeFilterCount;
  const columns = [
    { field: "keyword", label: shared.columnKeyword },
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
    return value == null
      ? "—"
      : field === "cpc"
        ? intl.formatNumber(value, { style: "currency", currency: catalog.cpcCurrency || "USD" })
        : intl.formatNumber(value, { maximumFractionDigits: 2 });
  }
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
                  {columns
                    .filter((col) => col.field !== "keyword")
                    .map((col) => (
                      <Box key={col.field}>
                        <dt className="text-xs text-muted-foreground">{t(col.label)}</dt>
                        <dd className="mt-1 text-sm font-medium tabular-nums">
                          {metric(active, col.field as "volume" | "kd" | "cpc" | "competition")}
                        </dd>
                      </Box>
                    ))}
                </dl>
              </Row>
            </Box>
          ) : null}
          <Box
            tagName="section"
            minWidth="0"
            overflow="hidden"
            borderRadius="medium"
            border="standard"
          >
            <Box
              display="flex"
              flexWrap="wrap"
              alignY="center"
              spacing="1u"
              border="bottom"
              padding="1.5u"
            >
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
              <Button
                size="sm"
                variant="ghost"
                selfAlign="end"
                disabled={!rows.length}
                onClick={() => exportCsv(rows)}
              >
                {t(messages.export)}
              </Button>
            </Box>
            {store.showFilters ? (
              <Box id="keyword-filters" border="bottom" background="faint" padding="2u">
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
                          ["informational", "commercial", "transactional", "navigational"] as const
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
            <Table density="comfortable" rowHover>
              <TableHeader background="muted">
                <TableRow>
                  <TableHead width="icon">
                    <Checkbox
                      aria-label={t(messages.selectAll)}
                      checked={allSelected ? true : selectedRows.length ? "indeterminate" : false}
                      onCheckedChange={(checked) =>
                        store.setSelectedIds(checked === true ? rows.map((row) => row.id) : [])
                      }
                    />
                  </TableHead>
                  {columns.map((col) => (
                    <Tooltip key={col.field} disabled={!("help" in col)}>
                      <TooltipTrigger
                        render={
                          <TableHead
                            numeric={col.field !== "keyword"}
                            sort={
                              store.sort.field === col.field
                                ? store.sort.direction === "asc"
                                  ? "ascending"
                                  : "descending"
                                : "none"
                            }
                            onSort={() => store.toggleSort(col.field)}
                          />
                        }
                      >
                        {t(col.label)}
                      </TooltipTrigger>
                      <TooltipContent>{"help" in col ? t(col.help) : undefined}</TooltipContent>
                    </Tooltip>
                  ))}
                  <TableHead>{t(shared.columnIntent)}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id} selected={active?.id === row.id}>
                    <TableCell width="icon">
                      <Checkbox
                        checked={store.selected.includes(row.id)}
                        aria-label={t(shared.selectKeyword, { keyword: row.keyword })}
                        onCheckedChange={(checked, { shiftKey }) =>
                          select(row.id, checked === true, shiftKey)
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        aria-pressed={active?.id === row.id}
                        onClick={() => {
                          serpFailure.clear();
                          void controller.showKeyword(catalog, row);
                        }}
                        className="min-w-40 text-start font-medium underline-offset-4 hover:underline"
                      >
                        {row.keyword}
                      </button>
                    </TableCell>
                    {(["volume", "kd", "cpc", "competition"] as const).map((field) => (
                      <TableCell key={field} numeric tone="subtle">
                        {metric(row, field)}
                      </TableCell>
                    ))}
                    <TableCell>
                      <Badge variant="outline">{formatKeywordIntent(intl, row.intent)}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {!rows.length ? (
                  <TableStateRow
                    colSpan={columns.length + 2}
                    align="center"
                    title={t(
                      live && keywords.length === 0 && !store.search
                        ? shared.emptyDescription
                        : messages.noMatches,
                    )}
                    action={
                      <Button size="sm" variant="outline" onClick={() => controller.reset()}>
                        {t(messages.resetSearch)}
                      </Button>
                    }
                  />
                ) : null}
              </TableBody>
            </Table>
          </Box>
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
        <DomainKeywordAnalysis
          keyword={active}
          results={serpResults}
          loading={store.isLoadingSerp}
          failure={serpFailure.notice}
        />
      </Grid>
    </Rows>
  );
});
