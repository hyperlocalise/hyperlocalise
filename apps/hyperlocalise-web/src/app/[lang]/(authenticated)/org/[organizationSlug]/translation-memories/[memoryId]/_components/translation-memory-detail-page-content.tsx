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
import { List } from "@/components/ui/list";
import { PageHeader } from "@/components/ui/page-header";
import { useRef } from "react";
import { observer } from "mobx-react-lite";
import { useRouter } from "next/navigation";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import {
  ChartBarIcon,
  ClockIcon,
  ColumnsIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  FolderSimpleIcon,
  GearIcon,
  MagnifyingGlassIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import type { MemoryProjectRecord } from "@/api/routes/memory/memory.schema";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Text, TypographyP } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { parseLiveProviderMemoryId } from "@/lib/providers/jobs/tms-provider-resource-id";
import {
  fetchTranslationMemory,
  translationMemoryQueryKey,
} from "@/lib/memory/translation-memory-query";

import { DeleteMemoryDialog } from "../../_components/delete-memory-dialog";
import { MemoryDetailsDialog } from "../../_components/memory-details-dialog";
import { useOpenMemoryDialogFromUrl } from "../../_components/memory-page-dialog-url";
import { TmAddEntryDialog } from "./tm-add-entry-dialog";
import { TmEntryCleanupSubmenu } from "./tm-entry-cleanup-menu";
import { TmEntryExplorer } from "./tm-entry-explorer";
import { TmFindReplaceDialog } from "./tm-find-replace-dialog";
import { TmImportHistory, tmImportAttemptsQueryKey } from "./tm-import-history";
import { TmImportExportPanel } from "./tm-import-export-panel";
import { TM_ENTRY_SEARCH_QUERY_KEY } from "./tm-entry-search";
import { tmEntryReviewSummaryQueryKey } from "./tm-entry-review";
import { TmProjectsDialog, tmProjectsQueryKey } from "./tm-projects-dialog";
import {
  providerSyncStatus,
  TmProviderBanner,
  TmProviderEntries,
  useMemoryProviderName,
} from "./tm-provider-banner";
import { tmProviderBannerMessages as providerMessages } from "./tm-provider-banner.messages";
import { translationMemoryDetailPageContentMessages as messages } from "./translation-memory-detail-page-content.messages";
import { newTmEntryLocales } from "../store/translation-memory-detail-store";
import {
  TranslationMemoryDetailStoreProvider,
  useTranslationMemoryDetailStore,
} from "../store/translation-memory-detail-store-context";

function memoryErrorStatus(error: Error | null) {
  return error?.cause instanceof GoSvcClientError ? error.cause.status : null;
}

export function TranslationMemoryDetailPageContent({
  organizationSlug,
  memoryId,
  canManageIntegrations = false,
}: {
  organizationSlug: string;
  memoryId: string;
  /** Whether the person may change the workspace's integrations. */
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
    const importActionRef = useRef<(() => void) | null>(null);
    const exportActionRef = useRef<(() => void) | null>(null);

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
    });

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
        queryKey: tmImportAttemptsQueryKey(organizationSlug, memoryId),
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
      onSuccess: async () => {
        await invalidateEntries();
        toast.success(intl.formatMessage(messages.entryDeleted));
      },
      onError: (error) => toast.error(error.message),
    });

    const memory = memoryQuery.data;
    const isLiveProviderMemory = Boolean(parseLiveProviderMemoryId(memoryId));
    const canEdit = memory?.capabilities?.edit.allowed ?? false;
    const alignHref = `/org/${organizationSlug}/translation-memories/${memoryId}/align`;
    const analysisHref = `/org/${organizationSlug}/translation-memories/${memoryId}/analysis`;
    const settingsHref = `/org/${organizationSlug}/translation-memories/${memoryId}/settings`;
    const canFindReplace = memory?.capabilities?.bulk_mutation?.allowed ?? false;
    // A live provider memory has no stored entries to select.
    const canExport =
      (memory?.capabilities?.export?.allowed ?? false) && !parseLiveProviderMemoryId(memoryId);
    const canReview = memory?.capabilities?.review.allowed ?? false;
    const canDeleteMemory = memory?.capabilities?.delete.allowed ?? false;
    const projectCount = attachedProjectsQuery.data?.length ?? memory?.projectCount ?? 0;
    useOpenMemoryDialogFromUrl(
      (dialog) => {
        if (dialog === "import-history") pageStore.openDialog("import-history");
        else exportActionRef.current?.();
      },
      { ready: Boolean(memory) },
    );

    const providerName = useMemoryProviderName(memoryId, memory);
    const isMissing = memoryErrorStatus(memoryQuery.error) === 404;
    const providerBanner =
      (isLiveProviderMemory && !isMissing) || memory?.source === "external_tms" ? (
        <TmProviderBanner
          organizationSlug={organizationSlug}
          memoryId={memoryId}
          provider={providerName}
          externalUrl={memory?.externalUrl ?? null}
          status={providerSyncStatus({ isLive: isLiveProviderMemory, memory, query: memoryQuery })}
          canReconnect={canManageIntegrations}
          refreshing={memoryQuery.isFetching}
        />
      ) : null;

    if (memoryQuery.isLoading) {
      return (
        <Box paddingY="4u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.loading} />
          </TypographyP>
        </Box>
      );
    }
    if (!memory && providerBanner) {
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
          <PageHeader
            titleVisibility="visible"
            back={{
              label: <FormattedMessage {...messages.backToList} />,
              link: <OrgNavLink href={`/org/${organizationSlug}/translation-memories`} />,
            }}
            title={<FormattedMessage {...providerMessages.fallbackTitle} />}
          />
          {providerBanner}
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

    return (
      <main
        className="mx-auto flex w-full max-w-6xl flex-col gap-6"
        data-testid="page-translation-memory"
      >
        <Box tagName="section" display="grid" spacing="1.5u">
          <PageHeader
            titleVisibility="visible"
            back={{
              label: <FormattedMessage {...messages.backToList} />,
              link: <OrgNavLink href={`/org/${organizationSlug}/translation-memories`} />,
            }}
            title={memory.name}
            badge={
              <Badge intent="neutral" appearance="muted">
                {memory.source === "native" ? (
                  <FormattedMessage {...messages.sourceWorkspace} />
                ) : (
                  <FormattedMessage {...messages.sourceProvider} />
                )}
              </Badge>
            }
            description={memory.description}
            meta={
              <>
                <Text tagName="span" size="inherit">
                  <FormattedMessage
                    {...messages.entryCount}
                    values={{ count: memory.segmentCount ?? 0 }}
                  />
                </Text>
                <Text tagName="span" size="inherit" aria-hidden="true">
                  ·
                </Text>
                {memory.localeCoverage.length > 0 ? (
                  <Popover>
                    <PopoverTrigger render={<Button type="button" variant="link" tone="muted" />}>
                      <FormattedMessage
                        {...messages.languageCount}
                        values={{ count: memory.localeCoverage.length }}
                      />
                    </PopoverTrigger>
                    <PopoverContent align="start" width="lg" spacing="1u">
                      <TypographyP size="small" weight="medium">
                        <FormattedMessage {...messages.languagesTitle} />
                      </TypographyP>
                      <List direction="row" spacing="1u">
                        {memory.localeCoverage.map((locale) => (
                          <Box tagName="li" key={locale}>
                            <Tooltip>
                              <TooltipTrigger
                                render={<Badge intent="neutral" appearance="muted" />}
                              >
                                {intl.formatDisplayName(locale, { type: "language" }) ?? locale}
                              </TooltipTrigger>
                              <TooltipContent>{locale}</TooltipContent>
                            </Tooltip>
                          </Box>
                        ))}
                      </List>
                    </PopoverContent>
                  </Popover>
                ) : (
                  <Text tagName="span" size="inherit">
                    <FormattedMessage {...messages.noLocaleCoverage} />
                  </Text>
                )}
                {!isLiveProviderMemory ? (
                  <>
                    <Text tagName="span" size="inherit" aria-hidden="true">
                      ·
                    </Text>
                    <Button
                      type="button"
                      variant="link"
                      tone="muted"
                      onClick={() => pageStore.openDialog("projects")}
                    >
                      <FormattedMessage
                        {...messages.projectUsageCount}
                        values={{ count: projectCount }}
                      />
                    </Button>
                  </>
                ) : null}
              </>
            }
            actions={
              <>
                {" "}
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        type="button"
                        variant="pill"
                        size="icon-sm"
                        aria-label={intl.formatMessage(messages.moreActions)}
                      />
                    }
                  >
                    <DotsThreeIcon className="size-4" weight="bold" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" minWidth="xs">
                    {canEdit ? (
                      <DropdownMenuItem onClick={() => pageStore.openDialog("details")}>
                        <PencilSimpleIcon className="size-4" />
                        <FormattedMessage {...messages.editDetails} />
                      </DropdownMenuItem>
                    ) : null}
                    {canEdit ? (
                      <>
                        <DropdownMenuItem onClick={() => importActionRef.current?.()}>
                          <UploadSimpleIcon className="size-4" />
                          <FormattedMessage {...messages.importAction} />
                        </DropdownMenuItem>
                        <DropdownMenuItem render={<OrgNavLink href={alignHref} />}>
                          <ColumnsIcon className="size-4" />
                          <FormattedMessage {...messages.alignAction} />
                        </DropdownMenuItem>
                      </>
                    ) : null}
                    {canFindReplace ? (
                      <DropdownMenuItem onClick={() => pageStore.openDialog("find-replace")}>
                        <MagnifyingGlassIcon className="size-4" />
                        <FormattedMessage {...messages.findReplaceAction} />
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem onClick={() => exportActionRef.current?.()}>
                      <DownloadSimpleIcon className="size-4" />
                      <FormattedMessage {...messages.exportAction} />
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => pageStore.openDialog("import-history")}>
                      <ClockIcon className="size-4" />
                      <FormattedMessage {...messages.importHistory} />
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    {!isLiveProviderMemory ? (
                      <DropdownMenuItem onClick={() => pageStore.openDialog("projects")}>
                        <FolderSimpleIcon className="size-4" />
                        <FormattedMessage {...messages.manageProjects} />
                      </DropdownMenuItem>
                    ) : null}
                    {!isLiveProviderMemory ? (
                      <DropdownMenuItem render={<OrgNavLink href={analysisHref} />}>
                        <ChartBarIcon className="size-4" />
                        <FormattedMessage {...messages.analysisAction} />
                      </DropdownMenuItem>
                    ) : null}
                    {canEdit ? (
                      <DropdownMenuItem render={<OrgNavLink href={settingsHref} />}>
                        <GearIcon className="size-4" />
                        <FormattedMessage {...messages.settingsAction} />
                      </DropdownMenuItem>
                    ) : null}
                    <TmEntryCleanupSubmenu
                      organizationSlug={organizationSlug}
                      memoryId={memoryId}
                      store={pageStore}
                      canReview={canReview}
                      canDelete={canEdit}
                    />
                    {canDeleteMemory ? (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => pageStore.openDialog("delete")}
                        >
                          <TrashIcon className="size-4" />
                          <FormattedMessage {...messages.deleteMemory} />
                        </DropdownMenuItem>
                      </>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
                {canEdit ? (
                  <Button type="button" size="sm" onClick={openAddEntry}>
                    <PlusIcon data-icon="inline-start" />
                    <FormattedMessage {...messages.addEntry} />
                  </Button>
                ) : null}
              </>
            }
          />
          <TmImportHistory
            organizationSlug={organizationSlug}
            memoryId={memoryId}
            open={pageStore.dialog === "import-history"}
            onOpenChange={(open) => {
              if (open) pageStore.openDialog("import-history");
              else pageStore.closeDialog("import-history");
            }}
          />
          <TmImportExportPanel
            organizationSlug={organizationSlug}
            memoryId={memoryId}
            localeCoverage={memory.localeCoverage}
            canEdit={canEdit}
            onImported={async () => {
              await Promise.all([invalidateEntries(), invalidateImports()]);
            }}
            renderActions={({ openImport, openExport }) => {
              importActionRef.current = openImport;
              exportActionRef.current = openExport;
              return null;
            }}
          />
        </Box>

        {providerBanner}
        {isLiveProviderMemory ? (
          <TmProviderEntries provider={providerName} />
        ) : (
          <TmEntryExplorer
            organizationSlug={organizationSlug}
            memoryId={memoryId}
            localeCoverage={memory.localeCoverage}
            entryCount={memory.segmentCount}
            canEdit={canEdit}
            canReview={canReview}
            canBulkDelete={canEdit}
            canExport={canExport}
            isDeleting={deleteEntry.isPending}
            onDeleteEntry={(entryId) => deleteEntry.mutate(entryId)}
            emptyActions={
              canEdit ? (
                <>
                  <Button type="button" size="sm" onClick={openAddEntry}>
                    <FormattedMessage {...messages.addEntry} />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => importActionRef.current?.()}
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
          <TmFindReplaceDialog
            organizationSlug={organizationSlug}
            memoryId={memoryId}
            localeCoverage={memory.localeCoverage}
            onReplaced={invalidateEntries}
            onClose={() => pageStore.closeDialog("find-replace")}
          />
        ) : null}

        <TmAddEntryDialog
          organizationSlug={organizationSlug}
          memoryId={memoryId}
          localeCoverage={memory.localeCoverage}
          canReview={canReview}
          onAdded={invalidateEntries}
        />

        <MemoryDetailsDialog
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
          onClose={() => pageStore.closeDialog("details")}
        />
        <DeleteMemoryDialog
          organizationSlug={organizationSlug}
          memory={
            pageStore.dialog === "delete"
              ? { id: memory.id, name: memory.name, entryCount: memory.segmentCount ?? 0 }
              : null
          }
          onClose={() => pageStore.closeDialog("delete")}
          onDeleted={() => router.push(`/org/${organizationSlug}/translation-memories`)}
        />

        <TmProjectsDialog
          organizationSlug={organizationSlug}
          memory={memory}
          canEdit={canEdit}
          open={pageStore.dialog === "projects"}
          onOpenChange={(open) => {
            if (!open) pageStore.closeDialog("projects");
          }}
        />
      </main>
    );
  },
);
