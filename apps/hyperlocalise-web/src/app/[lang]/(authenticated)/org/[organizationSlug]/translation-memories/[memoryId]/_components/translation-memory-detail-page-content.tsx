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
import { useMemo, useRef } from "react";
import { observer } from "mobx-react-lite";
import { useRouter } from "next/navigation";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import {
  ClockIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  FolderSimpleIcon,
  PlusIcon,
  TrashIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import type { MemoryProjectRecord } from "@/api/routes/memory/memory.schema";
import { MemoryRoleSelect } from "@/components/translation-memory/memory-role-select";
import { memoryRoleSelectMessages } from "@/components/translation-memory/memory-role-select.messages";
import type { MemoryAttachmentRole } from "@/lib/go-svc/go-svc-client.types";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/ui/spinner";
import { TypographyP } from "@/components/ui/typography";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { parseLiveProviderMemoryId } from "@/lib/providers/jobs/tms-provider-resource-id";
import {
  fetchTranslationMemory,
  translationMemoryQueryKey,
} from "@/lib/memory/translation-memory-query";

import { TmEntryCleanupSubmenu } from "./tm-entry-cleanup-menu";
import { TmEntryExplorer } from "./tm-entry-explorer";
import { TmEntryLocaleField } from "./tm-entry-locale-field";
import { TmImportHistory, tmImportAttemptsQueryKey } from "./tm-import-history";
import { TmImportExportPanel } from "./tm-import-export-panel";
import { buildTmEntryLocaleOptions } from "./tm-entry-list-state";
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
    <TranslationMemoryDetailStoreProvider organizationSlug={organizationSlug} memoryId={memoryId}>
      <TranslationMemoryDetailPageContentView />
    </TranslationMemoryDetailStoreProvider>
  );
}

const TranslationMemoryDetailPageContentView = observer(
  function TranslationMemoryDetailPageContentView() {
    const intl = useIntl();
    const queryClient = useQueryClient();
    const router = useRouter();
    const { client: goSvcClient } = useGoSvcClient();
    const pageStore = useTranslationMemoryDetailStore();
    const organizationSlug = pageStore.organizationSlug;
    const memoryId = pageStore.memoryId;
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

    const setProjectRole = useMutation({
      mutationFn: async (input: {
        projectId: string;
        role?: MemoryAttachmentRole;
        autoPromote?: boolean;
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

    const deleteMemory = useMutation({
      mutationFn: async () => {
        try {
          await goSvcClient.memory.delete(organizationSlug, memoryId);
        } catch (error) {
          throw new Error(
            goSvcErrorMessage(error, intl.formatMessage(messages.deleteMemoryFailed)),
            { cause: error },
          );
        }
      },
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: ["translation-memories", organizationSlug],
        });
        toast.success(intl.formatMessage(messages.memoryDeleted));
        pageStore.setDeleteMemoryOpen(false);
        router.push(`/org/${organizationSlug}/translation-memories`);
      },
      onError: (error) => toast.error(error.message),
    });

    const memory = memoryQuery.data;
    const isLiveProviderMemory = Boolean(parseLiveProviderMemoryId(memoryId));
    const canEdit = memory?.capabilities?.edit.allowed ?? false;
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

    if (memoryQuery.isLoading) {
      return (
        <TypographyP className="py-8" size="small" tone="subtle">
          <FormattedMessage {...messages.loading} />
        </TypographyP>
      );
    }
    if (!memory) {
      return (
        <TypographyP className="py-8" size="small" tone="subtle">
          <FormattedMessage {...messages.notFound} />
        </TypographyP>
      );
    }

    return (
      <main
        className="mx-auto flex w-full max-w-6xl flex-col gap-6"
        data-testid="page-translation-memory"
      >
        <section className="grid gap-3">
          <OrgNavLink
            href={`/org/${organizationSlug}/translation-memories`}
            className="w-fit text-sm text-muted-foreground hover:text-foreground"
          >
            <FormattedMessage {...messages.backToList} />
          </OrgNavLink>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-tight">{memory.name}</h1>
                <Badge intent="neutral" appearance="muted">
                  {memory.source === "native" ? (
                    <FormattedMessage {...messages.sourceWorkspace} />
                  ) : (
                    <FormattedMessage {...messages.sourceProvider} />
                  )}
                </Badge>
              </div>
              {memory.description ? (
                <TypographyP size="small" tone="subtle" className="max-w-prose">
                  {memory.description}
                </TypographyP>
              ) : null}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                <span>
                  <FormattedMessage
                    {...messages.entryCount}
                    values={{ count: memory.segmentCount ?? 0 }}
                  />
                </span>
                <span aria-hidden="true">·</span>
                {memory.localeCoverage.length > 0 ? (
                  <Popover>
                    <PopoverTrigger
                      render={
                        <Button
                          type="button"
                          variant="link"
                          className="text-muted-foreground hover:text-foreground"
                        />
                      }
                    >
                      <FormattedMessage
                        {...messages.languageCount}
                        values={{ count: memory.localeCoverage.length }}
                      />
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-80 gap-2">
                      <TypographyP size="small" weight="medium">
                        <FormattedMessage {...messages.languagesTitle} />
                      </TypographyP>
                      <ul className="flex flex-wrap gap-1.5">
                        {memory.localeCoverage.map((locale) => (
                          <li key={locale}>
                            <Badge intent="neutral" appearance="muted" title={locale}>
                              {intl.formatDisplayName(locale, { type: "language" }) ?? locale}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    </PopoverContent>
                  </Popover>
                ) : (
                  <span>
                    <FormattedMessage {...messages.noLocaleCoverage} />
                  </span>
                )}
                {!isLiveProviderMemory ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <Button
                      type="button"
                      variant="link"
                      className="text-muted-foreground hover:text-foreground"
                      onClick={() => pageStore.setProjectsOpen(true)}
                    >
                      <FormattedMessage
                        {...messages.projectUsageCount}
                        values={{ count: projectCount }}
                      />
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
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
                <DropdownMenuContent align="end" className="min-w-52">
                  {canEdit ? (
                    <DropdownMenuItem onClick={() => importActionRef.current?.()}>
                      <UploadSimpleIcon className="size-4" />
                      <FormattedMessage {...messages.importAction} />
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
                        disabled={deleteMemory.isPending}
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
                <Button type="button" size="sm" onClick={() => pageStore.openAddEntry()}>
                  <PlusIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.addEntry} />
                </Button>
              ) : null}
            </div>
          </div>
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
        </section>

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
                <Button type="button" size="sm" onClick={() => pageStore.openAddEntry()}>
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
              </>
            ) : null
          }
        />

        <Dialog open={addEntryOpen} onOpenChange={(open) => pageStore.setAddEntryOpen(open)}>
          <DialogContent className="sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>
                <FormattedMessage {...messages.addEntryDialogTitle} />
              </DialogTitle>
              <DialogDescription>
                <FormattedMessage {...messages.addEntryDialogDescription} />
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 md:grid-cols-2">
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
              <Field className="gap-1.5">
                <FieldLabel>
                  <FormattedMessage {...messages.sourceTextLabel} />
                </FieldLabel>
                <Textarea
                  value={entryForm.sourceText}
                  onChange={(event) => pageStore.patchEntryForm({ sourceText: event.target.value })}
                />
              </Field>
              <Field className="gap-1.5">
                <FieldLabel>
                  <FormattedMessage {...messages.targetTextLabel} />
                </FieldLabel>
                <Textarea
                  value={entryForm.targetText}
                  onChange={(event) => pageStore.patchEntryForm({ targetText: event.target.value })}
                />
              </Field>
            </div>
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

        <AlertDialog
          open={pageStore.deleteMemoryOpen}
          onOpenChange={(open) => {
            if (!deleteMemory.isPending) {
              pageStore.setDeleteMemoryOpen(open);
            }
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                <FormattedMessage {...messages.confirmDeleteMemoryTitle} />
              </AlertDialogTitle>
              <AlertDialogDescription>
                <FormattedMessage
                  {...messages.confirmDeleteMemoryDescription}
                  values={{ memoryName: memory.name, count: memory.segmentCount ?? 0 }}
                />
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleteMemory.isPending}>
                <FormattedMessage {...messages.cancelDeleteMemory} />
              </AlertDialogCancel>
              <Button
                type="button"
                variant="destructive"
                disabled={deleteMemory.isPending}
                onClick={() => deleteMemory.mutate()}
              >
                {deleteMemory.isPending ? <Spinner /> : <TrashIcon />}
                <FormattedMessage {...messages.deleteMemory} />
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Dialog open={projectsOpen} onOpenChange={(open) => pageStore.setProjectsOpen(open)}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>
                <FormattedMessage {...messages.assignedProjectsTitle} />
              </DialogTitle>
              <DialogDescription>
                <FormattedMessage {...messages.assignedProjectsDescription} />
              </DialogDescription>
            </DialogHeader>
            {canEdit ? (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Select
                  value={selectedProjectId || null}
                  onValueChange={(value) => pageStore.setSelectedProjectId(value ?? "")}
                >
                  <SelectTrigger className="sm:max-w-sm">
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
              </div>
            ) : null}
            <div className="grid gap-2">
              {(attachedProjectsQuery.data ?? []).map((project) => (
                <div
                  key={project.projectId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
                >
                  <OrgNavLink
                    href={`/org/${organizationSlug}/projects/${project.projectId}`}
                    className="text-sm font-medium text-foreground hover:underline"
                  >
                    {project.projectName}
                  </OrgNavLink>
                  <div className="flex items-center gap-3">
                    {canEdit ? (
                      <MemoryRoleSelect
                        id={`memory-project-role-${project.projectId}`}
                        role={project.role}
                        autoPromote={project.autoPromote}
                        disabled={setProjectRole.isPending}
                        masterDisabled={memory.source !== "native" || memory.status !== "active"}
                        onRoleChange={(role) =>
                          setProjectRole.mutate({ projectId: project.projectId, role })
                        }
                        onAutoPromoteChange={(autoPromote) =>
                          setProjectRole.mutate({ projectId: project.projectId, autoPromote })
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
                  </div>
                </div>
              ))}
              {attachedProjectsQuery.isSuccess &&
              (attachedProjectsQuery.data ?? []).length === 0 ? (
                <TypographyP size="small" tone="subtle">
                  <FormattedMessage {...messages.noProjectsAssigned} />
                </TypographyP>
              ) : null}
            </div>
          </DialogContent>
        </Dialog>
      </main>
    );
  },
);
