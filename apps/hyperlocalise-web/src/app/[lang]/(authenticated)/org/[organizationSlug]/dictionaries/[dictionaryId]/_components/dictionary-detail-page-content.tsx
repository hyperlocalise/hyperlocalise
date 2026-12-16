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
import { useId, useMemo, useRef } from "react";
import {
  ArrowLeftIcon,
  CaretDownIcon,
  DownloadSimpleIcon,
  PlusIcon,
  TrashIcon,
  UploadSimpleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";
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
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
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
import { normalizeSpellcheckWord } from "@/lib/spellcheck-dictionary/normalize-word";
import { createDictionaryClient } from "@/lib/spellcheck-dictionary/client";

import { ProjectChips } from "../../../_components/project-chips";
import type { ApiDictionary } from "../../_components/dictionary-list";
import {
  DictionariesPageStoreProvider,
  useDictionariesPageStore,
} from "../../store/dictionaries-store-context";
import { dictionaryDetailMessages } from "./dictionary-detail-page-content.messages";

const DICTIONARY_WORDS_PAGE_SIZE = 200;

type DictionaryWord = {
  id: string;
  locale: string;
  word: string;
  createdAt: string;
};

type DictionaryProject = {
  projectId: string;
  projectName: string;
  projectIcon?: unknown;
  priority: number;
};

type ProjectOption = {
  id: string;
  name: string;
  icon?: unknown;
};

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
  const locale = store.detailLocale;
  const word = store.detailWord;
  const importInputRef = useRef<HTMLInputElement>(null);
  const localeInputId = useId();
  const wordInputId = useId();
  const dictionariesHref = `/org/${organizationSlug}/dictionaries`;

  const dictionaryQuery = useQuery({
    queryKey: ["spellcheck-dictionary", organizationSlug, dictionaryId],
    queryFn: async () => {
      try {
        const response = await dictionaryClient.get({
          param: { organizationSlug, dictionaryId },
        });
        return response.dictionary as ApiDictionary;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(dictionaryDetailMessages.loadFailed)),
          { cause: error },
        );
      }
    },
  });

  const wordsQuery = useInfiniteQuery({
    queryKey: ["dictionary-words", organizationSlug, dictionaryId, locale],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      try {
        const response = await dictionaryClient.words({
          param: { organizationSlug, dictionaryId },
          query: {
            locale,
            limit: String(DICTIONARY_WORDS_PAGE_SIZE),
            offset: String(pageParam),
          },
        });
        return {
          words: (response.words ?? []) as DictionaryWord[],
          total: Number(response.total ?? 0),
          offset: pageParam,
        };
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(dictionaryDetailMessages.loadFailed)),
          { cause: error },
        );
      }
    },
    getNextPageParam: (lastPage) => {
      const nextOffset = lastPage.offset + lastPage.words.length;
      return nextOffset < lastPage.total ? nextOffset : undefined;
    },
  });
  const dictionaryWords = useMemo(
    () => wordsQuery.data?.pages.flatMap((page) => page.words) ?? [],
    [wordsQuery.data?.pages],
  );
  const totalWords = wordsQuery.data?.pages[0]?.total ?? 0;

  const projectsQuery = useQuery({
    queryKey: ["dictionary-projects", organizationSlug, dictionaryId],
    queryFn: async () => {
      try {
        const response = await dictionaryClient.projects({
          param: { organizationSlug, dictionaryId },
        });
        return (response.projects ?? []) as DictionaryProject[];
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(dictionaryDetailMessages.loadFailed)),
          { cause: error },
        );
      }
    },
  });

  const availableProjectsQuery = useQuery({
    queryKey: ["dictionary-available-projects", organizationSlug],
    enabled: canWriteDictionaries,
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.list(organizationSlug);
        return (body.projects ?? []) as ProjectOption[];
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(dictionaryDetailMessages.loadFailed)),
          { cause: error },
        );
      }
    },
  });

  const attachedIds = useMemo(
    () => new Set((projectsQuery.data ?? []).map((project) => project.projectId)),
    [projectsQuery.data],
  );
  const availableProjects = (availableProjectsQuery.data ?? []).filter(
    (project) => !attachedIds.has(project.id),
  );

  const invalidateDictionary = async () => {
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
      queryClient.invalidateQueries({ queryKey: ["spellcheck-dictionaries", organizationSlug] }),
    ]);
  };

  const addWord = useMutation({
    mutationFn: async () => {
      const parsed = normalizeSpellcheckWord(word);
      if (!parsed) {
        throw new Error(intl.formatMessage(dictionaryDetailMessages.wordRequired));
      }
      try {
        await dictionaryClient.addWord({
          param: { organizationSlug, dictionaryId },
          json: { locale: locale.trim(), word: parsed.word },
        });
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(dictionaryDetailMessages.addFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: async () => {
      store.clearDetailWord();
      await invalidateDictionary();
    },
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(dictionaryDetailMessages.addFailed),
      );
    },
  });

  const deleteWord = useMutation({
    mutationFn: async (wordId: string) => {
      try {
        await dictionaryClient.removeWord({
          param: { organizationSlug, dictionaryId, wordId },
        });
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(dictionaryDetailMessages.addFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: invalidateDictionary,
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(dictionaryDetailMessages.addFailed),
      );
    },
  });

  const importWords = useMutation({
    mutationFn: async ({ content, importLocale }: { content: string; importLocale: string }) => {
      try {
        await dictionaryClient.importWords({
          param: { organizationSlug, dictionaryId },
          json: { locale: importLocale, content },
        });
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(dictionaryDetailMessages.importFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: invalidateDictionary,
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(dictionaryDetailMessages.importFailed),
      );
    },
  });

  const attachProject = useMutation({
    mutationFn: async (projectId: string) => {
      try {
        await dictionaryClient.attachProject({
          param: { organizationSlug, dictionaryId },
          json: { projectId },
        });
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(dictionaryDetailMessages.attachFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: invalidateDictionary,
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(dictionaryDetailMessages.attachFailed),
      );
    },
  });

  const detachProject = useMutation({
    mutationFn: async (projectId: string) => {
      try {
        await dictionaryClient.detachProject({
          param: { organizationSlug, dictionaryId, projectId },
        });
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(dictionaryDetailMessages.attachFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: invalidateDictionary,
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(dictionaryDetailMessages.attachFailed),
      );
    },
  });

  const deleteDictionary = useMutation({
    mutationFn: async () => {
      try {
        await dictionaryClient.remove({
          param: { organizationSlug, dictionaryId },
        });
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(dictionaryDetailMessages.deleteDictionaryFailed),
          ),
          { cause: error },
        );
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["spellcheck-dictionaries", organizationSlug],
      });
      toast.success(intl.formatMessage(dictionaryDetailMessages.dictionaryDeleted));
      store.setDeleteDictionaryDialogOpen(false);
      router.push(dictionariesHref);
    },
    onError: (error) => toast.error(error.message),
  });

  async function exportWords() {
    try {
      const response = await dictionaryClient.exportWords({
        param: { organizationSlug, dictionaryId },
        query: { locale: locale.trim() },
      });
      const body = await response.blob.text();
      const blob = new Blob([body], { type: response.contentType ?? "text/plain;charset=utf-8" });
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = `${locale.trim() || "dictionary"}.txt`;
      link.click();
      URL.revokeObjectURL(href);
    } catch (error) {
      toast.error(
        goSvcErrorMessage(error, intl.formatMessage(dictionaryDetailMessages.exportFailed)),
      );
    }
  }

  const dictionary = dictionaryQuery.data;
  const localeLabel = locale.trim() || "—";

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <section className="flex flex-col gap-3">
        <Button
          nativeButton={false}
          render={<OrgNavLink href={dictionariesHref} />}
          variant="ghost"
          size="sm"
          className="-ms-2 w-fit text-primary"
        >
          <ArrowLeftIcon data-icon="inline-start" />
          <FormattedMessage {...dictionaryDetailMessages.backToDictionaries} />
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {dictionary ? (
            <Title tagName="h1" typographyRole="page-title">
              {dictionary.name}
            </Title>
          ) : dictionaryQuery.isLoading ? (
            <Skeleton className="h-10 w-64" />
          ) : null}
          {canWriteDictionaries && dictionary ? (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button type="button" variant="outline" />}>
                <FormattedMessage {...dictionaryDetailMessages.moreActions} />
                <CaretDownIcon data-icon="inline-end" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => store.setDeleteDictionaryDialogOpen(true)}
                    disabled={deleteDictionary.isPending}
                  >
                    <TrashIcon />
                    <FormattedMessage {...dictionaryDetailMessages.deleteDictionary} />
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
        {dictionaryQuery.isError ? (
          <TypographyP className="text-destructive" size="small">
            {dictionaryQuery.error instanceof Error
              ? dictionaryQuery.error.message
              : intl.formatMessage(dictionaryDetailMessages.loadFailed)}
          </TypographyP>
        ) : null}
        <TypographyP className="max-w-3xl leading-6" size="small" tone="subtle">
          {dictionary?.description ||
            intl.formatMessage(dictionaryDetailMessages.descriptionFallback)}
        </TypographyP>
        {dictionary ? (
          <TypographyP size="xsmall" tone="subtle">
            <FormattedMessage
              {...dictionaryDetailMessages.wordCount}
              values={{ count: dictionary.wordCount }}
            />
          </TypographyP>
        ) : null}
      </section>

      <div className="grid min-w-0 gap-7 xl:grid-cols-[minmax(0,1fr)_minmax(15rem,17.5rem)]">
        <section className="grid min-w-0 content-start gap-4">
          <div className="grid gap-1">
            <Title tagName="h2" typographyRole="section-title" tone="content">
              <FormattedMessage {...dictionaryDetailMessages.wordsTitle} />
            </Title>
            <TypographyP size="small" tone="subtle">
              <FormattedMessage
                {...(canWriteDictionaries
                  ? dictionaryDetailMessages.localeHelp
                  : dictionaryDetailMessages.readOnlyLocaleHelp)}
              />
            </TypographyP>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Label htmlFor={localeInputId}>
                <FormattedMessage {...dictionaryDetailMessages.localeLabel} />
              </Label>
              <Input
                id={localeInputId}
                value={locale}
                onChange={(event) => store.setDetailLocale(event.target.value)}
                placeholder={intl.formatMessage(dictionaryDetailMessages.localePlaceholder)}
                className="w-28 bg-background"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canWriteDictionaries ? (
                <>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".txt,text/plain"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = "";
                      if (!file) return;
                      const importLocale = locale.trim();
                      void file.text().then(
                        (content) => importWords.mutate({ content, importLocale }),
                        () =>
                          toast.error(intl.formatMessage(dictionaryDetailMessages.importFailed)),
                      );
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={importWords.isPending}
                    onClick={() => importInputRef.current?.click()}
                  >
                    {importWords.isPending ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <UploadSimpleIcon data-icon="inline-start" />
                    )}
                    <FormattedMessage {...dictionaryDetailMessages.importWords} />
                  </Button>
                </>
              ) : null}
              <Button type="button" variant="outline" onClick={() => void exportWords()}>
                <DownloadSimpleIcon data-icon="inline-start" />
                <FormattedMessage {...dictionaryDetailMessages.exportWords} />
              </Button>
            </div>
          </div>

          {canWriteDictionaries ? (
            <form
              className="grid gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                addWord.mutate();
              }}
            >
              <Label htmlFor={wordInputId}>
                <FormattedMessage {...dictionaryDetailMessages.wordLabel} />
              </Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id={wordInputId}
                  value={word}
                  onChange={(event) => store.setDetailWord(event.target.value)}
                  placeholder={intl.formatMessage(dictionaryDetailMessages.wordPlaceholder)}
                  className="min-w-40 flex-1"
                />
                <Button type="submit" disabled={addWord.isPending || !word.trim()}>
                  <PlusIcon data-icon="inline-start" />
                  <FormattedMessage {...dictionaryDetailMessages.addWord} />
                </Button>
              </div>
            </form>
          ) : null}

          {dictionaryWords.length === 0 && wordsQuery.isSuccess ? (
            <div className="grid gap-1 rounded-xl border border-border bg-muted px-4 py-7 text-center">
              <p className="text-sm font-semibold">
                <FormattedMessage
                  {...dictionaryDetailMessages.emptyWords}
                  values={{ locale: localeLabel }}
                />
              </p>
              {canWriteDictionaries ? (
                <TypographyP size="small" tone="subtle">
                  <FormattedMessage {...dictionaryDetailMessages.emptyWordsHelp} />
                </TypographyP>
              ) : null}
            </div>
          ) : dictionaryWords.length > 0 ? (
            <div className="overflow-hidden rounded-xl border border-border">
              <p className="border-b border-border bg-muted px-3.5 py-2 text-sm font-semibold">
                <FormattedMessage
                  {...dictionaryDetailMessages.localeWordCount}
                  values={{ count: totalWords, locale: localeLabel }}
                />
              </p>
              <ul className="grid grid-cols-2 gap-px bg-border md:grid-cols-3 xl:grid-cols-4">
                {dictionaryWords.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex min-h-11 min-w-0 items-center justify-between gap-1 bg-background px-3 text-sm font-medium text-foreground"
                  >
                    <span className="min-w-0 wrap-break-word">{entry.word}</span>
                    {canWriteDictionaries ? (
                      <Button
                        type="button"
                        variant="quiet"
                        size="icon-xs"
                        aria-label={intl.formatMessage(dictionaryDetailMessages.deleteWord, {
                          word: entry.word,
                        })}
                        disabled={deleteWord.isPending}
                        onClick={() => deleteWord.mutate(entry.id)}
                        className="size-7 shrink-0"
                      >
                        <XIcon className="size-3" weight="bold" />
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {wordsQuery.hasNextPage ? (
            <div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={wordsQuery.isFetchingNextPage}
                onClick={() => void wordsQuery.fetchNextPage()}
              >
                <FormattedMessage {...dictionaryDetailMessages.loadMore} />
              </Button>
            </div>
          ) : null}
        </section>
        <aside className="grid min-w-0 content-start gap-3 border-t border-border pt-5 xl:border-s xl:border-t-0 xl:ps-6 xl:pt-0">
          <div className="grid gap-1">
            <Title tagName="h2" typographyRole="section-title" tone="content">
              <FormattedMessage {...dictionaryDetailMessages.usedInLabel} />
            </Title>
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...dictionaryDetailMessages.projectsHelp} />
            </TypographyP>
          </div>
          <ProjectChips
            layout="list"
            projects={(projectsQuery.data ?? []).map((project) => ({
              id: project.projectId,
              name: project.projectName,
              icon: project.projectIcon,
            }))}
            assignable={availableProjects.map((project) => ({
              id: project.id,
              name: project.name,
              icon: project.icon,
            }))}
            loaded={projectsQuery.isSuccess}
            canManage={canWriteDictionaries}
            assigning={attachProject.isPending}
            removing={detachProject.isPending}
            onAssign={(projectId) => attachProject.mutate(projectId)}
            onRemove={(projectId) => detachProject.mutate(projectId)}
            labels={{
              usedIn: intl.formatMessage(dictionaryDetailMessages.usedInLabel),
              empty: intl.formatMessage(dictionaryDetailMessages.emptyProjects),
              assign: intl.formatMessage(dictionaryDetailMessages.assignProject),
              noAssignable: intl.formatMessage(dictionaryDetailMessages.noAssignableProjects),
              remove: (name) =>
                intl.formatMessage(dictionaryDetailMessages.removeProject, { name }),
            }}
          />
        </aside>
      </div>

      {dictionary ? (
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
                <FormattedMessage {...dictionaryDetailMessages.confirmDeleteDictionaryTitle} />
              </AlertDialogTitle>
              <AlertDialogDescription>
                {intl.formatMessage(dictionaryDetailMessages.confirmDeleteDictionaryDescription, {
                  dictionaryName: dictionary.name,
                })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleteDictionary.isPending}>
                <FormattedMessage {...dictionaryDetailMessages.cancel} />
              </AlertDialogCancel>
              <Button
                variant="destructive"
                disabled={deleteDictionary.isPending}
                onClick={() => deleteDictionary.mutate()}
              >
                {deleteDictionary.isPending ? <Spinner /> : <TrashIcon />}
                <FormattedMessage {...dictionaryDetailMessages.deleteDictionary} />
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </main>
  );
});
