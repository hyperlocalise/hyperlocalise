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
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { SelectionResultNotice, useSelectionResult } from "@/components/ui/selection-result";
import { Grid } from "@/components/ui/layout/grid";
import { PageHeader } from "@/components/ui/page-header";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useEffect, useId, useMemo, useState } from "react";
import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  ClockCounterClockwiseIcon,
  CopyIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  ListPlusIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import {
  createDictionaryClient,
  type DictionaryRecord,
  type DictionaryWord,
} from "@/lib/spellcheck-dictionary/client";
import { SPELLCHECK_MAX_WORD_LENGTH, chunkItems } from "@/lib/spellcheck-dictionary/normalize-word";

import {
  DictionaryStatusBanner,
  DictionaryStatusMenu,
  type DictionaryStatus,
} from "../../_components/dictionary-status";
import {
  DictionaryDetailStoreProvider,
  useDictionaryDetailStore,
} from "../store/dictionary-detail-store-context";
import { DictionaryActivitySheet } from "./dictionary-activity-sheet";
import { DictionaryAddManyDialog } from "./dictionary-add-many-dialog";
import { DictionaryDeleteDialog } from "./dictionary-delete-dialog";
import { dictionaryDetailMessages as messages } from "./dictionary-detail-page-content.messages";
import { DictionaryEditDetailsDialog } from "./dictionary-edit-details-dialog";
import { DictionaryImportDialog } from "./dictionary-import-dialog";
import { dictionaryImportMessages } from "./dictionary-import.messages";
import type { DictionaryImportRunner } from "./dictionary-import-run";
import { DictionaryImportResult } from "./dictionary-import-result";
import { DictionaryLocalePicker } from "./dictionary-locale-picker";
import { DictionaryProjectsPanel, type DictionaryPanelProject } from "./dictionary-projects-panel";
import { dictionaryVariantGroups } from "./dictionary-variants";
import { DictionaryVariantsPanel } from "./dictionary-variants-panel";
import { checkDictionaryWord, wordLength } from "./dictionary-word-input";
import { DictionaryWordsPanel } from "./dictionary-words-panel";

const DICTIONARY_WORDS_PAGE_SIZE = 50;
const SEARCH_DELAY_MS = 250;
const HEADER_LOCALE_CHIPS = 4;
const wordKey = (word: DictionaryWord) => word.id;
const panelProjectKey = (project: DictionaryPanelProject) => project.id;
const FALLBACK_LOCALE = "en-US";
/** go-svc refuses a bulk action on more words than this at once. */
const BULK_WORDS_MAX = 500;

export function DictionaryDetailPageContent({
  organizationSlug,
  dictionaryId,
  canWriteDictionaries,
}: {
  organizationSlug: string;
  dictionaryId: string;
  canWriteDictionaries: boolean;
}) {
  return (
    <DictionaryDetailStoreProvider key={`${organizationSlug}/${dictionaryId}`}>
      <DictionaryDetailPageView
        organizationSlug={organizationSlug}
        dictionaryId={dictionaryId}
        canWriteDictionaries={canWriteDictionaries}
      />
    </DictionaryDetailStoreProvider>
  );
}

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function downloadBlob(body: Blob, fileName: string) {
  const href = URL.createObjectURL(body);
  const link = document.createElement("a");
  link.href = href;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(href);
}

const DictionaryDetailPageView = observer(function DictionaryDetailPageView({
  organizationSlug,
  dictionaryId,
  canWriteDictionaries,
}: {
  organizationSlug: string;
  dictionaryId: string;
  canWriteDictionaries: boolean;
}) {
  const intl = useIntl();
  /** One place for each group of buttons, so a failure shows next to the one that was pressed. */
  const headerFailure = useFailureNotice();
  const exportFailure = useFailureNotice();
  const addWordFailure = useFailureNotice();
  const wordsFailure = useFailureNotice();
  const bulkFailure = useFailureNotice();
  const assignFailure = useFailureNotice();
  const variantsFailure = useFailureNotice();
  const deleteFailure = useFailureNotice();
  const headerMark = useDoneMark();
  const addedMark = useDoneMark();
  const wordMark = useDoneMark();
  const addManyResult = useSelectionResult();
  const bulkResult = useSelectionResult();
  const router = useOrgRouter();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const dictionaryClient = useMemo(() => createDictionaryClient(goSvcClient), [goSvcClient]);
  const store = useDictionaryDetailStore();
  const param = { organizationSlug, dictionaryId };
  const wordInputId = useId();
  const wordHelpId = useId();
  const dictionariesHref = `/org/${organizationSlug}/dictionaries`;
  const query = useDebounced(store.searchQuery.trim(), SEARCH_DELAY_MS);

  /** Runs a request and turns its failure into readable text. */
  async function call<T>(request: () => Promise<T>, fallback: MessageDescriptor): Promise<T> {
    try {
      return await request();
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, intl.formatMessage(fallback)), { cause: error });
    }
  }

  const dictionaryQuery = useQuery({
    queryKey: ["spellcheck-dictionary", organizationSlug, dictionaryId],
    queryFn: async () =>
      (await call(() => dictionaryClient.get({ param }), messages.loadFailed)).dictionary,
  });
  const dictionary = dictionaryQuery.data;
  const status: DictionaryStatus = dictionary?.status ?? "active";
  const canEdit = canWriteDictionaries && status !== "archived";
  const localeCounts = dictionary?.localeCounts ?? [];

  const projectsQuery = useQuery({
    queryKey: ["dictionary-projects", organizationSlug, dictionaryId],
    queryFn: async () =>
      (await call(() => dictionaryClient.projects({ param }), messages.loadFailed)).projects ?? [],
  });
  const projects = projectsQuery.data ?? [];

  const workspaceProjectsQuery = useQuery({
    queryKey: ["dictionary-available-projects", organizationSlug],
    queryFn: async () =>
      (await call(() => goSvcClient.project.list(organizationSlug), messages.loadFailed))
        .projects ?? [],
  });
  const workspaceProjects = workspaceProjectsQuery.data ?? [];
  const attachedIds = new Set(projects.map((project) => project.projectId));
  const attachedProjects = workspaceProjects.filter((project) => attachedIds.has(project.id));
  const projectLocales = attachedProjects.flatMap((project) => [
    ...(project.sourceLocale ? [project.sourceLocale] : []),
    ...(project.targetLocales ?? []),
  ]);

  const locale = store.locale || localeCounts[0]?.locale || projectLocales[0] || FALLBACK_LOCALE;
  const localeTotal = localeCounts.find((entry) => entry.locale === locale)?.count ?? 0;

  const sharedLocales = dictionary?.sharedLocales ?? [];
  const variantGroups = dictionaryVariantGroups({
    localeCounts,
    projectLocales,
    sharedLocales,
    selectedLocale: locale,
  });
  const sharedVariants =
    variantGroups.find((group) => group.shared && group.base === locale)?.variants ?? null;

  const wordsQuery = useInfiniteQuery({
    queryKey: ["dictionary-words", organizationSlug, dictionaryId, locale, query, store.sort],
    enabled: dictionaryQuery.isSuccess,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const response = await call(
        () =>
          dictionaryClient.words({
            param,
            query: {
              locale,
              q: query,
              sort: store.sort,
              limit: String(DICTIONARY_WORDS_PAGE_SIZE),
              offset: String(pageParam),
            },
          }),
        messages.loadFailed,
      );
      return { words: response.words ?? [], total: Number(response.total ?? 0), offset: pageParam };
    },
    getNextPageParam: (lastPage) => {
      const nextOffset = lastPage.offset + lastPage.words.length;
      return nextOffset < lastPage.total ? nextOffset : undefined;
    },
    // A search or sort keeps the rows it had until the new ones arrive. Another locale's never stay.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[3] === locale ? previous : undefined,
  });
  const words = useMemo(
    () => wordsQuery.data?.pages.flatMap((page) => page.words) ?? [],
    [wordsQuery.data?.pages],
  );
  const removedWord = useRemovedRow(words, wordKey, `${locale} ${query} ${store.sort}`);
  const matchingTotal = wordsQuery.data?.pages[0]?.total ?? 0;
  const wordsLoadError = dictionaryQuery.isLoadingError
    ? // The words wait for the dictionary, so load that first.
      {
        more: false,
        retrying: dictionaryQuery.isFetching,
        onRetry: () => void dictionaryQuery.refetch(),
      }
    : wordsQuery.isError
      ? {
          more: wordsQuery.isFetchNextPageError,
          retrying: wordsQuery.isFetching,
          onRetry: () =>
            void (wordsQuery.isFetchNextPageError
              ? wordsQuery.fetchNextPage()
              : wordsQuery.refetch()),
        }
      : null;

  async function invalidateDictionary() {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["spellcheck-dictionary", organizationSlug, dictionaryId],
      }),
      queryClient.invalidateQueries({
        queryKey: ["dictionary-words", organizationSlug, dictionaryId],
      }),
      queryClient.invalidateQueries({
        queryKey: ["dictionary-projects", organizationSlug, dictionaryId],
      }),
      queryClient.invalidateQueries({
        queryKey: ["dictionary-activity", organizationSlug, dictionaryId],
      }),
      queryClient.invalidateQueries({ queryKey: ["spellcheck-dictionaries", organizationSlug] }),
    ]);
  }

  const wordCheck = store.newWord.trim() ? checkDictionaryWord(store.newWord) : null;
  const wordError =
    wordCheck && !wordCheck.ok
      ? wordCheck.reason === "too_long"
        ? intl.formatMessage(messages.wordTooLong, { max: SPELLCHECK_MAX_WORD_LENGTH })
        : wordCheck.reason === "invalid_characters"
          ? intl.formatMessage(messages.wordInvalidCharacters)
          : null
      : null;

  const addWord = useMutation({
    onMutate: addWordFailure.clear,
    mutationFn: ({ word, wordLocale }: { word: string; wordLocale: string }) =>
      call(
        () => dictionaryClient.addWord({ param, json: { locale: wordLocale, word } }),
        messages.addFailed,
      ),
    onSuccess: async (_, { word }) => {
      await invalidateDictionary();
      addedMark.show(intl.formatMessage(doneMarkMessages.added));
      wordMark.show(intl.formatMessage(doneMarkMessages.added), word);
    },
    onError: (error) => addWordFailure.show(intl.formatMessage(messages.addFailed), error),
  });

  /** Puts removed words back; used by Undo. */
  const restoreWords = useMutation({
    onMutate: wordsFailure.clear,
    mutationFn: ({ restore, wordLocale }: { restore: DictionaryWord[]; wordLocale: string }) =>
      call(async () => {
        for (const matchCase of [false, true]) {
          const entries = restore.filter((entry) => (entry.matchCase ?? false) === matchCase);
          if (entries.length === 0) continue;
          await dictionaryClient.importWords({
            param,
            json: {
              locale: wordLocale,
              content: entries.map((entry) => entry.word).join("\n"),
              origin: "paste",
              ...(matchCase ? { matchCase } : {}),
            },
          });
        }
      }, messages.restoreWordsFailed),
    onSuccess: async (_, { restore }) => {
      await invalidateDictionary();
      removedWord.clear();
      bulkResult.clear();
      wordMark.show(
        intl.formatMessage(doneMarkMessages.restored),
        restore.map((entry) => entry.word),
      );
    },
    onError: (error) => wordsFailure.show(intl.formatMessage(messages.restoreWordsFailed), error),
  });

  const removeWord = useMutation({
    onMutate: wordsFailure.clear,
    mutationFn: (entry: DictionaryWord) =>
      call(
        () => dictionaryClient.removeWord({ param: { ...param, wordId: entry.id } }),
        messages.removeFailed,
      ),
    onSuccess: async (_, entry) => {
      removedWord.remove(entry, intl.formatMessage(doneMarkMessages.removed), { canUndo: true });
      await invalidateDictionary();
    },
    onError: (error) => wordsFailure.show(intl.formatMessage(messages.removeFailed), error),
  });

  const setMatchCase = useMutation({
    onMutate: wordsFailure.clear,
    mutationFn: ({ entry, matchCase }: { entry: DictionaryWord; matchCase: boolean }) =>
      call(
        () =>
          dictionaryClient.updateWord({
            param: { ...param, wordId: entry.id },
            json: { matchCase },
          }),
        messages.matchCaseFailed,
      ),
    onSuccess: invalidateDictionary,
    onError: (error) => wordsFailure.show(intl.formatMessage(messages.matchCaseFailed), error),
  });

  const setSharedLocales = useMutation({
    onMutate: variantsFailure.clear,
    mutationFn: (next: string[]) =>
      call(
        () => dictionaryClient.update({ param, json: { sharedLocales: next } }),
        messages.updateFailed,
      ),
    onSuccess: invalidateDictionary,
    onError: (error) => variantsFailure.show(intl.formatMessage(messages.updateFailed), error),
  });

  const bulkWords = useMutation({
    onMutate: () => {
      bulkFailure.clear();
      bulkResult.clear();
    },
    mutationFn: async ({
      wordIds,
      ...input
    }: {
      action: "delete" | "move";
      wordIds: string[];
      locale?: string;
    }) => {
      const totals = { deleted: 0, moved: 0, skipped: 0 };
      for (const chunk of chunkItems(wordIds, BULK_WORDS_MAX)) {
        const result = await call(
          () => dictionaryClient.bulkWords({ param, json: { ...input, wordIds: chunk } }),
          messages.bulkFailed,
        );
        totals.deleted += result.deleted ?? 0;
        totals.moved += result.moved ?? 0;
        totals.skipped += result.skipped ?? 0;
      }
      return totals;
    },
    // Also after a failure: the requests before it have changed their words.
    onSettled: invalidateDictionary,
    onError: (error) => bulkFailure.show(intl.formatMessage(messages.bulkFailed), error),
  });

  async function bulkDelete(wordIds: string[]) {
    const removed = words.filter((entry) => wordIds.includes(entry.id));
    const wordLocale = locale;
    const result = await bulkWords.mutateAsync({ action: "delete", wordIds });
    bulkResult.show({
      title: intl.formatMessage(messages.wordsRemoved, {
        count: result.deleted,
        locale: wordLocale,
      }),
      action: {
        label: intl.formatMessage(doneMarkMessages.undo),
        onClick: () => restoreWords.mutate({ restore: removed, wordLocale }),
      },
    });
  }

  async function bulkMove(wordIds: string[], target: string) {
    const result = await bulkWords.mutateAsync({ action: "move", wordIds, locale: target });
    bulkResult.show({
      title:
        result.moved > 0
          ? intl.formatMessage(messages.wordsMoved, { count: result.moved, locale: target })
          : undefined,
      reasons:
        result.skipped > 0
          ? [intl.formatMessage(messages.wordsMovedSkipped, { count: result.skipped })]
          : [],
    });
  }

  const updateDictionary = useMutation({
    onMutate: () => {
      headerFailure.clear();
      deleteFailure.clear();
    },
    mutationFn: (json: { name?: string; description?: string; status?: DictionaryStatus }) =>
      call(() => dictionaryClient.update({ param, json }), messages.updateFailed),
    onSuccess: async () => {
      store.closeDialog();
      await invalidateDictionary();
      headerMark.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: (error, json) => {
      // The dialog for the name and description shows its own.
      if (!json.status) return;
      const place = store.dialog === "delete" ? deleteFailure : headerFailure;
      place.show(intl.formatMessage(messages.updateFailed), error);
    },
  });

  const duplicateDictionary = useMutation({
    onMutate: headerFailure.clear,
    mutationFn: (source: DictionaryRecord) =>
      call(
        () =>
          dictionaryClient.duplicate({
            param,
            json: { name: intl.formatMessage(messages.copyName, { name: source.name }) },
          }),
        messages.duplicateFailed,
      ),
    onSuccess: async (response) => {
      await queryClient.invalidateQueries({
        queryKey: ["spellcheck-dictionaries", organizationSlug],
      });
      router.push(`${dictionariesHref}/${response.dictionary.id}`);
    },
    onError: (error) => headerFailure.show(intl.formatMessage(messages.duplicateFailed), error),
  });

  const attachProject = useMutation({
    onMutate: assignFailure.clear,
    mutationFn: (projectId: string) =>
      call(
        () => dictionaryClient.attachProject({ param, json: { projectId } }),
        messages.attachFailed,
      ),
    onSuccess: invalidateDictionary,
    onError: (error) => assignFailure.show(intl.formatMessage(messages.attachFailed), error),
  });

  const panelProjects = useMemo(
    () =>
      (projectsQuery.data ?? []).map((project) => ({
        id: project.projectId,
        name: project.projectName,
        icon: project.projectIcon,
        priority: project.priority,
        rank: project.rank,
        dictionaryCount: project.dictionaryCount,
      })),
    [projectsQuery.data],
  );
  const removedProject = useRemovedRow<DictionaryPanelProject>(panelProjects, panelProjectKey);
  const projectDone = useDoneMark();

  const detachProject = useMutation({
    onMutate: assignFailure.clear,
    mutationFn: (project: DictionaryPanelProject) =>
      call(
        () => dictionaryClient.detachProject({ param: { ...param, projectId: project.id } }),
        messages.detachFailed,
      ),
    onSuccess: async (_, project) => {
      removedProject.remove(project, intl.formatMessage(doneMarkMessages.removed), {
        canUndo: true,
      });
      await invalidateDictionary();
    },
    onError: (error) => assignFailure.show(intl.formatMessage(messages.detachFailed), error),
  });

  const restoreProject = useMutation({
    onMutate: assignFailure.clear,
    mutationFn: (project: DictionaryPanelProject) =>
      call(
        // With its priority, so it returns to the same place in the project's order.
        () =>
          dictionaryClient.attachProject({
            param,
            json: { projectId: project.id, priority: project.priority },
          }),
        messages.attachFailed,
      ),
    onSuccess: async (_, project) => {
      await invalidateDictionary();
      removedProject.clear();
      projectDone.show(intl.formatMessage(doneMarkMessages.restored), project.id);
    },
    onError: (error) => assignFailure.show(intl.formatMessage(messages.attachFailed), error),
  });

  const deleteDictionary = useMutation({
    onMutate: deleteFailure.clear,
    mutationFn: () =>
      call(() => dictionaryClient.remove({ param }), messages.deleteDictionaryFailed),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["spellcheck-dictionaries", organizationSlug],
      });
      toast.success(intl.formatMessage(messages.dictionaryDeleted));
      store.closeDialog();
      router.push(dictionariesHref);
    },
    onError: (error) =>
      deleteFailure.show(intl.formatMessage(messages.deleteDictionaryFailed), error),
  });

  function importRunner(origin: "file" | "paste", fileName?: string): DictionaryImportRunner {
    return async (chunk, { dryRun }) =>
      (
        await call(
          () =>
            dictionaryClient.importWords({
              param,
              json: {
                locale: chunk.locale,
                content: chunk.content,
                dryRun,
                origin,
                ...(fileName ? { fileName } : {}),
              },
            }),
          origin === "file"
            ? dictionaryImportMessages.importFailed
            : dictionaryImportMessages.addManyFailed,
        )
      ).import;
  }

  async function exportWords(allLocales: boolean) {
    const failure = allLocales ? headerFailure : exportFailure;
    failure.clear();
    try {
      const response = await dictionaryClient.exportWords({
        param,
        query: allLocales ? {} : { locale },
      });
      const body = await response.blob.text();
      const type =
        response.contentType ??
        (allLocales ? "text/csv;charset=utf-8" : "text/plain;charset=utf-8");
      const base = allLocales ? (dictionary?.name ?? "dictionary") : locale;
      downloadBlob(new Blob([body], { type }), `${base}.${allLocales ? "csv" : "txt"}`);
    } catch (error) {
      const title = intl.formatMessage(
        allLocales ? messages.exportAllFailed : messages.exportFailed,
      );
      failure.show(title, goSvcErrorMessage(error, title));
    }
  }

  const headerLocales = localeCounts.slice(0, HEADER_LOCALE_CHIPS);
  const hiddenLocales = localeCounts.length - headerLocales.length;
  const moveLocales = [
    ...new Set([...localeCounts.map((entry) => entry.locale), ...projectLocales]),
  ].filter((candidate) => candidate !== locale);

  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="page"
      display="flex"
      flexDirection="column"
      spacing="3u"
      data-testid={dictionary ? "page-dictionary" : undefined}
    >
      <Rows tagName="section" spacing="1.5u">
        <PageHeader
          titleVisibility="visible"
          back={{
            label: <FormattedMessage {...messages.backToDictionaries} />,
            link: <OrgNavLink href={dictionariesHref} />,
          }}
          title={
            dictionary?.name ??
            (dictionaryQuery.isLoading ? (
              <>
                <VisuallyHidden>{intl.formatMessage(messages.backToDictionaries)}</VisuallyHidden>
                <Skeleton height={8} width={64} />
              </>
            ) : (
              intl.formatMessage(messages.backToDictionaries)
            ))
          }
          badge={
            dictionary ? (
              <Row spacing="1u" alignY="center" width="auto" constrainChildren={false}>
                <DictionaryStatusMenu
                  status={status}
                  canChange={canWriteDictionaries}
                  pending={updateDictionary.isPending}
                  onChange={(next) => updateDictionary.mutate({ status: next })}
                />
                {headerMark.markAt()}
              </Row>
            ) : null
          }
          description={dictionary?.description || intl.formatMessage(messages.descriptionFallback)}
          actions={
            dictionary ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={intl.formatMessage(messages.moreActions)}
                    />
                  }
                >
                  <DotsThreeIcon weight="bold" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" minWidth="xs">
                  <DropdownMenuGroup>
                    {canEdit ? (
                      <DropdownMenuItem onClick={() => store.setDialogOpen("edit", true)}>
                        <PencilSimpleIcon />
                        <FormattedMessage {...messages.editDetails} />
                      </DropdownMenuItem>
                    ) : null}
                    {canWriteDictionaries ? (
                      <DropdownMenuItem
                        disabled={duplicateDictionary.isPending}
                        onClick={() => duplicateDictionary.mutate(dictionary)}
                      >
                        <CopyIcon />
                        <FormattedMessage {...messages.duplicate} />
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem onClick={() => void exportWords(true)}>
                      <DownloadSimpleIcon />
                      <FormattedMessage {...messages.exportAll} />
                    </DropdownMenuItem>
                    {canWriteDictionaries ? (
                      <DropdownMenuItem onClick={() => store.setDialogOpen("activity", true)}>
                        <ClockCounterClockwiseIcon />
                        <FormattedMessage {...messages.activity} />
                      </DropdownMenuItem>
                    ) : null}
                  </DropdownMenuGroup>
                  {canWriteDictionaries ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuGroup>
                        <DropdownMenuItem
                          disabled={updateDictionary.isPending}
                          onClick={() =>
                            updateDictionary.mutate({
                              status: status === "archived" ? "active" : "archived",
                            })
                          }
                        >
                          {status === "archived" ? <ArrowCounterClockwiseIcon /> : <ArchiveIcon />}
                          <FormattedMessage
                            {...(status === "archived" ? messages.restore : messages.archive)}
                          />
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => store.setDialogOpen("delete", true)}
                          disabled={deleteDictionary.isPending}
                        >
                          <TrashIcon />
                          <FormattedMessage {...messages.deleteDictionary} />
                        </DropdownMenuItem>
                      </DropdownMenuGroup>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null
          }
        />
        {headerFailure.notice}
        {dictionaryQuery.isError ? (
          <TypographyP tone="critical" size="small">
            {dictionaryQuery.error.message}
          </TypographyP>
        ) : null}
        {dictionary ? (
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            <Text tagName="span" size="xsmall" tone="subtle">
              {intl.formatMessage(messages.headerWordCount, { count: dictionary.wordCount })}
              {" · "}
              {intl.formatMessage(messages.headerLocaleCount, { count: localeCounts.length })}
            </Text>
            {headerLocales.map((entry) => (
              <Badge
                key={entry.locale}
                render={
                  <button
                    type="button"
                    onClick={() => store.setLocale(entry.locale)}
                    aria-pressed={entry.locale === locale}
                  />
                }
                font="mono"
                variant="outline"
                intent={entry.locale === locale ? "primary" : undefined}
                appearance={entry.locale === locale ? "muted" : undefined}
              >
                <Language locale={entry.locale} show="code" /> {intl.formatNumber(entry.count)}
              </Badge>
            ))}
            {hiddenLocales > 0 ? (
              <Text tagName="span" size="xsmall" tone="subtle">
                <FormattedMessage {...messages.moreLocales} values={{ count: hiddenLocales }} />
              </Text>
            ) : null}
          </Row>
        ) : null}
      </Rows>

      {dictionary && status !== "active" ? (
        <DictionaryStatusBanner
          status={status}
          projectNames={projectsQuery.data?.map((project) => project.projectName) ?? null}
          wordCount={dictionary.wordCount}
          canChange={canWriteDictionaries}
          pending={updateDictionary.isPending}
          onActivate={() => updateDictionary.mutate({ status: "active" })}
        />
      ) : null}

      <Grid
        columns={{ base: 1, extraLarge: ["fill", { min: "15rem", max: "17.5rem" }] }}
        spacing="3u"
      >
        <section className="grid min-w-0 content-start gap-4">
          <Box display="grid" spacing="0.5u">
            <Title tagName="h2" typographyRole="section-title" tone="content">
              <FormattedMessage {...messages.wordsTitle} />
            </Title>
            <TypographyP size="small" tone="subtle">
              <FormattedMessage
                {...(canEdit ? messages.localeHelp : messages.readOnlyLocaleHelp)}
              />
            </TypographyP>
          </Box>
          <Box
            display="flex"
            flexWrap="wrap"
            alignY="center"
            alignX="spaceBetween"
            spacing="1.5u"
            borderRadius="panel"
            border="standard"
            background="muted"
            paddingX="2u"
            paddingY="1.5u"
          >
            <DictionaryLocalePicker
              locale={locale}
              localeCounts={localeCounts}
              projectLocales={projectLocales}
              onChange={(next) => {
                store.setLocale(next);
                store.setSearchQuery("");
              }}
            />
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
              {canEdit ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => store.setDialogOpen("add-many", true)}
                  >
                    <ListPlusIcon data-icon="inline-start" />
                    <FormattedMessage {...messages.addMany} />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => store.setDialogOpen("import", true)}
                  >
                    <UploadSimpleIcon data-icon="inline-start" />
                    <FormattedMessage {...messages.importWords} />
                  </Button>
                </>
              ) : null}
              <Button type="button" variant="outline" onClick={() => void exportWords(false)}>
                <DownloadSimpleIcon data-icon="inline-start" />
                <FormattedMessage {...messages.exportWords} />
              </Button>
            </Row>
          </Box>

          {exportFailure.notice}
          {addManyResult.shown ? (
            <SelectionResultNotice result={addManyResult.shown} onDismiss={addManyResult.clear} />
          ) : null}

          {canEdit ? (
            <form
              className="grid gap-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                if (!wordCheck?.ok) return;
                addWord.mutate(
                  { word: wordCheck.word, wordLocale: locale },
                  { onSuccess: () => store.setNewWord("") },
                );
              }}
            >
              <Label htmlFor={wordInputId}>
                <FormattedMessage {...messages.wordLabel} />
              </Label>
              <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
                <Input
                  id={wordInputId}
                  value={store.newWord}
                  aria-invalid={wordError ? true : undefined}
                  aria-describedby={wordHelpId}
                  onChange={(event) => store.setNewWord(event.target.value)}
                  placeholder={intl.formatMessage(messages.wordPlaceholder)}
                  width="fill"
                />
                <Button
                  type="submit"
                  pending={addWord.isPending}
                  disabled={!wordCheck?.ok}
                  done={addedMark.labelAt()}
                >
                  <PlusIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.addWord} />
                </Button>
              </Row>
              <Row
                id={wordHelpId}
                spacing="1.5u"
                alignX="spaceBetween"
                alignY="start"
                textSize="xsmall"
                width="auto"
                aria-live="polite"
              >
                <Text tagName="span" tone="critical" size="inherit">
                  {wordError}
                </Text>
                {store.newWord ? (
                  <Text
                    tagName="span"
                    size="inherit"
                    flexSize="fixed"
                    numeric="tabular"
                    tone={
                      wordLength(store.newWord) > SPELLCHECK_MAX_WORD_LENGTH ? "critical" : "subtle"
                    }
                  >
                    <FormattedMessage
                      {...messages.wordLength}
                      values={{
                        length: wordLength(store.newWord),
                        max: SPELLCHECK_MAX_WORD_LENGTH,
                      }}
                    />
                  </Text>
                ) : null}
              </Row>
              {addWordFailure.notice}
            </form>
          ) : status === "archived" && canWriteDictionaries ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.archivedReadOnly} />
            </TypographyP>
          ) : null}

          {wordsFailure.notice}
          <DictionaryWordsPanel
            locale={locale}
            words={words}
            total={matchingTotal}
            localeTotal={localeTotal}
            loading={
              dictionaryQuery.isLoading ||
              wordsQuery.isLoading ||
              // Finding nothing for the last search says nothing about this one.
              (wordsQuery.isPlaceholderData && words.length === 0)
            }
            loadError={wordsLoadError}
            canEdit={canEdit}
            query={store.searchQuery}
            sort={store.sort}
            onQueryChange={(value) => store.setSearchQuery(value)}
            onSortChange={(value) => store.setSort(value)}
            onRemove={(entry) => removeWord.mutate(entry)}
            removing={removeWord.isPending}
            removed={removedWord}
            onRestore={(entry) =>
              restoreWords.mutate({ restore: [entry], wordLocale: entry.locale })
            }
            restoring={restoreWords.isPending}
            done={wordMark}
            sharedVariants={sharedVariants}
            onMatchCaseChange={(entry, matchCase) => setMatchCase.mutate({ entry, matchCase })}
            matchCasePending={setMatchCase.isPending}
            moveLocales={moveLocales}
            onBulkDelete={bulkDelete}
            onBulkMove={bulkMove}
            bulkPending={
              bulkWords.isPending
                ? {
                    action: bulkWords.variables.action,
                    count: bulkWords.variables.wordIds.length,
                  }
                : null
            }
            bulkFailure={bulkFailure.notice}
            bulkResult={bulkResult}
            hasMore={wordsQuery.hasNextPage}
            loadingMore={wordsQuery.isFetchingNextPage}
            pageSize={DICTIONARY_WORDS_PAGE_SIZE}
            onLoadMore={() => void wordsQuery.fetchNextPage()}
          />
        </section>

        <DictionaryProjectsPanel
          organizationSlug={organizationSlug}
          wordCount={dictionary?.wordCount ?? 0}
          removed={removedProject}
          done={projectDone}
          assignable={workspaceProjects
            // A project that shows Undo comes back with that button.
            .filter((project) => !attachedIds.has(project.id) && !removedProject.markAt(project.id))
            .map((project) => ({
              id: project.id,
              name: project.name,
              icon: project.icon,
              localeCount: new Set([
                ...(project.sourceLocale ? [project.sourceLocale] : []),
                ...(project.targetLocales ?? []),
              ]).size,
            }))}
          workspaceHasProjects={workspaceProjects.length > 0}
          loading={projectsQuery.isPending}
          loadError={
            projectsQuery.isError
              ? {
                  retrying: projectsQuery.isFetching,
                  onRetry: () => void projectsQuery.refetch(),
                }
              : null
          }
          assignableLoading={workspaceProjectsQuery.isPending}
          assignableLoadError={
            workspaceProjectsQuery.isLoadingError
              ? {
                  retrying: workspaceProjectsQuery.isFetching,
                  onRetry: () => void workspaceProjectsQuery.refetch(),
                }
              : null
          }
          canManage={canWriteDictionaries}
          assigning={attachProject.isPending}
          removing={detachProject.isPending}
          restoring={restoreProject.isPending}
          failure={assignFailure.notice}
          onAssign={(projectId) => attachProject.mutate(projectId)}
          onRemove={(project) => detachProject.mutate(project)}
          onRestore={(project) => restoreProject.mutate(project)}
        >
          <DictionaryVariantsPanel
            groups={variantGroups}
            canEdit={canEdit}
            pending={setSharedLocales.isPending}
            failure={variantsFailure.notice}
            onChange={(base, shared) =>
              setSharedLocales.mutate(
                shared ? [...sharedLocales, base] : sharedLocales.filter((entry) => entry !== base),
              )
            }
          />
        </DictionaryProjectsPanel>
      </Grid>

      {dictionary ? (
        <>
          <DictionaryEditDetailsDialog
            open={store.dialog === "edit"}
            onOpenChange={(open) => store.setDialogOpen("edit", open)}
            name={dictionary.name}
            description={dictionary.description}
            pending={updateDictionary.isPending}
            error={
              updateDictionary.isError && !updateDictionary.variables?.status
                ? updateDictionary.error.message
                : null
            }
            onSave={(values) => updateDictionary.mutate(values)}
          />
          <DictionaryAddManyDialog
            open={store.dialog === "add-many"}
            onOpenChange={(open) => store.setDialogOpen("add-many", open)}
            dictionaryId={dictionaryId}
            locale={locale}
            run={importRunner("paste")}
            onDone={(summary) => {
              store.closeDialog();
              addManyResult.show({
                title: intl.formatMessage(dictionaryImportMessages.addManyDone, {
                  count: summary.imported,
                  locale,
                }),
              });
              void invalidateDictionary();
            }}
            onPartlySaved={() => void invalidateDictionary()}
          />
          <DictionaryImportDialog
            open={store.dialog === "import"}
            onOpenChange={(open) => store.setDialogOpen("import", open)}
            locale={locale}
            existingLocales={localeCounts.map((entry) => entry.locale)}
            run={(fileName) => importRunner("file", fileName)}
            onDone={(summary, fileName) => {
              store.finishImport(summary, fileName);
              void invalidateDictionary();
            }}
            onPartlySaved={() => void invalidateDictionary()}
          />
          <DictionaryActivitySheet
            open={store.dialog === "activity"}
            onOpenChange={(open) => store.setDialogOpen("activity", open)}
            organizationSlug={organizationSlug}
            dictionaryId={dictionaryId}
            dictionaryName={dictionary.name}
          />
          {store.importResult ? (
            <DictionaryImportResult
              summary={store.importResult.summary}
              fileName={store.importResult.fileName}
              onDismiss={() => store.dismissImportResult()}
            />
          ) : null}
          <DictionaryDeleteDialog
            open={store.dialog === "delete"}
            onOpenChange={(open) => {
              store.setDialogOpen("delete", open);
              if (!open) deleteFailure.clear();
            }}
            dictionaryName={dictionary.name}
            wordCount={dictionary.wordCount}
            status={status}
            projects={
              projectsQuery.isSuccess
                ? projects.map((project) => project.projectName)
                : projectsQuery.isError
                  ? "failed"
                  : "loading"
            }
            archiving={updateDictionary.isPending}
            deleting={deleteDictionary.isPending}
            failure={deleteFailure.notice}
            // A press that lands while the dialog fades out must not run anything.
            onArchive={() => {
              if (store.dialog === "delete") updateDictionary.mutate({ status: "archived" });
            }}
            onDelete={() => {
              if (store.dialog === "delete") deleteDictionary.mutate();
            }}
          />
        </>
      ) : null}
    </Box>
  );
});
