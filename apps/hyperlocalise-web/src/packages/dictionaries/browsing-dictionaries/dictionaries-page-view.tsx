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
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { WorkspaceListHeader } from "@/components/workspace-list-header";

import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { PageShell } from "@/components/ui/page-shell";
import { NothingFound } from "@/components/ui/nothing-found";
import { SearchMatchProvider } from "@/components/ui/search-match";
import { wordsMatcher } from "@/components/ui/search-match-ranges";
import type {
  DictionaryCreateForm,
  DictionaryLinkRenderer,
  DictionaryListRow,
} from "./dictionary-list";
import { CreateDictionaryDialog } from "./creating-dictionaries/create-dictionary-dialog";
import { DictionariesEmptyState } from "./dictionaries-empty-state";
import {
  DictionariesTable,
  useDictionariesTableColumns,
} from "./listing-dictionaries/dictionaries-table";
import { dictionariesPageViewMessages } from "./dictionaries-page-view.messages";

/** The list of dictionaries with its search, or what a dictionary is for while there are none. */
export function DictionariesPageView({
  renderDictionaryLink,
  dictionaries,
  isLoading,
  isError,
  isSuccess,
  error,
  canWriteDictionaries,
  searchQuery,
  onSearchQueryChange,
  createDialogOpen,
  onCreateDialogOpenChange,
  createForm,
  onCreateFormChange,
  createErrors,
  isCreating,
  onSubmitCreateDictionary,
  hasNextPage = false,
  isFetchingNextPage = false,
  onLoadMore,
  onRetry,
  totalCount,
}: {
  renderDictionaryLink: DictionaryLinkRenderer;
  dictionaries: DictionaryListRow[];
  isLoading: boolean;
  isError: boolean;
  isSuccess: boolean;
  error: Error | null;
  canWriteDictionaries: boolean;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  createDialogOpen: boolean;
  onCreateDialogOpenChange: (open: boolean) => void;
  createForm: DictionaryCreateForm;
  onCreateFormChange: (form: DictionaryCreateForm) => void;
  createErrors: { name?: string; submit?: string };
  isCreating: boolean;
  onSubmitCreateDictionary: () => void;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  onLoadMore?: () => void;
  onRetry?: () => void;
  totalCount?: number;
}) {
  const intl = useIntl();
  const columns = useDictionariesTableColumns(renderDictionaryLink);
  const table = useTableLayout("dictionaries");
  const showFirstRunExplainer =
    canWriteDictionaries && isSuccess && dictionaries.length === 0 && !searchQuery.trim();

  return (
    <SearchMatchProvider matcher={wordsMatcher(searchQuery)}>
      <PageShell data-testid="page-dictionaries">
        <WorkspaceListHeader
          title={intl.formatMessage(dictionariesPageViewMessages.pageTitle)}
          statusLabel={
            isError
              ? undefined
              : intl.formatMessage(dictionariesPageViewMessages.dictionaryCount, {
                  count: searchQuery.trim()
                    ? dictionaries.length
                    : (totalCount ?? dictionaries.length),
                })
          }
          actions={
            canWriteDictionaries && !showFirstRunExplainer ? (
              <Button
                type="button"
                size="sm"
                width="full-on-mobile"
                onClick={() => onCreateDialogOpenChange(true)}
              >
                <PlusIcon />
                <FormattedMessage {...dictionariesPageViewMessages.createDictionary} />
              </Button>
            ) : null
          }
          filters={
            showFirstRunExplainer ? null : <TableColumnsMenu columns={columns} table={table} />
          }
          views={[
            { value: "all", label: intl.formatMessage(dictionariesPageViewMessages.pageTitle) },
          ]}
          selectedView="all"
          search={{
            value: searchQuery,
            onChange: onSearchQueryChange,
            placeholder: intl.formatMessage(dictionariesPageViewMessages.searchPlaceholder),
          }}
        />

        {showFirstRunExplainer ? (
          <DictionariesEmptyState onCreate={() => onCreateDialogOpenChange(true)} />
        ) : (
          <DictionariesTable
            columns={columns}
            table={table}
            dictionaries={dictionaries}
            query={{ isLoading, isError, isSuccess, error, refetch: onRetry }}
            emptyTitle={intl.formatMessage(dictionariesPageViewMessages.emptyTitle)}
            emptyDescription={intl.formatMessage(dictionariesPageViewMessages.emptyDescription)}
            noResults={
              searchQuery.trim() ? (
                <NothingFound
                  things="dictionaries"
                  size="compact"
                  query={searchQuery}
                  onClearSearch={() => onSearchQueryChange("")}
                />
              ) : undefined
            }
            count={totalCount ?? dictionaries.length}
            hasMore={hasNextPage}
            isLoadingMore={isFetchingNextPage}
            onLoadMore={onLoadMore}
          />
        )}

        <CreateDictionaryDialog
          open={createDialogOpen}
          onOpenChange={onCreateDialogOpenChange}
          form={createForm}
          onFormChange={onCreateFormChange}
          errors={createErrors}
          isCreating={isCreating}
          onSubmit={onSubmitCreateDictionary}
        />
      </PageShell>
    </SearchMatchProvider>
  );
}
