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
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { observer } from "mobx-react-lite";
import { useRouter } from "next/navigation";
import {
  ArrowLeftIcon,
  CaretRightIcon,
  CheckIcon,
  ClockCounterClockwiseIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  FunnelSimpleIcon,
  LockSimpleIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  TrashIcon,
  UploadSimpleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import type {
  GlossaryConceptPageResponse,
  GlossaryProjectRecord,
  GlossaryRecord,
} from "@/lib/glossary/glossary-api.schema";
import {
  glossaryGenderValues,
  glossaryPartOfSpeechValues,
  glossaryTermStatusValues,
  glossaryTermFieldsForUsageStatus,
  glossaryTermTypeValues,
  type GlossaryTermUsageStatus,
} from "@/lib/glossary/glossary";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  GenderDisplay,
  PartOfSpeechDisplay,
  StatusLabel,
  TermTypeDisplay,
  readableEnumLabel,
} from "@/components/glossary/glossary-term-property-pickers";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { TypographyH1, TypographyP } from "@/components/ui/typography";
import { readApiError } from "@/lib/api-error";
import { getLocaleLabel } from "@/lib/i18n/locales";
import { apiClient } from "@/lib/api-client-instance";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { cn } from "@/lib/primitives/cn";

import { ProjectChips } from "../../../_components/project-chips";
import { glossaryDetailPageContentMessages as messages } from "./glossary-detail-page-content.messages";
import { glossaryConceptStatusTableMessages as tableMessages } from "./glossary-concept-status-table.messages";
import {
  DeleteConceptsDialog,
  GlossaryConceptBulkBar,
  GlossaryConceptStatusTable,
  GlossaryConceptTableFooter,
  GlossaryLanguagesMenu,
  GlossaryTermStatusChips,
  type GlossaryConceptSummary,
} from "./glossary-concept-status-table";
import { TOOLBAR_TOOL_CLASS, ToolbarTool } from "../../../_components/toolbar-tool";
import { leadTermsForBulkStatus } from "./glossary-term-lead";
import { GlossaryLoadError } from "./glossary-load-error";
import { useGlossary } from "./use-glossary";
import {
  GlossaryDetailPageStoreProvider,
  useGlossaryDetailPageStore,
} from "../store/glossary-detail-store-context";
import { glossaryImportModes, type GlossaryImportMode } from "../store/glossary-detail-page-store";

const CONCEPT_PAGE_SIZE = 10;
/** Requests a bulk action sends at once, so a large selection doesn't flood go-svc. */
const BULK_ACTION_CONCURRENCY = 4;

const importModeMessages = {
  create: { label: messages.importModeCreate, description: messages.importModeCreateDescription },
  update: { label: messages.importModeUpdate, description: messages.importModeUpdateDescription },
  merge: { label: messages.importModeMerge, description: messages.importModeMergeDescription },
  replace: {
    label: messages.importModeReplace,
    description: messages.importModeReplaceDescription,
  },
} satisfies Record<GlossaryImportMode, unknown>;

function teamControlLevelDisplayLabel(
  glossary: GlossaryRecord,
  intl: ReturnType<typeof useIntl>,
): string {
  const teamName = glossary.teamName?.trim();
  if (teamName) {
    return teamName;
  }

  return intl.formatMessage(messages.controlLevelTeam);
}

function TermStatusSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-muted/40 px-2",
        compact ? "h-5" : "h-7 w-full",
      )}
      aria-hidden="true"
    >
      <Skeleton className={cn("rounded-full", compact ? "size-2.5" : "size-3")} />
      <Skeleton className={cn("h-2.5", compact ? "w-14" : "w-20")} />
    </span>
  );
}

function ConceptListSkeleton() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6" aria-busy="true">
      <section className="flex flex-col gap-3">
        <Skeleton className="h-8 w-24" />
        <div className="flex items-center gap-2">
          <Skeleton className="size-5 rounded-md" />
          <Skeleton className="h-5 w-20 rounded-full" />
          <Skeleton className="h-5 w-24 rounded-full" />
          <Skeleton className="h-5 w-24 rounded-full" />
        </div>
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-full max-w-2xl" />
        <Skeleton className="h-7 w-72" />
      </section>
      <section className="grid gap-4">
        <div className="flex items-start justify-between gap-4">
          <div className="grid gap-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3 w-72 max-w-full" />
          </div>
          <Skeleton className="h-9 w-32" />
        </div>
        <div className="overflow-hidden rounded-lg border border-border">
          <div className="grid min-w-[760px] grid-cols-[1.4fr_2fr_1fr_1fr_1fr] gap-4 border-b border-border bg-muted/30 px-3 py-3">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="h-3 w-20 max-w-full" />
            ))}
          </div>
          {Array.from({ length: 10 }).map((_, index) => (
            <div
              key={index}
              className="grid min-w-[760px] grid-cols-[1.4fr_2fr_1fr_1fr_1fr] gap-4 border-b border-border px-3 py-4 last:border-b-0"
            >
              <div className="flex items-center gap-2">
                <Skeleton className="h-4 w-36 max-w-full" />
                <TermStatusSkeleton compact />
              </div>
              <Skeleton className="h-4 w-full max-w-xs" />
              <Skeleton className="h-4 w-24 max-w-full" />
              <Skeleton className="h-4 w-28 max-w-full" />
              <Skeleton className="h-4 w-28 max-w-full" />
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

function EnumFilterSelect({
  id,
  label,
  value,
  displayValue,
  onValueChange,
  children,
}: {
  id: string;
  label: string;
  value: string;
  displayValue: ReactNode;
  onValueChange: (value: string) => void;
  children: ReactNode;
}) {
  const active = value !== "all";
  return (
    <Select value={value} onValueChange={(next) => onValueChange(next ?? "all")}>
      <SelectTrigger
        id={id}
        aria-label={label}
        className={cn("w-full", active && "border-primary-border bg-primary-muted")}
      >
        <SelectValue>
          <span className="truncate">
            {label}: {displayValue}
          </span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent>{children}</SelectContent>
    </Select>
  );
}

export function NativeGlossaryDetail({
  organizationSlug,
  glossaryId,
  canManageGlossaries,
}: {
  organizationSlug: string;
  glossaryId: string;
  canManageGlossaries: boolean;
}) {
  return (
    <GlossaryDetailPageStoreProvider organizationSlug={organizationSlug} glossaryId={glossaryId}>
      <NativeGlossaryDetailView
        organizationSlug={organizationSlug}
        glossaryId={glossaryId}
        canManageGlossaries={canManageGlossaries}
      />
    </GlossaryDetailPageStoreProvider>
  );
}

const NativeGlossaryDetailView = observer(function NativeGlossaryDetailView({
  organizationSlug,
  glossaryId,
  canManageGlossaries,
}: {
  organizationSlug: string;
  glossaryId: string;
  canManageGlossaries: boolean;
}) {
  const intl = useIntl();
  const router = useRouter();
  const queryClient = useQueryClient();
  const store = useGlossaryDetailPageStore();
  const { client: goSvcClient } = useGoSvcClient();
  const glossaryHref = store.glossaryHref;
  const glossaryFileInputRef = useRef<HTMLInputElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);

  const { glossaryQuery, glossary, glossaryLoadFailed, canManage, canContribute, sourceLanguage } =
    useGlossary({
      organizationSlug,
      glossaryId,
      canManageGlossaries,
    });

  useEffect(() => {
    if (glossary) store.syncNameDraft(glossary.name);
  }, [glossary?.name, store]);

  const conceptsQuery = useQuery({
    queryKey: [
      "glossary-concepts-page",
      organizationSlug,
      glossaryId,
      store.conceptSearch,
      store.conceptLocale,
      store.conceptModifiedFrom,
      store.conceptLinguisticStatus,
      store.conceptPartOfSpeech,
      store.conceptTermType,
      store.conceptGender,
      store.conceptAuthor,
      store.conceptCursor,
      store.conceptSort,
      store.conceptUsageStatus,
    ],
    enabled: true,
    queryFn: async () => {
      try {
        return (await goSvcClient.glossary.concepts.page(organizationSlug, glossaryId, {
          limit: CONCEPT_PAGE_SIZE,
          sort: "primary_term",
          sortDir: store.conceptSort,
          includeArchived: false,
          ...(store.conceptSearch.trim() ? { search: store.conceptSearch.trim() } : {}),
          ...(store.conceptLocale ? { locale: store.conceptLocale } : {}),
          ...(store.conceptModifiedFrom ? { modifiedFrom: store.conceptModifiedFrom } : {}),
          ...(store.conceptLinguisticStatus
            ? { linguisticStatus: store.conceptLinguisticStatus }
            : {}),
          ...(store.conceptUsageStatus ? { usageStatus: store.conceptUsageStatus } : {}),
          ...(store.conceptPartOfSpeech ? { partOfSpeech: store.conceptPartOfSpeech } : {}),
          ...(store.conceptTermType ? { termType: store.conceptTermType } : {}),
          ...(store.conceptGender ? { gender: store.conceptGender } : {}),
          ...(store.conceptAuthor ? { createdByUserId: store.conceptAuthor } : {}),
          ...(store.conceptCursor ? { cursor: store.conceptCursor } : {}),
        })) as GlossaryConceptPageResponse;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadConceptsFailed)), {
          cause: error,
        });
      }
    },
    placeholderData: (previous) => previous,
  });

  const attachedProjectsQuery = useQuery({
    queryKey: ["glossary-projects", organizationSlug, glossaryId],
    enabled: true,
    queryFn: async () => {
      try {
        const body = await goSvcClient.glossary.projects.list(organizationSlug, glossaryId);
        return body.projects as GlossaryProjectRecord[];
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadProjectsFailed)), {
          cause: error,
        });
      }
    },
  });

  const projectsQuery = useQuery({
    queryKey: ["translation-projects", organizationSlug],
    enabled: true,
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects.$get({
        param: { organizationSlug },
      });
      if (!response.ok)
        throw new Error(
          await readApiError(response, intl.formatMessage(messages.loadProjectsFailed)),
        );
      return (await response.json()).projects as Array<{
        id: string;
        name: string;
        sourceLocale: string;
      }>;
    },
  });

  const membersQuery = useQuery({
    queryKey: ["org-members", organizationSlug, "glossary-authors"],
    enabled: true,
    queryFn: async () => {
      try {
        return await goSvcClient.member.list(organizationSlug);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadAuthorsFailed)), {
          cause: error,
        });
      }
    },
    retry: false,
  });

  const recordedAuthorsQuery = useQuery({
    queryKey: ["glossary-concepts-authors", organizationSlug, glossaryId],
    enabled: true,
    queryFn: async () => {
      try {
        return (await goSvcClient.glossary.concepts.authors(organizationSlug, glossaryId)) as {
          authors: Array<{ userId: string; displayName: string }>;
        };
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadAuthorsFailed)), {
          cause: error,
        });
      }
    },
    staleTime: 30_000,
    retry: false,
  });

  // Recorded authors first so former contributors remain selectable even
  // after losing their membership; active members without recorded
  // concepts are appended so they can still be picked.
  const authorOptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const author of recordedAuthorsQuery.data?.authors ?? [])
      byId.set(author.userId, author.displayName);
    for (const member of membersQuery.data?.members ?? []) {
      if (member.status === "active" && !byId.has(member.userId))
        byId.set(member.userId, member.displayName);
    }
    return [...byId]
      .map(([userId, displayName]) => ({ userId, displayName }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [recordedAuthorsQuery.data, membersQuery.data]);
  const concepts = conceptsQuery.data?.concepts ?? [];
  // Initial load renders the full skeleton; subsequent filter/search/sort
  // fetches keep previous data, so surface an explicit refreshing signal.
  const conceptsRefreshing = conceptsQuery.isFetching && !conceptsQuery.isLoading;
  const attachedProjectIds = useMemo(
    () => new Set((attachedProjectsQuery.data ?? []).map((project) => project.projectId)),
    [attachedProjectsQuery.data],
  );
  const availableProjects = (projectsQuery.data ?? []).filter(
    (project) =>
      !attachedProjectIds.has(project.id) &&
      (!glossary?.sourceLocale || project.sourceLocale === glossary.sourceLocale),
  );

  const invalidateProjects = () =>
    queryClient.invalidateQueries({
      queryKey: ["glossary-projects", organizationSlug, glossaryId],
    });

  const importConcepts = useMutation({
    mutationFn: async (file: File) => {
      const filename = file.name.toLowerCase();
      const isXlsx = filename.endsWith(".xlsx");
      const format = filename.endsWith(".tbx") ? "tbx" : isXlsx ? "xlsx" : "csv";
      const upload = await goSvcClient.glossary.importUpload(organizationSlug, glossaryId, {
        format,
        sourceFilename: file.name,
        contentType: file.type || "application/octet-stream",
        byteSize: file.size,
      });
      const headers = new Headers();
      for (const [name, values] of Object.entries(upload.upload.headers)) {
        headers.set(name, values.join(","));
      }
      const uploadResponse = await fetch(upload.upload.url, {
        method: upload.upload.method,
        headers,
        body: file,
      });
      if (!uploadResponse.ok) throw new Error(intl.formatMessage(messages.importTermsFailed));
      await goSvcClient.glossary.importFinalize(organizationSlug, glossaryId, {
        reportId: upload.reportId,
        mode: store.importMode,
        previewForMode: store.importMode,
        strictLocale: true,
        localeMapping: {},
        deduplicate: store.importDeduplicate,
      });
      return { reportId: upload.reportId };
    },
    onSuccess: ({ reportId }) => {
      store.closeImportDialog();
      if (glossaryFileInputRef.current) glossaryFileInputRef.current.value = "";
      router.push(`${glossaryHref}/imports/${encodeURIComponent(reportId)}`);
    },
    onError: (error) => toast.error(error.message),
  });

  const activeDropdownFilterCount = store.activeDropdownFilterCount;
  const activeFilterCount = store.activeFilterCount;
  const canExportFiltered = store.canExportFiltered;

  const exportGlossary = useMutation({
    mutationFn: async (input: {
      format: "csv" | "tbx" | "xlsx";
      scope: "complete" | "filtered";
      locales?: string[];
      search?: string;
      modifiedFrom?: string;
      linguisticStatus?: string;
      partOfSpeech?: string;
      termType?: string;
      gender?: string;
      createdByUserId?: string;
    }) => {
      const job = await goSvcClient.glossary.createExport(organizationSlug, glossaryId, {
        format: input.format,
        scope: input.scope,
        locales: input.locales,
        search: input.search,
        modifiedFrom: input.modifiedFrom,
        linguisticStatus: input.linguisticStatus,
        partOfSpeech: input.partOfSpeech,
        termType: input.termType,
        gender: input.gender,
        createdByUserId: input.createdByUserId,
      });
      return { reportId: job.reportId };
    },
    onSuccess: ({ reportId }) => {
      store.setExportDialogOpen(false);
      router.push(`${glossaryHref}/imports/${encodeURIComponent(reportId)}`);
    },
    onError: (error) => toast.error(error.message),
  });

  const updateGlossaryName = useMutation({
    mutationFn: async (name: string) => {
      try {
        const body = await goSvcClient.glossary.update(organizationSlug, glossaryId, { name });
        return body.glossary as GlossaryRecord;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(messages.updateGlossaryNameFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["glossary", organizationSlug, glossaryId],
      });
      toast.success(intl.formatMessage(messages.glossaryNameUpdated));
    },
  });

  const deleteGlossary = useMutation({
    mutationFn: async () => {
      try {
        await goSvcClient.glossary.delete(organizationSlug, glossaryId);
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(messages.deleteGlossaryFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["glossaries", organizationSlug] }),
        queryClient.invalidateQueries({ queryKey: ["native-glossaries", organizationSlug] }),
      ]);
      toast.success(intl.formatMessage(messages.glossaryDeleted));
      store.setDeleteGlossaryDialogOpen(false);
      router.push(`/org/${organizationSlug}/glossaries`);
    },
    onError: (error) => toast.error(error.message),
  });

  const invalidateConcepts = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["glossary-concepts-page", organizationSlug, glossaryId],
      }),
      queryClient.invalidateQueries({
        queryKey: ["glossary-concepts", organizationSlug, glossaryId],
      }),
    ]);

  const bulkDeleteConcepts = useMutation({
    mutationFn: async (conceptIds: string[]) => {
      const results = await mapWithConcurrency(conceptIds, BULK_ACTION_CONCURRENCY, (conceptId) =>
        goSvcClient.glossary.concepts.delete(organizationSlug, glossaryId, conceptId).then(
          () => true,
          () => false,
        ),
      );
      return {
        deleted: results.filter(Boolean).length,
        failed: results.filter((ok) => !ok).length,
      };
    },
    onSuccess: async ({ deleted, failed }) => {
      store.setBulkDeleteDialogOpen(false);
      store.clearSelection();
      await invalidateConcepts();
      if (deleted > 0)
        toast.success(intl.formatMessage(tableMessages.conceptsDeleted, { count: deleted }));
      if (failed > 0) toast.error(intl.formatMessage(tableMessages.deleteFailed));
    },
    onError: () => toast.error(intl.formatMessage(tableMessages.deleteFailed)),
  });

  const bulkChangeStatus = useMutation({
    mutationFn: async (input: {
      locale: string;
      status: GlossaryTermUsageStatus;
      concepts: GlossaryConceptSummary[];
    }) => {
      const fields = glossaryTermFieldsForUsageStatus(input.status);
      // Only each concept's lead term: alternatives keep their own statuses.
      const { terms, skipped } = leadTermsForBulkStatus(input.concepts, input.locale);
      const results = await mapWithConcurrency(terms, BULK_ACTION_CONCURRENCY, (term) =>
        goSvcClient.glossary.terms
          .update(organizationSlug, glossaryId, term.conceptId, term.termId, fields)
          .then(
            () => true,
            () => false,
          ),
      );
      return {
        locale: input.locale,
        skipped,
        updated: results.filter(Boolean).length,
        failed: results.filter((ok) => !ok).length,
      };
    },
    onSuccess: async ({ locale, skipped, updated, failed }) => {
      await invalidateConcepts();
      const language = getLocaleLabel(locale);
      if (updated === 0 && failed === 0) {
        toast.info(intl.formatMessage(tableMessages.noTermsToChange, { language }));
        return;
      }
      if (updated > 0)
        toast.success(
          intl.formatMessage(tableMessages.statusChanged, { count: updated, language }),
          skipped > 0
            ? {
                description: intl.formatMessage(tableMessages.alternativeTermsKept, {
                  count: skipped,
                }),
              }
            : undefined,
        );
      if (failed > 0) toast.error(intl.formatMessage(tableMessages.changeStatusFailed));
    },
    onError: () => toast.error(intl.formatMessage(tableMessages.changeStatusFailed)),
  });

  const saveGlossaryName = async () => {
    const name = store.trimmedNameDraft();
    if (!name || !glossary || !store.canSaveName(glossary.name)) {
      store.syncNameDraft(glossary?.name ?? store.nameDraft);
      return;
    }
    try {
      await updateGlossaryName.mutateAsync(name);
    } catch (error) {
      store.syncNameDraft(glossary.name);
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(messages.updateGlossaryNameFailed),
      );
    }
  };

  const attachProject = useMutation({
    mutationFn: async (projectId: string) => {
      try {
        await goSvcClient.glossary.projects.attach(organizationSlug, glossaryId, {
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
      toast.success(intl.formatMessage(messages.projectAssigned));
    },
    onError: (error) => toast.error(error.message),
  });

  const detachProject = useMutation({
    mutationFn: async (projectId: string) => {
      try {
        await goSvcClient.glossary.projects.detach(organizationSlug, glossaryId, projectId);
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

  if (glossaryQuery.isLoading) return <ConceptListSkeleton />;
  if (glossaryLoadFailed) {
    return (
      <GlossaryLoadError
        className="py-8"
        title={messages.loadGlossaryFailed}
        error={glossaryQuery.error}
        // The concepts were read alongside the glossary and failed with it: read both again.
        onRetry={() => void Promise.all([glossaryQuery.refetch(), conceptsQuery.refetch()])}
        isRetrying={glossaryQuery.isFetching}
      />
    );
  }
  if (!glossary) {
    return (
      <TypographyP className="py-8" size="small" tone="subtle">
        <FormattedMessage {...messages.notFound} />
      </TypographyP>
    );
  }
  if (conceptsQuery.isLoading) return <ConceptListSkeleton />;

  const targetLanguages = glossary.languages
    .filter((language) => !language.isSource)
    .map((language) => ({ locale: language.locale, name: language.name }));
  const visibleTargetLocales = store.visibleTargetLocales(
    targetLanguages.map((language) => language.locale),
  );
  const visibleTargetLanguages = targetLanguages.filter((language) =>
    visibleTargetLocales.includes(language.locale),
  );

  const goToNextConceptPage = () => {
    store.goToNextConceptPage(conceptsQuery.data?.nextCursor);
  };

  const goToPreviousConceptPage = () => {
    store.goToPreviousConceptPage();
  };

  const sourceLanguageLabel = glossary.languages.find((language) => language.isSource)?.name;
  const metaLine = [
    sourceLanguageLabel
      ? intl.formatMessage(tableMessages.subtitleSourceLocale, { language: sourceLanguageLabel })
      : null,
    intl.formatMessage(messages.targetLanguageCount, { count: targetLanguages.length }),
    glossary.controlLevel === "team" ? teamControlLevelDisplayLabel(glossary, intl) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const searchLabel = intl.formatMessage(messages.searchConceptsLabel);
  const filterLabel =
    activeDropdownFilterCount > 0
      ? `${intl.formatMessage(messages.filtersButton)} (${activeDropdownFilterCount})`
      : intl.formatMessage(messages.filtersButton);
  const searchVisible = searchOpen || store.conceptSearch !== "";
  const conceptIdsOnPage = concepts.map((concept) => concept.id);
  const selectedOnPage = conceptIdsOnPage.filter((id) => store.isConceptSelected(id));
  const selectedConcepts = concepts.filter((concept) => store.isConceptSelected(concept.id));
  const pageFrom = concepts.length > 0 ? store.conceptPageOffset * CONCEPT_PAGE_SIZE + 1 : 0;
  const pageTo = store.conceptPageOffset * CONCEPT_PAGE_SIZE + concepts.length;
  const bulkBusy = bulkDeleteConcepts.isPending || bulkChangeStatus.isPending;

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-5" data-testid="page-glossary">
      <section className="flex flex-col gap-3">
        <OrgNavLink
          href={`/org/${organizationSlug}/glossaries`}
          className="inline-flex w-fit items-center gap-1.5 rounded text-[13px] font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ArrowLeftIcon className="size-3.5" />
          <FormattedMessage {...messages.backToList} />
        </OrgNavLink>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {canManage ? (
              <>
                <TypographyH1 className="sr-only">{glossary.name}</TypographyH1>
                <Textarea
                  value={store.nameDraft}
                  onChange={(event) => store.setNameDraft(event.currentTarget.value)}
                  onBlur={() => {
                    if (store.consumeSkipNameBlurSave()) return;
                    void saveGlossaryName();
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      event.currentTarget.blur();
                    }
                    if (event.key === "Escape") {
                      event.preventDefault();
                      store.revertNameDraft(glossary.name);
                      event.currentTarget.blur();
                    }
                  }}
                  disabled={updateGlossaryName.isPending}
                  aria-label={intl.formatMessage(messages.editName)}
                  rows={1}
                  className={cn(
                    "font-heading min-h-0 shrink-0 resize-none overflow-hidden rounded-md border-transparent bg-transparent px-1 py-0 -ms-1 text-[28px] leading-9 font-bold tracking-tight text-balance text-foreground shadow-none md:text-[28px]",
                    "hover:bg-muted/40 focus-visible:border-transparent focus-visible:bg-muted/40 focus-visible:ring-0",
                  )}
                />
              </>
            ) : (
              <TypographyH1
                className="text-[28px] leading-9 tracking-tight"
                weight="bold"
                wrapStyle="balance"
              >
                {glossary.name}
              </TypographyH1>
            )}
            {glossary.description ? (
              <TypographyP className="max-w-3xl" size="small" tone="subtle">
                {glossary.description}
              </TypographyP>
            ) : null}
            <TypographyP size="small" tone="subtle">
              {metaLine}
            </TypographyP>
          </div>
          <div className="flex items-center gap-1.5">
            {canManage ? (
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
                  {glossary.source === "native" ? (
                    <DropdownMenuItem
                      onClick={() => store.setImportDialogOpen(true)}
                      disabled={importConcepts.isPending || exportGlossary.isPending}
                    >
                      <UploadSimpleIcon />
                      <FormattedMessage {...messages.importGlossary} />
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem
                    onClick={() => store.openExportDialog()}
                    disabled={exportGlossary.isPending || importConcepts.isPending}
                  >
                    <DownloadSimpleIcon />
                    <FormattedMessage {...messages.exportGlossary} />
                  </DropdownMenuItem>
                  <DropdownMenuItem render={<Link href={`${glossaryHref}/imports`} />}>
                    <ClockCounterClockwiseIcon />
                    <FormattedMessage {...messages.glossaryInterchangeHistory} />
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => store.setDeleteGlossaryDialogOpen(true)}
                    disabled={deleteGlossary.isPending}
                  >
                    <TrashIcon />
                    <FormattedMessage {...messages.deleteGlossary} />
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            {canContribute ? (
              <Button
                type="button"
                size="sm"
                onClick={() => router.push(`${glossaryHref}/concepts/new`)}
              >
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage {...messages.addTermAction} />
              </Button>
            ) : null}
          </div>
        </div>
        <ProjectChips
          projects={(attachedProjectsQuery.data ?? []).map((project) => ({
            id: project.projectId,
            name: project.projectName,
            href: project.externalUrl ?? `/org/${organizationSlug}/projects/${project.projectId}`,
            external: Boolean(project.externalUrl),
          }))}
          assignable={availableProjects.map((project) => ({ id: project.id, name: project.name }))}
          loaded={attachedProjectsQuery.isSuccess}
          canManage={canManage}
          assigning={attachProject.isPending}
          removing={detachProject.isPending}
          onAssign={(projectId) => attachProject.mutate(projectId)}
          onRemove={(projectId) => detachProject.mutate(projectId)}
          labels={{
            usedIn: intl.formatMessage(messages.usedInLabel),
            empty: intl.formatMessage(messages.noProjectsAssigned),
            assign: intl.formatMessage(messages.assignToProject),
            noAssignable: intl.formatMessage(messages.noAssignableProjects),
            remove: (name) => intl.formatMessage(messages.removeProject, { name }),
          }}
        />
        <nav
          aria-label={intl.formatMessage(tableMessages.sectionNavLabel)}
          className="flex items-center gap-5 border-b border-border text-sm"
        >
          <span
            aria-current="page"
            className="-mb-px inline-flex items-center gap-1.5 border-b-2 border-foreground pb-2 font-semibold text-foreground"
          >
            <FormattedMessage {...tableMessages.conceptsTab} />
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              {conceptsQuery.data?.total ?? 0}
            </span>
          </span>
          <Link
            href={`${glossaryHref}/history`}
            className="-mb-px border-b-2 border-transparent pb-2 font-medium text-muted-foreground hover:text-foreground"
          >
            <FormattedMessage {...tableMessages.activityTab} />
          </Link>
        </nav>
        {!canContribute ? (
          <p className="flex items-center gap-2 rounded-lg border border-border bg-muted px-3 py-2.5 text-[13px] text-muted-foreground">
            <LockSimpleIcon className="size-4 shrink-0" />
            <span>
              <span className="font-semibold text-foreground">
                <FormattedMessage {...tableMessages.viewOnlyTitle} />
              </span>{" "}
              <FormattedMessage {...tableMessages.viewOnlyDescription} />
            </span>
          </p>
        ) : null}
      </section>

      <section className="grid gap-3" aria-labelledby="glossary-terms-heading">
        <h2 id="glossary-terms-heading" className="sr-only">
          <FormattedMessage {...tableMessages.termsTitle} />
        </h2>
        <div className="flex flex-wrap items-center gap-1.5">
          <GlossaryTermStatusChips
            active={store.conceptUsageStatus}
            total={conceptsQuery.data?.total ?? 0}
            counts={conceptsQuery.data?.usageStatusCounts ?? {}}
            showClear={activeFilterCount > 0}
            onSelect={(status) => store.setConceptUsageStatus(status)}
            onClear={() => store.clearAllConceptFilters()}
          />
          {conceptsRefreshing ? (
            <span role="status" aria-label={intl.formatMessage(messages.refreshingConcepts)}>
              <Spinner className="size-3.5 text-muted-foreground" />
            </span>
          ) : null}
          <div className="ms-auto flex items-center gap-1.5">
            {searchVisible ? (
              <Input
                type="search"
                autoFocus={searchOpen && store.conceptSearch === ""}
                value={store.conceptSearch}
                onChange={(event) => store.setConceptSearch(event.currentTarget.value)}
                onBlur={() => {
                  if (store.conceptSearch === "") setSearchOpen(false);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    store.setConceptSearch("");
                    setSearchOpen(false);
                  }
                }}
                placeholder={intl.formatMessage(messages.searchConceptsPlaceholder)}
                aria-label={searchLabel}
                className="h-7 w-56 rounded-full text-sm md:w-72"
              />
            ) : (
              <ToolbarTool label={searchLabel}>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={TOOLBAR_TOOL_CLASS}
                  aria-label={searchLabel}
                  onClick={() => setSearchOpen(true)}
                >
                  <MagnifyingGlassIcon />
                </Button>
              </ToolbarTool>
            )}
            <GlossaryLanguagesMenu
              languages={targetLanguages}
              visibleLocales={visibleTargetLocales}
              onToggle={(locale) =>
                store.toggleTargetLocale(
                  locale,
                  targetLanguages.map((language) => language.locale),
                )
              }
            />
            <ToolbarTool label={filterLabel}>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className={cn(
                  TOOLBAR_TOOL_CLASS,
                  "relative",
                  activeDropdownFilterCount > 0 && "text-foreground",
                )}
                aria-label={filterLabel}
                onClick={() => store.openFilterDialog()}
              >
                <FunnelSimpleIcon />
                {activeDropdownFilterCount > 0 ? (
                  <span
                    aria-hidden
                    className="absolute end-0.5 top-0.5 size-1.5 rounded-full bg-primary-solid"
                  />
                ) : null}
              </Button>
            </ToolbarTool>
          </div>
        </div>
        <Dialog
          open={store.filterDialogOpen}
          onOpenChange={(open) => store.setFilterDialogOpen(open)}
        >
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>
                <FormattedMessage {...messages.filtersTitle} />
              </DialogTitle>
              <DialogDescription>
                <FormattedMessage {...messages.filtersDescription} />
              </DialogDescription>
            </DialogHeader>
            <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
              <EnumFilterSelect
                id="glossary-filter-locale"
                label={intl.formatMessage(messages.filterLanguagesLabel)}
                value={store.filterDraft.locale || "all"}
                displayValue={
                  store.filterDraft.locale || intl.formatMessage(messages.filterAllValue)
                }
                onValueChange={(value) => store.updateFilterDraft("locale", value ?? "all")}
              >
                <SelectItem value="all" label={intl.formatMessage(messages.filterAllValue)}>
                  {intl.formatMessage(messages.filterAllValue)}
                </SelectItem>
                {glossary.languages.map((language) => (
                  <SelectItem key={language.locale} value={language.locale} label={language.name}>
                    {language.name}
                  </SelectItem>
                ))}
              </EnumFilterSelect>
              <EnumFilterSelect
                id="glossary-filter-modified"
                label={intl.formatMessage(messages.filterLastModifiedLabel)}
                value={store.filterDraft.modified || "all"}
                displayValue={
                  store.filterDraft.modified === "24h"
                    ? intl.formatMessage(messages.lastModified24h)
                    : store.filterDraft.modified === "7d"
                      ? intl.formatMessage(messages.lastModified7d)
                      : store.filterDraft.modified === "30d"
                        ? intl.formatMessage(messages.lastModified30d)
                        : intl.formatMessage(messages.filterAllValue)
                }
                onValueChange={(value) => store.updateFilterDraft("modified", value ?? "all")}
              >
                <SelectItem value="all" label={intl.formatMessage(messages.filterAllValue)}>
                  {intl.formatMessage(messages.filterAllValue)}
                </SelectItem>
                <SelectItem value="24h" label={intl.formatMessage(messages.lastModified24h)}>
                  {intl.formatMessage(messages.lastModified24h)}
                </SelectItem>
                <SelectItem value="7d" label={intl.formatMessage(messages.lastModified7d)}>
                  {intl.formatMessage(messages.lastModified7d)}
                </SelectItem>
                <SelectItem value="30d" label={intl.formatMessage(messages.lastModified30d)}>
                  {intl.formatMessage(messages.lastModified30d)}
                </SelectItem>
              </EnumFilterSelect>
              <EnumFilterSelect
                id="glossary-filter-pos"
                label={intl.formatMessage(messages.filterPartOfSpeechLabel)}
                value={store.filterDraft.partOfSpeech || "all"}
                displayValue={
                  store.filterDraft.partOfSpeech
                    ? readableEnumLabel(store.filterDraft.partOfSpeech)
                    : intl.formatMessage(messages.filterAllValue)
                }
                onValueChange={(value) => store.updateFilterDraft("partOfSpeech", value ?? "all")}
              >
                <SelectItem value="all" label={intl.formatMessage(messages.filterAllValue)}>
                  {intl.formatMessage(messages.filterAllValue)}
                </SelectItem>
                {glossaryPartOfSpeechValues.map((value) => (
                  <SelectItem key={value} value={value} label={readableEnumLabel(value)}>
                    <PartOfSpeechDisplay value={value} />
                  </SelectItem>
                ))}
              </EnumFilterSelect>
              <EnumFilterSelect
                id="glossary-filter-term-type"
                label={intl.formatMessage(messages.filterTypeLabel)}
                value={store.filterDraft.termType || "all"}
                displayValue={
                  store.filterDraft.termType
                    ? readableEnumLabel(store.filterDraft.termType)
                    : intl.formatMessage(messages.filterAllValue)
                }
                onValueChange={(value) => store.updateFilterDraft("termType", value ?? "all")}
              >
                <SelectItem value="all" label={intl.formatMessage(messages.filterAllValue)}>
                  {intl.formatMessage(messages.filterAllValue)}
                </SelectItem>
                {glossaryTermTypeValues.map((value) => (
                  <SelectItem key={value} value={value} label={readableEnumLabel(value)}>
                    <TermTypeDisplay value={value} />
                  </SelectItem>
                ))}
              </EnumFilterSelect>
              <EnumFilterSelect
                id="glossary-filter-term-status"
                label={intl.formatMessage(messages.filterStatusLabel)}
                value={store.filterDraft.linguisticStatus || "all"}
                displayValue={
                  store.filterDraft.linguisticStatus
                    ? readableEnumLabel(store.filterDraft.linguisticStatus)
                    : intl.formatMessage(messages.filterAllValue)
                }
                onValueChange={(value) =>
                  store.updateFilterDraft("linguisticStatus", value ?? "all")
                }
              >
                <SelectItem value="all" label={intl.formatMessage(messages.filterAllValue)}>
                  {intl.formatMessage(messages.filterAllValue)}
                </SelectItem>
                {glossaryTermStatusValues.map((value) => (
                  <SelectItem key={value} value={value} label={readableEnumLabel(value)}>
                    <StatusLabel status={value} />
                  </SelectItem>
                ))}
              </EnumFilterSelect>
              <EnumFilterSelect
                id="glossary-filter-gender"
                label={intl.formatMessage(messages.filterGenderLabel)}
                value={store.filterDraft.gender || "all"}
                displayValue={
                  store.filterDraft.gender
                    ? readableEnumLabel(store.filterDraft.gender)
                    : intl.formatMessage(messages.filterAllValue)
                }
                onValueChange={(value) => store.updateFilterDraft("gender", value ?? "all")}
              >
                <SelectItem value="all" label={intl.formatMessage(messages.filterAllValue)}>
                  {intl.formatMessage(messages.filterAllValue)}
                </SelectItem>
                {glossaryGenderValues.map((value) => (
                  <SelectItem key={value} value={value} label={readableEnumLabel(value)}>
                    <GenderDisplay value={value} />
                  </SelectItem>
                ))}
              </EnumFilterSelect>
              <EnumFilterSelect
                id="glossary-filter-author"
                label={intl.formatMessage(messages.filterAuthorLabel)}
                value={store.filterDraft.author || "all"}
                displayValue={
                  authorOptions.find((member) => member.userId === store.filterDraft.author)
                    ?.displayName ||
                  store.filterDraft.author ||
                  intl.formatMessage(messages.filterAllValue)
                }
                onValueChange={(value) => store.updateFilterDraft("author", value ?? "all")}
              >
                <SelectItem value="all" label={intl.formatMessage(messages.filterAllValue)}>
                  {intl.formatMessage(messages.filterAllValue)}
                </SelectItem>
                {[
                  ...authorOptions,
                  ...(store.filterDraft.author &&
                  !authorOptions.some((member) => member.userId === store.filterDraft.author)
                    ? [
                        {
                          userId: store.filterDraft.author,
                          displayName: store.filterDraft.author,
                        },
                      ]
                    : []),
                ].map((author) => (
                  <SelectItem key={author.userId} value={author.userId} label={author.displayName}>
                    {author.displayName}
                  </SelectItem>
                ))}
              </EnumFilterSelect>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={store.filterDraftIsEmpty}
                onClick={() => store.clearFilterDraft()}
              >
                <XIcon data-icon="inline-start" />
                <FormattedMessage {...messages.clearFilters} />
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => store.setFilterDialogOpen(false)}
              >
                <FormattedMessage {...messages.filtersCancel} />
              </Button>
              <Button type="button" onClick={() => store.applyConceptFilters()}>
                <CheckIcon data-icon="inline-start" />
                <FormattedMessage {...messages.filtersApply} />
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {conceptsQuery.isError ? (
          <GlossaryLoadError
            title={messages.loadConceptsFailed}
            error={conceptsQuery.error}
            onRetry={() => void conceptsQuery.refetch()}
            isRetrying={conceptsQuery.isFetching}
          />
        ) : null}
        {store.selectedConceptCount > 0 ? (
          <GlossaryConceptBulkBar
            count={store.selectedConceptCount}
            languages={targetLanguages}
            busy={bulkBusy}
            canDelete={canManage}
            onClear={() => store.clearSelection()}
            onChangeStatus={(locale, status) =>
              bulkChangeStatus.mutate({ locale, status, concepts: selectedConcepts })
            }
            onDelete={() => store.setBulkDeleteDialogOpen(true)}
          />
        ) : null}
        <div
          className={cn(
            "transition-opacity",
            conceptsRefreshing && "pointer-events-none opacity-60",
          )}
          aria-busy={conceptsRefreshing || undefined}
        >
          <GlossaryConceptStatusTable
            concepts={concepts}
            sourceLanguage={sourceLanguage}
            targetLanguages={visibleTargetLanguages}
            selectable={canContribute}
            canDelete={canManage}
            isSelected={(conceptId) => store.isConceptSelected(conceptId)}
            allSelected={concepts.length > 0 && selectedOnPage.length === concepts.length}
            someSelected={selectedOnPage.length > 0}
            onToggleSelected={(conceptId) => store.toggleConceptSelected(conceptId)}
            onTogglePage={() => store.togglePageSelected(conceptIdsOnPage)}
            onOpen={(conceptId) => router.push(store.conceptHref(conceptId))}
            onDelete={(concept) => {
              store.clearSelection();
              store.toggleConceptSelected(concept.id);
              store.setBulkDeleteDialogOpen(true);
            }}
            footer={
              conceptsQuery.isSuccess && concepts.length === 0 ? (
                <div className="flex flex-col items-center gap-4 border-t border-border px-4 py-10 text-center">
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...messages.noConcepts} />
                  </TypographyP>
                  {canContribute || canManage ? (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {canContribute ? (
                        <Button
                          type="button"
                          onClick={() => router.push(`${glossaryHref}/concepts/new`)}
                        >
                          <PlusIcon data-icon="inline-start" />
                          <FormattedMessage {...messages.addConcept} />
                        </Button>
                      ) : null}
                      {canManage ? (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => store.setImportDialogOpen(true)}
                        >
                          <UploadSimpleIcon data-icon="inline-start" />
                          <FormattedMessage {...messages.importGlossary} />
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : (
                <GlossaryConceptTableFooter
                  from={pageFrom}
                  to={pageTo}
                  total={conceptsQuery.data?.total ?? 0}
                >
                  {conceptsQuery.data?.pagination.hasMore || store.conceptCursor ? (
                    <span className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={!store.conceptCursor || conceptsQuery.isFetching}
                        onClick={goToPreviousConceptPage}
                      >
                        <FormattedMessage {...messages.previousPage} />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!conceptsQuery.data?.nextCursor || conceptsQuery.isFetching}
                        onClick={goToNextConceptPage}
                      >
                        <CaretRightIcon data-icon="inline-start" />
                        <FormattedMessage {...messages.nextPage} />
                      </Button>
                    </span>
                  ) : null}
                </GlossaryConceptTableFooter>
              )
            }
          />
        </div>
      </section>

      <DeleteConceptsDialog
        open={store.bulkDeleteDialogOpen}
        concepts={selectedConcepts}
        glossaryName={glossary.name}
        pending={bulkDeleteConcepts.isPending}
        onOpenChange={(open) => store.setBulkDeleteDialogOpen(open)}
        onConfirm={() => bulkDeleteConcepts.mutate(selectedConcepts.map((concept) => concept.id))}
      />

      <Dialog
        open={canManage && store.exportDialogOpen}
        onOpenChange={(open) => {
          if (exportGlossary.isPending) return;
          store.setExportDialogOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.exportGlossaryTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.exportGlossaryDescription} />
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <fieldset className="grid gap-2">
              <legend className="text-sm font-medium text-foreground">
                <FormattedMessage {...messages.exportFormatLabel} />
              </legend>
              <div className="flex flex-wrap gap-2">
                {(["tbx", "csv", "xlsx"] as const).map((format) => (
                  <Button
                    key={format}
                    type="button"
                    variant={store.exportFormat === format ? "default" : "outline"}
                    size="sm"
                    onClick={() => store.setExportFormat(format)}
                  >
                    {format.toUpperCase()}
                  </Button>
                ))}
              </div>
            </fieldset>
            <fieldset className="grid gap-2">
              <legend className="text-sm font-medium text-foreground">
                <FormattedMessage {...messages.exportScopeLabel} />
              </legend>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant={store.exportScope === "complete" ? "default" : "outline"}
                  size="sm"
                  onClick={() => store.setExportScope("complete")}
                >
                  <FormattedMessage {...messages.exportScopeComplete} />
                </Button>
                <Button
                  type="button"
                  variant={store.exportScope === "filtered" ? "default" : "outline"}
                  size="sm"
                  disabled={!canExportFiltered}
                  onClick={() => store.setExportScope("filtered")}
                >
                  <FormattedMessage {...messages.exportScopeFiltered} />
                  {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                </Button>
              </div>
              {canExportFiltered ? (
                <p className="text-xs text-muted-foreground">
                  <FormattedMessage {...messages.exportFilteredSummary} />
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  <FormattedMessage {...messages.exportFilteredHint} />
                </p>
              )}
            </fieldset>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={exportGlossary.isPending}
              onClick={() => store.setExportDialogOpen(false)}
            >
              <FormattedMessage {...messages.cancelEdit} />
            </Button>
            <Button
              type="button"
              disabled={
                exportGlossary.isPending || (store.exportScope === "filtered" && !canExportFiltered)
              }
              onClick={() => {
                if (store.exportScope === "complete") {
                  exportGlossary.mutate(store.buildCompleteExportInput());
                } else {
                  exportGlossary.mutate(store.buildFilteredExportInput());
                }
              }}
            >
              {exportGlossary.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <DownloadSimpleIcon data-icon="inline-start" />
              )}
              <FormattedMessage {...messages.exportStart} />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={canManage && store.importDialogOpen}
        onOpenChange={(open) => {
          if (importConcepts.isPending) return;
          store.setImportDialogOpen(open);
          if (!open && glossaryFileInputRef.current) glossaryFileInputRef.current.value = "";
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.importGlossary} />
            </DialogTitle>
            <DialogDescription>
              {intl.formatMessage(messages.importGlossaryDescription, {
                glossaryName: glossary.name,
              })}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <fieldset className="grid gap-2" disabled={importConcepts.isPending}>
              <legend className="mb-2 text-sm font-medium text-foreground">
                <FormattedMessage {...messages.importModeLabel} />
              </legend>
              <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                {glossaryImportModes.map((mode) => {
                  const selected = store.importMode === mode;
                  return (
                    <label
                      key={mode}
                      className={cn(
                        "flex cursor-pointer items-start gap-2.5 px-3 py-2.5 text-sm transition-colors hover:bg-muted/50",
                        selected && "bg-primary-muted hover:bg-primary-muted",
                      )}
                    >
                      <input
                        type="radio"
                        name="glossary-import-mode"
                        value={mode}
                        checked={selected}
                        onChange={() => store.setImportMode(mode)}
                        className="mt-0.5 size-4 accent-primary"
                      />
                      <span className="grid gap-0.5">
                        <span
                          className={cn(
                            "font-medium text-foreground",
                            mode === "replace" && "text-destructive",
                          )}
                        >
                          <FormattedMessage {...importModeMessages[mode].label} />
                          {mode === "merge" ? (
                            <span className="font-normal text-muted-foreground">
                              {" · "}
                              <FormattedMessage {...messages.importModeRecommended} />
                            </span>
                          ) : null}
                        </span>
                        <span
                          className={cn(
                            "text-xs",
                            mode === "replace" ? "text-destructive" : "text-muted-foreground",
                          )}
                        >
                          {intl.formatMessage(importModeMessages[mode].description, {
                            count: conceptsQuery.data?.total ?? 0,
                          })}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="flex items-start gap-2">
              <Checkbox
                id="glossary-import-deduplicate"
                checked={store.importDeduplicate}
                disabled={importConcepts.isPending}
                onCheckedChange={(checked) => store.setImportDeduplicate(checked === true)}
              />
              <div className="grid gap-0.5">
                <Label htmlFor="glossary-import-deduplicate" className="text-sm font-normal">
                  <FormattedMessage {...messages.importDeduplicate} />
                </Label>
                <p className="text-xs text-muted-foreground">
                  <FormattedMessage {...messages.importDeduplicateDescription} />
                </p>
              </div>
            </div>
            <input
              ref={glossaryFileInputRef}
              id="glossary-file-import"
              type="file"
              accept=".csv,.tbx,.xlsx,text/csv,application/xml,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              aria-label={intl.formatMessage(messages.selectGlossaryFile)}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                store.setImportFile(file);
                importConcepts.mutate(file);
              }}
            />
            <label
              htmlFor="glossary-file-import"
              className="flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/20 px-6 py-8 text-center transition-colors hover:bg-muted/40 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50"
              aria-busy={importConcepts.isPending}
            >
              {importConcepts.isPending ? (
                <Spinner className="size-5" />
              ) : (
                <UploadSimpleIcon className="size-5" />
              )}
              <span className="text-sm font-medium text-foreground">
                {store.importFile?.name ?? <FormattedMessage {...messages.selectGlossaryFile} />}
              </span>
              <span className="text-xs text-muted-foreground">
                <FormattedMessage {...messages.importFormats} />
              </span>
            </label>
            {importConcepts.isPending ? (
              <p className="text-sm text-muted-foreground" aria-live="polite">
                <FormattedMessage {...messages.importingGlossary} />
              </p>
            ) : null}
            {importConcepts.isError ? (
              <p className="text-sm text-destructive" role="alert">
                {importConcepts.error instanceof Error
                  ? importConcepts.error.message
                  : intl.formatMessage(messages.importTermsFailed)}
              </p>
            ) : null}
            {store.importDiagnostics.length > 0 ? (
              <div className="grid gap-1.5" role="alert" aria-live="polite">
                <p className="text-sm font-medium text-destructive">
                  <FormattedMessage {...messages.termsImportBlockedTitle} />
                </p>
                <ul className="grid list-disc gap-1 pl-5 text-xs text-muted-foreground">
                  {store.importDiagnostics.map((entry, index) => (
                    // eslint-disable-next-line react/no-array-index-key
                    <li key={`${entry.code}-${index}`}>
                      {entry.message} <span className="font-mono">({entry.code})</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={importConcepts.isPending}
              onClick={() => store.setImportDialogOpen(false)}
            >
              <FormattedMessage {...messages.cancelEdit} />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={store.deleteGlossaryDialogOpen}
        onOpenChange={(open) => {
          if (!deleteGlossary.isPending) {
            store.setDeleteGlossaryDialogOpen(open);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...messages.confirmDeleteGlossaryTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              {intl.formatMessage(messages.confirmDeleteGlossaryDescription, {
                glossaryName: glossary.name,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteGlossary.isPending}>
              <FormattedMessage {...messages.cancelEdit} />
            </AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={deleteGlossary.isPending}
              onClick={() => deleteGlossary.mutate()}
            >
              {deleteGlossary.isPending ? <Spinner /> : <TrashIcon />}
              <FormattedMessage {...messages.deleteGlossary} />
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
});
