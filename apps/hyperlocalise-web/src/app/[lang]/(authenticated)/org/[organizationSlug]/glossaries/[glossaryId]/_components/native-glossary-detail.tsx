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
import { LIST_PAGE_SIZE } from "@/components/ui/list-end";
import { useKeptFilters } from "@/components/app-shell/store/use-kept-filters";
import {
  resolveProjectIcon,
  type ProjectIcon,
} from "@/packages/projects/choosing-project-icons/project-icon";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { LoadError } from "@/components/ui/load-error";
import { useMemo, useRef } from "react";
import Link from "next/link";
import { observer } from "mobx-react-lite";
import { useRouter, useSearchParams } from "next/navigation";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import type {
  GlossaryConceptPageResponse,
  GlossaryProjectRecord,
  GlossaryResponse,
} from "@/lib/glossary/glossary-api.schema";
import { glossaryTermFieldsForUsageStatus } from "@/lib/glossary/glossary-term-properties";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { readApiError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { conceptSortQuery } from "@/packages/glossaries/browsing-concepts/concept-sort";
import { GlossaryConceptList } from "@/packages/glossaries/browsing-concepts/glossary-concept-list";
import { useConceptBulkActions } from "@/packages/glossaries/browsing-concepts/use-concept-bulk-actions";
import { GlossaryHeader } from "@/packages/glossaries/editing-glossaries/glossary-header";
import { GlossaryMenu } from "@/packages/glossaries/editing-glossaries/glossary-menu";
import { GlossaryPageSkeleton } from "@/packages/glossaries/editing-glossaries/glossary-page-skeleton";
import type { GlossaryProjectChanges } from "@/packages/glossaries/editing-glossaries/glossary-project";
import { GlossaryTabs } from "@/packages/glossaries/editing-glossaries/glossary-tabs";
import { ExportGlossaryDialog } from "@/packages/glossaries/exchanging-terms/export-glossary-dialog";
import { exportGlossaryDialogMessages as exportMessages } from "@/packages/glossaries/exchanging-terms/export-glossary-dialog.messages";
import { useGlossaryConceptSavedViews } from "./use-glossary-concept-saved-views";
import { glossaryDetailPageContentMessages as messages } from "./glossary-detail-page-content.messages";
import { glossaryHeaderMessages as headerMessages } from "@/packages/glossaries/editing-glossaries/glossary-header.messages";
import { WorkspaceGlossaryActivityFeed } from "./workspace-glossary-activity-feed";
import { WorkspaceGlossaryProposals } from "./workspace-glossary-proposals";
import { WorkspaceGlossaryTermFinder } from "./workspace-glossary-term-finder";
import { WorkspaceProposeTermPopover } from "./workspace-propose-term-popover";
import { DeleteGlossaryDialog } from "@/packages/glossaries/editing-glossaries/delete-glossary-dialog";
import { GlossaryProjectsDialog } from "@/packages/glossaries/editing-glossaries/glossary-projects-dialog";
import { glossaryProjectsDialogMessages as projectsMessages } from "@/packages/glossaries/editing-glossaries/glossary-projects-dialog.messages";
import {
  GlossarySettingsPanel,
  type GlossarySettings,
} from "@/packages/glossaries/editing-glossaries/glossary-settings-panel";
import { glossarySettingsPanelMessages as settingsMessages } from "@/packages/glossaries/editing-glossaries/glossary-settings-panel.messages";
import { invalidateGlossaryContents } from "./invalidate-glossary";
import { useGlossary } from "./use-glossary";
import {
  GlossaryDetailPageStoreProvider,
  useGlossaryDetailPageStore,
} from "../store/glossary-detail-store-context";
import { parseGlossaryDetailTab } from "../store/glossary-detail-page-store";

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
  useKeptFilters("concepts", store.concepts.place, (kept) => store.concepts.returnTo(kept));

  const requestedTab = parseGlossaryDetailTab(useSearchParams().get("tab"));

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

  const conceptsQuery = useInfiniteQuery({
    queryKey: [
      "glossary-concepts-page",
      organizationSlug,
      glossaryId,
      store.concepts.search,
      store.concepts.filters.locale,
      store.concepts.modifiedFrom,
      store.concepts.filters.linguisticStatus,
      store.concepts.filters.partOfSpeech,
      store.concepts.filters.termType,
      store.concepts.filters.gender,
      store.concepts.filters.author,
      store.concepts.sort,
      store.concepts.usageStatus,
    ],
    enabled: true,
    initialPageParam: "",
    getNextPageParam: (page: GlossaryConceptPageResponse) => page.nextCursor || undefined,
    queryFn: async ({ pageParam: cursor }) => {
      try {
        return (await goSvcClient.glossary.concepts.page(organizationSlug, glossaryId, {
          limit: LIST_PAGE_SIZE,
          ...conceptSortQuery(store.concepts.sort),
          includeArchived: false,
          ...(store.concepts.search.trim() ? { search: store.concepts.search.trim() } : {}),
          ...(store.concepts.filters.locale ? { locale: store.concepts.filters.locale } : {}),
          ...(store.concepts.modifiedFrom ? { modifiedFrom: store.concepts.modifiedFrom } : {}),
          ...(store.concepts.filters.linguisticStatus
            ? { linguisticStatus: store.concepts.filters.linguisticStatus }
            : {}),
          ...(store.concepts.usageStatus ? { usageStatus: store.concepts.usageStatus } : {}),
          ...(store.concepts.filters.partOfSpeech
            ? { partOfSpeech: store.concepts.filters.partOfSpeech }
            : {}),
          ...(store.concepts.filters.termType ? { termType: store.concepts.filters.termType } : {}),
          ...(store.concepts.filters.gender ? { gender: store.concepts.filters.gender } : {}),
          ...(store.concepts.filters.author
            ? { createdByUserId: store.concepts.filters.author }
            : {}),
          ...(cursor ? { cursor } : {}),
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
    const byId = new Map<
      string,
      { userId: string; displayName: string; avatarUrl?: string | null }
    >();
    for (const { userId, displayName } of recordedAuthorsQuery.data?.authors ?? [])
      byId.set(userId, { userId, displayName });
    for (const { userId, displayName, avatarUrl, status } of membersQuery.data?.members ?? []) {
      const author = byId.get(userId);
      if (author) author.avatarUrl = avatarUrl;
      else if (status === "active") byId.set(userId, { userId, displayName, avatarUrl });
    }
    return [...byId.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [recordedAuthorsQuery.data, membersQuery.data]);
  const attachedProjects = attachedProjectsQuery.data ?? [];
  const conceptPages = conceptsQuery.data?.pages;
  const latestConceptPage = conceptPages?.at(-1);
  // A concept can move between two steps, and then comes twice.
  const concepts = [
    ...new Map(
      conceptPages?.flatMap((page) => page.concepts).map((concept) => [concept.id, concept]),
    ).values(),
  ];
  // Initial load renders the full skeleton; subsequent filter/search/sort
  // fetches keep previous data, so surface an explicit refreshing signal.
  const conceptsRefreshing =
    conceptsQuery.isFetching && !conceptsQuery.isLoading && !conceptsQuery.isFetchingNextPage;
  // Attached projects stay in the list: the dialog hides them until they are removed there.
  const availableProjects = (projectsQuery.data ?? []).filter(
    (project) => !glossary?.sourceLocale || project.sourceLocale === glossary.sourceLocale,
  );

  const exportFailure = useFailureNotice();
  const exportGlossary = useMutation({
    onMutate: exportFailure.clear,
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
    onError: (error) => exportFailure.show(intl.formatMessage(exportMessages.exportFailed), error),
  });

  const projectsMark = useDoneMark();
  const saveGlossaryName = async (name: string) => {
    try {
      await goSvcClient.glossary.update(organizationSlug, glossaryId, { name });
    } catch (error) {
      throw new Error(
        goSvcErrorMessage(error, intl.formatMessage(headerMessages.updateGlossaryNameFailed)),
        { cause: error },
      );
    }
    await queryClient.invalidateQueries({ queryKey: ["glossary", organizationSlug, glossaryId] });
  };

  const iconSavesInFlight = useRef(0);
  const saveGlossaryIcon = async (icon: ProjectIcon | null) => {
    const queryKey = ["glossary", organizationSlug, glossaryId];
    iconSavesInFlight.current += 1;
    // Shows right away; a failed save puts the previous one back.
    await queryClient.cancelQueries({ queryKey });
    const previous = queryClient.getQueryData<GlossaryResponse>(queryKey);
    queryClient.setQueryData<GlossaryResponse>(queryKey, (current) =>
      current ? { ...current, glossary: { ...current.glossary, icon } } : current,
    );
    try {
      await goSvcClient.glossary.update(organizationSlug, glossaryId, { icon });
    } catch (error) {
      queryClient.setQueryData(queryKey, previous);
      throw new Error(
        goSvcErrorMessage(error, intl.formatMessage(headerMessages.updateGlossaryIconFailed)),
        { cause: error },
      );
    } finally {
      iconSavesInFlight.current -= 1;
      // The projects dialog, the history and the library show the icon too. While a newer pick is
      // still saving, reading back would show the older one: that pick reads back when it is done.
      if (iconSavesInFlight.current === 0) {
        void Promise.all([
          invalidateConcepts(),
          queryClient.invalidateQueries({ queryKey: ["glossaries", organizationSlug] }),
          queryClient.invalidateQueries({ queryKey: ["native-glossaries", organizationSlug] }),
        ]);
      }
    }
  };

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
      // oxlint-disable-next-line hyperlocalise/no-success-toast -- The page closes with it.
      toast.success(intl.formatMessage(messages.glossaryDeleted));
      store.setDeleteGlossaryDialogOpen(false);
      router.push(`/org/${organizationSlug}/glossaries`);
    },
  });

  const invalidateConcepts = () =>
    invalidateGlossaryContents(queryClient, organizationSlug, glossaryId);

  const bulk = useConceptBulkActions({
    store: store.concepts,
    onDeleteConcept: (conceptId) =>
      goSvcClient.glossary.concepts.delete(organizationSlug, glossaryId, conceptId),
    onChangeTermStatus: ({ conceptId, termId }, status) =>
      goSvcClient.glossary.terms.update(
        organizationSlug,
        glossaryId,
        conceptId,
        termId,
        glossaryTermFieldsForUsageStatus(status),
      ),
    onChanged: invalidateConcepts,
  });

  const saveSettings = async (changes: Partial<GlossarySettings>) => {
    try {
      await goSvcClient.glossary.update(organizationSlug, glossaryId, changes);
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, intl.formatMessage(settingsMessages.saveFailed)), {
        cause: error,
      });
    } finally {
      await invalidateConcepts();
    }
  };

  const saveProjects = async (changes: GlossaryProjectChanges) => {
    try {
      await goSvcClient.glossary.projects.save(organizationSlug, glossaryId, changes);
      projectsMark.show(intl.formatMessage(doneMarkMessages.saved));
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, intl.formatMessage(projectsMessages.saveFailed)), {
        cause: error,
      });
    } finally {
      // The dialog doesn't wait for this.
      void invalidateConcepts();
    }
  };

  const locales = glossary?.languages.map((language) => language.locale) ?? [];
  const savedViews = useGlossaryConceptSavedViews({ organizationSlug, locales });

  if (glossaryQuery.isLoading) return <GlossaryPageSkeleton />;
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
      <Box paddingY="4u">
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.notFound} />
        </Text>
      </Box>
    );
  }
  if (conceptsQuery.isLoading) return <GlossaryPageSkeleton />;

  /** Adding what the search finds needs both: a contributor's terms are proposals. */
  const canFindTerms = canContribute && canPropose;
  const activeTab = requestedTab === "find" && !canFindTerms ? "concepts" : requestedTab;

  const targetLocales = glossary.languages
    .filter((language) => !language.isSource)
    .map((language) => language.locale);
  const glossaryProjects = attachedProjects.map((project) => ({
    ...project,
    glossaries: project.glossaries ?? [],
  }));
  const addConcept = () => router.push(`${glossaryHref}/concepts/new`);
  const importTerms = () => router.push(store.importHref);

  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="page"
      display="flex"
      flexDirection="column"
      spacing="3u"
      data-testid="page-glossary"
    >
      <GlossaryHeader
        glossary={{
          name: glossary.name,
          icon: resolveProjectIcon(glossary.icon, glossary.id),
          hasCustomIcon: glossary.icon != null,
          description: glossary.description,
          sourceLocale: glossary.languages.find((language) => language.isSource)?.locale,
          targetLanguageCount: targetLocales.length,
          team:
            glossary.controlLevel === "team"
              ? glossary.teamName?.trim() || intl.formatMessage(headerMessages.controlLevelTeam)
              : null,
        }}
        canManage={canManage}
        canContribute={canContribute}
        menu={
          canManage ? (
            <GlossaryMenu
              historyLink={<Link href={`${glossaryHref}/imports`} />}
              exporting={exportGlossary.isPending}
              deleting={deleteGlossary.isPending}
              onImport={glossary.source === "native" ? importTerms : undefined}
              onExport={() => store.openExportDialog()}
              onDelete={() => store.setDeleteGlossaryDialogOpen(true)}
            />
          ) : null
        }
        onAddTerm={canReview ? addConcept : undefined}
        action={
          canPropose ? (
            <WorkspaceProposeTermPopover
              organizationSlug={organizationSlug}
              glossaryId={glossaryId}
              sourceLocale={glossary.sourceLocale}
              targetLocales={[...targetLocales, ...(glossary.requiredLocales ?? [])]}
            />
          ) : null
        }
        projects={attachedProjectsQuery.data}
        projectsMark={projectsMark.markAt()}
        renderProjectLink={(project, content) =>
          project.externalUrl ? (
            <a href={project.externalUrl} target="_blank" rel="noreferrer" {...content} />
          ) : (
            <OrgNavLink
              href={`/org/${organizationSlug}/projects/${project.projectId}`}
              {...content}
            />
          )
        }
        onRename={saveGlossaryName}
        onIconChange={saveGlossaryIcon}
        onManageProjects={() => store.setProjectsDialogOpen(true)}
        tabs={
          <GlossaryTabs
            active={activeTab}
            conceptCount={latestConceptPage?.total ?? 0}
            proposalCount={proposalCount}
            canFindTerms={canFindTerms}
            renderTabLink={(tab, props) => (
              <Link href={store.tabHref(tab)} scroll={false} {...props} />
            )}
          />
        }
      />

      {activeTab === "find" ? (
        <WorkspaceGlossaryTermFinder
          organizationSlug={organizationSlug}
          glossaryId={glossaryId}
          projectsQuery={attachedProjectsQuery}
          canReview={canReview}
          onManageProjects={canManage ? () => store.setProjectsDialogOpen(true) : undefined}
        />
      ) : null}
      {activeTab === "proposals" ? (
        <WorkspaceGlossaryProposals
          organizationSlug={organizationSlug}
          glossaryId={glossaryId}
          canReview={canReview}
        />
      ) : null}
      {activeTab === "activity" ? (
        <WorkspaceGlossaryActivityFeed
          organizationSlug={organizationSlug}
          glossaryId={glossaryId}
        />
      ) : null}
      {activeTab === "settings" ? (
        <GlossarySettingsPanel
          glossaryId={glossary.id}
          sourceLocale={glossary.sourceLocale}
          locales={locales}
          settings={{
            defaultIncludeWordForms: glossary.defaultIncludeWordForms ?? true,
            defaultCaseSensitive: glossary.defaultCaseSensitive ?? false,
            requiredLocales: glossary.requiredLocales ?? [],
            allowProposals: glossary.allowProposals ?? true,
          }}
          canManage={canManage}
          missingRequiredLocaleCount={missingRequiredLocaleCount}
          projects={glossaryProjects}
          onSave={saveSettings}
          onManageProjects={() => store.setProjectsDialogOpen(true)}
        />
      ) : null}
      {canManage ? (
        <GlossaryProjectsDialog
          open={store.projectsDialogOpen}
          onOpenChange={(open) => store.setProjectsDialogOpen(open)}
          glossaryId={glossaryId}
          glossaryLocales={locales}
          projects={glossaryProjects}
          assignable={availableProjects}
          onSave={saveProjects}
        />
      ) : null}

      {activeTab === "concepts" ? (
        <GlossaryConceptList
          store={store.concepts}
          glossaryName={glossary.name}
          sourceLanguage={sourceLanguage}
          languages={glossary.languages}
          authors={authorOptions}
          concepts={concepts}
          total={latestConceptPage?.total ?? 0}
          usageStatusCounts={latestConceptPage?.usageStatusCounts ?? {}}
          onShowMore={
            conceptsQuery.hasNextPage ? () => void conceptsQuery.fetchNextPage() : undefined
          }
          isLoadingMore={conceptsQuery.isFetchingNextPage}
          loaded={conceptsQuery.isSuccess}
          isFetching={conceptsQuery.isFetching}
          refreshing={conceptsRefreshing}
          loadError={conceptsQuery.error?.message}
          onRetry={() => void conceptsQuery.refetch()}
          canContribute={canContribute}
          canManage={canManage}
          bulk={bulk}
          savedViews={savedViews}
          onOpen={(conceptId) => router.push(store.conceptHref(conceptId))}
          onAdd={addConcept}
          onImport={importTerms}
        />
      ) : null}

      <ExportGlossaryDialog
        open={canManage && store.exportDialogOpen}
        onOpenChange={(open) => {
          exportFailure.clear();
          store.setExportDialogOpen(open);
        }}
        failure={exportFailure.notice}
        format={store.exportFormat}
        onFormatChange={(format) => store.setExportFormat(format)}
        scope={store.exportScope}
        onScopeChange={(scope) => store.setExportScope(scope)}
        canExportFiltered={store.canExportFiltered}
        filterCount={store.concepts.activeFilterCount}
        pending={exportGlossary.isPending}
        onExport={() =>
          exportGlossary.mutate(
            store.exportScope === "complete"
              ? store.buildCompleteExportInput()
              : store.buildFilteredExportInput(),
          )
        }
      />

      <DeleteGlossaryDialog
        open={store.deleteGlossaryDialogOpen}
        onOpenChange={(open) => {
          store.setDeleteGlossaryDialogOpen(open);
          if (!open) deleteGlossary.reset();
        }}
        glossary={glossary}
        projects={attachedProjectsQuery}
        pending={deleteGlossary.isPending}
        error={deleteGlossary.error?.message}
        onExport={() => {
          store.setDeleteGlossaryDialogOpen(false);
          store.openExportDialog();
        }}
        onDelete={() => deleteGlossary.mutate()}
      />
    </Box>
  );
});
