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
import { useOpenCreateFromUrl } from "@/hooks/use-open-create-from-url";
import { useEffect, useMemo } from "react";
import { observer } from "mobx-react-lite";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";

import { apiClient } from "@/lib/api-client-instance";
import { GoSvcClientError, type GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { useActiveTmsProvider } from "../../_hooks/use-active-tms-provider";

import {
  buildProjectIdByExternalKey,
  filterLiveGlossaryRows,
  mapGlossaryToListRow,
  mapLiveTmsProviderGlossaryToListRow,
  type ApiGlossary,
  type MappedGlossary,
} from "./glossary-list-rows";
import type { TmsProviderLiveGlossary } from "@/lib/providers/jobs/tms-provider-live";
import { crowdinGlossariesOrder, type GlossaryListFilters } from "../store/glossaries-page-store";
import {
  GlossariesPageStoreProvider,
  useGlossariesPageStore,
} from "../store/glossaries-store-context";
import { GlossariesPageView } from "@/packages/glossaries/browsing-glossaries/glossaries-page-view";
import type {
  GlossaryCreateErrors,
  GlossaryCreateForm,
  GlossaryListLinks,
  GlossarySort,
} from "@/packages/glossaries/browsing-glossaries/glossary-list";
import { useExternalTmsEnabled } from "@/components/app-shell/store/app-shell-store-context";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { TmsProviderGroupIcon } from "@/lib/providers/shared/tms-provider-group-icon";

import { TmsLiveProjectPicker } from "../../_components/tms-live-project-picker";
import { glossariesPageContentMessages } from "./glossaries-page-content.messages";

type WorkspaceGlossariesResult = {
  glossaries: ApiGlossary[];
  total: number;
  unfilteredTotal: number | null;
};

type LiveGlossariesResult = {
  liveRows: MappedGlossary[];
  total: number;
  hasMore: boolean;
};

const GLOSSARIES_PAGE_SIZE = 100;
const CROWDIN_GLOSSARIES_PAGE_SIZE = 25;

function buildGlossaryListQuery(
  page: number,
  filters: GlossaryListFilters,
  sort: GlossarySort,
  source: "native" | "external_tms",
) {
  const query: NonNullable<Parameters<GoSvcClient["glossary"]["list"]>[1]> = {
    source,
    sort,
    limit: GLOSSARIES_PAGE_SIZE,
    offset: (page - 1) * GLOSSARIES_PAGE_SIZE,
  };

  const search = filters.searchQuery.trim();
  if (search) {
    query.search = search;
  }
  if (filters.projectId) query.projectId = filters.projectId;
  if (filters.locale) query.locale = filters.locale;

  return query;
}

async function fetchWorkspaceGlossaries(
  goSvcClient: GoSvcClient,
  organizationSlug: string,
  intl: ReturnType<typeof useIntl>,
  page: number,
  filters: GlossaryListFilters,
  sort: GlossarySort,
  source: "native" | "external_tms",
): Promise<WorkspaceGlossariesResult> {
  try {
    const body = await goSvcClient.glossary.list(
      organizationSlug,
      buildGlossaryListQuery(page, filters, sort, source),
    );
    return {
      glossaries: body.glossaries as ApiGlossary[],
      total: body.total,
      unfilteredTotal: body.unfilteredTotal ?? null,
    };
  } catch (error) {
    throw new Error(
      goSvcErrorMessage(
        error,
        intl.formatMessage(glossariesPageContentMessages.loadGlossariesFailed, {
          status: error instanceof GoSvcClientError ? error.status : 0,
        }),
      ),
      { cause: error },
    );
  }
}
const projectsQueryKey = (organizationSlug: string) => ["glossary-projects", organizationSlug];
const credentialsQueryKey = (organizationSlug: string) => [
  "glossary-credentials",
  organizationSlug,
];

export function GlossariesPageContent({
  organizationSlug,
  canManageGlossaries,
}: {
  organizationSlug: string;
  canManageGlossaries: boolean;
}) {
  return (
    <GlossariesPageStoreProvider organizationSlug={organizationSlug}>
      <GlossariesPageContentView canManageGlossaries={canManageGlossaries} />
    </GlossariesPageStoreProvider>
  );
}

const GlossariesPageContentView = observer(function GlossariesPageContentView({
  canManageGlossaries,
}: {
  canManageGlossaries: boolean;
}) {
  const intl = useIntl();
  const router = useOrgRouter();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const pageStore = useGlossariesPageStore();
  const organizationSlug = pageStore.organizationSlug;
  const { projectId, locale, sort } = pageStore;
  const crowdinOrderBy = crowdinGlossariesOrder(sort);
  const createDialogOpen = pageStore.createDialogOpen;
  const createForm = pageStore.createForm;
  const createErrors = pageStore.createErrors;
  const selectedExternalProjectId = pageStore.selectedExternalProjectId;
  const externalTmsEnabled = useExternalTmsEnabled();
  const { data: activeTmsProvider } = useActiveTmsProvider(organizationSlug);
  const useLiveProviderGlossaries = Boolean(activeTmsProvider);
  const useLiveCrowdinGlossaries = activeTmsProvider?.providerKind === "crowdin";
  const allowCreateGlossaries = canManageGlossaries;
  useOpenCreateFromUrl(() => pageStore.setCreateDialogOpen(true), { ready: allowCreateGlossaries });
  const filters = pageStore.filters;
  const searchQuery = pageStore.searchQuery;
  const hasActiveFilters = pageStore.hasActiveFilters;

  const projectsQuery = useQuery({
    queryKey: projectsQueryKey(organizationSlug),
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.list(organizationSlug);
        return body.projects;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(glossariesPageContentMessages.loadProjectsFailed),
          ),
          { cause: error },
        );
      }
    },
  });

  const credentialsQuery = useQuery({
    queryKey: credentialsQueryKey(organizationSlug),
    enabled: externalTmsEnabled && !useLiveProviderGlossaries,
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"][
        "external-tms-provider-credential"
      ].$get({
        param: { organizationSlug },
      });

      if (!response.ok) {
        throw new Error(
          intl.formatMessage(glossariesPageContentMessages.loadCredentialsFailed, {
            status: response.status,
          }),
        );
      }

      const body = await response.json();
      return body.externalTmsProviderCredentials;
    },
  });

  const nativeGlossariesQuery = useInfiniteQuery({
    queryKey: ["native-glossaries", organizationSlug, searchQuery, projectId, locale, sort],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      fetchWorkspaceGlossaries(
        goSvcClient,
        organizationSlug,
        intl,
        pageParam,
        filters,
        sort,
        "native",
      ),
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((count, page) => count + page.glossaries.length, 0);
      return loaded < lastPage.total ? pages.length + 1 : undefined;
    },
  });

  const persistedExternalGlossariesQuery = useInfiniteQuery({
    queryKey: ["external-glossaries", organizationSlug, searchQuery, projectId, locale, sort],
    initialPageParam: 1,
    enabled: externalTmsEnabled && !useLiveProviderGlossaries,
    queryFn: ({ pageParam }) =>
      fetchWorkspaceGlossaries(
        goSvcClient,
        organizationSlug,
        intl,
        pageParam,
        filters,
        sort,
        "external_tms",
      ),
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((count, page) => count + page.glossaries.length, 0);
      return loaded < lastPage.total ? pages.length + 1 : undefined;
    },
  });

  const liveProviderGlossariesQuery = useQuery<LiveGlossariesResult>({
    queryKey: [
      "live-provider-glossaries",
      organizationSlug,
      selectedExternalProjectId,
      activeTmsProvider?.providerKind,
      searchQuery,
    ],
    enabled:
      useLiveProviderGlossaries && !useLiveCrowdinGlossaries && Boolean(selectedExternalProjectId),
    queryFn: async () => {
      const body = await goSvcClient.tms
        .listGlossaries<TmsProviderLiveGlossary>(organizationSlug, {
          externalProjectId: selectedExternalProjectId,
        })
        .catch((error: unknown) => {
          throw new Error(
            goSvcErrorMessage(
              error,
              intl.formatMessage(glossariesPageContentMessages.loadProviderGlossariesFailed, {
                status: error instanceof GoSvcClientError ? error.status : 0,
              }),
            ),
            { cause: error },
          );
        });
      const rows = body.glossaries.map((glossary: TmsProviderLiveGlossary) =>
        mapLiveTmsProviderGlossaryToListRow(glossary, activeTmsProvider!.providerKind, intl),
      );
      const normalizedSearch = filters.searchQuery.trim().toLowerCase();
      const filtered = rows.filter((row) => {
        if (normalizedSearch) {
          const haystack = [row.name, row.description, row.id].join(" ").toLowerCase();
          if (!haystack.includes(normalizedSearch)) return false;
        }
        return true;
      });

      return {
        liveRows: filtered,
        total: filtered.length,
        hasMore: false,
      };
    },
  });

  const liveCrowdinGlossariesQuery = useInfiniteQuery({
    queryKey: [
      "live-crowdin-glossaries",
      organizationSlug,
      crowdinOrderBy,
      selectedExternalProjectId,
      searchQuery,
    ],
    initialPageParam: 1,
    enabled: useLiveCrowdinGlossaries,
    queryFn: async ({ pageParam }) => {
      const body = await goSvcClient.tms
        .listGlossaries<TmsProviderLiveGlossary>(organizationSlug, {
          limit: CROWDIN_GLOSSARIES_PAGE_SIZE,
          offset: (pageParam - 1) * CROWDIN_GLOSSARIES_PAGE_SIZE,
          orderBy: crowdinOrderBy,
          filter: filters.searchQuery.trim() || undefined,
          externalProjectId: selectedExternalProjectId || undefined,
        })
        .catch((error: unknown) => {
          throw new Error(
            goSvcErrorMessage(
              error,
              intl.formatMessage(glossariesPageContentMessages.loadProviderGlossariesFailed, {
                status: error instanceof GoSvcClientError ? error.status : 0,
              }),
            ),
            { cause: error },
          );
        });
      const rows = body.glossaries.map((glossary) =>
        mapLiveTmsProviderGlossaryToListRow(glossary, "crowdin", intl),
      );

      return {
        liveRows: rows,
        total: rows.length,
        hasMore: body.pagination.hasMore,
      };
    },
    getNextPageParam: (lastPage, pages) => (lastPage.hasMore ? pages.length + 1 : undefined),
  });
  const createFailure = useFailureNotice();
  const createGlossary = useMutation({
    onMutate: createFailure.clear,
    mutationFn: async (values: GlossaryCreateForm) => {
      try {
        return await goSvcClient.glossary.create(organizationSlug, {
          name: values.name.trim(),
          description: values.description.trim(),
          sourceLocale: values.sourceLocale,
          controlLevel: "org",
          projectIds: values.projectIds,
        });
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(glossariesPageContentMessages.createGlossaryFailed),
          ),
          { cause: error },
        );
      }
    },
    onSuccess: async (body) => {
      void queryClient.invalidateQueries({ queryKey: ["glossaries", organizationSlug] });
      void queryClient.invalidateQueries({ queryKey: ["native-glossaries", organizationSlug] });
      void queryClient.invalidateQueries({ queryKey: ["external-glossaries", organizationSlug] });
      pageStore.resetCreateDialog();
      router.push(`/org/${organizationSlug}/glossaries/${body.glossary.id}`);
    },
    onError: (error) => {
      createFailure.show(
        intl.formatMessage(glossariesPageContentMessages.createGlossaryFailed),
        error,
      );
    },
  });

  const projectIdByExternalKey = useMemo(
    () => buildProjectIdByExternalKey(projectsQuery.data ?? []),
    [projectsQuery.data],
  );

  const nativeGlossaries = useMemo(
    () =>
      (nativeGlossariesQuery.data?.pages ?? []).flatMap((page) =>
        page.glossaries.map((glossary) =>
          mapGlossaryToListRow(glossary, projectIdByExternalKey, intl),
        ),
      ),
    [intl, nativeGlossariesQuery.data?.pages, projectIdByExternalKey],
  );

  const persistedExternalGlossaries = useMemo(
    () =>
      (persistedExternalGlossariesQuery.data?.pages ?? []).flatMap((page) =>
        page.glossaries.map((glossary) =>
          mapGlossaryToListRow(glossary, projectIdByExternalKey, intl),
        ),
      ),
    [intl, persistedExternalGlossariesQuery.data?.pages, projectIdByExternalKey],
  );

  const liveCrowdinGlossaries = useMemo(
    () => (liveCrowdinGlossariesQuery.data?.pages ?? []).flatMap((page) => page.liveRows),
    [liveCrowdinGlossariesQuery.data?.pages],
  );

  const externalGlossaries = useLiveCrowdinGlossaries
    ? filterLiveGlossaryRows(liveCrowdinGlossaries, { projectId, locale })
    : useLiveProviderGlossaries
      ? filterLiveGlossaryRows(liveProviderGlossariesQuery.data?.liveRows ?? [], {
          projectId,
          locale,
        })
      : persistedExternalGlossaries;

  const nativeTotal = nativeGlossariesQuery.data?.pages[0]?.total ?? nativeGlossaries.length;
  const externalTotal = useLiveProviderGlossaries
    ? externalGlossaries.length
    : (persistedExternalGlossariesQuery.data?.pages[0]?.total ??
      persistedExternalGlossaries.length);
  const unfilteredTotal = useLiveProviderGlossaries
    ? null
    : (nativeGlossariesQuery.data?.pages[0]?.unfilteredTotal ?? null);

  useEffect(() => {
    pageStore.resetExternalProjectSelection();
  }, [organizationSlug, useLiveProviderGlossaries, useLiveCrowdinGlossaries, pageStore]);

  const connectedCredentials = (credentialsQuery.data ?? []).filter(
    (credential) => credential.validationStatus === "connected",
  );
  const hasConnectedProvider = useLiveProviderGlossaries
    ? Boolean(activeTmsProvider)
    : credentialsQuery.isSuccess && connectedCredentials.length > 0;

  const nativeQueryState = {
    isLoading: nativeGlossariesQuery.isLoading,
    isError: nativeGlossariesQuery.isError,
    isSuccess: nativeGlossariesQuery.isSuccess,
    error: nativeGlossariesQuery.error,
    refetch: () => {
      void nativeGlossariesQuery.refetch();
    },
  };
  const externalQueryState = useLiveCrowdinGlossaries
    ? {
        isLoading: liveCrowdinGlossariesQuery.isLoading,
        isError: liveCrowdinGlossariesQuery.isError,
        isSuccess: liveCrowdinGlossariesQuery.isSuccess,
        error: liveCrowdinGlossariesQuery.error,
        refetch: () => {
          void liveCrowdinGlossariesQuery.refetch();
        },
      }
    : useLiveProviderGlossaries
      ? {
          isLoading: Boolean(selectedExternalProjectId) && liveProviderGlossariesQuery.isLoading,
          isError: liveProviderGlossariesQuery.isError,
          isSuccess: !selectedExternalProjectId || liveProviderGlossariesQuery.isSuccess,
          error: liveProviderGlossariesQuery.error,
          refetch: () => {
            void liveProviderGlossariesQuery.refetch();
          },
        }
      : {
          isLoading: persistedExternalGlossariesQuery.isLoading,
          isError: persistedExternalGlossariesQuery.isError,
          isSuccess: !externalTmsEnabled || persistedExternalGlossariesQuery.isSuccess,
          error: persistedExternalGlossariesQuery.error,
          refetch: () => {
            void persistedExternalGlossariesQuery.refetch();
          },
        };

  function submitCreateGlossary() {
    const errors: GlossaryCreateErrors = {};
    if (!createForm.name.trim()) {
      errors.name = intl.formatMessage(glossariesPageContentMessages.nameRequired);
    }
    pageStore.setCreateErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    createGlossary.mutate(createForm);
  }

  const links: GlossaryListLinks = {
    glossary: ({ glossaryId, children }) => (
      <OrgNavLink href={`/org/${organizationSlug}/glossaries/${glossaryId}`} prefetch>
        {children}
      </OrgNavLink>
    ),
    project: (projectId) => (
      <OrgNavLink
        href={`/org/${organizationSlug}/projects/${projectId}`}
        prefetch
        className="underline-offset-2 hover:text-foreground hover:underline"
      />
    ),
    integrations: <OrgNavLink href={`/org/${organizationSlug}/integrations`} />,
  };

  return (
    <GlossariesPageView
      links={links}
      nativeGlossaries={nativeGlossaries}
      externalGlossaries={externalGlossaries}
      nativeTotal={nativeTotal}
      externalTotal={externalTotal}
      nativeQuery={nativeQueryState}
      externalQuery={externalQueryState}
      allowCreateGlossaries={allowCreateGlossaries}
      externalTmsEnabled={externalTmsEnabled}
      hasConnectedProvider={hasConnectedProvider}
      useLiveProviderGlossaries={useLiveProviderGlossaries}
      useLiveCrowdinGlossaries={useLiveCrowdinGlossaries}
      connectedProviderKinds={
        useLiveProviderGlossaries && activeTmsProvider
          ? [activeTmsProvider.providerKind]
          : [...new Set(connectedCredentials.map((credential) => credential.providerKind))]
      }
      isProviderProjectChosen={Boolean(selectedExternalProjectId)}
      providerProjectPicker={
        useLiveProviderGlossaries ? (
          <TmsLiveProjectPicker
            organizationSlug={organizationSlug}
            value={selectedExternalProjectId}
            onValueChange={(value) => pageStore.setSelectedExternalProjectId(value)}
            allowAll={useLiveCrowdinGlossaries}
          />
        ) : null
      }
      renderProviderIcon={(providerKind) => <TmsProviderGroupIcon providerKind={providerKind} />}
      searchQuery={searchQuery}
      onSearchQueryChange={(value) => pageStore.setSearchQuery(value)}
      hasActiveFilters={hasActiveFilters}
      onClearFilters={() => pageStore.clearFilters()}
      nativeHasMore={Boolean(nativeGlossariesQuery.hasNextPage)}
      nativeIsLoadingMore={nativeGlossariesQuery.isFetchingNextPage}
      onNativeLoadMore={() => {
        void nativeGlossariesQuery.fetchNextPage();
      }}
      externalHasMore={
        useLiveCrowdinGlossaries
          ? Boolean(liveCrowdinGlossariesQuery.hasNextPage)
          : useLiveProviderGlossaries
            ? false
            : Boolean(persistedExternalGlossariesQuery.hasNextPage)
      }
      externalIsLoadingMore={
        useLiveCrowdinGlossaries
          ? liveCrowdinGlossariesQuery.isFetchingNextPage
          : persistedExternalGlossariesQuery.isFetchingNextPage
      }
      onExternalLoadMore={() => {
        if (useLiveCrowdinGlossaries) {
          void liveCrowdinGlossariesQuery.fetchNextPage();
          return;
        }
        void persistedExternalGlossariesQuery.fetchNextPage();
      }}
      filters={filters}
      onFilterChange={(field, value) => pageStore.setFilter(field, value)}
      sort={sort}
      onSortChange={(value) => pageStore.setSort(value)}
      unfilteredTotal={unfilteredTotal}
      filterProjects={projectsQuery.data ?? []}
      createDialogOpen={createDialogOpen}
      onCreateDialogOpenChange={(open) => {
        createFailure.clear();
        pageStore.setCreateDialogOpen(open);
      }}
      createForm={createForm}
      onCreateFormChange={(form) => pageStore.setCreateForm(form)}
      projects={(projectsQuery.data ?? []).flatMap(({ id, name, sourceLocale, icon }) =>
        sourceLocale ? [{ id, name, sourceLocale, icon }] : [],
      )}
      createErrors={createErrors}
      createFailure={createFailure.notice}
      isCreating={createGlossary.isPending}
      onSubmitCreateGlossary={submitCreateGlossary}
    />
  );
});
