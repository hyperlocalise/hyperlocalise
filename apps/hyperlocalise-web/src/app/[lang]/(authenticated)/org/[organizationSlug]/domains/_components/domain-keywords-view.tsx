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
import { useDomainResearchCatalog } from "./domain-research-context";
import { useLayoutEffect } from "react";
import { observer } from "mobx-react-lite";
import { useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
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
import { useDomainResearchShellStore } from "../store/domains-store-context";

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
  const t = intl.formatMessage;
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const { keywords: store } = useDomainResearchShellStore();
  const fallbackActiveId = catalog.keywords[0]?.id ?? null;

  useLayoutEffect(() => {
    store.syncMarket(catalog.market.id, fallbackActiveId);
  }, [catalog.market.id, fallbackActiveId, store]);

  const market = catalog.market.id;
  const keywords = store.sourceKeywords(catalog);
  const rows = store.rows(catalog, live);
  const active = store.active(catalog, live);
  const selectedRows = store.selectedRows(catalog, live);
  const allSelected = store.allSelected(catalog, live);
  const activeFilterCount = store.activeFilterCount;
  const columns = [
    { field: "keyword", label: shared.columnKeyword },
    { field: "volume", label: shared.columnVolume, help: messages.volumeHelp },
    { field: "kd", label: shared.columnKd, help: messages.kdHelp },
    { field: "cpc", label: shared.columnCpc, help: messages.cpcHelp },
    { field: "competition", label: messages.competition, help: messages.competitionHelp },
  ] as const;
  const serpResults = store.serpResults(catalog, live);

  async function expandIdeas(seed: string, marketId: string) {
    if (!organizationSlug || !live) {
      toast.success(intl.formatMessage(shared.seedSuccess));
      return true;
    }
    const request = store.beginSeedRequest();
    try {
      const body = await goSvcClient.domains.expandKeywords(
        organizationSlug,
        linkedDomainId,
        {
          seedKeyword: seed,
          marketId,
        },
        { signal: request.signal },
      );
      const applied = store.applySeedResults({
        ideas: body.ideas,
        marketId,
        seedKeyword: seed,
        capturedAt: body.capturedAt,
        generation: request.generation,
      });
      if (!applied) {
        return false;
      }
      const nextActive = body.ideas[0] ?? null;
      if (nextActive) {
        void inspectSerp(nextActive, marketId);
      }
      toast.success(intl.formatMessage(shared.seedSuccess));
      return true;
    } catch (error) {
      if (request.signal.aborted) {
        return false;
      }
      toast.error(goSvcErrorMessage(error, intl.formatMessage(shared.seedError)));
      return false;
    } finally {
      store.finishSeedRequest(request.generation);
    }
  }

  async function inspectSerp(keyword: KeywordIdea, marketId = market) {
    const cached = catalog.serpByKeywordId[keyword.id];
    if (cached?.length) {
      store.applySerp(keyword.id, cached, marketId);
      return;
    }
    if (!organizationSlug || !live) {
      store.applySerp(keyword.id, null, marketId);
      return;
    }
    store.applySerp(keyword.id, null, marketId);
    store.setSerpPending(true);
    try {
      const body = await goSvcClient.domains.inspectSerp(organizationSlug, linkedDomainId, {
        keyword: keyword.keyword,
        marketId,
      });
      store.applySerp(keyword.id, body.results, marketId);
      await queryClient.invalidateQueries({
        queryKey: liveDomainResearchQueryKey(organizationSlug, linkedDomainId),
      });
    } catch (error) {
      toast.error(goSvcErrorMessage(error, intl.formatMessage(shared.serpError)));
    } finally {
      store.setSerpPending(false);
    }
  }

  async function persistSelected(path: "save" | "ranks") {
    if (!organizationSlug || !live) {
      toast.success(intl.formatMessage(path === "save" ? shared.saved : shared.sentToRanks));
      store.clearSelection();
      return;
    }
    store.setPersistPending(true);
    const payload = {
      marketId: store.expandedMarketId ?? market,
      seedKeyword: store.seedKeyword,
      capturedAt: store.expandedCapturedAt,
      keywords: selectedRows.map((row) => ({
        keyword: row.keyword,
        volume: row.volume,
        kd: row.kd,
        cpc: row.cpc,
        competition: row.competition,
        monthlySearches: row.monthlySearches,
        capturedAt: row.capturedAt,
        intent: row.intent,
      })),
    };
    try {
      if (path === "save") {
        await goSvcClient.domains.saveKeywords(organizationSlug, linkedDomainId, payload);
      } else {
        await goSvcClient.domains.trackRanks(organizationSlug, linkedDomainId, {
          marketId: payload.marketId,
          keywords: payload.keywords,
        });
      }
      store.applyPersistSuccess();
      await queryClient.invalidateQueries({
        queryKey: liveDomainResearchQueryKey(organizationSlug, linkedDomainId),
      });
      toast.success(intl.formatMessage(path === "save" ? shared.saved : shared.sentToRanks));
    } catch (error) {
      toast.error(
        goSvcErrorMessage(
          error,
          intl.formatMessage(path === "save" ? shared.saveError : shared.ranksError),
        ),
      );
    } finally {
      store.setPersistPending(false);
    }
  }

  function exportCsv() {
    const csv = keywordIdeasCsv(selectedRows.length ? selectedRows : rows, catalog.cpcCurrency);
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
          const nextQuery = store.query.trim();
          if (live && nextQuery) {
            void expandIdeas(nextQuery, market);
            return;
          }
          store.commitLocalSearch(catalog);
        }}
      >
        <Field width="fill">
          <FieldLabel htmlFor="keyword-query">{t(messages.query)}</FieldLabel>
          <Input
            id="keyword-query"
            value={store.query}
            onChange={(event) => store.setQuery(event.target.value)}
            placeholder={catalog.keywords[0]?.keyword ?? t(messages.query)}
            disabled={store.seedPending}
          />
        </Field>
        <Button type="submit" pending={store.seedPending}>
          {t(messages.search)}
        </Button>
      </form>
      <Text size="xsmall" tone="subtle">
        {t(live ? messages.live : messages.preview)}
      </Text>
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(18rem,2fr)]">
        <Rows spacing="2u" minWidth="0">
          {active ? (
            <section
              className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border border-border px-4 py-3"
              aria-label={active.keyword}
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
            </section>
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
              <Button
                size="sm"
                variant="ghost"
                className="ms-auto"
                disabled={!rows.length}
                onClick={exportCsv}
              >
                {t(selectedRows.length ? messages.exportSelected : messages.export)}
              </Button>
            </Box>
            {store.showFilters ? (
              <div
                id="keyword-filters"
                className="grid gap-3 border-b border-border bg-muted-faint p-4 sm:grid-cols-2"
              >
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
                          ["informational", "commercial", "transactional", "navigational"] as const
                        ).map((intent) => (
                          <SelectItem key={intent} value={intent}>
                            {formatKeywordIntent(intl, intent)}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                <Button
                  variant="ghost"
                  size="sm"
                  className="self-end"
                  onClick={() => store.clearFilters()}
                >
                  {t(messages.clear)}
                </Button>
              </div>
            ) : null}
            {selectedRows.length ? (
              <Box
                display="flex"
                flexWrap="wrap"
                alignY="center"
                alignX="spaceBetween"
                spacing="1u"
                border="bottom"
                background="faint"
                paddingX="2u"
                paddingY="1u"
              >
                <Text tagName="span" size="xsmall">
                  {t(shared.selectedCount, { count: selectedRows.length })}
                </Text>
                <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                  <Button size="sm" variant="ghost" onClick={() => store.clearSelection()}>
                    {t(messages.clearSelection)}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={store.persistPending}
                    onClick={() => {
                      void persistSelected("save");
                    }}
                  >
                    {t(shared.save)}
                  </Button>
                  <Button
                    size="sm"
                    disabled={store.persistPending}
                    onClick={() => {
                      void persistSelected("ranks");
                    }}
                  >
                    {t(shared.sendToRanks)}
                  </Button>
                </Row>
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
                        onCheckedChange={(checked) =>
                          store.toggleSelected(row.id, checked === true)
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        aria-pressed={active?.id === row.id}
                        onClick={() => {
                          void inspectSerp(row);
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
                      <Button size="sm" variant="outline" onClick={() => store.reset(catalog)}>
                        {t(messages.resetSearch)}
                      </Button>
                    }
                  />
                ) : null}
              </TableBody>
            </Table>
          </Box>
        </Rows>
        <DomainKeywordAnalysis keyword={active} results={serpResults} loading={store.serpPending} />
      </div>
    </Rows>
  );
});
