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
import { Grid } from "@/components/ui/layout/grid";
import { List } from "@/components/ui/list";
import { PageHeader } from "@/components/ui/page-header";
import { useMemo, useRef } from "react";
import { observer } from "mobx-react-lite";
import { useRouter } from "next/navigation";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import {
  ClockIcon,
  ColumnsIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  FolderSimpleIcon,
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
import { MemoryPenaltySelect } from "@/components/translation-memory/memory-penalty-select";
import { MemoryRoleSelect } from "@/components/translation-memory/memory-role-select";
import { memoryRoleSelectMessages } from "@/components/translation-memory/memory-role-select.messages";
import type { MemoryAttachmentRole } from "@/lib/go-svc/go-svc-client.types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Text, TypographyP } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { parseLiveProviderMemoryId } from "@/lib/providers/jobs/tms-provider-resource-id";
import {
  fetchTranslationMemory,
  translationMemoryQueryKey,
} from "@/lib/memory/translation-memory-query";

import { DeleteMemoryDialog } from "../../_components/delete-memory-dialog";
import { MemoryDetailsDialog } from "../../_components/memory-details-dialog";
import { useOpenMemoryDialogFromUrl } from "../../_components/memory-page-dialog-url";
import { TmEntryCleanupSubmenu } from "./tm-entry-cleanup-menu";
import { TmEntryExplorer } from "./tm-entry-explorer";
import { TmEntryLocaleField } from "./tm-entry-locale-field";
import { TmFindReplaceDialog } from "./tm-find-replace-dialog";
import { TmImportHistory, tmImportAttemptsQueryKey } from "./tm-import-history";
import { TmImportExportPanel } from "./tm-import-export-panel";
import { buildTmEntryLocaleOptions } from "../store/tm-entry-list-state";
import { TM_ENTRY_SEARCH_QUERY_KEY } from "./tm-entry-search";
import { tmEntryReviewSummaryQueryKey } from "./tm-entry-review";
import { translationMemoryDetailPageContentMessages as messages } from "./translation-memory-detail-page-content.messages";
import type { TmEntryForm } from "../store/translation-memory-detail-store";
import {
  TranslationMemoryDetailStoreProvider,
  useTranslationMemoryDetailStore,
} from "../store/translation-memory-detail-store-context";

export function TranslationMemoryDetailPageContent({
  organizationSlug,
  memoryId,
}: {
  organizationSlug: string;
  memoryId: string;
  canManageMemories?: boolean;
}) {
  return (
    <TranslationMemoryDetailStoreProvider key={`${organizationSlug}/${memoryId}`}>
      <TranslationMemoryDetailPageContentView
        organizationSlug={organizationSlug}
        memoryId={memoryId}
      />
    </TranslationMemoryDetailStoreProvider>
  );
}

const TranslationMemoryDetailPageContentView = observer(
  function TranslationMemoryDetailPageContentView({
    organizationSlug,
    memoryId,
  }: {
    organizationSlug: string;
    memoryId: string;
  }) {
    const intl = useIntl();
    const queryClient = useQueryClient();
    const router = useRouter();
    const { client: goSvcClient } = useGoSvcClient();
    const pageStore = useTranslationMemoryDetailStore();
    const entryForm = pageStore.entryForm;
    const selectedProjectId = pageStore.selectedProjectId;
    const addEntryOpen = pageStore.addEntryOpen;
    const projectsOpen = pageStore.projectsOpen;
    const importHistoryOpen = pageStore.importHistoryOpen;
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
      queryKey: ["translation-memory-projects", organizationSlug, memoryId],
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

    const projectsQuery = useQuery({
      queryKey: ["translation-projects", organizationSlug],
      queryFn: async () => {
        try {
          const body = await goSvcClient.project.list(organizationSlug);
          return body.projects;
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
    const invalidateProjects = () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["translation-memory-projects", organizationSlug, memoryId],
        }),
        // The memories list shows how many projects use each memory.
        queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] }),
      ]);

    const saveEntry = useMutation({
      mutationFn: async (values: TmEntryForm) => {
        const payload = {
          sourceLocale: values.sourceLocale.trim(),
          targetLocale: values.targetLocale.trim(),
          sourceText: values.sourceText.trim(),
          targetText: values.targetText.trim(),
          matchScore: 100,
        };
        try {
          return await goSvcClient.memory.entries.create(organizationSlug, memoryId, payload);
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.saveEntryFailed)), {
            cause: error,
          });
        }
      },
      onSuccess: async () => {
        await invalidateEntries();
        pageStore.setAddEntryOpen(false);
        toast.success(intl.formatMessage(messages.entryAdded));
      },
      onError: (error) => toast.error(error.message),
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

    const attachProject = useMutation({
      mutationFn: async (projectId: string) => {
        try {
          return await goSvcClient.memory.projects.attach(organizationSlug, memoryId, {
            projectId,
            priority: 0,
          });
        } catch (error) {
          throw new Error(
            goSvcErrorMessage(error, intl.formatMessage(messages.assignProjectFailed)),
            { cause: error },
          );
        }
      },
      onSuccess: async () => {
        await invalidateProjects();
        pageStore.clearSelectedProject();
        toast.success(intl.formatMessage(messages.projectAssigned));
      },
      onError: (error) => toast.error(error.message),
    });

    const updateProjectAttachment = useMutation({
      mutationFn: async (input: {
        projectId: string;
        role?: MemoryAttachmentRole;
        autoPromote?: boolean;
        matchPenalty?: number;
      }) => {
        try {
          return await goSvcClient.memory.projects.attach(organizationSlug, memoryId, input);
        } catch (error) {
          throw new Error(
            goSvcErrorMessage(error, intl.formatMessage(messages.projectWritableUpdateFailed)),
            { cause: error },
          );
        }
      },
      onSuccess: async () => {
        await invalidateProjects();
        toast.success(intl.formatMessage(messages.projectWritableUpdated));
      },
      onError: (error) => toast.error(error.message),
    });

    const detachProject = useMutation({
      mutationFn: async (projectId: string) => {
        try {
          await goSvcClient.memory.projects.detach(organizationSlug, memoryId, projectId);
        } catch (error) {
          throw new Error(
            goSvcErrorMessage(error, intl.formatMessage(messages.removeProjectFailed)),
            { cause: error },
          );
        }
      },
      onSuccess: async () => {
        await invalidateProjects();
        toast.success(intl.formatMessage(messages.projectRemoved));
      },
      onError: (error) => toast.error(error.message),
    });

    const memory = memoryQuery.data;
    const isLiveProviderMemory = Boolean(parseLiveProviderMemoryId(memoryId));
    const canEdit = memory?.capabilities?.edit.allowed ?? false;
    const alignHref = `/org/${organizationSlug}/translation-memories/${memoryId}/align`;
    const canFindReplace = memory?.capabilities?.bulk_mutation?.allowed ?? false;
    const canReview = memory?.capabilities?.review.allowed ?? false;
    const canManageMemoryEntries = canEdit || canReview;
    const canDeleteMemory = memory?.capabilities?.delete.allowed ?? false;
    const projectCount = attachedProjectsQuery.data?.length ?? memory?.projectCount ?? 0;
    const attachedProjectIds = useMemo(
      () => new Set((attachedProjectsQuery.data ?? []).map((project) => project.projectId)),
      [attachedProjectsQuery.data],
    );
    const availableProjects = (projectsQuery.data ?? []).filter(
      (project) => !attachedProjectIds.has(project.id),
    );

    useOpenMemoryDialogFromUrl(
      (dialog) => {
        if (dialog === "import-history") pageStore.setImportHistoryOpen(true);
        else exportActionRef.current?.();
      },
      { ready: Boolean(memory) },
    );

    if (memoryQuery.isLoading) {
      return (
        <Box paddingY="4u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.loading} />
          </TypographyP>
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
      pageStore.openAddEntry({
        sourceLocale: memory.sourceLocale,
        targetLocale: memory.targetLocales?.[0],
      });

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
                      onClick={() => pageStore.setProjectsOpen(true)}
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
                      <DropdownMenuItem onClick={() => pageStore.setDetailsOpen(true)}>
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
                      <DropdownMenuItem onClick={() => pageStore.setFindReplaceOpen(true)}>
                        <MagnifyingGlassIcon className="size-4" />
                        <FormattedMessage {...messages.findReplaceAction} />
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem onClick={() => exportActionRef.current?.()}>
                      <DownloadSimpleIcon className="size-4" />
                      <FormattedMessage {...messages.exportAction} />
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => pageStore.setImportHistoryOpen(true)}>
                      <ClockIcon className="size-4" />
                      <FormattedMessage {...messages.importHistory} />
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    {!isLiveProviderMemory ? (
                      <DropdownMenuItem onClick={() => pageStore.setProjectsOpen(true)}>
                        <FolderSimpleIcon className="size-4" />
                        <FormattedMessage {...messages.manageProjects} />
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
                          onClick={() => pageStore.setDeleteMemoryOpen(true)}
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
            open={importHistoryOpen}
            onOpenChange={(open) => pageStore.setImportHistoryOpen(open)}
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

        <TmEntryExplorer
          organizationSlug={organizationSlug}
          memoryId={memoryId}
          localeCoverage={memory.localeCoverage}
          entryCount={memory.segmentCount}
          canEdit={canEdit}
          canReview={canReview}
          canBulkDelete={canEdit}
          canManageMemories={canManageMemoryEntries}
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

        {pageStore.findReplaceOpen ? (
          <TmFindReplaceDialog
            organizationSlug={organizationSlug}
            memoryId={memoryId}
            onReplaced={invalidateEntries}
            onClose={() => pageStore.setFindReplaceOpen(false)}
          />
        ) : null}

        <Dialog open={addEntryOpen} onOpenChange={(open) => pageStore.setAddEntryOpen(open)}>
          <DialogContent size="2xl">
            <DialogHeader>
              <DialogTitle>
                <FormattedMessage {...messages.addEntryDialogTitle} />
              </DialogTitle>
              <DialogDescription>
                <FormattedMessage {...messages.addEntryDialogDescription} />
              </DialogDescription>
            </DialogHeader>
            <Grid columns={{ medium: 2, base: 1 }} spacing="1.5u">
              <TmEntryLocaleField
                label={intl.formatMessage(messages.sourceLocaleLabel)}
                value={entryForm.sourceLocale}
                locales={buildTmEntryLocaleOptions({
                  localeCoverage: memory.localeCoverage,
                  selected: entryForm.sourceLocale,
                })}
                onValueChange={(locale) => pageStore.patchEntryForm({ sourceLocale: locale })}
              />
              <TmEntryLocaleField
                label={intl.formatMessage(messages.targetLocaleLabel)}
                value={entryForm.targetLocale}
                locales={buildTmEntryLocaleOptions({
                  localeCoverage: memory.localeCoverage,
                  selected: entryForm.targetLocale,
                })}
                onValueChange={(locale) => pageStore.patchEntryForm({ targetLocale: locale })}
              />
              <Field density="compact">
                <FieldLabel>
                  <FormattedMessage {...messages.sourceTextLabel} />
                </FieldLabel>
                <Textarea
                  value={entryForm.sourceText}
                  onChange={(event) => pageStore.patchEntryForm({ sourceText: event.target.value })}
                />
              </Field>
              <Field density="compact">
                <FieldLabel>
                  <FormattedMessage {...messages.targetTextLabel} />
                </FieldLabel>
                <Textarea
                  value={entryForm.targetText}
                  onChange={(event) => pageStore.patchEntryForm({ targetText: event.target.value })}
                />
              </Field>
            </Grid>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => pageStore.setAddEntryOpen(false)}
              >
                <FormattedMessage {...messages.cancelAddEntry} />
              </Button>
              <Button
                type="button"
                disabled={!pageStore.canSubmitEntry || saveEntry.isPending}
                onClick={() => saveEntry.mutate(entryForm)}
              >
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage {...messages.addEntry} />
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <MemoryDetailsDialog
          organizationSlug={organizationSlug}
          memory={
            pageStore.detailsOpen
              ? {
                  ...memory,
                  sourceLocales: memory.sourceLocales ?? [],
                  sourceLocale: memory.sourceLocale ?? null,
                  targetLocales: memory.targetLocales ?? [],
                }
              : null
          }
          onClose={() => pageStore.setDetailsOpen(false)}
        />
        <DeleteMemoryDialog
          organizationSlug={organizationSlug}
          memory={
            pageStore.deleteMemoryOpen
              ? { id: memory.id, name: memory.name, entryCount: memory.segmentCount ?? 0 }
              : null
          }
          onClose={() => pageStore.setDeleteMemoryOpen(false)}
          onDeleted={() => router.push(`/org/${organizationSlug}/translation-memories`)}
        />

        <Dialog open={projectsOpen} onOpenChange={(open) => pageStore.setProjectsOpen(open)}>
          <DialogContent size="lg">
            <DialogHeader>
              <DialogTitle>
                <FormattedMessage {...messages.assignedProjectsTitle} />
              </DialogTitle>
              <DialogDescription>
                <FormattedMessage {...messages.assignedProjectsDescription} />
              </DialogDescription>
            </DialogHeader>
            {canEdit ? (
              <Row spacing="1u" collapseBelow="small">
                <Select
                  value={selectedProjectId || null}
                  onValueChange={(value) => pageStore.setSelectedProjectId(value ?? "")}
                >
                  <SelectTrigger
                    aria-label={intl.formatMessage(messages.selectProjectPlaceholder)}
                    width="xl"
                  >
                    <SelectValue
                      placeholder={intl.formatMessage(messages.selectProjectPlaceholder)}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {availableProjects.map((project) => (
                      <SelectItem key={project.id} value={project.id} label={project.name}>
                        {project.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  disabled={!selectedProjectId || attachProject.isPending}
                  onClick={() => attachProject.mutate(selectedProjectId)}
                >
                  <FormattedMessage {...messages.assignToProject} />
                </Button>
              </Row>
            ) : null}
            <Box display="grid" spacing="1u">
              {(attachedProjectsQuery.data ?? []).map((project) => (
                <Box
                  key={project.projectId}
                  display="flex"
                  flexWrap="wrap"
                  alignY="center"
                  alignX="spaceBetween"
                  spacing="1u"
                  borderRadius="medium"
                  border="standard"
                  paddingX="1.5u"
                  paddingY="1u"
                >
                  <OrgNavLink
                    href={`/org/${organizationSlug}/projects/${project.projectId}`}
                    className="text-sm font-medium text-foreground hover:underline"
                  >
                    {project.projectName}
                  </OrgNavLink>
                  <Row spacing="1.5u" alignY="center" width="auto">
                    {canEdit && memory.source === "native" ? (
                      <MemoryPenaltySelect
                        id={`memory-project-penalty-${project.projectId}`}
                        penalty={project.matchPenalty}
                        disabled={updateProjectAttachment.isPending}
                        onPenaltyChange={(matchPenalty) =>
                          updateProjectAttachment.mutate({
                            projectId: project.projectId,
                            matchPenalty,
                          })
                        }
                      />
                    ) : null}
                    {canEdit ? (
                      <MemoryRoleSelect
                        id={`memory-project-role-${project.projectId}`}
                        role={project.role}
                        autoPromote={project.autoPromote}
                        disabled={updateProjectAttachment.isPending}
                        masterDisabled={memory.source !== "native" || memory.status !== "active"}
                        onRoleChange={(role) =>
                          updateProjectAttachment.mutate({ projectId: project.projectId, role })
                        }
                        onAutoPromoteChange={(autoPromote) =>
                          updateProjectAttachment.mutate({
                            projectId: project.projectId,
                            autoPromote,
                          })
                        }
                      />
                    ) : (
                      <Badge variant="outline">
                        <FormattedMessage {...memoryRoleSelectMessages[project.role]} />
                      </Badge>
                    )}
                    {canEdit ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => detachProject.mutate(project.projectId)}
                      >
                        <FormattedMessage {...messages.removeProject} />
                      </Button>
                    ) : null}
                  </Row>
                </Box>
              ))}
              {attachedProjectsQuery.isSuccess &&
              (attachedProjectsQuery.data ?? []).length === 0 ? (
                <TypographyP size="small" tone="subtle">
                  <FormattedMessage {...messages.noProjectsAssigned} />
                </TypographyP>
              ) : null}
            </Box>
          </DialogContent>
        </Dialog>
      </main>
    );
  },
);
