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
import { observer } from "mobx-react-lite";
import { useEffect, useMemo, type ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { ArchiveDraftsOffer } from "./archive-drafts-offer";
import { chooseTranslationsPageMessages as messages } from "./choose-translations-page.messages";
import {
  archivedBy,
  type ChooseTranslationsActions,
  type DifferingSummary,
  type DifferingText,
} from "./differing-texts";
import { ChoosingController, type ChoosingFailure } from "./store/choosing-controller";
import type { ChoosingStore } from "./store/choosing-store";
import { ChoosingStoreProvider, useChoosingStore } from "./store/choosing-store-context";
import { TextList } from "./text-list";
import { TextQuestion } from "./text-question";
import { textListMessages } from "./text-list.messages";

/** Fewer open texts than this load the next ones, so nobody waits for them. */
const OPEN_TEXTS_AHEAD = 10;

const ALL = "all";

const FAILURES = {
  undo: messages.undoFailed,
  archiveDrafts: messages.archiveDraftsFailed,
  reload: messages.reloadFailed,
} satisfies Record<Exclude<ChoosingFailure, "decide">, object>;

type TextsProps = ChooseTranslationsActions & {
  texts: readonly DifferingText[];
  summary: DifferingSummary;
  hasMore: boolean;
  onLoadMore: () => void;
  /** Whether somebody else changed the text, so the page has to load it again. */
  isOutdated: (error: unknown) => boolean;
  /** A link without content to the memory. */
  memoryLink: ReactElement;
};

const Texts = observer(function Texts({
  texts,
  summary,
  hasMore,
  onLoadMore,
  isOutdated,
  memoryLink,
  ...actions
}: TextsProps) {
  const intl = useIntl();
  const store = useChoosingStore();
  const failure = useFailureNotice();
  const ports = {
    ...actions,
    onFailed: (what: ChoosingFailure, error: unknown, text?: DifferingText) => {
      const title =
        what === "decide"
          ? intl.formatMessage(messages.decideFailed, {
              text: text?.sourceText ?? "",
            })
          : intl.formatMessage(FAILURES[what]);
      failure.show(
        title,
        error,
        isOutdated(error) || what === "reload"
          ? { label: <FormattedMessage {...messages.reload} />, onClick: () => controller.reload() }
          : undefined,
      );
    },
  };
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- One controller; `configure` keeps it up to date.
  const controller = useMemo(() => new ChoosingController(store, ports), [store]);
  useEffect(() => controller.configure(ports));

  const total = Math.max(summary.texts, texts.length);
  const openLoaded = texts.length - store.decidedCount;
  const needsMore = hasMore && store.started && openLoaded < OPEN_TEXTS_AHEAD;
  useEffect(() => {
    if (needsMore) onLoadMore();
  }, [needsMore, onLoadMore]);

  const undo = (byPointer: boolean) => {
    failure.clear();
    controller.undo(byPointer);
  };
  useShortcutGroup(
    store.steps.length > 0
      ? {
          id: "choose-translations",
          label: intl.formatMessage(messages.title),
          priority: SHORTCUT_PRIORITY.page,
          shortcuts: [
            {
              id: "choose-undo",
              label: intl.formatMessage(textListMessages.undo),
              keys: "z",
              run: () => undo(false),
            },
          ],
        }
      : null,
  );

  if (!store.started && summary.draftTexts > 0) {
    return (
      <Rows spacing="2u">
        {failure.notice}
        <ArchiveDraftsOffer
          summary={summary}
          isArchiving={store.isMovingDrafts}
          onArchive={() => {
            failure.clear();
            controller.archiveDrafts();
          }}
          onCheckFirst={() => store.start()}
        />
      </Rows>
    );
  }

  const nothingWasThere = total === 0 && store.steps.length === 0;
  if (nothingWasThere) {
    return (
      <Empty>
        <EmptyMedia>
          <EmptyScene scene="rest" />
        </EmptyMedia>
        <EmptyHeader>
          <EmptyTitle>
            <FormattedMessage {...messages.noneTitle} />
          </EmptyTitle>
          <EmptyDescription>
            <FormattedMessage {...messages.noneDescription} />
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" render={memoryLink}>
            <FormattedMessage {...messages.backToMemory} />
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  const text = store.current(texts);
  const archived = texts.reduce(
    (sum, item) => sum + archivedBy(store.latest(item), store.choiceFor(item.id)),
    store.archivedDrafts,
  );
  return (
    <Rows spacing="2u">
      {failure.notice}
      <Box entrance="fade">
        <Grid columns={{ base: 1, large: ["18rem", "fill"] }} spacing="3u">
          <TextList
            texts={texts}
            total={total}
            currentId={text?.id}
            showsLanguage={summary.languages.length > 1}
            onUndo={undo}
            end={hasMore ? <Spinner aria-label={intl.formatMessage(messages.loadingMore)} /> : null}
          />
          {text ? (
            <TextQuestion
              text={text}
              choice={store.choiceFor(text.id)}
              marked={store.markedFor(text)}
              byPointer={store.byPointer}
              onMark={(choice) => store.mark(choice)}
              onMoveMark={(step) => store.moveMark(text, step)}
              onDecide={(choice, byPointer) => {
                failure.clear();
                controller.decide(texts, choice, byPointer);
              }}
              onSkip={
                store.canSkip(texts) ? (byPointer) => store.skip(texts, byPointer) : undefined
              }
            />
          ) : hasMore ? (
            <Skeleton height={320} width="full" />
          ) : (
            <Box entrance={store.byPointer ? "fade" : undefined}>
              <Empty frame="outline">
                <EmptyMedia>
                  <EmptyScene scene="rest" />
                </EmptyMedia>
                <EmptyHeader>
                  <EmptyTitle>
                    <FormattedMessage {...messages.doneTitle} />
                  </EmptyTitle>
                  <EmptyDescription>
                    <FormattedMessage {...messages.doneArchived} values={{ count: archived }} />
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button render={memoryLink}>
                    <FormattedMessage {...messages.backToMemory} />
                  </Button>
                </EmptyContent>
              </Empty>
            </Box>
          )}
        </Grid>
      </Box>
    </Rows>
  );
});

function LanguageFilter({
  languages,
  value,
  onChange,
}: {
  languages: DifferingSummary["languages"];
  value: string | null;
  onChange: (locale: string | null) => void;
}) {
  const intl = useIntl();
  const items = [
    { value: ALL, label: intl.formatMessage(messages.allLanguages), texts: undefined },
    ...languages.map(({ targetLocale, texts }) => ({
      value: targetLocale,
      label: formatLocaleDisplayName(intl, targetLocale),
      texts,
    })),
  ];
  return (
    <Select
      value={value ?? ALL}
      items={items}
      onValueChange={(next) => {
        if (typeof next === "string") onChange(next === ALL ? null : next);
      }}
    >
      <SelectTrigger aria-label={intl.formatMessage(messages.language)}>
        <SelectValue>
          {value ? <Language locale={value} /> : <FormattedMessage {...messages.allLanguages} />}
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        <SelectGroup>
          {items.map((item) => (
            <SelectItem
              key={item.value}
              value={item.value}
              label={item.label}
              trailing={item.texts === undefined ? undefined : intl.formatNumber(item.texts)}
            >
              {item.value === ALL ? item.label : <Language locale={item.value} />}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export type ChooseTranslationsPageProps = Omit<TextsProps, "texts" | "summary"> & {
  /** Null while it loads. */
  memory: { name: string; canReview: boolean } | null;
  /** Null while they load, and when they did not. */
  texts: readonly DifferingText[] | null;
  summary: DifferingSummary | null;
  /** The target language of the texts, or null for all of them. */
  language: string | null;
  onLanguageChange: (locale: string | null) => void;
  loadError?: string | null;
  isRetrying: boolean;
  onRetry: () => void;
  /** Stories and tests can pass a store that is already in the state they show. */
  store?: ChoosingStore;
};

/**
 * Asks about each text of a memory that has more than one translation in a language: which one
 * should translators see? The others are archived, which Undo takes back.
 */
export function ChooseTranslationsPage({
  memory,
  texts,
  summary,
  language,
  onLanguageChange,
  loadError,
  isRetrying,
  onRetry,
  store,
  ...rest
}: ChooseTranslationsPageProps) {
  const intl = useIntl();
  let content;
  if (memory && !memory.canReview) {
    content = (
      <Empty frame="outline">
        <EmptyHeader>
          <EmptyTitle>
            <FormattedMessage {...messages.readOnlyTitle} />
          </EmptyTitle>
          <EmptyDescription>
            <FormattedMessage {...messages.readOnlyDescription} />
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  } else if (loadError != null) {
    content = (
      <LoadError
        titleTagName="h2"
        title={<FormattedMessage {...messages.loadFailed} />}
        description={loadError}
        retrying={isRetrying}
        onRetry={onRetry}
      />
    );
  } else if (!memory || !texts || !summary) {
    content = (
      <Box role="status" aria-label={intl.formatMessage(messages.loading)}>
        <Skeleton height={240} width="full" />
      </Box>
    );
  } else {
    content = (
      <ChoosingStoreProvider key={language ?? ALL} store={store}>
        <Texts texts={texts} summary={summary} {...rest} />
      </ChoosingStoreProvider>
    );
  }

  return (
    <PageShell layout="column" spacing="3u" data-testid="page-choose-translations">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.title} />}
        description={
          memory ? (
            <FormattedMessage {...messages.description} values={{ memory: memory.name }} />
          ) : undefined
        }
        actions={
          summary && (language || summary.languages.length > 1) ? (
            <LanguageFilter
              languages={summary.languages}
              value={language}
              onChange={onLanguageChange}
            />
          ) : undefined
        }
      />
      {content}
    </PageShell>
  );
}
