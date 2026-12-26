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
import { useState } from "react";
import { observer } from "mobx-react-lite";
import { useRouter } from "next/navigation";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { ColumnsIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useSelectionResult } from "@/components/ui/selection-result";

import type { MemoryProjectRecord } from "@/api/routes/memory/memory.schema";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { TypographyP } from "@/components/ui/typography";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { parseLiveProviderMemoryId } from "@/lib/providers/jobs/tms-provider-resource-id";
import {
  fetchTranslationMemory,
  translationMemoryQueryKey,
} from "@/lib/memory/translation-memory-query";
import { providerLabel } from "@/packages/memories/browsing-memories/memory-list";
import {
  ProviderMemoryEntries,
  ProviderMemoryStatus,
} from "@/packages/memories/refreshing-memories/provider-memory-status";
import {
  MemoryHeader,
  UnreadMemoryHeader,
  type MemoryHeaderDialog,
} from "@/packages/memories/viewing-memories/memory-header";

import { WorkspaceDeleteMemoryDialog } from "../../_components/workspace-delete-memory-dialog";
import { WorkspaceMemoryDetailsDialog } from "../../_components/workspace-memory-details-dialog";
import { useOpenMemoryDialogFromUrl } from "../../_components/memory-page-dialog-url";
import { canReadAgain, memoryErrorStatus, memoryFreshness } from "./memory-freshness";
import { memoryImportAttemptsQueryKey } from "./memory-import-attempts";
import { TM_ENTRY_SEARCH_QUERY_KEY } from "./tm-entry-search";
import { tmEntryReviewSummaryQueryKey } from "./tm-entry-review";
import { WorkspaceAddMemoryEntryDialog } from "./workspace-add-memory-entry-dialog";
import { WorkspaceExportMemoryDialog } from "./workspace-export-memory-dialog";
import { WorkspaceImportMemoryDialog } from "./workspace-import-memory-dialog";
import { WorkspaceMemoryCleanupSubmenu } from "./workspace-memory-cleanup-submenu";
import { WorkspaceMemoryEntries } from "./workspace-memory-entries";
import { WorkspaceMemoryImportHistory } from "./workspace-memory-import-history";
import { WorkspaceReplaceInMemoryDialog } from "./workspace-replace-in-memory-dialog";
import {
  tmProjectsQueryKey,
  WorkspaceMemoryProjectsDialog,
} from "./workspace-memory-projects-dialog";
import { translationMemoryDetailPageContentMessages as messages } from "./translation-memory-detail-page-content.messages";
import { newTmEntryLocales } from "../store/translation-memory-detail-store";
import {
  TranslationMemoryDetailStoreProvider,
  useTranslationMemoryDetailStore,
} from "../store/translation-memory-detail-store-context";

export function TranslationMemoryDetailPageContent({
  organizationSlug,
  memoryId,
  canManageIntegrations = false,
}: {
  organizationSlug: string;
  memoryId: string;
  /** Whether the person may connect a TMS again. */
  canManageIntegrations?: boolean;
}) {
  return (
    <TranslationMemoryDetailStoreProvider key={`${organizationSlug}/${memoryId}`}>
      <TranslationMemoryDetailPageContentView
        organizationSlug={organizationSlug}
        memoryId={memoryId}
        canManageIntegrations={canManageIntegrations}
      />
    </TranslationMemoryDetailStoreProvider>
  );
}

const TranslationMemoryDetailPageContentView = observer(
  function TranslationMemoryDetailPageContentView({
    organizationSlug,
    memoryId,
    canManageIntegrations,
  }: {
    organizationSlug: string;
    memoryId: string;
    canManageIntegrations: boolean;
  }) {
    const intl = useIntl();
    const queryClient = useQueryClient();
    const router = useRouter();
    const { client: goSvcClient } = useGoSvcClient();
    const pageStore = useTranslationMemoryDetailStore();
    const headerMark = useDoneMark();
    const entriesResult = useSelectionResult();

    const memoryQuery = useQuery({
      queryKey: translationMemoryQueryKey(organizationSlug, memoryId),
      queryFn: ({ signal }) =>
        fetchTranslationMemory({
          client: goSvcClient,
          organizationSlug,
          memoryId,
          signal,
          fallbackMessage: intl.formatMessage(messages.loadMemoryFailed),
        }),
      retry: (failures, error) => canReadAgain(error) && failures < 3,
    });
    // The query forgets why it failed while it tries again, and the page would jump.
    const [retriedError, setRetriedError] = useState<Error | null>(null);

    const attachedProjectsQuery = useQuery({
      queryKey: tmProjectsQueryKey(organizationSlug, memoryId),
      enabled: !parseLiveProviderMemoryId(memoryId),
      queryFn: async () => {
        try {
          const body = await goSvcClient.memory.projects.list(organizationSlug, memoryId);
          return body.projects as MemoryProjectRecord[];
        } catch (error) {
          throw new Error(
            goSvcErrorMessage(error, intl.formatMessage(messages.loadProjectsFailed)),
            {
              cause: error,
            },
          );
        }
      },
    });

    const invalidateEntries = () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: [TM_ENTRY_SEARCH_QUERY_KEY, organizationSlug, memoryId],
        }),
        queryClient.invalidateQueries({
          queryKey: tmEntryReviewSummaryQueryKey(organizationSlug, memoryId),
        }),
      ]);
    const invalidateImports = () =>
      queryClient.invalidateQueries({
        queryKey: memoryImportAttemptsQueryKey(organizationSlug, memoryId),
      });
    const deleteEntry = useMutation({
      mutationFn: async (entryId: string) => {
        try {
          await goSvcClient.memory.entries.delete(organizationSlug, memoryId, entryId);
        } catch (error) {
          throw new Error(
            goSvcErrorMessage(error, intl.formatMessage(messages.deleteEntryFailed)),
            {
              cause: error,
            },
          );
        }
      },
    });

    const memory = memoryQuery.data;
    const liveMemory = parseLiveProviderMemoryId(memoryId);
    const readError = memoryQuery.error ?? (memoryQuery.isFetching ? retriedError : null);
    const canEdit = memory?.capabilities?.edit.allowed ?? false;
    const alignHref = `/org/${organizationSlug}/translation-memories/${memoryId}/align`;
    const settingsHref = `/org/${organizationSlug}/translation-memories/${memoryId}/settings`;
    const canFindReplace = memory?.capabilities?.bulk_mutation?.allowed ?? false;
    // A live provider memory has no stored entries to select.
    const canExport = (memory?.capabilities?.export?.allowed ?? false) && !liveMemory;
    const canReview = memory?.capabilities?.review.allowed ?? false;
    const canDeleteMemory = memory?.capabilities?.delete.allowed ?? false;
    const projectCount = attachedProjectsQuery.data?.length ?? memory?.projectCount ?? 0;
    useOpenMemoryDialogFromUrl((dialog) => pageStore.openDialog(dialog), {
      ready: Boolean(memory),
    });

    const providerKind = memory?.externalProviderKind ?? liveMemory?.providerKind;
    const provider = providerKind ? providerLabel(providerKind) : null;
    const listLink = <OrgNavLink href={`/org/${organizationSlug}/translation-memories`} />;
    const providerStatus = provider ? (
      <ProviderMemoryStatus
        provider={provider}
        externalUrl={memory?.externalUrl ?? null}
        freshness={memoryFreshness({
          isLive: liveMemory !== null,
          memory,
          query: { dataUpdatedAt: memoryQuery.dataUpdatedAt, error: readError },
        })}
        onRefresh={
          liveMemory
            ? async () => {
                setRetriedError(memoryQuery.error);
                await memoryQuery.refetch({ throwOnError: true });
              }
            : undefined
        }
        reconnectLink={
          canManageIntegrations ? (
            <OrgNavLink href={`/org/${organizationSlug}/integrations`} />
          ) : undefined
        }
      />
    ) : null;

    if (memoryQuery.isLoading && !readError) {
      return (
        <Box paddingY="4u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.loading} />
          </TypographyP>
        </Box>
      );
    }
    if (!memory && liveMemory && memoryErrorStatus(readError) !== 404) {
      return (
        <Box
          tagName="main"
          centered
          width="full"
          maxWidth="wide"
          display="flex"
          flexDirection="column"
          spacing="3u"
          data-testid="page-translation-memory"
        >
          <UnreadMemoryHeader listLink={listLink} />
          {providerStatus}
        </Box>
      );
    }
    if (!memory) {
      return (
        <Box paddingY="4u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.notFound} />
          </TypographyP>
        </Box>
      );
    }

    const openAddEntry = () =>
      pageStore.openAddEntry(
        newTmEntryLocales({
          sourceLocale: memory.sourceLocale,
          localeCoverage: memory.localeCoverage,
          projects: attachedProjectsQuery.data ?? [],
        }),
      );
    const openDialog = (dialog: MemoryHeaderDialog) => {
      if (dialog === "add-entry") openAddEntry();
      else pageStore.openDialog(dialog);
    };

    return (
      <main
        className="mx-auto flex w-full max-w-6xl flex-col gap-6"
        data-testid="page-translation-memory"
      >
        <Box tagName="section" display="grid" spacing="1.5u">
          <MemoryHeader
            memory={{
              name: memory.name,
              description: memory.description,
              isExternal: memory.source !== "native",
              isLive: liveMemory !== null,
              entryCount: liveMemory ? memory.segmentCount : (memory.segmentCount ?? 0),
              projectCount,
              localeCoverage: memory.localeCoverage,
            }}
            can={{ edit: canEdit, replace: canFindReplace, delete: canDeleteMemory }}
            links={{
              list: listLink,
              align: <OrgNavLink href={alignHref} />,
              analysis: (
                <OrgNavLink
                  href={`/org/${organizationSlug}/translation-memories/${memoryId}/analysis`}
                />
              ),
              settings: <OrgNavLink href={settingsHref} />,
            }}
            cleanup={
              <WorkspaceMemoryCleanupSubmenu
                organizationSlug={organizationSlug}
                memoryId={memoryId}
                store={pageStore}
                canReview={canReview}
                canDelete={canEdit}
              />
            }
            doneMarks={{
              details: headerMark.markAt("details"),
              projects: headerMark.markAt("projects"),
              addEntry: headerMark.labelAt("add-entry"),
            }}
            onOpenDialog={openDialog}
          />
          {providerStatus}
          <WorkspaceMemoryImportHistory
            organizationSlug={organizationSlug}
            memoryId={memoryId}
            open={pageStore.dialog === "import-history"}
            onOpenChange={(open) => {
              if (open) pageStore.openDialog("import-history");
              else pageStore.closeDialog("import-history");
            }}
          />
          <WorkspaceImportMemoryDialog
            organizationSlug={organizationSlug}
            memoryId={memoryId}
            open={canEdit && pageStore.dialog === "import"}
            onImported={() => Promise.all([invalidateEntries(), invalidateImports()])}
            onClose={() => pageStore.closeDialog("import")}
          />
          <WorkspaceExportMemoryDialog
            organizationSlug={organizationSlug}
            memoryId={memoryId}
            localeCoverage={memory.localeCoverage}
            open={pageStore.dialog === "export"}
            onClose={() => pageStore.closeDialog("export")}
          />
        </Box>

        {liveMemory && provider ? (
          <ProviderMemoryEntries provider={provider} />
        ) : (
          <WorkspaceMemoryEntries
            organizationSlug={organizationSlug}
            memoryId={memoryId}
            localeCoverage={memory.localeCoverage}
            projects={attachedProjectsQuery.data}
            entryCount={memory.segmentCount}
            canEdit={canEdit}
            canReview={canReview}
            canBulkDelete={canEdit}
            canExport={canExport}
            result={entriesResult}
            onDeleteEntry={(entryId) => deleteEntry.mutateAsync(entryId)}
            emptyActions={
              canEdit ? (
                <>
                  <Button type="button" variant="outline" size="sm" onClick={openAddEntry}>
                    <FormattedMessage {...messages.addEntry} />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => pageStore.openDialog("import")}
                  >
                    <UploadSimpleIcon className="size-4" />
                    <FormattedMessage {...messages.importTmxAction} />
                  </Button>
                  <Button size="sm" variant="outline" render={<OrgNavLink href={alignHref} />}>
                    <ColumnsIcon className="size-4" />
                    <FormattedMessage {...messages.alignAction} />
                  </Button>
                </>
              ) : null
            }
          />
        )}

        {pageStore.dialog === "find-replace" ? (
          <WorkspaceReplaceInMemoryDialog
            organizationSlug={organizationSlug}
            memoryId={memoryId}
            localeCoverage={memory.localeCoverage}
            onChanged={invalidateEntries}
            onReplaced={entriesResult.show}
            onClose={() => pageStore.closeDialog("find-replace")}
          />
        ) : null}

        <WorkspaceAddMemoryEntryDialog
          organizationSlug={organizationSlug}
          memoryId={memoryId}
          localeCoverage={memory.localeCoverage}
          canReview={canReview}
          onAdded={async () => {
            await invalidateEntries();
            headerMark.show(intl.formatMessage(doneMarkMessages.added), "add-entry");
          }}
        />

        <WorkspaceMemoryDetailsDialog
          organizationSlug={organizationSlug}
          memory={
            pageStore.dialog === "details"
              ? {
                  ...memory,
                  sourceLocales: memory.sourceLocales ?? [],
                  sourceLocale: memory.sourceLocale ?? null,
                  targetLocales: memory.targetLocales ?? [],
                }
              : null
          }
          onSaved={() => headerMark.show(intl.formatMessage(doneMarkMessages.saved), "details")}
          onClose={() => pageStore.closeDialog("details")}
        />
        <WorkspaceDeleteMemoryDialog
          organizationSlug={organizationSlug}
          memory={
            pageStore.dialog === "delete"
              ? { id: memory.id, name: memory.name, entryCount: memory.segmentCount ?? 0 }
              : null
          }
          onClose={() => pageStore.closeDialog("delete")}
          onDeleted={() => {
            // oxlint-disable-next-line hyperlocalise/no-success-toast -- The page closes with it.
            toast.success(intl.formatMessage(messages.memoryDeleted));
            router.push(`/org/${organizationSlug}/translation-memories`);
          }}
        />

        <WorkspaceMemoryProjectsDialog
          organizationSlug={organizationSlug}
          memory={memory}
          canEdit={canEdit}
          open={pageStore.dialog === "projects"}
          onOpenChange={(open) => {
            if (!open) pageStore.closeDialog("projects");
          }}
          onSaved={() => headerMark.show(intl.formatMessage(doneMarkMessages.saved), "projects")}
        />
      </main>
    );
  },
);
