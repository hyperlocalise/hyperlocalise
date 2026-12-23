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
import { ArrowClockwiseIcon, ProhibitIcon, WarningIcon, XIcon } from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Column } from "@/components/ui/layout/column";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { SearchField } from "@/components/ui/search-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { aiCreditExhaustedMessages } from "@/components/billing/ai-credit-exhausted.messages";
import { isAiCreditExhaustedError } from "@/lib/billing/ai-credit-refusal";
import { cn } from "@/lib/primitives/cn";

import {
  documentAssistantAiCacheKey,
  type DocumentAssistantServices,
  type DocumentConcordance,
} from "./document-editor-assistant.types";
import { checkDocumentGlossary } from "./document-editor-glossary";
import { documentEditorMessages as messages } from "./document-editor.messages";

const LOOKUP_DEBOUNCE_MS = 300;
const MAX_TM_MATCHES = 5;

export type DocumentAssistantFocus =
  | { status: "none" }
  | { status: "no-source" }
  | {
      status: "ok";
      sourceMarkdown: string;
      sourceText: string;
      targetMarkdown: string;
      targetText: string;
    };

type Loadable<T> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; aiCreditExhausted?: boolean }
  | { status: "ok"; value: T };

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="border-b border-border-faint px-4 py-3 last:border-b-0">
      <header className="mb-2 flex min-h-6 items-center justify-between gap-2">
        <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {title}
        </h3>
        {action}
      </header>
      {children}
    </section>
  );
}

function SectionStatus({ state, empty }: { state: Loadable<unknown>; empty?: boolean }) {
  const intl = useIntl();
  if (state.status === "loading") {
    return <Spinner tone="subtle" />;
  }
  if (state.status === "error") {
    return (
      <Text size="small" tone="critical">
        {intl.formatMessage(
          state.aiCreditExhausted
            ? aiCreditExhaustedMessages.exhausted
            : messages.assistantLoadFailed,
        )}
      </Text>
    );
  }
  if (empty) {
    return (
      <Text size="small" tone="subtle">
        {intl.formatMessage(messages.assistantNoMatches)}
      </Text>
    );
  }
  return null;
}

function ConcordanceResults({
  concordance,
  canEdit,
  onInsert,
}: {
  concordance: DocumentConcordance;
  canEdit: boolean;
  onInsert: (text: string) => void;
}) {
  const intl = useIntl();
  const matches = concordance.translationMemoryMatches.slice(0, MAX_TM_MATCHES);
  if (matches.length === 0) {
    return (
      <Text size="small" tone="subtle">
        {intl.formatMessage(messages.assistantNoMatches)}
      </Text>
    );
  }
  return (
    <ul className="flex flex-col gap-2">
      {matches.map((match) => (
        <li key={match.id} className="group/tm rounded-lg border border-border-faint p-2.5 text-sm">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span
              className={cn(
                "rounded-sm px-1.5 text-2xs font-medium tabular-nums",
                match.matchPercent >= 100
                  ? "bg-success-muted text-success"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {intl.formatMessage(messages.assistantMatchPercent, {
                percent: Math.round(match.matchPercent),
              })}
            </span>
            {canEdit ? (
              <Button
                size="xs"
                variant="ghost"
                className="opacity-0 group-hover/tm:opacity-100 focus-visible:opacity-100"
                onClick={() => onInsert(match.targetText)}
              >
                {intl.formatMessage(messages.assistantInsert)}
              </Button>
            ) : null}
          </div>
          <Text tone="subtle" size="inherit">
            {match.sourceText}
          </Text>
          <p className="mt-1 text-foreground">{match.targetText}</p>
          {match.contextLabel ? (
            <p className="mt-1 truncate text-xs text-subtle-foreground">{match.contextLabel}</p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function DocumentEditorAssistantPanel({
  services,
  focus,
  canEdit,
  onReplaceBlock,
  onClose,
  concordanceSeed,
}: {
  services: DocumentAssistantServices;
  focus: DocumentAssistantFocus;
  canEdit: boolean;
  onReplaceBlock: (markdown: string) => void;
  onClose: () => void;
  concordanceSeed?: { query: string; nonce: number } | null;
}) {
  const intl = useIntl();
  const sourceText = focus.status === "ok" ? focus.sourceText : null;
  const aiKey =
    focus.status === "ok"
      ? documentAssistantAiCacheKey(focus.sourceMarkdown, focus.targetMarkdown)
      : null;
  const lookupCache = useRef(new Map<string, DocumentConcordance>());
  const aiCache = useRef(new Map<string, string>());
  const servicesRef = useRef(services);
  servicesRef.current = services;
  const [lookup, setLookup] = useState<Loadable<DocumentConcordance>>({ status: "idle" });
  const [ai, setAi] = useState<Loadable<string>>({ status: "idle" });
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<Loadable<DocumentConcordance>>({ status: "idle" });
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchRequest = useRef(0);

  useEffect(() => {
    const cachedAi = aiKey ? aiCache.current.get(aiKey) : undefined;
    setAi(cachedAi ? { status: "ok", value: cachedAi } : { status: "idle" });
  }, [aiKey]);

  useEffect(() => {
    if (!sourceText) {
      setLookup({ status: "idle" });
      return;
    }
    const cached = lookupCache.current.get(sourceText);
    if (cached) {
      setLookup({ status: "ok", value: cached });
      return;
    }
    let cancelled = false;
    setLookup({ status: "loading" });
    const timer = window.setTimeout(() => {
      servicesRef.current
        .lookupConcordance(sourceText)
        .then((value) => {
          lookupCache.current.set(sourceText, value);
          if (!cancelled) setLookup({ status: "ok", value });
        })
        .catch(() => {
          if (!cancelled) setLookup({ status: "error" });
        });
    }, LOOKUP_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [sourceText]);

  const runSearch = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const request = ++searchRequest.current;
    setSearch({ status: "loading" });
    servicesRef.current
      .lookupConcordance(trimmed)
      .then((value) => {
        if (request === searchRequest.current) setSearch({ status: "ok", value });
      })
      .catch(() => {
        if (request === searchRequest.current) setSearch({ status: "error" });
      });
  }, []);

  useEffect(() => {
    if (!concordanceSeed) return;
    setQuery(concordanceSeed.query);
    searchInputRef.current?.focus();
    runSearch(concordanceSeed.query);
  }, [concordanceSeed, runSearch]);

  const aiKeyRef = useRef(aiKey);
  aiKeyRef.current = aiKey;
  const suggest = () => {
    if (focus.status !== "ok" || !aiKey) return;
    const key = aiKey;
    setAi({ status: "loading" });
    servicesRef.current
      .translateBlock({
        sourceMarkdown: focus.sourceMarkdown,
        targetMarkdown: focus.targetMarkdown,
      })
      .then((result) => {
        aiCache.current.set(key, result.suggestion);
        if (aiKeyRef.current === key) setAi({ status: "ok", value: result.suggestion });
      })
      .catch((error: unknown) => {
        if (aiKeyRef.current === key) {
          setAi({ status: "error", aiCreditExhausted: isAiCreditExhaustedError(error) });
        }
      });
  };

  const glossary =
    focus.status === "ok" && lookup.status === "ok"
      ? checkDocumentGlossary(lookup.value.glossaryTerms, focus.sourceText, focus.targetText)
      : [];

  return (
    <Box display="flex" height="full" minHeight="0" flexDirection="column">
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-border px-4">
        <h2 className="flex items-center gap-1.5 text-sm font-medium">
          <UnicornIcon className="size-4 text-category-2" weight="fill" />
          {intl.formatMessage(messages.assistant)}
        </h2>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={intl.formatMessage(messages.assistantClose)}
          onClick={onClose}
        >
          <XIcon />
        </Button>
      </header>
      <Box minHeight="0" flexSize="grow" overflow="scrollY">
        {focus.status === "none" ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            {intl.formatMessage(messages.assistantEmpty)}
          </p>
        ) : focus.status === "no-source" ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            {intl.formatMessage(messages.assistantNoSource)}
          </p>
        ) : (
          <>
            <Section
              title={`${intl.formatMessage(messages.sourceTitle)} · ${services.sourceLocale}`}
              action={
                canEdit ? (
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => onReplaceBlock(focus.sourceMarkdown)}
                  >
                    {intl.formatMessage(messages.assistantUseSource)}
                  </Button>
                ) : null
              }
            >
              <p className="text-sm leading-6 whitespace-pre-wrap text-foreground">
                {focus.sourceText}
              </p>
            </Section>
            <Section
              title={intl.formatMessage(messages.assistantAi)}
              action={
                ai.status === "ok" || (ai.status === "error" && !ai.aiCreditExhausted) ? (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          aria-label={intl.formatMessage(messages.assistantRegenerate)}
                          onClick={suggest}
                        />
                      }
                    >
                      <ArrowClockwiseIcon />
                    </TooltipTrigger>
                    <TooltipContent>
                      {intl.formatMessage(messages.assistantRegenerate)}
                    </TooltipContent>
                  </Tooltip>
                ) : null
              }
            >
              {ai.status === "idle" ? (
                <Button size="sm" variant="outline" onClick={suggest} disabled={!canEdit}>
                  <UnicornIcon data-icon="inline-start" className="text-category-2" />
                  {intl.formatMessage(messages.translateBlock)}
                </Button>
              ) : ai.status === "ok" ? (
                <div className="flex flex-col gap-2 rounded-lg border border-category-2-border bg-category-2-muted p-2.5">
                  <p className="text-sm leading-6 whitespace-pre-wrap">{ai.value}</p>
                  {canEdit ? (
                    <Row spacing="0" alignX="end">
                      <Button size="xs" onClick={() => onReplaceBlock(ai.value)}>
                        {intl.formatMessage(messages.assistantInsert)}
                      </Button>
                    </Row>
                  ) : null}
                </div>
              ) : (
                <SectionStatus state={ai} />
              )}
            </Section>
            <Section title={intl.formatMessage(messages.assistantGlossary)}>
              {lookup.status === "ok" ? (
                glossary.length === 0 ? (
                  <SectionStatus state={lookup} empty />
                ) : (
                  <ul className="flex flex-col gap-1.5">
                    {glossary.map(({ term, status }) => (
                      <Row
                        tagName="li"
                        key={term.id}
                        spacing="1u"
                        alignY="start"
                        textSize="small"
                        width="auto"
                      >
                        <Column tagName="span" alignY="start">
                          <Text tagName="span" tone="subtle" size="inherit">
                            {term.source}
                          </Text>
                          <span className="mx-1.5 text-subtle-foreground">→</span>
                          <span className={cn(term.forbidden && "line-through")}>
                            {term.target}
                          </span>
                        </Column>
                        {status === "forbidden" ? (
                          <Box
                            tagName="span"
                            display="inline-flex"
                            flexSize="fixed"
                            alignY="center"
                            spacing="0.5u"
                            textSize="xsmall"
                            textTone="critical"
                          >
                            <ProhibitIcon className="size-3.5" />
                            {intl.formatMessage(messages.glossaryUsesForbidden)}
                          </Box>
                        ) : status === "missing" ? (
                          <Box
                            tagName="span"
                            display="inline-flex"
                            flexSize="fixed"
                            alignY="center"
                            spacing="0.5u"
                            textSize="xsmall"
                            textTone="warn"
                          >
                            <WarningIcon className="size-3.5" />
                            {intl.formatMessage(messages.glossaryMissing)}
                          </Box>
                        ) : term.forbidden ? (
                          <Text tagName="span" flexSize="fixed" size="xsmall" tone="subtle">
                            {intl.formatMessage(messages.glossaryForbidden)}
                          </Text>
                        ) : null}
                      </Row>
                    ))}
                  </ul>
                )
              ) : (
                <SectionStatus state={lookup} />
              )}
            </Section>
            <Section title={intl.formatMessage(messages.assistantTm)}>
              {lookup.status === "ok" ? (
                <ConcordanceResults
                  concordance={lookup.value}
                  canEdit={canEdit}
                  onInsert={onReplaceBlock}
                />
              ) : (
                <SectionStatus state={lookup} />
              )}
            </Section>
          </>
        )}
        <Section title={intl.formatMessage(messages.assistantConcordance)}>
          <form
            className="relative mb-3"
            onSubmit={(event) => {
              event.preventDefault();
              runSearch(query);
            }}
          >
            <SearchField
              ref={searchInputRef}
              value={query}
              onValueChange={setQuery}
              label={intl.formatMessage(messages.assistantConcordance)}
              placeholder={intl.formatMessage(messages.assistantConcordancePlaceholder)}
            />
          </form>
          {search.status === "ok" ? (
            <ConcordanceResults
              concordance={search.value}
              canEdit={false}
              onInsert={onReplaceBlock}
            />
          ) : (
            <SectionStatus state={search} />
          )}
        </Section>
      </Box>
    </Box>
  );
}
