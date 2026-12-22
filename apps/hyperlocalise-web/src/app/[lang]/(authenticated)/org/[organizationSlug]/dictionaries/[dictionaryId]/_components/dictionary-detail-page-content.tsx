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
import { useEffect, useId, useMemo, useState } from "react";
import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  ArrowLeftIcon,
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
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Title, TypographyP } from "@/components/ui/typography";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import { cn } from "@/lib/primitives/cn";
import {
  createDictionaryClient,
  type DictionaryRecord,
  type DictionaryWord,
} from "@/lib/spellcheck-dictionary/client";
import { SPELLCHECK_MAX_WORD_LENGTH } from "@/lib/spellcheck-dictionary/normalize-word";

import {
  DictionaryStatusBanner,
  DictionaryStatusMenu,
  dictionaryStatusLabel,
  type DictionaryStatus,
} from "../../_components/dictionary-status";
import {
  DictionariesPageStoreProvider,
  useDictionariesPageStore,
} from "../../store/dictionaries-store-context";
import { DictionaryActivitySheet } from "./dictionary-activity-sheet";
import { DictionaryAddManyDialog } from "./dictionary-add-many-dialog";
import { dictionaryDetailMessages as messages } from "./dictionary-detail-page-content.messages";
import { DictionaryEditDetailsDialog } from "./dictionary-edit-details-dialog";
import { DictionaryImportDialog } from "./dictionary-import-dialog";
import { dictionaryImportMessages } from "./dictionary-import.messages";
import type { DictionaryImportRunner } from "./dictionary-import-run";
import { DictionaryImportResult } from "./dictionary-import-result";
import { DictionaryLocalePicker } from "./dictionary-locale-picker";
import { DictionaryProjectsPanel } from "./dictionary-projects-panel";
import { dictionaryVariantGroups } from "./dictionary-variants";
import { DictionaryVariantsPanel } from "./dictionary-variants-panel";
import { checkDictionaryWord, wordLength } from "./dictionary-word-input";
import { DictionaryWordsPanel } from "./dictionary-words-panel";

const DICTIONARY_WORDS_PAGE_SIZE = 50;
const SEARCH_DELAY_MS = 250;
const HEADER_LOCALE_CHIPS = 4;
const FALLBACK_LOCALE = "en-US";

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
    <DictionariesPageStoreProvider organizationSlug={organizationSlug}>
      <DictionaryDetailPageView
        dictionaryId={dictionaryId}
        canWriteDictionaries={canWriteDictionaries}
      />
    </DictionariesPageStoreProvider>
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
  dictionaryId,
  canWriteDictionaries,
}: {
  dictionaryId: string;
  canWriteDictionaries: boolean;
}) {
  const intl = useIntl();
  const router = useOrgRouter();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const dictionaryClient = useMemo(() => createDictionaryClient(goSvcClient), [goSvcClient]);
  const store = useDictionariesPageStore();
  const organizationSlug = store.organizationSlug;
  const param = { organizationSlug, dictionaryId };
  const wordInputId = useId();
  const wordHelpId = useId();
  const dictionariesHref = `/org/${organizationSlug}/dictionaries`;
  const query = useDebounced(store.detailQuery.trim(), SEARCH_DELAY_MS);

  /** Runs a request and turns its failure into readable text. */
  async function call<T>(request: () => Promise<T>, fallback: MessageDescriptor): Promise<T> {
    try {
      return await request();
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, intl.formatMessage(fallback)), { cause: error });
    }
  }
  const showError = (error: Error) => toast.error(error.message);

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

  const locale =
    store.detailLocale || localeCounts[0]?.locale || projectLocales[0] || FALLBACK_LOCALE;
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
    queryKey: ["dictionary-words", organizationSlug, dictionaryId, locale, query, store.detailSort],
    enabled: dictionaryQuery.isSuccess,
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }) => {
      const response = await call(
        () =>
          dictionaryClient.words({
            param,
            query: {
              locale,
              q: query,
              sort: store.detailSort,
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
  });
  const words = useMemo(
    () => wordsQuery.data?.pages.flatMap((page) => page.words) ?? [],
    [wordsQuery.data?.pages],
  );
  const matchingTotal = wordsQuery.data?.pages[0]?.total ?? 0;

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

  const wordCheck = store.detailWord.trim() ? checkDictionaryWord(store.detailWord) : null;
  const wordError =
    wordCheck && !wordCheck.ok
      ? wordCheck.reason === "too_long"
        ? intl.formatMessage(messages.wordTooLong, { max: SPELLCHECK_MAX_WORD_LENGTH })
        : wordCheck.reason === "invalid_characters"
          ? intl.formatMessage(messages.wordInvalidCharacters)
          : null
      : null;

  const addWord = useMutation({
    mutationFn: ({ word, wordLocale }: { word: string; wordLocale: string }) =>
      call(
        () => dictionaryClient.addWord({ param, json: { locale: wordLocale, word } }),
        messages.addFailed,
      ),
    onSuccess: async (_, variables) => {
      toast.success(
        intl.formatMessage(messages.wordAdded, {
          word: variables.word,
          locale: variables.wordLocale,
        }),
      );
      await invalidateDictionary();
    },
    onError: showError,
  });

  /** Puts removed words back; used by Undo. */
  const restoreWords = useMutation({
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
      }, messages.addFailed),
    onSuccess: invalidateDictionary,
    onError: showError,
  });

  const removeWord = useMutation({
    mutationFn: (entry: DictionaryWord) =>
      call(
        () => dictionaryClient.removeWord({ param: { ...param, wordId: entry.id } }),
        messages.removeFailed,
      ),
    onSuccess: async (_, entry) => {
      toast(intl.formatMessage(messages.wordRemoved, { word: entry.word, locale: entry.locale }), {
        action: {
          label: intl.formatMessage(messages.undo),
          onClick: () => restoreWords.mutate({ restore: [entry], wordLocale: entry.locale }),
        },
      });
      await invalidateDictionary();
    },
    onError: showError,
  });

  const setMatchCase = useMutation({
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
    onError: showError,
  });

  const setSharedLocales = useMutation({
    mutationFn: (next: string[]) =>
      call(
        () => dictionaryClient.update({ param, json: { sharedLocales: next } }),
        messages.updateFailed,
      ),
    onSuccess: invalidateDictionary,
    onError: showError,
  });

  const bulkWords = useMutation({
    mutationFn: (input: { action: "delete" | "move"; wordIds: string[]; locale?: string }) =>
      call(() => dictionaryClient.bulkWords({ param, json: input }), messages.bulkFailed),
    onSuccess: invalidateDictionary,
    onError: showError,
  });

  async function bulkDelete(wordIds: string[]) {
    const removed = words.filter((entry) => wordIds.includes(entry.id));
    const wordLocale = locale;
    const result = await bulkWords.mutateAsync({ action: "delete", wordIds });
    toast(
      intl.formatMessage(messages.wordsRemoved, {
        count: result.deleted ?? wordIds.length,
        locale: wordLocale,
      }),
      {
        action: {
          label: intl.formatMessage(messages.undo),
          onClick: () => restoreWords.mutate({ restore: removed, wordLocale }),
        },
      },
    );
  }

  async function bulkMove(wordIds: string[], target: string) {
    const result = await bulkWords.mutateAsync({ action: "move", wordIds, locale: target });
    const skipped = result.skipped ?? 0;
    toast.success(
      intl.formatMessage(messages.wordsMoved, { count: result.moved ?? 0, locale: target }),
      skipped > 0
        ? { description: intl.formatMessage(messages.wordsMovedSkipped, { count: skipped }) }
        : undefined,
    );
  }

  const updateDictionary = useMutation({
    mutationFn: (json: { name?: string; description?: string; status?: DictionaryStatus }) =>
      call(() => dictionaryClient.update({ param, json }), messages.updateFailed),
    onSuccess: async (response, json) => {
      if (json.status) {
        toast.success(
          intl.formatMessage(messages.statusChanged, {
            name: response.dictionary.name,
            status: dictionaryStatusLabel(json.status, intl).toLowerCase(),
          }),
        );
      }
      store.closeDetailDialog();
      await invalidateDictionary();
    },
    onError: (error, json) => {
      if (json.status) showError(error);
    },
  });

  const duplicateDictionary = useMutation({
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
      toast.success(intl.formatMessage(messages.duplicated, { name: response.dictionary.name }));
      router.push(`${dictionariesHref}/${response.dictionary.id}`);
    },
    onError: showError,
  });

  const attachProject = useMutation({
    mutationFn: (projectId: string) =>
      call(
        () => dictionaryClient.attachProject({ param, json: { projectId } }),
        messages.attachFailed,
      ),
    onSuccess: invalidateDictionary,
    onError: showError,
  });

  const detachProject = useMutation({
    mutationFn: (projectId: string) =>
      call(
        () => dictionaryClient.detachProject({ param: { ...param, projectId } }),
        messages.detachFailed,
      ),
    onSuccess: invalidateDictionary,
    onError: showError,
  });

  const deleteDictionary = useMutation({
    mutationFn: () =>
      call(() => dictionaryClient.remove({ param }), messages.deleteDictionaryFailed),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["spellcheck-dictionaries", organizationSlug],
      });
      toast.success(intl.formatMessage(messages.dictionaryDeleted));
      store.setDeleteDictionaryDialogOpen(false);
      router.push(dictionariesHref);
    },
    onError: showError,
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
          messages.addFailed,
        )
      ).import;
  }

  async function exportWords(allLocales: boolean) {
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
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.exportFailed)));
    }
  }

  const headerLocales = localeCounts.slice(0, HEADER_LOCALE_CHIPS);
  const hiddenLocales = localeCounts.length - headerLocales.length;
  const moveLocales = [
    ...new Set([...localeCounts.map((entry) => entry.locale), ...projectLocales]),
  ].filter((candidate) => candidate !== locale);

  return (
    <main
      className="mx-auto flex w-full max-w-7xl flex-col gap-6"
      data-testid={dictionary ? "page-dictionary" : undefined}
    >
      <section className="flex flex-col gap-3">
        <Button
          nativeButton={false}
          render={<OrgNavLink href={dictionariesHref} />}
          variant="ghost"
          size="sm"
          width="content"
          className="-ms-2 text-primary"
        >
          <ArrowLeftIcon data-icon="inline-start" />
          <FormattedMessage {...messages.backToDictionaries} />
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {dictionary ? (
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <Title tagName="h1" typographyRole="page-title">
                {dictionary.name}
              </Title>
              <DictionaryStatusMenu
                status={status}
                canChange={canWriteDictionaries}
                pending={updateDictionary.isPending}
                onChange={(next) => updateDictionary.mutate({ status: next })}
              />
            </div>
          ) : dictionaryQuery.isLoading ? (
            <Skeleton height={10} width={64} />
          ) : null}
          {dictionary ? (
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
              <DropdownMenuContent align="end" className="min-w-56">
                <DropdownMenuGroup>
                  {canEdit ? (
                    <DropdownMenuItem onClick={() => store.openDetailDialog("edit")}>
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
                    <DropdownMenuItem onClick={() => store.openDetailDialog("activity")}>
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
                        onClick={() => store.setDeleteDictionaryDialogOpen(true)}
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
          ) : null}
        </div>
        {dictionaryQuery.isError ? (
          <TypographyP tone="critical" size="small">
            {dictionaryQuery.error.message}
          </TypographyP>
        ) : null}
        <TypographyP className="max-w-3xl leading-6" size="small" tone="subtle">
          {dictionary?.description || intl.formatMessage(messages.descriptionFallback)}
        </TypographyP>
        {dictionary ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">
              {intl.formatMessage(messages.headerWordCount, { count: dictionary.wordCount })}
              {" · "}
              {intl.formatMessage(messages.headerLocaleCount, { count: localeCounts.length })}
            </span>
            {headerLocales.map((entry) => (
              <Badge
                key={entry.locale}
                render={
                  <button
                    type="button"
                    onClick={() => store.setDetailLocale(entry.locale)}
                    aria-pressed={entry.locale === locale}
                  />
                }
                variant="outline"
                className={cn(
                  "cursor-pointer font-mono",
                  entry.locale === locale && "border-primary text-primary",
                )}
              >
                {entry.locale} {intl.formatNumber(entry.count)}
              </Badge>
            ))}
            {hiddenLocales > 0 ? (
              <span className="text-xs text-muted-foreground">
                <FormattedMessage {...messages.moreLocales} values={{ count: hiddenLocales }} />
              </span>
            ) : null}
          </div>
        ) : null}
      </section>

      {dictionary && status !== "active" ? (
        <DictionaryStatusBanner
          status={status}
          projectNames={projects.map((project) => project.projectName)}
          wordCount={dictionary.wordCount}
          canChange={canWriteDictionaries}
          pending={updateDictionary.isPending}
          onActivate={() => updateDictionary.mutate({ status: "active" })}
        />
      ) : null}

      <div className="grid min-w-0 gap-7 xl:grid-cols-[minmax(0,1fr)_minmax(15rem,17.5rem)]">
        <section className="grid min-w-0 content-start gap-4">
          <div className="grid gap-1">
            <Title tagName="h2" typographyRole="section-title" tone="content">
              <FormattedMessage {...messages.wordsTitle} />
            </Title>
            <TypographyP size="small" tone="subtle">
              <FormattedMessage
                {...(canEdit ? messages.localeHelp : messages.readOnlyLocaleHelp)}
              />
            </TypographyP>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted px-4 py-3">
            <DictionaryLocalePicker
              locale={locale}
              localeCounts={localeCounts}
              projectLocales={projectLocales}
              onChange={(next) => {
                store.setDetailLocale(next);
                store.setDetailQuery("");
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              {canEdit ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => store.openDetailDialog("add-many")}
                  >
                    <ListPlusIcon data-icon="inline-start" />
                    <FormattedMessage {...messages.addMany} />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => store.openDetailDialog("import")}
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
            </div>
          </div>

          {canEdit ? (
            <form
              className="grid gap-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                if (!wordCheck?.ok) return;
                addWord.mutate(
                  { word: wordCheck.word, wordLocale: locale },
                  { onSuccess: () => store.clearDetailWord() },
                );
              }}
            >
              <Label htmlFor={wordInputId}>
                <FormattedMessage {...messages.wordLabel} />
              </Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id={wordInputId}
                  value={store.detailWord}
                  aria-invalid={wordError ? true : undefined}
                  aria-describedby={wordHelpId}
                  onChange={(event) => store.setDetailWord(event.target.value)}
                  placeholder={intl.formatMessage(messages.wordPlaceholder)}
                  className="min-w-40 flex-1"
                />
                <Button type="submit" disabled={addWord.isPending || !wordCheck?.ok}>
                  {addWord.isPending ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <PlusIcon data-icon="inline-start" />
                  )}
                  <FormattedMessage {...messages.addWord} />
                </Button>
              </div>
              <div
                id={wordHelpId}
                className="flex items-start justify-between gap-3 text-xs"
                aria-live="polite"
              >
                <span className="text-destructive">{wordError}</span>
                {store.detailWord ? (
                  <span
                    className={cn(
                      "shrink-0 tabular-nums",
                      wordLength(store.detailWord) > SPELLCHECK_MAX_WORD_LENGTH
                        ? "text-destructive"
                        : "text-muted-foreground",
                    )}
                  >
                    <FormattedMessage
                      {...messages.wordLength}
                      values={{
                        length: wordLength(store.detailWord),
                        max: SPELLCHECK_MAX_WORD_LENGTH,
                      }}
                    />
                  </span>
                ) : null}
              </div>
            </form>
          ) : status === "archived" && canWriteDictionaries ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.archivedReadOnly} />
            </TypographyP>
          ) : null}

          <DictionaryWordsPanel
            locale={locale}
            words={words}
            total={matchingTotal}
            localeTotal={localeTotal}
            loading={dictionaryQuery.isLoading || wordsQuery.isLoading}
            canEdit={canEdit}
            query={store.detailQuery}
            sort={store.detailSort}
            onQueryChange={(value) => store.setDetailQuery(value)}
            onSortChange={(value) => store.setDetailSort(value)}
            onRemove={(entry) => removeWord.mutate(entry)}
            removing={removeWord.isPending}
            sharedVariants={sharedVariants}
            onMatchCaseChange={(entry, matchCase) => setMatchCase.mutate({ entry, matchCase })}
            matchCasePending={setMatchCase.isPending}
            moveLocales={moveLocales}
            onBulkDelete={bulkDelete}
            onBulkMove={bulkMove}
            bulkPending={bulkWords.isPending}
            hasMore={wordsQuery.hasNextPage}
            loadingMore={wordsQuery.isFetchingNextPage}
            pageSize={DICTIONARY_WORDS_PAGE_SIZE}
            onLoadMore={() => void wordsQuery.fetchNextPage()}
          />
        </section>

        <DictionaryProjectsPanel
          organizationSlug={organizationSlug}
          dictionaryName={dictionary?.name ?? ""}
          wordCount={dictionary?.wordCount ?? 0}
          projects={projects.map((project) => ({
            id: project.projectId,
            name: project.projectName,
            icon: project.projectIcon,
            rank: project.rank,
            dictionaryCount: project.dictionaryCount,
          }))}
          assignable={workspaceProjects
            .filter((project) => !attachedIds.has(project.id))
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
          loading={projectsQuery.isLoading}
          canManage={canWriteDictionaries}
          assigning={attachProject.isPending}
          removing={detachProject.isPending}
          onAssign={(projectId) => attachProject.mutate(projectId)}
          onRemove={async (projectId) => {
            await detachProject.mutateAsync(projectId);
          }}
        >
          <DictionaryVariantsPanel
            groups={variantGroups}
            canEdit={canEdit}
            pending={setSharedLocales.isPending}
            onChange={(base, shared) =>
              setSharedLocales.mutate(
                shared ? [...sharedLocales, base] : sharedLocales.filter((entry) => entry !== base),
              )
            }
          />
        </DictionaryProjectsPanel>
      </div>

      {dictionary ? (
        <>
          <DictionaryEditDetailsDialog
            open={store.detailDialog === "edit"}
            onOpenChange={(open) =>
              open ? store.openDetailDialog("edit") : store.closeDetailDialog()
            }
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
            open={store.detailDialog === "add-many"}
            onOpenChange={(open) =>
              open ? store.openDetailDialog("add-many") : store.closeDetailDialog()
            }
            dictionaryId={dictionaryId}
            locale={locale}
            run={importRunner("paste")}
            onDone={(summary) => {
              store.closeDetailDialog();
              toast.success(
                intl.formatMessage(dictionaryImportMessages.addManyDone, {
                  count: summary.imported,
                  locale,
                }),
              );
              void invalidateDictionary();
            }}
            onPartlySaved={() => void invalidateDictionary()}
          />
          <DictionaryImportDialog
            open={store.detailDialog === "import"}
            onOpenChange={(open) =>
              open ? store.openDetailDialog("import") : store.closeDetailDialog()
            }
            locale={locale}
            existingLocales={localeCounts.map((entry) => entry.locale)}
            run={(fileName) => importRunner("file", fileName)}
            onDone={(summary, fileName) => {
              store.closeDetailDialog();
              store.setImportResult({ summary, fileName });
              void invalidateDictionary();
            }}
            onPartlySaved={() => void invalidateDictionary()}
          />
          <DictionaryActivitySheet
            open={store.detailDialog === "activity"}
            onOpenChange={(open) =>
              open ? store.openDetailDialog("activity") : store.closeDetailDialog()
            }
            organizationSlug={organizationSlug}
            dictionaryId={dictionaryId}
            dictionaryName={dictionary.name}
          />
          {store.importResult ? (
            <DictionaryImportResult
              summary={store.importResult.summary}
              fileName={store.importResult.fileName}
              onDismiss={() => store.setImportResult(null)}
            />
          ) : null}
          <AlertDialog
            open={store.deleteDictionaryDialogOpen}
            onOpenChange={(open) => {
              if (!deleteDictionary.isPending) {
                store.setDeleteDictionaryDialogOpen(open);
              }
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  <FormattedMessage {...messages.confirmDeleteDictionaryTitle} />
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {intl.formatMessage(messages.confirmDeleteDictionaryDescription, {
                    dictionaryName: dictionary.name,
                  })}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={deleteDictionary.isPending}>
                  <FormattedMessage {...messages.cancel} />
                </AlertDialogCancel>
                <Button
                  variant="destructive"
                  disabled={deleteDictionary.isPending}
                  onClick={() => deleteDictionary.mutate()}
                >
                  {deleteDictionary.isPending ? <Spinner /> : <TrashIcon />}
                  <FormattedMessage {...messages.deleteDictionary} />
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : null}
    </main>
  );
});
