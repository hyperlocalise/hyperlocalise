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
import { toastBulkResult } from "@/components/ui/bulk-result-toast";
import { OperationProgress } from "@/components/ui/operation-progress";
import { LoadError } from "@/components/ui/load-error";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { observer } from "mobx-react-lite";
import { useRouter, useSearchParams } from "next/navigation";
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
import { useBulkRun } from "@/hooks/use-bulk-run";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { Text, Title, TypographyH1 } from "@/components/ui/typography";
import { readApiError } from "@/lib/api-error";
import { getLocaleLabel } from "@/lib/i18n/locales";
import { apiClient } from "@/lib/api-client-instance";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { cn } from "@/lib/primitives/cn";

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
import { GlossaryActivityFeed } from "./glossary-activity-feed";
import { GlossaryProjectsDialog } from "./glossary-projects-dialog";
import { glossaryProjectsDialogMessages as projectsMessages } from "./glossary-projects-dialog.messages";
import { GlossaryProposalsTab } from "./glossary-proposals-tab";
import { glossaryProposalsMessages as proposalsMessages } from "./glossary-proposals.messages";
import { GlossaryProposeTermPopover } from "./glossary-propose-term-popover";
import { GlossarySettingsTab } from "./glossary-settings-tab";
import { glossarySettingsTabMessages as settingsMessages } from "./glossary-settings-tab.messages";
import { invalidateGlossaryContents } from "./invalidate-glossary";
import { useGlossary } from "./use-glossary";
import {
  GlossaryDetailPageStoreProvider,
  useGlossaryDetailPageStore,
} from "../store/glossary-detail-store-context";
import { parseGlossaryDetailTab } from "../store/glossary-detail-page-store";

const CONCEPT_PAGE_SIZE = 10;
/** Requests a bulk action sends at once, so a large selection doesn't flood go-svc. */
const BULK_ACTION_CONCURRENCY = 4;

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
      <Skeleton shape="round" size={compact ? 2.5 : 3} />
      <Skeleton height={2.5} width={compact ? 14 : 20} />
    </span>
  );
}

function ConceptListSkeleton() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6" aria-busy="true">
      <Rows tagName="section" spacing="1.5u">
        <Skeleton height={8} width={24} />
        <Row spacing="1u" alignY="center">
          <Skeleton shape="tile" size={5} />
          <Skeleton shape="round" height={5} width={20} />
          <Skeleton shape="round" height={5} width={24} />
          <Skeleton shape="round" height={5} width={24} />
        </Row>
        <Skeleton height={8} width={64} />
        <Skeleton height={4} width="full" maxWidth={168} />
        <Skeleton height={7} width={72} />
      </Rows>
      <Box tagName="section" display="grid" spacing="2u">
        <Row spacing="2u" alignX="spaceBetween" alignY="start" width="auto">
          <Box display="grid" spacing="1u">
            <Skeleton height={4} width={24} />
            <Skeleton height={3} width={72} maxWidth="full" />
          </Box>
          <Skeleton height={9} width={32} />
        </Row>
        <Box overflow="hidden" borderRadius="medium" border="standard">
          <div className="grid min-w-[760px] grid-cols-[1.4fr_2fr_1fr_1fr_1fr] gap-4 border-b border-border bg-muted/30 px-3 py-3">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} height={3} width={20} maxWidth="full" />
            ))}
          </div>
          {Array.from({ length: 10 }).map((_, index) => (
            <div
              key={index}
              className="grid min-w-[760px] grid-cols-[1.4fr_2fr_1fr_1fr_1fr] gap-4 border-b border-border px-3 py-4 last:border-b-0"
            >
              <Row spacing="1u" alignY="center" width="auto">
                <Skeleton height={4} width={36} maxWidth="full" />
                <TermStatusSkeleton compact />
              </Row>
              <Skeleton height={4} width="full" maxWidth={80} />
              <Skeleton height={4} width={24} maxWidth="full" />
              <Skeleton height={4} width={28} maxWidth="full" />
              <Skeleton height={4} width={28} maxWidth="full" />
            </div>
          ))}
        </Box>
      </Box>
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
          <Text tagName="span" lineClamp={1} size="inherit">
            {label}: {displayValue}
          </Text>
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

function TabLink({
  href,
  active,
  count,
  children,
}: {
  href: string;
  active: boolean;
  count?: number;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={cn(
        "-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 pb-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        active
          ? "border-foreground font-semibold text-foreground"
          : "border-transparent font-medium text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
      {count === undefined ? null : (
        <Text tagName="span" size="xsmall" weight="medium" tone="subtle" numeric="tabular">
          {count}
        </Text>
      )}
    </Link>
  );
}

function ProjectChip({ project, orgSlug }: { project: GlossaryProjectRecord; orgSlug: string }) {
  const className =
    "inline-flex h-7 items-center rounded-full border border-border bg-muted/30 px-2.5 text-xs font-medium hover:underline";
  return project.externalUrl ? (
    <a href={project.externalUrl} target="_blank" rel="noreferrer" className={className}>
      {project.projectName}
    </a>
  ) : (
    <OrgNavLink href={`/org/${orgSlug}/projects/${project.projectId}`} className={className}>
      {project.projectName}
    </OrgNavLink>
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
  const [searchOpen, setSearchOpen] = useState(false);

  const activeTab = parseGlossaryDetailTab(useSearchParams().get("tab"));

  const {
    glossaryQuery,
    glossary,
    glossaryLoadFailed,
    canManage,
    canContribute,
    canReview,
    canPropose,
    proposalCount,
    missingRequiredLocaleCount,
    sourceLanguage,
  } = useGlossary({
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
  const attachedProjects = attachedProjectsQuery.data ?? [];
  const concepts = conceptsQuery.data?.concepts ?? [];
  // Initial load renders the full skeleton; subsequent filter/search/sort
  // fetches keep previous data, so surface an explicit refreshing signal.
  const conceptsRefreshing = conceptsQuery.isFetching && !conceptsQuery.isLoading;
  // Attached projects stay in the list: the dialog hides them until they are removed there.
  const availableProjects = (projectsQuery.data ?? []).filter(
    (project) => !glossary?.sourceLocale || project.sourceLocale === glossary.sourceLocale,
  );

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
    invalidateGlossaryContents(queryClient, organizationSlug, glossaryId);

  const bulkRun = useBulkRun<"delete" | "status">();
  /** What the delete in progress covers, so the dialog's list and count hold still. */
  const [deletingConcepts, setDeletingConcepts] = useState<readonly GlossaryConceptSummary[]>([]);
  const [changingLocale, setChangingLocale] = useState("");

  const deleteConcepts = async (conceptsToDelete: readonly GlossaryConceptSummary[]) => {
    setDeletingConcepts(conceptsToDelete);
    const result = await bulkRun.run("delete", {
      items: conceptsToDelete,
      run: ([concept]) =>
        goSvcClient.glossary.concepts.delete(organizationSlug, glossaryId, concept.id),
      concurrency: BULK_ACTION_CONCURRENCY,
    });
    store.setBulkDeleteDialogOpen(false);
    store.deselectConcepts(result.succeeded.map((concept) => concept.id));
    await invalidateConcepts();
    toastBulkResult(intl, result, {
      success: (count) => intl.formatMessage(tableMessages.conceptsDeleted, { count }),
      partial: (counts) => intl.formatMessage(tableMessages.partlyDeleted, counts),
      failure: (count) => intl.formatMessage(tableMessages.deleteFailed, { count }),
      stopped: (counts) => intl.formatMessage(tableMessages.deleteStopped, counts),
      onRetry: (failed) => void deleteConcepts(failed),
    });
  };

  const changeTermStatus = async (input: {
    locale: string;
    status: GlossaryTermUsageStatus;
    terms: ReturnType<typeof leadTermsForBulkStatus>["terms"];
    /** Alternative terms, which keep their own statuses. */
    alternativesKept: number;
  }) => {
    const language = getLocaleLabel(input.locale);
    if (input.terms.length === 0) {
      toast.info(intl.formatMessage(tableMessages.noTermsToChange, { language }));
      return;
    }
    const fields = glossaryTermFieldsForUsageStatus(input.status);
    setChangingLocale(input.locale);
    const result = await bulkRun.run("status", {
      items: input.terms,
      run: ([term]) =>
        goSvcClient.glossary.terms.update(
          organizationSlug,
          glossaryId,
          term.conceptId,
          term.termId,
          fields,
        ),
      concurrency: BULK_ACTION_CONCURRENCY,
    });
    // After a full run the selection stays, so the same concepts can get another change.
    if (result.failed.length + result.skipped.length > 0) {
      store.deselectConcepts(result.succeeded.map((term) => term.conceptId));
    }
    await invalidateConcepts();
    toastBulkResult(intl, result, {
      success: (count) => intl.formatMessage(tableMessages.statusChanged, { count, language }),
      successDescription:
        input.alternativesKept > 0
          ? intl.formatMessage(tableMessages.alternativeTermsKept, {
              count: input.alternativesKept,
            })
          : undefined,
      partial: (counts) =>
        intl.formatMessage(tableMessages.statusPartlyChanged, { ...counts, language }),
      failure: (count) => intl.formatMessage(tableMessages.changeStatusFailed, { count, language }),
      stopped: (counts) =>
        intl.formatMessage(tableMessages.statusChangeStopped, { ...counts, language }),
      onRetry: (failed) => void changeTermStatus({ ...input, terms: failed }),
    });
  };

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

  if (glossaryQuery.isLoading) return <ConceptListSkeleton />;
  if (glossaryLoadFailed) {
    return (
      <LoadError
        title={<FormattedMessage {...messages.loadGlossaryFailed} />}
        description={glossaryQuery.error?.message}
        // The concepts were read alongside the glossary and failed with it: read both again.
        onRetry={() => void Promise.all([glossaryQuery.refetch(), conceptsQuery.refetch()])}
        retrying={glossaryQuery.isFetching}
      />
    );
  }
  if (!glossary) {
    return (
      <Text className="py-8" size="small" tone="subtle">
        <FormattedMessage {...messages.notFound} />
      </Text>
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
  const isBulkDeleting = bulkRun.action === "delete";
  const bulkProgress =
    bulkRun.progress && bulkRun.progress.total > 1 ? (
      <OperationProgress
        label={
          isBulkDeleting
            ? intl.formatMessage(tableMessages.deleting)
            : intl.formatMessage(tableMessages.changingStatus, {
                language: getLocaleLabel(changingLocale),
              })
        }
        {...bulkRun.progress}
        onStop={bulkRun.stop}
        isStopping={bulkRun.isStopping}
      />
    ) : null;

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-5" data-testid="page-glossary">
      <Rows tagName="section" spacing="1.5u">
        <OrgNavLink
          href={`/org/${organizationSlug}/glossaries`}
          className="inline-flex w-fit items-center gap-1.5 rounded text-sm font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ArrowLeftIcon className="size-3.5" />
          <FormattedMessage {...messages.backToList} />
        </OrgNavLink>
        <Row
          spacing="2u"
          alignX="spaceBetween"
          alignY="start"
          wrap="wrap"
          constrainChildren={false}
        >
          <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="0.5u">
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
                    "font-heading min-h-0 shrink-0 resize-none overflow-hidden rounded-md border-transparent bg-transparent px-1 py-0 -ms-1 text-2xl font-bold tracking-tight text-balance text-foreground shadow-none md:text-2xl",
                    "hover:bg-muted/40 focus-visible:border-transparent focus-visible:bg-muted/40 focus-visible:ring-0",
                  )}
                />
              </>
            ) : (
              <Title
                tagName="h1"
                typographyRole="page-title"
                className="tracking-tight"
                weight="bold"
                wrapStyle="balance"
              >
                {glossary.name}
              </Title>
            )}
            {glossary.description ? (
              <Text className="max-w-3xl" size="small" tone="subtle">
                {glossary.description}
              </Text>
            ) : null}
            <Text size="small" tone="subtle">
              {metaLine}
            </Text>
          </Box>
          <Row spacing="0.75u" alignY="center" width="auto">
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
                      onClick={() => router.push(store.importHref)}
                      disabled={exportGlossary.isPending}
                    >
                      <UploadSimpleIcon />
                      <FormattedMessage {...messages.importGlossary} />
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem
                    onClick={() => store.openExportDialog()}
                    disabled={exportGlossary.isPending}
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
            {canReview ? (
              <Button
                type="button"
                size="sm"
                onClick={() => router.push(`${glossaryHref}/concepts/new`)}
              >
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage {...messages.addTermAction} />
              </Button>
            ) : canPropose ? (
              <GlossaryProposeTermPopover
                organizationSlug={organizationSlug}
                glossaryId={glossaryId}
                sourceLocale={glossary.sourceLocale}
                targetLocales={[
                  ...targetLanguages.map((language) => language.locale),
                  ...(glossary.requiredLocales ?? []),
                ]}
              />
            ) : null}
          </Row>
        </Row>
        <Row spacing="0.75u" alignY="center" wrap="wrap" constrainChildren={false}>
          <span className="me-1 text-xs text-muted-foreground">
            <FormattedMessage {...messages.usedInLabel} />
          </span>
          {attachedProjects.map((project) => (
            <ProjectChip key={project.projectId} project={project} orgSlug={organizationSlug} />
          ))}
          {attachedProjectsQuery.isSuccess && attachedProjects.length === 0 ? (
            <Text tagName="span" size="xsmall" tone="subtle">
              <FormattedMessage {...messages.noProjectsAssigned} />
            </Text>
          ) : null}
          {canManage ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              shape="pill"
              disabled={!attachedProjectsQuery.isSuccess}
              onClick={() => store.setProjectsDialogOpen(true)}
            >
              <FormattedMessage {...projectsMessages.manage} />
            </Button>
          ) : null}
        </Row>
        <nav
          aria-label={intl.formatMessage(tableMessages.sectionNavLabel)}
          className="flex items-center gap-5 overflow-x-auto border-b border-border text-sm"
        >
          <TabLink
            href={store.tabHref("concepts")}
            active={activeTab === "concepts"}
            count={conceptsQuery.data?.total ?? 0}
          >
            <FormattedMessage {...tableMessages.conceptsTab} />
          </TabLink>
          <TabLink
            href={store.tabHref("proposals")}
            active={activeTab === "proposals"}
            count={proposalCount}
          >
            <FormattedMessage {...proposalsMessages.tab} />
          </TabLink>
          <TabLink href={store.tabHref("activity")} active={activeTab === "activity"}>
            <FormattedMessage {...tableMessages.activityTab} />
          </TabLink>
          <TabLink href={store.tabHref("settings")} active={activeTab === "settings"}>
            <FormattedMessage {...settingsMessages.tab} />
          </TabLink>
        </nav>
        {!canContribute ? (
          <p className="flex items-center gap-2 rounded-lg border border-border bg-muted px-3 py-2.5 text-sm text-muted-foreground">
            <LockSimpleIcon className="size-4 shrink-0" />
            <span>
              <Text tagName="span" weight="semibold" tone="content" size="inherit">
                <FormattedMessage {...tableMessages.viewOnlyTitle} />
              </Text>{" "}
              <FormattedMessage {...tableMessages.viewOnlyDescription} />
            </span>
          </p>
        ) : null}
      </Rows>

      {activeTab === "proposals" ? (
        <GlossaryProposalsTab
          organizationSlug={organizationSlug}
          glossaryId={glossaryId}
          canReview={canReview}
        />
      ) : null}
      {activeTab === "activity" ? (
        <GlossaryActivityFeed organizationSlug={organizationSlug} glossaryId={glossaryId} />
      ) : null}
      {activeTab === "settings" ? (
        <GlossarySettingsTab
          organizationSlug={organizationSlug}
          glossary={glossary}
          canManage={canManage}
          missingRequiredLocaleCount={missingRequiredLocaleCount}
          projects={attachedProjects}
          onManageProjects={() => store.setProjectsDialogOpen(true)}
        />
      ) : null}
      {canManage ? (
        <GlossaryProjectsDialog
          open={store.projectsDialogOpen}
          onOpenChange={(open) => store.setProjectsDialogOpen(open)}
          organizationSlug={organizationSlug}
          glossaryId={glossaryId}
          glossaryLocales={glossary.languages.map((language) => language.locale)}
          projects={attachedProjects}
          assignable={availableProjects}
        />
      ) : null}

      {activeTab === "concepts" ? (
        <Box
          tagName="section"
          display="grid"
          spacing="1.5u"
          aria-labelledby="glossary-terms-heading"
        >
          <VisuallyHidden tagName="h2" id="glossary-terms-heading">
            <FormattedMessage {...tableMessages.termsTitle} />
          </VisuallyHidden>
          <Row spacing="0.75u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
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
                  size="compact"
                  className="w-56 rounded-full md:w-72"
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
          </Row>
          <Dialog
            open={store.filterDialogOpen}
            onOpenChange={(open) => store.setFilterDialogOpen(open)}
          >
            <DialogContent size="lg">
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
                    <SelectItem
                      key={author.userId}
                      value={author.userId}
                      label={author.displayName}
                    >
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
            <LoadError
              size="compact"
              title={<FormattedMessage {...messages.loadConceptsFailed} />}
              description={conceptsQuery.error?.message}
              onRetry={() => void conceptsQuery.refetch()}
              retrying={conceptsQuery.isFetching}
            />
          ) : null}
          {store.selectedConceptCount > 0 ? (
            <GlossaryConceptBulkBar
              count={store.selectedConceptCount}
              languages={targetLanguages}
              busy={bulkRun.isRunning}
              canDelete={canManage}
              onClear={() => store.clearSelection()}
              onChangeStatus={(locale, status) => {
                // Only each concept's lead term: alternatives keep their own statuses.
                const { terms, skipped } = leadTermsForBulkStatus(selectedConcepts, locale);
                void changeTermStatus({ locale, status, terms, alternativesKept: skipped });
              }}
              onDelete={() => store.setBulkDeleteDialogOpen(true)}
            />
          ) : null}
          {store.bulkDeleteDialogOpen ? null : bulkProgress}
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
              selectionLocked={bulkRun.isRunning}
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
                    <Text size="small" tone="subtle">
                      <FormattedMessage {...messages.noConcepts} />
                    </Text>
                    {canContribute || canManage ? (
                      <Row
                        spacing="1u"
                        alignX="center"
                        alignY="center"
                        wrap="wrap"
                        constrainChildren={false}
                        width="auto"
                      >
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
                            onClick={() => router.push(store.importHref)}
                          >
                            <UploadSimpleIcon data-icon="inline-start" />
                            <FormattedMessage {...messages.importGlossary} />
                          </Button>
                        ) : null}
                      </Row>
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
        </Box>
      ) : null}

      <DeleteConceptsDialog
        open={store.bulkDeleteDialogOpen}
        concepts={isBulkDeleting ? deletingConcepts : selectedConcepts}
        glossaryName={glossary.name}
        pending={isBulkDeleting}
        progress={bulkProgress}
        onOpenChange={(open) => store.setBulkDeleteDialogOpen(open)}
        onConfirm={() => void deleteConcepts(selectedConcepts)}
      />

      <Dialog
        open={canManage && store.exportDialogOpen}
        onOpenChange={(open) => {
          if (exportGlossary.isPending) return;
          store.setExportDialogOpen(open);
        }}
      >
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.exportGlossaryTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.exportGlossaryDescription} />
            </DialogDescription>
          </DialogHeader>
          <Box display="grid" spacing="2u">
            <fieldset className="grid gap-2">
              <legend className="text-sm font-medium text-foreground">
                <FormattedMessage {...messages.exportFormatLabel} />
              </legend>
              <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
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
              </Row>
            </fieldset>
            <fieldset className="grid gap-2">
              <legend className="text-sm font-medium text-foreground">
                <FormattedMessage {...messages.exportScopeLabel} />
              </legend>
              <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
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
              </Row>
              {canExportFiltered ? (
                <Text size="xsmall" tone="subtle">
                  <FormattedMessage {...messages.exportFilteredSummary} />
                </Text>
              ) : (
                <Text size="xsmall" tone="subtle">
                  <FormattedMessage {...messages.exportFilteredHint} />
                </Text>
              )}
            </fieldset>
          </Box>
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

      <ConfirmDialog
        open={store.deleteGlossaryDialogOpen}
        onOpenChange={(open) => {
          store.setDeleteGlossaryDialogOpen(open);
        }}
        title={<FormattedMessage {...messages.confirmDeleteGlossaryTitle} />}
        description={intl.formatMessage(messages.confirmDeleteGlossaryDescription, {
          glossaryName: glossary.name,
        })}
        cancelLabel={<FormattedMessage {...messages.cancelEdit} />}
        confirmLabel={<FormattedMessage {...messages.deleteGlossary} />}
        icon={TrashIcon}
        destructive
        pending={deleteGlossary.isPending}
        onConfirm={() => deleteGlossary.mutate()}
      />
    </main>
  );
});
