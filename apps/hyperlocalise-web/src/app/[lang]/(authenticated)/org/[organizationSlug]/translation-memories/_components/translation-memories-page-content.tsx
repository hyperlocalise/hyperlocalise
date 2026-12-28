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
import { useEffect, useMemo, useState } from "react";
import { observer } from "mobx-react-lite";
import { useSearchParams } from "next/navigation";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFileProgress } from "@/hooks/use-file-progress";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { apiClient } from "@/lib/api-client-instance";
import { fetchReportingSent, type SentBytes } from "@/lib/file-storage/fetch-reporting-sent";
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

import { useExternalTmsEnabled } from "@/components/app-shell/store/app-shell-store-context";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { isLiveProviderMemoryId } from "@/lib/providers/jobs/tms-provider-resource-id";
import { TmsProviderGroupIcon } from "@/lib/providers/shared/tms-provider-group-icon";
import {
  providerLabel,
  type MemoryCreateForm,
  type MemoryLibraryFilters,
  type MemoryListLinks,
} from "@/packages/memories/browsing-memories/memory-list";
import { TranslationMemoriesPageView } from "@/packages/memories/browsing-memories/translation-memories-page-view";

import { useActiveTmsProvider } from "../../_hooks/use-active-tms-provider";
import { useTmsLiveProjects } from "../../_hooks/use-tms-live-projects";

import { buildMemoryDialogHref } from "./memory-page-dialog-url";
import { WorkspaceCreateMemoryDialog } from "./workspace-create-memory-dialog";
import { WorkspaceDeleteMemoryDialog } from "./workspace-delete-memory-dialog";
import { WorkspaceMemoryDetailsDialog } from "./workspace-memory-details-dialog";
import { readMemoryAddressFilters } from "./memory-list-url-state";
import {
  TranslationMemoriesPageStoreProvider,
  useTranslationMemoriesPageStore,
} from "../store/translation-memories-store-context";
import { translationMemoriesPageContentMessages } from "./translation-memories-page-content.messages";
import { useMemoryLibrary } from "./use-memory-library";

/** The same list on every render while the projects load. */
const NO_PROJECTS: never[] = [];

class CreateMemoryImportError extends Error {
  memoryId: string;

  constructor(memoryId: string, message: string) {
    super(message);
    this.name = "CreateMemoryImportError";
    this.memoryId = memoryId;
  }
}

const projectsQueryKey = (organizationSlug: string) => [
  "translation-memory-projects",
  organizationSlug,
];
const credentialsQueryKey = (organizationSlug: string) => [
  "translation-memory-credentials",
  organizationSlug,
];

const memoryKey = (memory: { id: string }) => memory.id;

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
  const externalTmsEnabled = useExternalTmsEnabled();
  // A link with other filters is another list: it must not bring back what this one showed.
  const [listName] = useState(() => `memories ${JSON.stringify(pageStore.filters)}`);
  useKeptFilters(listName, pageStore.filters, (kept) => pageStore.changeFilters(kept));
  const activeTmsProviderQuery = useActiveTmsProvider(organizationSlug);
  const liveProviderKind = activeTmsProviderQuery.data?.providerKind ?? null;
  const useLiveProviderMemories = liveProviderKind !== null;
  const allowCreateMemories = canCreateMemories;
  useOpenCreateFromUrl(() => pageStore.openCreateDialog(), { ready: allowCreateMemories });
  // A link can still ask for memories of a TMS. Without access only the workspace's own are listed.
  const libraryFilters = useMemo<MemoryLibraryFilters>(
    () =>
      externalTmsEnabled
        ? pageStore.filters
        : {
            ...pageStore.filters,
            sourceFilter: "native",
            providerFilter: "all",
            syncFilter: "all",
            tmsProjectFilter: "",
          },
    [externalTmsEnabled, pageStore.filters],
  );
  const hasActiveFilters = externalTmsEnabled
    ? pageStore.hasActiveFilters(useLiveProviderMemories)
    : libraryFilters.searchQuery.trim() !== "" ||
      libraryFilters.projectFilter !== "all" ||
      libraryFilters.accessFilter !== "all" ||
      libraryFilters.draftsOnly;
  const createForm = pageStore.createForm;
  const createErrors = pageStore.createErrors;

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
            intl.formatMessage(translationMemoriesPageContentMessages.loadProjectsFailed),
          ),
          { cause: error },
        );
      }
    },
  });

  const credentialsQuery = useQuery({
    queryKey: credentialsQueryKey(organizationSlug),
    enabled: externalTmsEnabled && !useLiveProviderMemories,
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

  const library = useMemoryLibrary({
    organizationSlug,
    filters: libraryFilters,
    projects: projectsQuery.data ?? NO_PROJECTS,
    liveProvider: liveProviderKind,
    nativeOnly: !externalTmsEnabled,
    ready: !activeTmsProviderQuery.isLoading,
  });

  const createFailure = useFailureNotice();
  const savedMark = useDoneMark();
  const deletedRow = useRemovedRow(library.memories, memoryKey);
  const importProgress = useFileProgress<File | null>();
  const createMemoryFromFile = async (values: MemoryCreateForm, onSent: SentBytes) => {
    const file = values.importFile;
    if (!file) {
      throw new Error(
        intl.formatMessage(translationMemoriesPageContentMessages.importFileRequired),
      );
    }
    const name = values.name.trim() || suggestedMemoryNameFromFilename(file.name);
    const format = memoryImportFormatFromFilename(file.name);
    if (!format) {
      throw new Error(intl.formatMessage(translationMemoriesPageContentMessages.importFileInvalid));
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
      uploaded = await fetchReportingSent(onSent)(upload.upload.url, {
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
  };
  const createMemory = useMutation({
    onMutate: createFailure.clear,
    mutationFn: (values: MemoryCreateForm) =>
      importProgress.track(values.importFile, (onSent) => createMemoryFromFile(values, onSent)),
    onSuccess: async ({ memoryId, importAttemptId }) => {
      await queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] });
      pageStore.resetImportDialog();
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
      createFailure.show(error.message);
    },
  });

  const filterProjects = useMemo(
    () =>
      (projectsQuery.data ?? [])
        .map((project) => ({ id: project.id, name: project.name }))
        .toSorted((left, right) => left.name.localeCompare(right.name)),
    [projectsQuery.data],
  );

  const tmsProjectsQuery = useTmsLiveProjects(organizationSlug, {
    enabled: useLiveProviderMemories,
  });
  const tmsProjects = useLiveProviderMemories
    ? {
        options: (tmsProjectsQuery.data ?? []).flatMap(({ isActive, externalProjectId, name }) =>
          isActive !== false && externalProjectId ? [{ id: externalProjectId, name }] : [],
        ),
        loading: tmsProjectsQuery.isLoading,
      }
    : null;

  useEffect(() => {
    pageStore.resetProjectSelection();
  }, [organizationSlug, useLiveProviderMemories, pageStore]);

  const connectedCredentials = (credentialsQuery.data ?? []).filter(
    (credential) => credential.validationStatus === "connected",
  );
  const hasConnectedProvider =
    useLiveProviderMemories || (credentialsQuery.isSuccess && connectedCredentials.length > 0);

  // A provider stays on offer while the filters hide its memories, or when it is the filter itself.
  const { providerFilter } = libraryFilters;
  const providerKinds = liveProviderKind
    ? [liveProviderKind]
    : [
        ...new Set([
          ...connectedCredentials.map((credential) => credential.providerKind),
          ...library.memories.flatMap((memory) => memory.externalProviderKind ?? []),
          ...(providerFilter === "all" ? [] : [providerFilter]),
        ]),
      ].toSorted((left, right) => providerLabel(left).localeCompare(providerLabel(right)));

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

  const memoryHref = (memoryId: string) =>
    `/org/${organizationSlug}/translation-memories/${memoryId}`;
  const links: MemoryListLinks = {
    memory: ({ memoryId, children }) =>
      children ? (
        // Opening a live memory asks its TMS, so only stored ones load ahead.
        <OrgNavLink href={memoryHref(memoryId)} prefetch={!isLiveProviderMemoryId(memoryId)}>
          {children}
        </OrgNavLink>
      ) : (
        <OrgNavLink href={memoryHref(memoryId)} />
      ),
    exportMemory: (memoryId) => (
      <OrgNavLink href={buildMemoryDialogHref(organizationSlug, memoryId, "export")} />
    ),
    importHistory: (memoryId) => (
      <OrgNavLink href={buildMemoryDialogHref(organizationSlug, memoryId, "import-history")} />
    ),
    project: ({ projectId, className }) => (
      <OrgNavLink
        href={`/org/${organizationSlug}/projects/${projectId}`}
        prefetch
        className={className}
      />
    ),
  };

  return (
    <>
      <TranslationMemoriesPageView
        links={links}
        renderProviderIcon={(providerKind) => <TmsProviderGroupIcon providerKind={providerKind} />}
        memories={deletedRow.rows}
        markAt={(memoryId) => deletedRow.markAt(memoryId) ?? savedMark.markAt(memoryId)}
        isDeleted={(memoryId) => deletedRow.markAt(memoryId) !== null}
        query={library.query}
        hasMore={library.hasMore}
        isLoadingMore={library.isLoadingMore}
        onLoadMore={library.loadMore}
        sourceCounts={library.sourceCounts}
        totals={library.totals}
        filters={libraryFilters}
        onFiltersChange={(changes) => pageStore.changeFilters(changes)}
        onClearFilters={() => pageStore.clearFilters()}
        hasActiveFilters={hasActiveFilters}
        projects={filterProjects}
        tmsProjects={tmsProjects}
        providerKinds={providerKinds}
        allowCreateMemories={allowCreateMemories}
        externalTmsEnabled={externalTmsEnabled}
        hasConnectedProvider={hasConnectedProvider}
        liveProviderKind={liveProviderKind}
        needsTmsProject={library.needsTmsProject}
        importDialogOpen={pageStore.importDialogOpen}
        onImportDialogOpenChange={(open) => {
          createFailure.clear();
          if (open) pageStore.openImportDialog();
          else pageStore.closeDialog("import");
        }}
        createForm={createForm}
        onCreateFormChange={(form) => pageStore.setCreateForm(form)}
        createErrors={createErrors}
        createFailure={createFailure.notice}
        isCreating={createMemory.isPending}
        importProgress={importProgress.progress.get(createForm.importFile)}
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
      <WorkspaceCreateMemoryDialog
        organizationSlug={organizationSlug}
        open={pageStore.createDialogOpen}
        onClose={() => pageStore.closeDialog("create")}
        onCreated={(memoryId) =>
          router.push(`/org/${organizationSlug}/translation-memories/${memoryId}`)
        }
        onImportFile={() => pageStore.openImportDialog()}
      />
      <WorkspaceMemoryDetailsDialog
        organizationSlug={organizationSlug}
        memory={pageStore.editingMemory}
        onSaved={(memoryId) => savedMark.show(intl.formatMessage(doneMarkMessages.saved), memoryId)}
        onClose={() => pageStore.closeDialog("edit")}
      />
      <WorkspaceDeleteMemoryDialog
        organizationSlug={organizationSlug}
        memory={pageStore.deletingMemory}
        onDeleted={(memoryId) => {
          const memory = library.memories.find(({ id }) => id === memoryId);
          if (memory) deletedRow.remove(memory, intl.formatMessage(doneMarkMessages.deleted));
        }}
        onClose={() => pageStore.closeDialog("delete")}
      />
    </>
  );
});
