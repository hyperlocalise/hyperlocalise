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
import type { ReactNode } from "react";
import { PlusIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { NextIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { LoadError } from "@/components/ui/load-error";
import { OperationProgress } from "@/components/ui/operation-progress";
import { ExpandingSearchField } from "@/components/ui/search-field";
import { Spinner } from "@/components/ui/spinner";
import { tableColumnName } from "@/components/ui/table-column-head";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { Text } from "@/components/ui/typography";
import { ViewToolbarDisplayMenu } from "@/components/ui/view-toolbar";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { NothingFound } from "@/components/ui/nothing-found";
import { SearchMatchProvider } from "@/components/ui/search-match";
import { phraseMatcher } from "@/components/ui/search-match-ranges";
import type { GlossaryTermUsageStatus } from "@/lib/glossary/glossary-term-properties";
import { cn } from "@/lib/primitives/cn";

import type { ConceptListStore } from "./concept-list-store";
import {
  GlossaryConceptActiveFilters,
  GlossaryConceptFilterMenu,
} from "./filtering-concepts/glossary-concept-filters";
import { GlossaryLanguagesMenu } from "./filtering-concepts/glossary-languages-menu";
import { GlossaryTermStatusChips } from "./filtering-concepts/glossary-term-status-chips";
import type {
  GlossaryConceptAuthor,
  GlossaryConceptSummary,
  GlossaryTableLanguage,
} from "./glossary-concept";
import { glossaryConceptListMessages as messages } from "./glossary-concept-list.messages";
import {
  useGlossaryConceptColumns,
  useGlossaryConceptsLayout,
} from "./listing-concepts/glossary-concept-columns";
import {
  GlossaryConceptTable,
  GlossaryConceptTableFooter,
} from "./listing-concepts/glossary-concept-table";
import { leadTermsForBulkStatus } from "./listing-concepts/glossary-term-lead";
import { DeleteConceptsDialog } from "./selecting-concepts/delete-concepts-dialog";
import { GlossaryConceptBulkBar } from "./selecting-concepts/glossary-concept-bulk-bar";
import type { ConceptBulkActions } from "./use-concept-bulk-actions";

/** A glossary's concepts, a page at a time, with search, filters and actions on several at once. */
export const GlossaryConceptList = observer(function GlossaryConceptList({
  store,
  glossaryName,
  sourceLanguage,
  languages,
  authors,
  concepts,
  pageSize,
  total,
  usageStatusCounts,
  nextCursor,
  loaded,
  isFetching,
  refreshing,
  loadError,
  onRetry,
  canContribute,
  canManage,
  bulk,
  savedViews,
  onOpen,
  onAdd,
  onImport,
}: {
  store: ConceptListStore;
  glossaryName: string;
  sourceLanguage: GlossaryTableLanguage;
  /** The glossary's languages, with the source language marked. */
  languages: readonly { locale: string; name: string; isSource: boolean }[];
  authors: readonly GlossaryConceptAuthor[];
  /** The page that `store` asks for. */
  concepts: GlossaryConceptSummary[];
  pageSize: number;
  /** How many concepts match, on all pages. */
  total: number;
  usageStatusCounts: Partial<Record<GlossaryTermUsageStatus, number>>;
  nextCursor: string | null | undefined;
  loaded: boolean;
  isFetching: boolean;
  /** Another page or filter is loading while the last one still shows. */
  refreshing: boolean;
  /** Why the concepts couldn't be loaded. Left out when they could. */
  loadError?: string;
  onRetry: () => void;
  canContribute: boolean;
  canManage: boolean;
  /** From `useConceptBulkActions`, which outlives the list, so a run goes on in another tab. */
  bulk: ConceptBulkActions;
  /** The person's saved views, above the filters. */
  savedViews?: ReactNode;
  onOpen: (conceptId: string) => void;
  onAdd: () => void;
  onImport: () => void;
}) {
  const intl = useIntl();
  const targetLanguages = languages
    .filter((language) => !language.isSource)
    .map(({ locale, name }) => ({ locale, name }));
  const visibleTargetLocales = store.visibleTargetLocales(
    targetLanguages.map((language) => language.locale),
  );
  const visibleTargetLanguages = targetLanguages.filter((language) =>
    visibleTargetLocales.includes(language.locale),
  );
  const toggleLanguage = (locale: string) =>
    store.toggleTargetLocale(
      locale,
      targetLanguages.map((language) => language.locale),
    );
  const columns = useGlossaryConceptColumns({
    sourceLanguage,
    targetLanguages: visibleTargetLanguages,
    onHideLanguage: toggleLanguage,
  });
  const table = useGlossaryConceptsLayout();
  const conceptIdsOnPage = concepts.map((concept) => concept.id);
  const selectedConcepts = concepts.filter((concept) => store.isSelected(concept.id));
  const pageFrom = concepts.length > 0 ? store.pageOffset * pageSize + 1 : 0;
  const pageTo = store.pageOffset * pageSize + concepts.length;

  return (
    <>
      <SearchMatchProvider matcher={phraseMatcher(store.search)}>
        <Box
          tagName="section"
          display="grid"
          spacing="1.5u"
          aria-labelledby="glossary-terms-heading"
        >
          <VisuallyHidden tagName="h2" id="glossary-terms-heading">
            <FormattedMessage {...messages.termsTitle} />
          </VisuallyHidden>
          {savedViews}
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
            <GlossaryTermStatusChips
              active={store.usageStatus}
              total={total}
              counts={usageStatusCounts}
              showClear={store.activeFilterCount > 0 && store.activeMenuFilterCount === 0}
              onSelect={(status) => store.setUsageStatus(status)}
              onClear={() => store.clearAllFilters()}
            />
            {refreshing ? (
              <Text
                tagName="span"
                size="inherit"
                role="status"
                aria-label={intl.formatMessage(messages.refreshingConcepts)}
              >
                <Spinner size="sm" tone="subtle" />
              </Text>
            ) : null}
            <Row spacing="1u" pushToEnd alignY="center" width="auto">
              <ExpandingSearchField
                pageSearch
                value={store.search}
                onValueChange={(value) => store.setSearch(value)}
                placeholder={intl.formatMessage(messages.searchConceptsPlaceholder)}
                label={intl.formatMessage(messages.searchConceptsLabel)}
              />
              <GlossaryLanguagesMenu
                languages={targetLanguages}
                visibleLocales={visibleTargetLocales}
                onToggle={toggleLanguage}
              />
              <GlossaryConceptFilterMenu store={store} languages={languages} authors={authors} />
              {/* The headings sort in the table. On phones the rows have none, and no columns. */}
              <Box hideAbove="small">
                <ViewToolbarDisplayMenu
                  orderOptions={columns
                    .filter((column) => !column.actions)
                    .map((column) => ({ value: column.id, label: tableColumnName(column) }))}
                  orderBy={store.sort.columnId}
                  onOrderByChange={(columnId) =>
                    store.setSort({ columnId, descending: columnId === "updated" })
                  }
                  orderDirection={store.sort.descending ? "desc" : "asc"}
                  onOrderDirectionToggle={() =>
                    store.setSort({ ...store.sort, descending: !store.sort.descending })
                  }
                />
              </Box>
              <Box hideBelow="small">
                <TableColumnsMenu columns={columns} table={table} />
              </Box>
            </Row>
          </Row>
          <GlossaryConceptActiveFilters store={store} languages={languages} authors={authors} />
          {loadError === undefined ? null : (
            <LoadError
              size="compact"
              title={<FormattedMessage {...messages.loadConceptsFailed} />}
              description={loadError}
              onRetry={onRetry}
              retrying={isFetching}
            />
          )}
          <div
            // oxlint-disable-next-line hyperlocalise/no-faded-content -- These are the old results, until the new ones replace them.
            className={cn("transition-opacity", refreshing && "pointer-events-none opacity-60")}
            aria-busy={refreshing || undefined}
          >
            <GlossaryConceptTable
              concepts={concepts}
              sourceLanguage={sourceLanguage}
              columns={columns}
              sort={store.sort}
              onSortChange={(sort) => store.setSort(sort)}
              selectable={canContribute}
              canDelete={canManage}
              isSelected={(conceptId) => store.isSelected(conceptId)}
              allSelected={concepts.length > 0 && selectedConcepts.length === concepts.length}
              someSelected={selectedConcepts.length > 0}
              selectionLocked={bulk.busy}
              selectedCount={store.selectedCount}
              onSelectConcepts={(conceptIds, selected) => store.setSelected(conceptIds, selected)}
              onTogglePage={() => store.togglePageSelected(conceptIdsOnPage)}
              onOpen={onOpen}
              onDelete={(concept) => {
                store.clearSelection();
                store.toggleSelected(concept.id);
                store.setDeleteDialogOpen(true);
              }}
              footer={
                loaded && concepts.length === 0 && store.activeFilterCount > 0 ? (
                  <Box border="top">
                    <NothingFound
                      things="concepts"
                      size="compact"
                      query={store.search}
                      isFiltered={store.usageStatus !== "" || store.activeMenuFilterCount > 0}
                      onClearSearch={() => store.setSearch("")}
                      onClearFilters={() => store.clearAllFilters({ keepSearch: true })}
                    />
                  </Box>
                ) : loaded && concepts.length === 0 ? (
                  <Box
                    display="flex"
                    flexDirection="column"
                    alignY="center"
                    spacing="2u"
                    border="top"
                    paddingX="2u"
                    paddingY="5u"
                    textAlign="center"
                  >
                    <Text size="small" tone="subtle">
                      <FormattedMessage {...messages.noConcepts} />
                    </Text>
                    {canContribute || canManage ? (
                      <Row
                        spacing="1u"
                        alignX="center"
                        alignY="center"
                        wrap="wrap"
                        constrainChildren={false}
                        width="auto"
                      >
                        {canContribute ? (
                          <Button type="button" onClick={onAdd}>
                            <PlusIcon data-icon="inline-start" />
                            <FormattedMessage {...messages.addConcept} />
                          </Button>
                        ) : null}
                        {canManage ? (
                          <Button type="button" variant="outline" onClick={onImport}>
                            <UploadSimpleIcon data-icon="inline-start" />
                            <FormattedMessage {...messages.importGlossary} />
                          </Button>
                        ) : null}
                      </Row>
                    ) : null}
                  </Box>
                ) : (
                  <GlossaryConceptTableFooter from={pageFrom} to={pageTo} total={total}>
                    {nextCursor || store.cursor ? (
                      <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={!store.cursor || isFetching}
                          onClick={() => store.goToPreviousPage()}
                        >
                          <FormattedMessage {...messages.previousPage} />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!nextCursor || isFetching}
                          onClick={() => store.goToNextPage(nextCursor)}
                        >
                          <NextIcon data-icon="inline-start" />
                          <FormattedMessage {...messages.nextPage} />
                        </Button>
                      </Row>
                    ) : null}
                  </GlossaryConceptTableFooter>
                )
              }
            />
          </div>
          <GlossaryConceptBulkBar
            count={store.selectedCount}
            pageCount={concepts.length}
            hasOtherPages={Boolean(nextCursor || store.cursor)}
            languages={targetLanguages}
            busy={bulk.busy}
            progress={store.deleteDialogOpen ? null : bulk.progress}
            result={bulk.result}
            canDelete={canManage}
            onSelectPage={() => store.setSelected(conceptIdsOnPage, true)}
            onClear={() => store.clearSelection()}
            onChangeStatus={(locale, status) => {
              // Only each concept's lead term: alternatives keep their own statuses.
              const { terms, skipped } = leadTermsForBulkStatus(selectedConcepts, locale);
              void bulk.changeTermStatus({ locale, status, terms, alternativesKept: skipped });
            }}
            onDelete={() => store.setDeleteDialogOpen(true)}
          />
        </Box>
      </SearchMatchProvider>
      <DeleteConceptsDialog
        open={store.deleteDialogOpen}
        concepts={bulk.deleting ?? selectedConcepts}
        glossaryName={glossaryName}
        pending={bulk.deleting !== null}
        progress={bulk.progress ? <OperationProgress {...bulk.progress} /> : undefined}
        onOpenChange={(open) => store.setDeleteDialogOpen(open)}
        onConfirm={() => void bulk.deleteConcepts(selectedConcepts)}
      />
    </>
  );
});
