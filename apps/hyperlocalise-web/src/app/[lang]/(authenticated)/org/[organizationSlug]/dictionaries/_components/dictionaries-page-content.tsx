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
import { useKeptFilters } from "@/components/app-shell/store/use-kept-filters";
import { useOpenCreateFromUrl } from "@/hooks/use-open-create-from-url";
import { useMemo } from "react";
import { observer } from "mobx-react-lite";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { createDictionaryClient } from "@/lib/spellcheck-dictionary/client";

import {
  DictionariesPageStoreProvider,
  useDictionariesPageStore,
} from "../store/dictionaries-store-context";
import { dictionariesPageContentMessages } from "./dictionaries-page-content.messages";
import { dictionariesPageViewMessages } from "@/packages/dictionaries/browsing-dictionaries/dictionaries-page-view.messages";
import { DictionariesPageView } from "@/packages/dictionaries/browsing-dictionaries/dictionaries-page-view";
import {
  filterDictionaryListRows,
  type DictionaryListRow,
} from "@/packages/dictionaries/browsing-dictionaries/dictionary-list";

const DICTIONARIES_PAGE_SIZE = 100;

export function DictionariesPageContent({
  organizationSlug,
  canWriteDictionaries,
}: {
  organizationSlug: string;
  canWriteDictionaries: boolean;
}) {
  return (
    <DictionariesPageStoreProvider key={organizationSlug}>
      <DictionariesPageContentView
        organizationSlug={organizationSlug}
        canWriteDictionaries={canWriteDictionaries}
      />
    </DictionariesPageStoreProvider>
  );
}

const DictionariesPageContentView = observer(function DictionariesPageContentView({
  organizationSlug,
  canWriteDictionaries,
}: {
  organizationSlug: string;
  canWriteDictionaries: boolean;
}) {
  const intl = useIntl();
  const dictionariesHref = `/org/${organizationSlug}/dictionaries`;
  const router = useOrgRouter();
  const pageStore = useDictionariesPageStore();
  useKeptFilters("dictionaries", pageStore.searchQuery, (kept) => pageStore.setSearchQuery(kept));
  const { client: goSvcClient } = useGoSvcClient();
  const dictionaryClient = useMemo(() => createDictionaryClient(goSvcClient), [goSvcClient]);
  useOpenCreateFromUrl(() => pageStore.setCreateDialogOpen(true), { ready: canWriteDictionaries });

  const dictionariesQuery = useInfiniteQuery({
    queryKey: ["spellcheck-dictionaries", organizationSlug],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      try {
        const response = await dictionaryClient.list({
          param: { organizationSlug },
          query: {
            limit: String(DICTIONARIES_PAGE_SIZE),
            offset: String(pageParam),
          },
        });
        return {
          dictionaries: (response.dictionaries ?? []) as DictionaryListRow[],
          total: Number(response.total ?? 0),
          offset: pageParam,
        };
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(dictionariesPageContentMessages.loadFailed)),
          { cause: error },
        );
      }
    },
    getNextPageParam: (lastPage) => {
      const nextOffset = lastPage.offset + lastPage.dictionaries.length;
      return nextOffset < lastPage.total ? nextOffset : undefined;
    },
  });
  const dictionaries = useMemo(
    () => dictionariesQuery.data?.pages.flatMap((page) => page.dictionaries) ?? [],
    [dictionariesQuery.data?.pages],
  );

  const filteredDictionaries = filterDictionaryListRows(dictionaries, pageStore.searchQuery);

  const createDictionary = useMutation({
    mutationFn: async () => {
      try {
        return await dictionaryClient.create({
          param: { organizationSlug },
          json: {
            name: pageStore.createForm.name.trim(),
            description: pageStore.createForm.description.trim() || undefined,
          },
        });
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(dictionariesPageViewMessages.createFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: (body) => {
      pageStore.resetCreateDialog();
      router.push(`${dictionariesHref}/${body.dictionary.id}`);
    },
    onError: (error) => {
      const message = goSvcErrorMessage(
        error,
        intl.formatMessage(dictionariesPageViewMessages.createFailed),
      );
      pageStore.setCreateErrors({ ...pageStore.createErrors, submit: message });
    },
  });

  function onSubmitCreateDictionary() {
    if (!pageStore.createForm.name.trim()) {
      pageStore.setCreateErrors({
        name: intl.formatMessage(dictionariesPageContentMessages.nameRequired),
      });
      return;
    }
    pageStore.setCreateErrors({});
    createDictionary.mutate();
  }

  return (
    <DictionariesPageView
      renderDictionaryLink={({ dictionaryId, children }) => (
        <OrgNavLink href={`${dictionariesHref}/${dictionaryId}`} prefetch>
          {children}
        </OrgNavLink>
      )}
      dictionaries={filteredDictionaries}
      isLoading={dictionariesQuery.isLoading}
      isError={dictionariesQuery.isError}
      isSuccess={dictionariesQuery.isSuccess}
      error={dictionariesQuery.error instanceof Error ? dictionariesQuery.error : null}
      canWriteDictionaries={canWriteDictionaries}
      searchQuery={pageStore.searchQuery}
      onSearchQueryChange={(value) => pageStore.setSearchQuery(value)}
      createDialogOpen={pageStore.createDialogOpen}
      onCreateDialogOpenChange={(open) => pageStore.setCreateDialogOpen(open)}
      createForm={pageStore.createForm}
      onCreateFormChange={(form) => pageStore.setCreateForm(form)}
      createErrors={pageStore.createErrors}
      isCreating={createDictionary.isPending}
      onSubmitCreateDictionary={onSubmitCreateDictionary}
      totalCount={dictionariesQuery.data?.pages[0]?.total}
      hasNextPage={dictionariesQuery.hasNextPage}
      isFetchingNextPage={dictionariesQuery.isFetchingNextPage}
      onLoadMore={() => void dictionariesQuery.fetchNextPage()}
      onRetry={() => void dictionariesQuery.refetch()}
    />
  );
});
