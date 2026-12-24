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
import { useSearchParams } from "next/navigation";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { apiClient } from "@/lib/api-client-instance";
import { GoSvcClientError, type GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  memoryImportFormatFromFilename,
  normalizeMemoryImportUploadBytes,
  suggestedMemoryNameFromFilename,
} from "@/lib/memory/decode-import-file";
import {
  MEMORY_IMPORT_MAX_BYTES,
  MEMORY_IMPORT_MAX_MEGABYTES,
} from "@/lib/memory/interchange-formats";

import { useActiveTmsProvider } from "../../_hooks/use-active-tms-provider";

import { CreateMemoryDialog } from "./create-memory-dialog";
import { DeleteMemoryDialog } from "./delete-memory-dialog";
import { MemoryDetailsDialog } from "./memory-details-dialog";
import {
  buildProjectIdByExternalKey,
  filterMemoryListRows,
  mapLiveTmsProviderMemoryToListRow,
  mapMemoryToListRow,
  providerLabel,
  type ApiMemory,
} from "./memory-list";
import { readMemoryAddressFilters } from "./memory-list-url-state";
import type { TmsProviderLiveTranslationMemory } from "@/lib/providers/jobs/tms-provider-live";
import type { MemoryCreateForm } from "../store/translation-memories-page-store";
import {
  TranslationMemoriesPageStoreProvider,
  useTranslationMemoriesPageStore,
} from "../store/translation-memories-store-context";
import { TranslationMemoriesPageView, MEMORIES_PAGE_SIZE } from "./translation-memories-page-view";
import { translationMemoriesPageContentMessages } from "./translation-memories-page-content.messages";

class CreateMemoryImportError extends Error {
  memoryId: string;

  constructor(memoryId: string, message: string) {
    super(message);
    this.name = "CreateMemoryImportError";
    this.memoryId = memoryId;
  }
}

const workspaceMemoriesQueryKey = (
  organizationSlug: string,
  source: "native" | "external_tms",
  projectFilter: string,
) => ["translation-memories", organizationSlug, source, projectFilter] as const;
const projectsQueryKey = (organizationSlug: string) => [
  "translation-memory-projects",
  organizationSlug,
];
const credentialsQueryKey = (organizationSlug: string) => [
  "translation-memory-credentials",
  organizationSlug,
];

async function fetchWorkspaceMemories(
  goSvcClient: GoSvcClient,
  organizationSlug: string,
  intl: ReturnType<typeof useIntl>,
  page: number,
  source: "native" | "external_tms",
  projectFilter: string,
) {
  try {
    const body = await goSvcClient.memory.list(organizationSlug, {
      limit: MEMORIES_PAGE_SIZE,
      offset: (page - 1) * MEMORIES_PAGE_SIZE,
      source,
      ...(projectFilter !== "all" ? { projectId: projectFilter } : {}),
    });
    return {
      memories: body.memories as ApiMemory[],
      total: body.total,
    };
  } catch (error) {
    throw new Error(
      goSvcErrorMessage(
        error,
        intl.formatMessage(translationMemoriesPageContentMessages.loadMemoriesFailed, {
          status: error instanceof GoSvcClientError ? error.status : 0,
        }),
      ),
      { cause: error },
    );
  }
}

export function TranslationMemoriesPageContent({
  organizationSlug,
  canCreateMemories,
}: {
  organizationSlug: string;
  canCreateMemories: boolean;
}) {
  const searchParams = useSearchParams();
  // A link with other filters starts over. Other changes to the address, such as taking out
  // `create=1` once the dialog is open, must not.
  const filters = readMemoryAddressFilters(searchParams);
  return (
    <TranslationMemoriesPageStoreProvider
      key={JSON.stringify([organizationSlug, filters])}
      filters={filters}
    >
      <TranslationMemoriesPageContentView
        organizationSlug={organizationSlug}
        canCreateMemories={canCreateMemories}
      />
    </TranslationMemoriesPageStoreProvider>
  );
}

const TranslationMemoriesPageContentView = observer(function TranslationMemoriesPageContentView({
  organizationSlug,
  canCreateMemories,
}: {
  organizationSlug: string;
  canCreateMemories: boolean;
}) {
  const intl = useIntl();
  const router = useOrgRouter();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const pageStore = useTranslationMemoriesPageStore();
  const { data: activeTmsProvider } = useActiveTmsProvider(organizationSlug);
  const useLiveProviderMemories = Boolean(activeTmsProvider);
  const allowCreateMemories = canCreateMemories;
  useOpenCreateFromUrl(() => pageStore.openCreateDialog(), { ready: allowCreateMemories });
  const searchQuery = pageStore.searchQuery;
  const sourceFilter = pageStore.sourceFilter;
  const providerFilter = pageStore.providerFilter;
  const syncFilter = pageStore.effectiveSyncFilter(useLiveProviderMemories);
  const projectFilter = pageStore.projectFilter;
  const selectedExternalProjectId = pageStore.selectedExternalProjectId;
  const createForm = pageStore.createForm;
  const createErrors = pageStore.createErrors;

  const projectsQuery = useQuery({
    queryKey: projectsQueryKey(organizationSlug),
    enabled: !useLiveProviderMemories,
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.list(organizationSlug);
        return body.projects;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(translationMemoriesPageContentMessages.loadProjectsFailed),
          ),
          { cause: error },
        );
      }
    },
  });

  const credentialsQuery = useQuery({
    queryKey: credentialsQueryKey(organizationSlug),
    enabled: !useLiveProviderMemories,
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"][
        "external-tms-provider-credential"
      ].$get({
        param: { organizationSlug },
      });

      if (!response.ok) {
        throw new Error(
          intl.formatMessage(translationMemoriesPageContentMessages.loadCredentialsFailed, {
            status: response.status,
          }),
        );
      }

      const body = await response.json();
      return body.externalTmsProviderCredentials;
    },
  });

  const nativeMemoriesQuery = useInfiniteQuery({
    queryKey: workspaceMemoriesQueryKey(organizationSlug, "native", projectFilter),
    initialPageParam: 1,
    enabled: sourceFilter !== "external_tms",
    queryFn: ({ pageParam }) =>
      fetchWorkspaceMemories(
        goSvcClient,
        organizationSlug,
        intl,
        pageParam,
        "native",
        projectFilter,
      ),
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((count, page) => count + page.memories.length, 0);
      return loaded < lastPage.total ? pages.length + 1 : undefined;
    },
  });

  const persistedExternalMemoriesQuery = useInfiniteQuery({
    queryKey: workspaceMemoriesQueryKey(organizationSlug, "external_tms", projectFilter),
    initialPageParam: 1,
    enabled: !useLiveProviderMemories && sourceFilter !== "native",
    queryFn: ({ pageParam }) =>
      fetchWorkspaceMemories(
        goSvcClient,
        organizationSlug,
        intl,
        pageParam,
        "external_tms",
        projectFilter,
      ),
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((count, page) => count + page.memories.length, 0);
      return loaded < lastPage.total ? pages.length + 1 : undefined;
    },
  });

  const liveMemoriesQuery = useQuery({
    queryKey: [
      "translation-memories",
      organizationSlug,
      "live",
      selectedExternalProjectId,
      activeTmsProvider?.providerKind,
    ],
    enabled: useLiveProviderMemories && Boolean(selectedExternalProjectId),
    queryFn: async () => {
      const body = await goSvcClient.tms
        .listTranslationMemories<TmsProviderLiveTranslationMemory>(
          organizationSlug,
          selectedExternalProjectId,
        )
        .catch((error: unknown) => {
          throw new Error(
            goSvcErrorMessage(
              error,
              intl.formatMessage(
                translationMemoriesPageContentMessages.loadProviderMemoriesFailed,
                {
                  status: error instanceof GoSvcClientError ? error.status : 0,
                },
              ),
            ),
            { cause: error },
          );
        });
      return body.translationMemories.map((memory) =>
        mapLiveTmsProviderMemoryToListRow(memory, activeTmsProvider!.providerKind, intl),
      );
    },
  });

  const createMemory = useMutation({
    mutationFn: async (values: MemoryCreateForm) => {
      const file = values.importFile;
      if (!file) {
        throw new Error(
          intl.formatMessage(translationMemoriesPageContentMessages.importFileRequired),
        );
      }
      const name = values.name.trim() || suggestedMemoryNameFromFilename(file.name);
      const format = memoryImportFormatFromFilename(file.name);
      if (!format) {
        throw new Error(
          intl.formatMessage(translationMemoriesPageContentMessages.importFileInvalid),
        );
      }
      if (file.size <= 0 || file.size > MEMORY_IMPORT_MAX_BYTES) {
        throw new Error(
          intl.formatMessage(translationMemoriesPageContentMessages.importFileTooLarge, {
            maxMegabytes: MEMORY_IMPORT_MAX_MEGABYTES,
          }),
        );
      }

      let memoryId: string;
      try {
        const body = await goSvcClient.memory.create(organizationSlug, {
          name,
          description: values.description.trim(),
        });
        memoryId = body.memory.id;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(translationMemoriesPageContentMessages.createMemoryFailed),
          ),
          { cause: error },
        );
      }

      // Lambda-backed import, same as the translation memory import flow:
      // upload the file to object storage, queue apply, then navigate to the
      // report page while the import runs in the background.
      // Lambda-backed import: normalize to UTF-8 before upload (see the
      // translation memory import flow). Re-encoded text can grow, so
      // re-check the limit against the bytes actually uploaded.
      let importUploadBytes: Uint8Array;
      try {
        importUploadBytes = normalizeMemoryImportUploadBytes(
          new Uint8Array(await file.arrayBuffer()),
          format,
        );
      } catch (error) {
        throw new CreateMemoryImportError(
          memoryId,
          goSvcErrorMessage(
            error,
            intl.formatMessage(translationMemoriesPageContentMessages.importAfterCreateFailed),
          ),
        );
      }
      if (
        importUploadBytes.byteLength <= 0 ||
        importUploadBytes.byteLength > MEMORY_IMPORT_MAX_BYTES
      ) {
        throw new CreateMemoryImportError(
          memoryId,
          intl.formatMessage(translationMemoriesPageContentMessages.importFileTooLarge, {
            maxMegabytes: MEMORY_IMPORT_MAX_MEGABYTES,
          }),
        );
      }
      let upload;
      try {
        upload = await goSvcClient.memory.entries.createImportUpload(organizationSlug, memoryId, {
          format,
          sourceFilename: file.name,
          contentType: file.type || "application/octet-stream",
          byteSize: importUploadBytes.byteLength,
          newMemory: true,
        });
      } catch (error) {
        throw new CreateMemoryImportError(
          memoryId,
          goSvcErrorMessage(
            error,
            intl.formatMessage(translationMemoriesPageContentMessages.importAfterCreateFailed),
          ),
        );
      }
      const headers = new Headers();
      for (const [headerName, headerValues] of Object.entries(upload.upload.headers)) {
        headers.set(headerName, headerValues.join(","));
      }
      // Cancel the import if the PUT or the queue request fails. The server then deletes the new
      // memory too, so a failed upload does not leave an empty one behind.
      const cancelNewMemory = async () => {
        const cancelled = await goSvcClient.memory.entries
          .cancelImport(organizationSlug, memoryId, { attemptId: upload.attemptId })
          .catch(() => undefined);
        if (cancelled?.memoryDeleted) {
          throw new Error(
            intl.formatMessage(translationMemoriesPageContentMessages.importUploadFailed),
          );
        }
      };
      let uploaded;
      try {
        uploaded = await fetch(upload.upload.url, {
          method: upload.upload.method,
          headers,
          // BodyInit takes ArrayBuffer but not Uint8Array under this TS DOM lib.
          body: importUploadBytes.slice().buffer,
        });
      } catch (error) {
        await cancelNewMemory();
        throw new CreateMemoryImportError(
          memoryId,
          goSvcErrorMessage(
            error,
            intl.formatMessage(translationMemoriesPageContentMessages.importAfterCreateFailed),
          ),
        );
      }
      if (!uploaded.ok) {
        await cancelNewMemory();
        throw new CreateMemoryImportError(
          memoryId,
          intl.formatMessage(translationMemoriesPageContentMessages.importAfterCreateFailed),
        );
      }
      try {
        const queued = await goSvcClient.memory.entries.queueImport(organizationSlug, memoryId, {
          attemptId: upload.attemptId,
          mode: "preview",
        });
        return { memoryId, importAttemptId: queued.attemptId };
      } catch (error) {
        await cancelNewMemory();
        throw new CreateMemoryImportError(
          memoryId,
          goSvcErrorMessage(
            error,
            intl.formatMessage(translationMemoriesPageContentMessages.importAfterCreateFailed),
          ),
        );
      }
    },
    onSuccess: async ({ memoryId, importAttemptId }) => {
      await queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] });
      pageStore.resetImportDialog();
      toast.success(
        intl.formatMessage(translationMemoriesPageContentMessages.memoryCreatedAndImported),
      );
      router.push(
        `/org/${organizationSlug}/translation-memories/${memoryId}/imports/${importAttemptId}`,
      );
    },
    onError: (error) => {
      if (error instanceof CreateMemoryImportError) {
        toast.error(
          intl.formatMessage(translationMemoriesPageContentMessages.importAfterCreateFailed),
        );
        void queryClient.invalidateQueries({
          queryKey: ["translation-memories", organizationSlug],
        });
        pageStore.resetImportDialog();
        router.push(`/org/${organizationSlug}/translation-memories/${error.memoryId}`);
        return;
      }
      toast.error(error.message);
    },
  });

  const projectIdByExternalKey = useMemo(
    () => buildProjectIdByExternalKey(projectsQuery.data ?? []),
    [projectsQuery.data],
  );

  const listFilters = useMemo(
    () => pageStore.listFilters(useLiveProviderMemories),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- listFilters reads these from the store
    [pageStore, providerFilter, searchQuery, sourceFilter, syncFilter, useLiveProviderMemories],
  );

  const nativeMemoryRows = useMemo(
    () =>
      (nativeMemoriesQuery.data?.pages ?? []).flatMap((page) =>
        page.memories.map((memory) => mapMemoryToListRow(memory, projectIdByExternalKey, intl)),
      ),
    [intl, nativeMemoriesQuery.data?.pages, projectIdByExternalKey],
  );
  const persistedExternalMemoryRows = useMemo(
    () =>
      (persistedExternalMemoriesQuery.data?.pages ?? []).flatMap((page) =>
        page.memories.map((memory) => mapMemoryToListRow(memory, projectIdByExternalKey, intl)),
      ),
    [intl, persistedExternalMemoriesQuery.data?.pages, projectIdByExternalKey],
  );
  const loadedMemories = useMemo(
    () => [...nativeMemoryRows, ...persistedExternalMemoryRows, ...(liveMemoriesQuery.data ?? [])],
    [liveMemoriesQuery.data, nativeMemoryRows, persistedExternalMemoryRows],
  );
  const providerKinds = useMemo(() => {
    const kinds = new Set<string>();
    for (const memory of loadedMemories) {
      if (memory.externalProviderKind) {
        kinds.add(memory.externalProviderKind);
      }
    }
    return [...kinds].sort((left, right) =>
      providerLabel(left).localeCompare(providerLabel(right)),
    );
  }, [loadedMemories]);
  const hasExternalMemories = loadedMemories.some((memory) => memory.source === "external_tms");

  const nativeMemories = useMemo(
    () => filterMemoryListRows(nativeMemoryRows, listFilters),
    [listFilters, nativeMemoryRows],
  );
  const persistedExternalMemories = useMemo(
    () => filterMemoryListRows(persistedExternalMemoryRows, listFilters),
    [listFilters, persistedExternalMemoryRows],
  );
  const liveExternalMemories = useMemo(
    () => filterMemoryListRows(liveMemoriesQuery.data ?? [], listFilters),
    [listFilters, liveMemoriesQuery.data],
  );
  const externalMemories = useLiveProviderMemories
    ? liveExternalMemories
    : persistedExternalMemories;

  const nativeTotal = searchQuery.trim()
    ? nativeMemories.length
    : (nativeMemoriesQuery.data?.pages[0]?.total ?? nativeMemories.length);
  const externalTotal = useLiveProviderMemories
    ? liveExternalMemories.length
    : searchQuery.trim()
      ? persistedExternalMemories.length
      : (persistedExternalMemoriesQuery.data?.pages[0]?.total ?? persistedExternalMemories.length);
  const nativeQueryState = {
    isLoading: nativeMemoriesQuery.isLoading,
    isError: nativeMemoriesQuery.isError,
    isSuccess: nativeMemoriesQuery.isSuccess,
    error: nativeMemoriesQuery.error,
    refetch: () => {
      void nativeMemoriesQuery.refetch();
    },
  };
  const externalQueryState = useLiveProviderMemories
    ? {
        isLoading: Boolean(selectedExternalProjectId) && liveMemoriesQuery.isLoading,
        isError: liveMemoriesQuery.isError,
        isSuccess: !selectedExternalProjectId || liveMemoriesQuery.isSuccess,
        error: liveMemoriesQuery.error,
        refetch: () => {
          void liveMemoriesQuery.refetch();
        },
      }
    : {
        isLoading: persistedExternalMemoriesQuery.isLoading,
        isError: persistedExternalMemoriesQuery.isError,
        isSuccess: persistedExternalMemoriesQuery.isSuccess,
        error: persistedExternalMemoriesQuery.error,
        refetch: () => {
          void persistedExternalMemoriesQuery.refetch();
        },
      };

  const filterProjects = useMemo(
    () =>
      (projectsQuery.data ?? [])
        .map((project) => ({ id: project.id, name: project.name }))
        .toSorted((left, right) => left.name.localeCompare(right.name)),
    [projectsQuery.data],
  );

  const serverNativeTotal = nativeMemoriesQuery.data?.pages[0]?.total ?? 0;
  const serverExternalTotal = persistedExternalMemoriesQuery.data?.pages[0]?.total ?? 0;
  const hasLoadedMemories =
    loadedMemories.length > 0 ||
    (projectFilter !== "all" && (serverNativeTotal > 0 || serverExternalTotal > 0));

  const listsReady =
    (sourceFilter === "external_tms" || nativeQueryState.isSuccess) &&
    (sourceFilter === "native" || externalQueryState.isSuccess);
  const hasActiveFilters = pageStore.hasActiveFilters(useLiveProviderMemories);
  const showNoFilterMatches =
    listsReady && nativeMemories.length + externalMemories.length === 0 && hasActiveFilters;

  useEffect(() => {
    pageStore.resetProjectSelection();
  }, [organizationSlug, useLiveProviderMemories, pageStore]);

  const connectedCredentials = (credentialsQuery.data ?? []).filter(
    (credential) => credential.validationStatus === "connected",
  );
  const hasConnectedProvider = useLiveProviderMemories
    ? Boolean(activeTmsProvider)
    : credentialsQuery.isSuccess && connectedCredentials.length > 0;

  function submitCreateMemory() {
    const errors: { name?: string; importFile?: string } = {};
    const suggestedName = createForm.importFile
      ? suggestedMemoryNameFromFilename(createForm.importFile.name)
      : "";
    if (!createForm.name.trim() && !suggestedName) {
      errors.name = intl.formatMessage(translationMemoriesPageContentMessages.nameRequired);
    }
    if (!createForm.importFile) {
      errors.importFile = intl.formatMessage(
        translationMemoriesPageContentMessages.importFileRequired,
      );
    } else if (!memoryImportFormatFromFilename(createForm.importFile.name)) {
      errors.importFile = intl.formatMessage(
        translationMemoriesPageContentMessages.importFileInvalid,
      );
    }
    pageStore.setCreateErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    createMemory.mutate(createForm);
  }

  return (
    <>
      <TranslationMemoriesPageView
        organizationSlug={organizationSlug}
        nativeMemories={nativeMemories}
        externalMemories={externalMemories}
        nativeTotal={nativeTotal}
        externalTotal={externalTotal}
        nativeQuery={nativeQueryState}
        externalQuery={externalQueryState}
        allowCreateMemories={allowCreateMemories}
        hasConnectedProvider={hasConnectedProvider}
        useLiveProviderMemories={useLiveProviderMemories}
        connectedProviderKinds={
          useLiveProviderMemories && activeTmsProvider
            ? [activeTmsProvider.providerKind]
            : [...new Set(connectedCredentials.map((credential) => credential.providerKind))]
        }
        selectedExternalProjectId={selectedExternalProjectId}
        onSelectedExternalProjectIdChange={(value) => pageStore.setSelectedExternalProjectId(value)}
        searchQuery={searchQuery}
        onSearchQueryChange={(value) => pageStore.setSearchQuery(value)}
        sourceFilter={sourceFilter}
        onSourceFilterChange={(value) => pageStore.setSourceFilter(value)}
        projectFilter={projectFilter}
        onProjectFilterChange={(value) => pageStore.setProjectFilter(value)}
        projects={filterProjects}
        providerFilter={providerFilter}
        onProviderFilterChange={(value) => pageStore.setProviderFilter(value)}
        syncFilter={syncFilter}
        onSyncFilterChange={(value) => pageStore.setSyncFilter(value)}
        providerKinds={providerKinds}
        hasExternalMemories={hasExternalMemories}
        hasMemories={hasLoadedMemories}
        showNoFilterMatches={showNoFilterMatches}
        hasActiveFilters={hasActiveFilters}
        onClearFilters={() => pageStore.clearFilters()}
        nativeHasMore={Boolean(nativeMemoriesQuery.hasNextPage)}
        nativeIsLoadingMore={nativeMemoriesQuery.isFetchingNextPage}
        onNativeLoadMore={() => {
          void nativeMemoriesQuery.fetchNextPage();
        }}
        externalHasMore={
          useLiveProviderMemories ? false : Boolean(persistedExternalMemoriesQuery.hasNextPage)
        }
        externalIsLoadingMore={persistedExternalMemoriesQuery.isFetchingNextPage}
        onExternalLoadMore={() => {
          void persistedExternalMemoriesQuery.fetchNextPage();
        }}
        importDialogOpen={pageStore.importDialogOpen}
        onImportDialogOpenChange={(open) => {
          if (open) pageStore.openImportDialog();
          else pageStore.closeDialog("import");
        }}
        createForm={createForm}
        onCreateFormChange={(form) => pageStore.setCreateForm(form)}
        createErrors={createErrors}
        isCreating={createMemory.isPending}
        onSubmitCreateMemory={submitCreateMemory}
        onCreateMemory={() => pageStore.openCreateDialog()}
        onImportMemory={() => pageStore.openImportDialog()}
        onRenameMemory={(memory) =>
          pageStore.openEditDialog({
            id: memory.id,
            name: memory.name,
            description: memory.descriptionValue,
            sourceLocales: memory.sourceLocales,
            sourceLocale: memory.sourceLocale,
            targetLocales: memory.targetLocales,
          })
        }
        onDeleteMemory={(memory) =>
          pageStore.openDeleteDialog({
            id: memory.id,
            name: memory.name,
            entryCount: memory.segmentCount ?? 0,
          })
        }
      />
      <CreateMemoryDialog
        organizationSlug={organizationSlug}
        open={pageStore.createDialogOpen}
        onClose={() => pageStore.closeDialog("create")}
        onCreated={(memoryId) =>
          router.push(`/org/${organizationSlug}/translation-memories/${memoryId}`)
        }
        onImportFile={() => pageStore.openImportDialog()}
      />
      <MemoryDetailsDialog
        organizationSlug={organizationSlug}
        memory={pageStore.editingMemory}
        onClose={() => pageStore.closeDialog("edit")}
      />
      <DeleteMemoryDialog
        organizationSlug={organizationSlug}
        memory={pageStore.deletingMemory}
        onClose={() => pageStore.closeDialog("delete")}
      />
    </>
  );
});
