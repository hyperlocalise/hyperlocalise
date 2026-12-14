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
import { ContentEditorTmNeedsReviewBadge } from "@/components/content-editor/intelligence/content-editor-tm-needs-review-badge";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { CheckIcon, CopyIcon, MagnifyingGlassIcon, PlusIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { insertTextIntoActiveContentEditorTarget } from "@/components/content-editor/editor/content-editor-target-insert";
import { getCatShortcutLabel } from "@/components/content-editor/editor/content-editor-keyboard-shortcuts";
import { formatInternalMarkupForDisplay } from "@/components/content-editor/message-format/content-editor-internal-markup";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useIsMac } from "@/hooks/use-is-mac";

import {
  useContentEditorTmSearch,
  type ContentEditorTmSearch,
  type ContentEditorTmSearchResults,
  type ContentEditorTmSearchScope,
} from "./content-editor-tm-search-context";
import { contentEditorTmSearchMessages as messages } from "./content-editor-tm-search.messages";

const COPIED_RESET_MS = 1600;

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

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Marks every case-insensitive occurrence of `phrase` in `text`. */
export function highlightPhrase(text: string, phrase: string): ReactNode {
  const needle = phrase.trim();
  if (!needle) {
    return text;
  }
  const parts = text.split(new RegExp(`(${escapeRegExp(needle)})`, "giu"));
  if (parts.length === 1) {
    return text;
  }
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <mark key={index} className="rounded-sm bg-warning-muted px-0.5 text-foreground">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function SearchResultRow({
  target,
  source,
  query,
  scope,
  meta,
  badge,
  canInsert = true,
  onInsert,
}: {
  target: string;
  source: string;
  query: string;
  scope: ContentEditorTmSearchScope;
  meta: ReactNode;
  badge?: ReactNode;
  /** False for text that must not go into a translation, such as a forbidden term. */
  canInsert?: boolean;
  onInsert?: (text: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const hasTarget = target.trim() !== "";

  async function copyTarget() {
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(target);
      setCopied(true);
      window.setTimeout(() => setCopied(false), COPIED_RESET_MS);
    } catch {
      setCopied(false);
    }
  }

  const displayTarget = formatInternalMarkupForDisplay(target);
  const displaySource = formatInternalMarkupForDisplay(source);

  return (
    <li className="space-y-2 px-3 py-3" data-testid="tm-search-result">
      <div className="space-y-1">
        {hasTarget ? (
          <p className="text-pretty text-sm leading-relaxed text-foreground">
            {scope === "source" ? displayTarget : highlightPhrase(displayTarget, query)}
            {badge ? <span className="ms-2 align-middle">{badge}</span> : null}
          </p>
        ) : (
          <p className="text-sm italic leading-relaxed text-subtle-foreground">
            <FormattedMessage {...messages.noTranslation} />
          </p>
        )}
        <p className="text-pretty text-xs leading-relaxed text-subtle-foreground">
          {scope === "target" ? displaySource : highlightPhrase(displaySource, query)}
        </p>
      </div>
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0 space-y-0.5 text-xs text-subtle-foreground">{meta}</div>
        {hasTarget ? (
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8"
              onClick={() => void copyTarget()}
            >
              {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
              <FormattedMessage {...(copied ? messages.copied : messages.copy)} />
            </Button>
            {onInsert && canInsert ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8"
                onClick={() => {
                  // At the cursor in the target editor when there is one, else at the end.
                  if (!insertTextIntoActiveContentEditorTarget(target)) {
                    onInsert(target);
                  }
                }}
              >
                <PlusIcon className="size-3.5" />
                <FormattedMessage {...messages.insert} />
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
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
    <section className="overflow-hidden rounded-lg border border-border" aria-label={title}>
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <h4 className="text-xs font-medium text-foreground">{title}</h4>
        <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-medium">
          {intl.formatMessage(messages.resultCount, { count })}
        </Badge>
      </div>
      <ul className="divide-y divide-border">{children}</ul>
    </section>
  );
}

function SearchResults({
  results,
  query,
  scope,
  onInsert,
}: {
  results: ContentEditorTmSearchResults;
  query: string;
  scope: ContentEditorTmSearchScope;
  onInsert?: (text: string) => void;
}) {
  const intl = useIntl();
  const formatDate = (value: string) => intl.formatDate(value, { dateStyle: "medium" });

  return (
    <div className="space-y-3">
      <ResultGroup
        title={intl.formatMessage(messages.groupTranslationMemory)}
        count={results.translationMemoryEntries.length}
      >
        {results.translationMemoryEntries.map((entry) => (
          <SearchResultRow
            key={entry.id}
            target={entry.targetText}
            source={entry.sourceText}
            query={query}
            scope={scope}
            onInsert={onInsert}
            meta={
              <>
                {entry.needsReview ? <ContentEditorTmNeedsReviewBadge className="mb-1" /> : null}
                <p className="truncate">
                  {entry.memoryName ? `${entry.memoryName} · ` : null}
                  <span className="font-mono">
                    {entry.sourceLocale} → {entry.targetLocale}
                  </span>
                </p>
                <p className="truncate">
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
                </p>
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
            query={query}
            scope={scope}
            onInsert={onInsert}
            canInsert={!term.forbidden}
            badge={
              term.forbidden ? (
                <Badge variant="destructive" className="h-5 px-1.5 text-[10px] font-medium">
                  <FormattedMessage {...messages.forbiddenTerm} />
                </Badge>
              ) : null
            }
            meta={<p className="truncate">{term.glossaryName}</p>}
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
            query={query}
            scope={scope}
            onInsert={onInsert}
            meta={
              <>
                <p className="truncate font-mono">{match.key}</p>
                <p className="truncate">
                  <FormattedMessage
                    {...messages.changed}
                    values={{ date: formatDate(match.updatedAt) }}
                  />
                </p>
              </>
            }
          />
        ))}
      </ResultGroup>
    </div>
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
    <div className="space-y-3">
      <form className="space-y-2" onSubmit={handleSubmit} role="search">
        <InputGroup>
          <InputGroupAddon>
            <MagnifyingGlassIcon className="size-3.5" />
          </InputGroupAddon>
          <InputGroupInput
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={placeholder}
            aria-label={intl.formatMessage(messages.inputLabel)}
            data-content-editor-tm-search="true"
            maxLength={500}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton type="submit" disabled={!query.trim()}>
              <FormattedMessage {...messages.search} />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        {panel ? null : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ToggleGroup<ContentEditorDetailsSearchFilter>
              size="xs"
              value={[filter]}
              onValueChange={(value) => {
                const next = value[0];
                if (next) {
                  setFilter(next);
                }
              }}
              aria-label={intl.formatMessage(messages.scopeLabel)}
            >
              {SEARCH_FILTERS.map((value) => (
                <ToggleGroupItem key={value} value={value}>
                  <FormattedMessage {...FILTER_LABELS[value]} />
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {action}
          </div>
        )}
      </form>

      {state.status === "loading" ? (
        <p className="flex items-center gap-2 text-xs text-subtle-foreground" role="status">
          <Spinner className="size-3.5" />
          <FormattedMessage {...messages.searching} />
        </p>
      ) : null}
      {state.status === "error" ? (
        <p className="text-xs text-destructive" role="alert">
          <FormattedMessage {...messages.failed} />
        </p>
      ) : null}
      {visibleResults && state.status === "done" && countResults(visibleResults) === 0 ? (
        <p className="text-xs text-subtle-foreground" role="status">
          <FormattedMessage {...messages.noResults} values={{ query: state.query }} />
        </p>
      ) : null}
      {visibleResults && state.status === "done" && countResults(visibleResults) > 0 ? (
        <SearchResults
          results={visibleResults}
          query={state.query}
          scope={state.scope}
          onInsert={onInsert}
        />
      ) : null}
    </div>
  );
}

/**
 * Concordance search on demand: the translator looks up any word or phrase in the project's
 * translation memories, glossaries and translated strings, and inserts or copies a result. Renders nothing where search is not offered.
 */
export const ContentEditorTmSearchBody = observer(function ContentEditorTmSearchBody({
  onInsert,
  action,
  panel,
}: {
  onInsert?: (text: string) => void;
  action?: ReactNode;
  panel?: ContentEditorTmSearchPanel;
}) {
  const tmSearch = useContentEditorTmSearch();
  const ui = useOptionalCatWorkspace()?.ui;
  if (!tmSearch) {
    return null;
  }
  const request = ui?.tmSearchRequest;
  return (
    <ContentEditorTmSearchForm
      tmSearch={tmSearch}
      request={
        panel !== "glossary" && ui && request && request.nonce > ui.tmSearchHandledNonce
          ? request
          : null
      }
      onRequestHandled={ui ? (nonce) => ui.markTmSearchRequestHandled(nonce) : undefined}
      onInsert={onInsert}
      action={action}
      panel={panel}
    />
  );
});
