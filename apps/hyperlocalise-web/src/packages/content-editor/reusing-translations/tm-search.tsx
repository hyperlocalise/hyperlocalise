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
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";
import { resolveProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import { contentLang } from "@/lib/i18n/content-language";
import { List } from "@/components/ui/list";
import { ContentEditorTmNeedsReviewBadge } from "./tm-needs-review-badge";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";

import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, type MessageDescriptor, useIntl } from "react-intl";

import { insertTextIntoActiveContentEditorTarget } from "@/packages/content-editor/inserting-characters/target-insert";
import { getCatShortcutLabel } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { InputGroupButton } from "@/components/ui/input-group";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { SearchMatchProvider } from "@/components/ui/search-match";
import { phraseMatcher } from "@/components/ui/search-match-ranges";
import { SearchField } from "@/components/ui/search-field";
import { LanguageRoute } from "@/components/ui/language";
import { NothingFound } from "@/components/ui/nothing-found";
import { useIsMac } from "@/hooks/use-is-mac";
import { formatRelativeTimestamp } from "@/lib/time-zone/format-timestamp";

import {
  useContentEditorTmSearch,
  type ContentEditorTmSearch,
  type ContentEditorTmSearchResults,
  type ContentEditorTmSearchScope,
} from "./tm-search-context";
import { contentEditorTmSearchMessages as messages } from "./tm-search.messages";

/** Which kind of result the Details search box shows. "context" is other strings in the project. */
export type ContentEditorDetailsSearchFilter = "all" | "context" | "tm" | "glossary";

const SEARCH_FILTERS: ContentEditorDetailsSearchFilter[] = ["all", "context", "tm", "glossary"];

/** The results a filter keeps; the search itself always covers everything. */
export function filterSearchResults(
  results: ContentEditorTmSearchResults,
  filter: ContentEditorDetailsSearchFilter,
): ContentEditorTmSearchResults {
  return {
    translationMemoryEntries:
      filter === "all" || filter === "tm" ? results.translationMemoryEntries : [],
    glossaryTerms: filter === "all" || filter === "glossary" ? results.glossaryTerms : [],
    translatedStrings: filter === "all" || filter === "context" ? results.translatedStrings : [],
  };
}

type SearchState =
  | { status: "idle" }
  | { status: "loading"; query: string }
  | {
      status: "done";
      query: string;
      scope: ContentEditorTmSearchScope;
      results: ContentEditorTmSearchResults;
    }
  | { status: "error"; query: string };

function SearchResultRow({
  target,
  source,
  query,
  scope,
  meta,
  badge,
  canInsert = true,
  onInsert,
  sourceLocale,
  targetLocale,
}: {
  target: string;
  source: string;
  sourceLocale?: string;
  targetLocale?: string;
  query: string;
  scope: ContentEditorTmSearchScope;
  meta: ReactNode;
  badge?: ReactNode;
  /** False for text that must not go into a translation, such as a forbidden term. */
  canInsert?: boolean;
  onInsert?: (text: string) => void;
}) {
  const hasTarget = target.trim() !== "";

  const matcher = useMemo(() => phraseMatcher(query), [query]);

  return (
    <Box
      tagName="li"
      paddingX="1.5u"
      paddingY="1.5u"
      display="flex"
      flexDirection="column"
      spacing="1u"
      data-testid="tm-search-result"
    >
      <Rows spacing="0.5u">
        {hasTarget ? (
          <Text
            wrapStyle="pretty"
            size="small"
            lineHeight="relaxed"
            tone="content"
            dir="auto"
            lang={contentLang(targetLocale)}
          >
            <SearchMatchProvider matcher={scope === "source" ? null : matcher}>
              <MessageText text={target} />
            </SearchMatchProvider>
            {badge ? <span className="ms-2 align-middle">{badge}</span> : null}
          </Text>
        ) : (
          <Text size="small" fontStyle="italic" lineHeight="relaxed" tone="subtlest">
            <FormattedMessage {...messages.noTranslation} />
          </Text>
        )}
        <Text
          wrapStyle="pretty"
          size="xsmall"
          lineHeight="relaxed"
          tone="subtlest"
          dir="auto"
          lang={contentLang(sourceLocale)}
        >
          <SearchMatchProvider matcher={scope === "target" ? null : matcher}>
            <MessageText text={source} />
          </SearchMatchProvider>
        </Text>
      </Rows>
      <Row spacing="1u" alignX="spaceBetween" alignY="end">
        <Rows spacing="0.25u" minWidth="0" textSize="xsmall" textTone="subtlest">
          {meta}
        </Rows>
        {hasTarget ? (
          <Box display="flex" flexSize="fixed" alignY="center" spacing="0.5u">
            <CopyButton value={target} variant="ghost">
              <FormattedMessage {...messages.copy} />
            </CopyButton>
            {onInsert && canInsert ? (
              <Button
                type="button"
                variant="outline"
                size="sm"

                onClick={() => {
                  // At the cursor in the target editor when there is one, else at the end.
                  if (!insertTextIntoActiveContentEditorTarget(target)) {
                    onInsert(target);
                  }
                }}
              >
                <PlusIcon />
                <FormattedMessage {...messages.insert} />
              </Button>
            ) : null}
          </Box>
        ) : null}
      </Row>
    </Box>
  );
}

function ResultGroup({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  const intl = useIntl();
  if (count === 0) {
    return null;
  }
  return (
    <Box
      tagName="section"
      overflow="hidden"
      borderRadius="medium"
      border="standard"
      aria-label={title}
    >
      <Box
        display="flex"
        alignY="center"
        alignX="spaceBetween"
        spacing="1u"
        border="bottom"
        paddingX="1.5u"
        paddingY="0.5u"
      >
        <Title tagName="h4" typographyRole="label-title" tone="content">
          {title}
        </Title>
        <Badge variant="outline" size="sm">
          {intl.formatMessage(messages.resultCount, { count })}
        </Badge>
      </Box>
      <List variant="divided">{children}</List>
    </Box>
  );
}

function SearchResults({
  results,
  query,
  scope,
  onInsert,
  sourceLocale,
  targetLocale,
}: {
  results: ContentEditorTmSearchResults;
  sourceLocale?: string;
  targetLocale?: string;
  query: string;
  scope: ContentEditorTmSearchScope;
  onInsert?: (text: string) => void;
}) {
  const intl = useIntl();
  const formatDate = (value: string) =>
    formatRelativeTimestamp(value, intl, undefined, { inSentence: true });

  return (
    <Rows spacing="1.5u">
      <ResultGroup
        title={intl.formatMessage(messages.groupTranslationMemory)}
        count={results.translationMemoryEntries.length}
      >
        {results.translationMemoryEntries.map((entry) => (
          <SearchResultRow
            key={entry.id}
            target={entry.targetText}
            source={entry.sourceText}
            sourceLocale={entry.sourceLocale}
            targetLocale={entry.targetLocale}
            query={query}
            scope={scope}
            onInsert={onInsert}
            meta={
              <>
                {entry.needsReview ? (
                  <Box paddingBottom="0.5u">
                    <ContentEditorTmNeedsReviewBadge />
                  </Box>
                ) : null}
                <Text lineClamp={1} size="inherit">
                  {entry.memoryName ? `${entry.memoryName} · ` : null}
                  <LanguageRoute
                    source={entry.sourceLocale}
                    targets={[entry.targetLocale]}
                    show="code"
                  />
                </Text>
                <Text lineClamp={1} size="inherit">
                  {entry.modifiedByName ? (
                    <FormattedMessage
                      {...messages.changedBy}
                      values={{ date: formatDate(entry.updatedAt), name: entry.modifiedByName }}
                    />
                  ) : (
                    <FormattedMessage
                      {...messages.changed}
                      values={{ date: formatDate(entry.updatedAt) }}
                    />
                  )}
                </Text>
              </>
            }
          />
        ))}
      </ResultGroup>
      <ResultGroup
        title={intl.formatMessage(messages.groupGlossary)}
        count={results.glossaryTerms.length}
      >
        {results.glossaryTerms.map((term) => (
          <SearchResultRow
            key={term.conceptId}
            target={term.targetTerm}
            source={term.sourceTerm}
            sourceLocale={sourceLocale}
            targetLocale={targetLocale}
            query={query}
            scope={scope}
            onInsert={onInsert}
            canInsert={!term.forbidden}
            badge={
              term.forbidden ? (
                <Badge variant="destructive" size="sm">
                  <FormattedMessage {...messages.forbiddenTerm} />
                </Badge>
              ) : null
            }
            meta={
              <Row spacing="0.5u" alignY="center" width="auto" minWidth="0">
                {term.glossaryId ? (
                  <ProjectIconTile
                    icon={resolveProjectIcon(term.glossaryIcon, term.glossaryId)}
                    size="2xs"
                  />
                ) : null}
                <Text lineClamp={1} size="inherit">
                  {term.glossaryName}
                </Text>
              </Row>
            }
          />
        ))}
      </ResultGroup>
      <ResultGroup
        title={intl.formatMessage(messages.groupTranslatedStrings)}
        count={results.translatedStrings.length}
      >
        {results.translatedStrings.map((match) => (
          <SearchResultRow
            key={match.translationKeyId}
            target={match.targetText}
            source={match.sourceText}
            sourceLocale={sourceLocale}
            targetLocale={targetLocale}
            query={query}
            scope={scope}
            onInsert={onInsert}
            meta={
              <>
                <Text lineClamp={1} font="mono" size="inherit">
                  {match.key}
                </Text>
                <Text lineClamp={1} size="inherit">
                  <FormattedMessage
                    {...messages.changed}
                    values={{ date: formatDate(match.updatedAt) }}
                  />
                </Text>
              </>
            }
          />
        ))}
      </ResultGroup>
    </Rows>
  );
}

function countResults(results: ContentEditorTmSearchResults): number {
  return (
    results.translationMemoryEntries.length +
    results.glossaryTerms.length +
    results.translatedStrings.length
  );
}

export type ContentEditorTmSearchRequest = { query: string; nonce: number };

/**
 * A panel's own search: TM shows translation memory and strings already translated in the
 * project, Glossary shows glossary terms. Without it the search shows everything, with filters.
 */
export type ContentEditorTmSearchPanel = "tm" | "glossary";

function panelResults(
  results: ContentEditorTmSearchResults,
  panel: ContentEditorTmSearchPanel,
): ContentEditorTmSearchResults {
  return panel === "tm"
    ? { ...results, glossaryTerms: [] }
    : { translationMemoryEntries: [], translatedStrings: [], glossaryTerms: results.glossaryTerms };
}

const FILTER_LABELS = {
  all: messages.filterAll,
  context: messages.filterContext,
  tm: messages.filterTm,
  glossary: messages.filterGlossary,
} satisfies Record<ContentEditorDetailsSearchFilter, unknown>;

/** Where each choice of results comes from, for a search that finds nothing. */
const SEARCHED = {
  all: messages.searchedAll,
  context: messages.searchedContext,
  tm: messages.searchedTm,
  glossary: messages.searchedGlossary,
  tmPanel: messages.searchedTmAndProject,
  glossaryPanel: messages.searchedGlossary,
} satisfies Record<
  ContentEditorDetailsSearchFilter | `${ContentEditorTmSearchPanel}Panel`,
  MessageDescriptor
>;

function ContentEditorTmSearchForm({
  tmSearch,
  request,
  onRequestHandled,
  onInsert,
  action,
  panel,
}: {
  tmSearch: ContentEditorTmSearch;
  /** A request newer than the last one handled; the panel may mount because of it. */
  request: ContentEditorTmSearchRequest | null;
  onRequestHandled?: (nonce: number) => void;
  onInsert?: (text: string) => void;
  /** Shown beside the filter, such as Find context. */
  action?: ReactNode;
  panel?: ContentEditorTmSearchPanel;
}) {
  const intl = useIntl();
  const isMac = useIsMac();
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ContentEditorDetailsSearchFilter>("all");
  const [state, setState] = useState<SearchState>({ status: "idle" });
  const scope: ContentEditorTmSearchScope = "both";

  async function runSearch(nextQuery: string, nextScope: ContentEditorTmSearchScope) {
    const phrase = nextQuery.trim();
    abortRef.current?.abort();
    if (!phrase) {
      setState({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setState({ status: "loading", query: phrase });
    try {
      const results = await tmSearch.search({
        query: phrase,
        scope: nextScope,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setState({ status: "done", query: phrase, scope: nextScope, results });
      }
    } catch {
      if (!controller.signal.aborted) {
        setState({ status: "error", query: phrase });
      }
    }
  }

  useEffect(() => () => abortRef.current?.abort(), []);

  // A shortcut press asks for a search: prefill it and bring the box into view.
  useEffect(() => {
    if (!request) {
      return;
    }
    onRequestHandled?.(request.nonce);
    const input = inputRef.current;
    input?.scrollIntoView?.({ block: "nearest" });
    input?.focus();
    if (request.query) {
      setQuery(request.query);
      void runSearch(request.query, scope);
    } else {
      input?.select();
    }
    // The request nonce is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const visibleResults =
    state.status === "done"
      ? panel
        ? panelResults(state.results, panel)
        : filterSearchResults(state.results, filter)
      : null;
  const placeholder =
    panel === "glossary"
      ? intl.formatMessage(messages.glossaryInputPlaceholder)
      : intl.formatMessage(
          panel === "tm" ? messages.tmInputPlaceholder : messages.inputPlaceholder,
          {
            shortcut: getCatShortcutLabel(isMac, "findContext"),
          },
        );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runSearch(query, scope);
  }

  return (
    <Rows spacing="1.5u">
      <form className="space-y-2" onSubmit={handleSubmit} role="search">
        <SearchField
          ref={inputRef}
          value={query}
          onValueChange={setQuery}
          placeholder={placeholder}
          label={intl.formatMessage(messages.inputLabel)}
          data-content-editor-tm-search="true"
          maxLength={500}
          action={
            <InputGroupButton type="submit" disabled={!query.trim()}>
              <FormattedMessage {...messages.search} />
            </InputGroupButton>
          }
        />
        {panel ? null : (
          <Row
            spacing="1u"
            alignX="spaceBetween"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
          >
            <SegmentedControl<ContentEditorDetailsSearchFilter>
              size="xs"
              value={filter}
              onValueChange={setFilter}
              aria-label={intl.formatMessage(messages.scopeLabel)}
            >
              {SEARCH_FILTERS.map((value) => (
                <SegmentedControlItem key={value} value={value}>
                  <FormattedMessage {...FILTER_LABELS[value]} />
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
            {action}
          </Row>
        )}
      </form>

      {state.status === "loading" ? (
        <Row
          tagName="p"
          spacing="1u"
          alignY="center"
          textSize="xsmall"
          textTone="subtlest"
          role="status"
        >
          <Spinner size="sm" />
          <FormattedMessage {...messages.searching} />
        </Row>
      ) : null}
      {state.status === "error" ? (
        <Text size="xsmall" tone="critical" role="alert">
          <FormattedMessage {...messages.failed} />
        </Text>
      ) : null}
      {visibleResults && state.status === "done" && countResults(visibleResults) === 0 ? (
        <NothingFound
          things="matches"
          size="compact"
          query={state.query}
          searched={<FormattedMessage {...SEARCHED[panel ? (`${panel}Panel` as const) : filter]} />}
          isFiltered={!panel && filter !== "all"}
          onClearSearch={() => {
            setQuery("");
            void runSearch("", scope);
            inputRef.current?.focus();
          }}
          onClearFilters={() => setFilter("all")}
        />
      ) : null}
      {visibleResults && state.status === "done" && countResults(visibleResults) > 0 ? (
        <SearchResults
          sourceLocale={tmSearch.sourceLocale}
          targetLocale={tmSearch.targetLocale}
          results={visibleResults}
          query={state.query}
          scope={state.scope}
          onInsert={onInsert}
        />
      ) : null}
    </Rows>
  );
}

/**
 * Concordance search on demand: the translator looks up any word or phrase in the project's
 * translation memories, glossaries and translated strings, and inserts or copies a result. Renders nothing where search is not offered.
 */
export function ContentEditorTmSearchBody({
  onInsert,
  action,
  panel,
  request = null,
  onRequestHandled,
}: {
  onInsert?: (text: string) => void;
  action?: ReactNode;
  panel?: ContentEditorTmSearchPanel;
  /** A search asked for elsewhere, such as with a shortcut, that is not done yet. */
  request?: ContentEditorTmSearchRequest | null;
  onRequestHandled?: (nonce: number) => void;
}) {
  const tmSearch = useContentEditorTmSearch();
  if (!tmSearch) {
    return null;
  }
  return (
    <ContentEditorTmSearchForm
      tmSearch={tmSearch}
      request={request}
      onRequestHandled={onRequestHandled}
      onInsert={onInsert}
      action={action}
      panel={panel}
    />
  );
}
