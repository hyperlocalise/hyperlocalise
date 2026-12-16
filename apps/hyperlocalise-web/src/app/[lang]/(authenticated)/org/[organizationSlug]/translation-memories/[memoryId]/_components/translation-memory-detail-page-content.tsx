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
import { useSearchParams } from "next/navigation";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import { Input } from "@/components/ui/input";
import { useEffect, useMemo, useRef, useState } from "react";
import { observer } from "mobx-react-lite";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import {
  ClockIcon,
  DotsThreeCircleIcon,
  DownloadSimpleIcon,
  PlusIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import type { MemoryProjectRecord, MemoryRecord } from "@/api/routes/memory/memory.schema";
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { TypographyP } from "@/components/ui/typography";
import { readApiError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { parseLiveProviderMemoryId } from "@/lib/providers/jobs/tms-provider-resource-id";

import { TmMatchAnalysis } from "./tm-match-analysis";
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
    const { client: goSvcClient } = useGoSvcClient();
    const pageStore = useTranslationMemoryDetailStore();
    const organizationSlug = pageStore.organizationSlug;
    const memoryId = pageStore.memoryId;
    const entryForm = pageStore.entryForm;
    const selectedProjectId = pageStore.selectedProjectId;
    const addEntryOpen = pageStore.addEntryOpen;
    const projectsOpen = pageStore.projectsOpen;
    const { activeTab } = pageStore;
    const importActionRef = useRef<(() => void) | null>(null);
    const exportActionRef = useRef<(() => void) | null>(null);

    const memoryQuery = useQuery({
      queryKey: ["translation-memory", organizationSlug, memoryId],
      queryFn: async () => {
        if (parseLiveProviderMemoryId(memoryId)) {
          const response = await apiClient.api.orgs[":organizationSlug"]["translation-memories"][
            ":memoryId"
          ].$get({ param: { organizationSlug, memoryId } });
          if (!response.ok)
            throw new Error(
              await readApiError(response, intl.formatMessage(messages.loadMemoryFailed)),
            );
          const body = await response.json();
          return body.memory as MemoryRecord;
        }
        try {
          const body = await goSvcClient.memory.get(organizationSlug, memoryId);
          return body.memory as MemoryRecord;
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadMemoryFailed)), {
            cause: error,
          });
        }
      },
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
          queryKey: ["translation-memory", organizationSlug, memoryId],
        }),
        queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] }),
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
      queryClient.invalidateQueries({
        queryKey: ["translation-memory-projects", organizationSlug, memoryId],
      });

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
            priority: Math.min(
              10000,
              Math.max(
                -1,
                ...(attachedProjectsQuery.data ?? []).map((project) => project.priority),
              ) + 1,
            ),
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

    const setProjectWritable = useMutation({
      mutationFn: async (input: { projectId: string; writable?: boolean; priority?: number }) => {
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
    const router = useOrgRouter();
    const action = useSearchParams().get("action");
    const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);

    const [confirmation, setConfirmation] = useState("");
    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const library = `/org/${organizationSlug}/translation-memories`;
    const editDetails = () => {
      setName(memory?.name ?? "");
      setDescription(memory?.description ?? "");
      setDialog("rename");
    };
    const confirmDelete = () => {
      setConfirmation("");
      setDialog("delete");
    };
    const changeMemory = useMutation({
      mutationFn: async (operation: "rename" | "delete") => {
        if (operation === "delete") await goSvcClient.memory.delete(organizationSlug, memoryId);
        else
          await goSvcClient.memory.update(organizationSlug, memoryId, {
            name: name.trim(),
            description,
          });
        return operation;
      },
      onSuccess: async (operation) => {
        setDialog(null);
        void queryClient.invalidateQueries({
          queryKey: ["translation-memories", organizationSlug],
        });
        if (operation === "delete") router.replace(library);
        else await memoryQuery.refetch();
      },
      onError: (error) =>
        toast.error(
          goSvcErrorMessage(
            error,
            intl.formatMessage({
              defaultMessage: "Could not update this memory.",
              id: "iDoZskL9Np",
              description: "Memory details change failed",
            }),
          ),
        ),
    });
    const canExport = memory?.capabilities?.export.allowed ?? false;
    const canImport = memory?.capabilities?.import.allowed ?? false;
    const canDelete = memory?.capabilities?.delete.allowed ?? false;
    const handledAction = useRef(false);
    useEffect(() => {
      if (!action || !memory || handledAction.current) return;
      handledAction.current = true;
      if (action === "history") pageStore.showTab("history");
      if (action === "export" && canExport) exportActionRef.current?.();
      if (action === "rename" && memory.capabilities?.edit.allowed) {
        setName(memory.name);
        setDescription(memory.description);
        setDialog("rename");
      }
      if (action === "delete" && canDelete) setDialog("delete");
    }, [action, memory, pageStore, canExport, canDelete]);
    const projects = attachedProjectsQuery.data ?? [];

    const isLiveProviderMemory = Boolean(parseLiveProviderMemoryId(memoryId));
    const canEdit = memory?.capabilities?.edit.allowed ?? false;
    const canReview = memory?.capabilities?.review.allowed ?? false;
    const canManageMemoryEntries = canEdit || canReview;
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
      <main className="flex w-full min-w-0 flex-col gap-5">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <OrgNavLink
              href={library}
              className="text-[13px] text-muted-foreground hover:underline"
            >
              ‹ <FormattedMessage {...messages.backToList} />
            </OrgNavLink>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-3xl font-bold wrap-anywhere">{memory.name}</h1>
              <Badge variant="secondary" className="rounded-full">
                <FormattedMessage
                  {...(memory.source === "native"
                    ? messages.sourceWorkspace
                    : messages.sourceProvider)}
                />
              </Badge>
              {!canEdit && !canReview && (
                <Badge variant="outline">
                  <FormattedMessage
                    defaultMessage="View only"
                    id="QzUCmrtu7/"
                    description="Memory is read-only"
                  />
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              {memory.description && <>{memory.description} · </>}
              {memory.segmentCount !== null && (
                <>
                  {intl.formatNumber(memory.segmentCount)}{" "}
                  <FormattedMessage {...messages.segmentCountLabel} /> ·{" "}
                </>
              )}
              {memory.localeCoverage.join(" · ") || intl.formatMessage(messages.noLocaleCoverage)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 [&>button]:h-10 [&>button]:rounded-xl">
            {canEdit && (
              <Button onClick={() => pageStore.openAddEntry()}>
                <PlusIcon />
                <FormattedMessage {...messages.addEntry} />
              </Button>
            )}
            {(canImport || canExport) && (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" />}>
                  {canImport && canExport ? (
                    <FormattedMessage
                      defaultMessage="Import / export"
                      id="NKM1h9U6Ac"
                      description="Transfer memory entries"
                    />
                  ) : (
                    <FormattedMessage
                      {...(canImport ? messages.importAction : messages.exportAction)}
                    />
                  )}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {canImport && (
                    <DropdownMenuItem onClick={() => importActionRef.current?.()}>
                      <UploadSimpleIcon />
                      <FormattedMessage {...messages.importAction} />
                    </DropdownMenuItem>
                  )}
                  {canExport && (
                    <DropdownMenuItem onClick={() => exportActionRef.current?.()}>
                      <DownloadSimpleIcon />
                      <FormattedMessage {...messages.exportAction} />
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {!isLiveProviderMemory && (
              <Button variant="outline" onClick={() => pageStore.setProjectsOpen(true)}>
                <FormattedMessage {...messages.projectsToolbar} />
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={intl.formatMessage(messages.moreActions)}
                  />
                }
              >
                <DotsThreeCircleIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {canEdit && (
                  <DropdownMenuItem onClick={editDetails}>
                    <FormattedMessage
                      defaultMessage="Rename and description"
                      id="8ybV4eSgx6"
                      description="Change memory details"
                    />
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => pageStore.showTab("settings")}>
                  <FormattedMessage
                    defaultMessage="Memory settings"
                    id="Esz2tZl8VX"
                    description="Open settings"
                  />
                </DropdownMenuItem>
                {!isLiveProviderMemory && (
                  <DropdownMenuItem onClick={() => pageStore.showTab("history")}>
                    <ClockIcon />
                    <FormattedMessage {...messages.importHistory} />
                  </DropdownMenuItem>
                )}
                {canDelete && (
                  <DropdownMenuItem variant="destructive" onClick={confirmDelete}>
                    <FormattedMessage
                      defaultMessage="Delete memory…"
                      id="W+EXyaEAl3"
                      description="Delete memory action"
                    />
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        {memory.source === "external_tms" && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border p-4 text-sm">
            <strong>{memory.externalProviderKind}</strong>
            {memory.lastSyncErrorMessage ? (
              <span className="text-destructive">{memory.lastSyncErrorMessage}</span>
            ) : memory.lastSyncedAt ? (
              <FormattedMessage
                defaultMessage="Last synced {date}"
                id="2L9lk1xkWk"
                values={{
                  date: intl.formatDate(memory.lastSyncedAt, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }),
                }}
                description="Memory sync date"
              />
            ) : (
              memory.syncState
            )}
            {memory.externalUrl && (
              <a
                href={memory.externalUrl}
                target="_blank"
                rel="noreferrer"
                className="ms-auto text-primary"
              >
                <FormattedMessage
                  defaultMessage="Open in provider"
                  id="D3aSoKk3Tv"
                  description="External memory link"
                />{" "}
                ↗
              </a>
            )}
          </div>
        )}
        {!isLiveProviderMemory && (
          <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
            <strong>
              <FormattedMessage
                defaultMessage="Used by"
                id="wmJH3D0FeG"
                description="Attached projects"
              />
            </strong>
            {projects.map((project) => (
              <OrgNavLink
                key={project.projectId}
                href={`/org/${organizationSlug}/projects/${project.projectId}`}
                className="rounded-lg bg-muted px-2.5 py-1 hover:underline"
              >
                {project.projectName} ·{" "}
                <FormattedMessage
                  {...(project.writable
                    ? messages.projectWritableBadge
                    : messages.projectReadOnlyBadge)}
                />
              </OrgNavLink>
            ))}
            {attachedProjectsQuery.isSuccess && !projects.length && (
              <FormattedMessage {...messages.noProjectsAssigned} />
            )}
            <Button
              variant="link"
              className="ms-auto"
              onClick={() => pageStore.setProjectsOpen(true)}
            >
              <FormattedMessage
                defaultMessage="Manage projects"
                id="EWxVlhgJzp"
                description="Edit project access"
              />{" "}
              →
            </Button>
          </div>
        )}
        <nav className="flex flex-wrap gap-6 border-b text-sm [&>button]:border-b-2 [&>button]:border-transparent [&>button]:pb-3 [&>button]:text-muted-foreground [&>button[aria-pressed=true]]:border-primary [&>button[aria-pressed=true]]:font-semibold [&>button[aria-pressed=true]]:text-primary">
          <button
            type="button"
            aria-pressed={activeTab === "units"}
            onClick={() => pageStore.showTab("units")}
          >
            <FormattedMessage
              defaultMessage="Units"
              id="9vKjX4M5XM"
              description="Memory units tab"
            />
          </button>
          {!isLiveProviderMemory && (
            <button
              type="button"
              aria-pressed={activeTab === "analysis"}
              onClick={() => pageStore.showTab("analysis")}
            >
              <FormattedMessage
                defaultMessage="Match analysis"
                id="W3+7l1tHVZ"
                description="Match analysis tab"
              />
            </button>
          )}
          {!isLiveProviderMemory && (
            <button
              type="button"
              aria-pressed={activeTab === "history"}
              onClick={() => pageStore.showTab("history")}
            >
              <FormattedMessage {...messages.importHistory} />
            </button>
          )}
          <button
            type="button"
            aria-pressed={activeTab === "settings"}
            onClick={() => pageStore.showTab("settings")}
          >
            <FormattedMessage
              defaultMessage="Settings"
              id="HLuH4tzNkt"
              description="Memory settings tab"
            />
          </button>
        </nav>
        <TmImportExportPanel
          organizationSlug={organizationSlug}
          memoryId={memoryId}
          localeCoverage={memory.localeCoverage}
          canEdit={canImport}
          onImported={async () => {
            await Promise.all([invalidateEntries(), invalidateImports()]);
          }}
          renderActions={({ openImport, openExport }) => {
            importActionRef.current = openImport;
            exportActionRef.current = openExport;
            return null;
          }}
        />

        {activeTab === "analysis" ? (
          <TmMatchAnalysis organizationSlug={organizationSlug} projects={projects} />
        ) : activeTab === "settings" ? (
          <section className="grid max-w-2xl gap-5">
            <h2 className="text-xl font-semibold">
              <FormattedMessage
                defaultMessage="Memory details"
                id="Dry9zq0Iw8"
                description="Settings title"
              />
            </h2>
            <div className="grid gap-2 border-y py-5 text-sm">
              <strong>{memory.name}</strong>
              <p>{memory.description}</p>
              <p className="text-muted-foreground">{memory.localeCoverage.join(" · ")}</p>
            </div>
            <div className="flex gap-3">
              {canEdit && (
                <Button variant="outline" onClick={editDetails}>
                  <FormattedMessage {...messages.editEntry} />
                </Button>
              )}
              {canDelete && (
                <Button variant="destructive" onClick={confirmDelete}>
                  <FormattedMessage
                    defaultMessage="Delete memory"
                    id="Ek27KBK7LQ"
                    description="Delete memory button"
                  />
                </Button>
              )}
            </div>
          </section>
        ) : activeTab === "history" ? (
          <TmImportHistory organizationSlug={organizationSlug} memoryId={memoryId} open />
        ) : (
          <TmEntryExplorer
            organizationSlug={organizationSlug}
            memoryId={memoryId}
            localeCoverage={memory.localeCoverage}
            canEdit={canEdit}
            canExport={canExport}
            canReview={canReview}
            canBulkDelete={canEdit && Boolean(memory.capabilities?.bulk_mutation.allowed)}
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
        )}
        <Dialog
          open={dialog !== null}
          onOpenChange={(open) => {
            if (!open && !changeMemory.isPending) setDialog(null);
          }}
        >
          <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl [&_[data-slot=dialog-title]]:text-xl sm:max-w-[560px]">
            <DialogHeader>
              <DialogTitle>
                {dialog === "delete" ? (
                  <FormattedMessage
                    defaultMessage="Delete {name}?"
                    id="mCHQQizF/m"
                    values={{ name: memory.name }}
                    description="Delete memory title"
                  />
                ) : (
                  <FormattedMessage
                    defaultMessage="Memory details"
                    id="yfeKfTsE5F"
                    description="Edit memory title"
                  />
                )}
              </DialogTitle>
              <DialogDescription>
                {dialog === "delete" ? (
                  <FormattedMessage
                    defaultMessage="This permanently deletes the memory and its translation units. Connected projects will stop receiving matches. This can’t be undone."
                    id="wfpPGvrbbO"
                    description="Memory deletion warning"
                  />
                ) : (
                  <FormattedMessage
                    defaultMessage="Help your team know what belongs in this memory."
                    id="fjwHrdNPZG"
                    description="Memory description guidance"
                  />
                )}
              </DialogDescription>
            </DialogHeader>
            {dialog === "delete" ? (
              <>
                {projects.map((project) => (
                  <p className="text-sm" key={project.projectId}>
                    {project.projectName}
                  </p>
                ))}
                {canExport && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setDialog(null);
                      exportActionRef.current?.();
                    }}
                  >
                    <FormattedMessage
                      defaultMessage="Export first"
                      id="KwuzdrSQ3x"
                      description="Back up before deleting"
                    />
                  </Button>
                )}
                <label className="grid gap-2 text-sm">
                  <span>
                    <FormattedMessage
                      defaultMessage="Type {name} to confirm"
                      id="xrZRo2GqVw"
                      values={{ name: memory.name }}
                      description="Deletion confirmation"
                    />
                  </span>
                  <Input
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                  />
                </label>
              </>
            ) : (
              <>
                <label className="grid gap-2 text-sm">
                  <FormattedMessage
                    defaultMessage="Name"
                    id="xeSlfPWnku"
                    description="Memory name"
                  />
                  <Input
                    value={name}
                    maxLength={200}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                <label className="grid gap-2 text-sm">
                  <FormattedMessage
                    defaultMessage="Description"
                    id="Neko76qN+C"
                    description="Memory description"
                  />
                  <Textarea
                    value={description}
                    maxLength={10000}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                </label>
              </>
            )}
            <DialogFooter>
              <Button
                variant="outline"
                disabled={changeMemory.isPending}
                onClick={() => setDialog(null)}
              >
                <FormattedMessage {...messages.cancelAddEntry} />
              </Button>
              <Button
                variant={dialog === "delete" ? "destructive" : "default"}
                disabled={
                  changeMemory.isPending ||
                  (dialog === "delete" ? confirmation !== memory.name : !name.trim())
                }
                onClick={() => {
                  if (dialog) changeMemory.mutate(dialog);
                }}
              >
                {dialog === "delete" ? (
                  <FormattedMessage
                    defaultMessage="Delete memory"
                    id="jVeJt5eFVi"
                    description="Confirm memory removal"
                  />
                ) : (
                  <FormattedMessage
                    defaultMessage="Save changes"
                    id="/5KfpV877I"
                    description="Save memory details"
                  />
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Dialog open={addEntryOpen} onOpenChange={(open) => pageStore.setAddEntryOpen(open)}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl [&_[data-slot=dialog-title]]:text-xl sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>
                <FormattedMessage {...messages.addEntryDialogTitle} />
              </DialogTitle>
              <DialogDescription>
                <FormattedMessage {...messages.addEntryDialogDescription} />
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 md:grid-cols-2 [&_textarea]:min-h-28">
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

        <Dialog open={projectsOpen} onOpenChange={(open) => pageStore.setProjectsOpen(open)}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl [&_[data-slot=dialog-title]]:text-xl sm:max-w-[640px]">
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
                    <span className="block text-xs font-normal text-muted-foreground">
                      {project.targetLocales?.join(", ")}
                    </span>
                  </OrgNavLink>
                  <div className="flex flex-wrap items-center gap-3">
                    {canEdit && (
                      <label className="flex items-center gap-2 text-sm text-muted-foreground">
                        <FormattedMessage
                          defaultMessage="Priority"
                          id="IKY798qKA4"
                          description="Memory priority in this project"
                        />
                        <Input
                          key={project.priority}
                          className="h-8 w-20"
                          type="number"
                          min={0}
                          max={10000}
                          step={1}
                          defaultValue={project.priority}
                          disabled={setProjectWritable.isPending}
                          onBlur={(event) => {
                            const field = event.currentTarget;
                            const priority = field.valueAsNumber;
                            field.value = String(project.priority);
                            if (
                              Number.isInteger(priority) &&
                              priority >= 0 &&
                              priority <= 10000 &&
                              priority !== project.priority
                            )
                              setProjectWritable.mutate({ projectId: project.projectId, priority });
                          }}
                        />
                      </label>
                    )}
                    {canEdit ? (
                      <label className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Switch
                          size="sm"
                          checked={project.writable}
                          disabled={setProjectWritable.isPending}
                          onCheckedChange={(writable) =>
                            setProjectWritable.mutate({ projectId: project.projectId, writable })
                          }
                        />
                        <FormattedMessage {...messages.projectWritableLabel} />
                      </label>
                    ) : (
                      <Badge variant="outline">
                        <FormattedMessage
                          {...(project.writable
                            ? messages.projectWritableBadge
                            : messages.projectReadOnlyBadge)}
                        />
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
