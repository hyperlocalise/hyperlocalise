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
import { createElement } from "react";
import { CaretDownIcon, CaretUpIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/ui/copy-button";
import { canonicalizeLocale } from "@/lib/i18n/locales";
import { cn } from "@/lib/primitives/cn";

import { contentEditorIntelligencePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import type {
  ContentEditorGlossaryConcept,
  ContentEditorGlossaryConceptTerm,
} from "@/components/content-editor/shared/types";
import { Text } from "@/components/ui/typography";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";

import {
  normalizedCatGlossaryTermStatus,
  type ContentEditorGlossaryTermStatus,
} from "./content-editor-glossary-term-status";

function readableLabel(value: string | null | undefined) {
  if (!value) return null;
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function termStatus(term: ContentEditorGlossaryConceptTerm, intl: ReturnType<typeof useIntl>) {
  const status = normalizedCatGlossaryTermStatus(term);
  const labels = {
    preferred: contentEditorIntelligencePanelMessages.glossaryPreferred,
    admitted: contentEditorIntelligencePanelMessages.glossaryAdmitted,
    draft: contentEditorIntelligencePanelMessages.glossaryDraft,
    not_recommended: contentEditorIntelligencePanelMessages.glossaryNotRecommended,
    obsolete: contentEditorIntelligencePanelMessages.glossaryObsolete,
  } satisfies Record<
    ContentEditorGlossaryTermStatus,
    (typeof contentEditorIntelligencePanelMessages)[keyof typeof contentEditorIntelligencePanelMessages]
  >;
  // Light text for dark mode only: on a light panel the 300 shades fall far below 4.5:1.
  const classNames = {
    preferred: "border-success-border text-success",
    admitted: "border-info-border text-info",
    draft: "border-warning-border text-warning",
    not_recommended: "border-destructive-border text-destructive",
    obsolete: "border-neutral-border text-neutral",
  } satisfies Record<ContentEditorGlossaryTermStatus, string>;
  return { status, label: intl.formatMessage(labels[status]), className: classNames[status] };
}

function TermStatusIcon({ status }: { status: ContentEditorGlossaryTermStatus }) {
  if (status === "preferred") {
    return (
      <svg viewBox="0 0 16 16" fill="none" className="size-3.5 shrink-0" aria-hidden="true">
        <circle cx="8" cy="8" r="7" className="fill-success" />
        <path
          d="m5 8.2 2 2 4-4"
          stroke="white"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (status === "admitted") {
    return (
      <svg viewBox="0 0 16 16" fill="none" className="size-3.5 shrink-0" aria-hidden="true">
        <circle cx="8" cy="8" r="6" className="stroke-info" strokeWidth="1.75" />
        <circle cx="8" cy="8" r="2.25" className="fill-info" />
      </svg>
    );
  }
  if (status === "draft") {
    return (
      <svg viewBox="0 0 16 16" fill="none" className="size-3.5 shrink-0" aria-hidden="true">
        <circle cx="8" cy="8" r="6" className="stroke-warning" strokeWidth="1.75" />
        <path d="M8 2a6 6 0 0 1 0 12Z" className="fill-warning" />
      </svg>
    );
  }
  if (status === "not_recommended") {
    return (
      <svg viewBox="0 0 16 16" fill="none" className="size-3.5 shrink-0" aria-hidden="true">
        <circle cx="8" cy="8" r="6" className="stroke-destructive" strokeWidth="1.75" />
        <path
          d="M5.5 8h5"
          className="stroke-destructive"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" fill="none" className="size-3.5 shrink-0" aria-hidden="true">
      <circle cx="8" cy="8" r="7" className="fill-neutral" />
      <path d="m5.5 5.5 5 5m0-5-5 5" stroke="white" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

function UntranslatableBadge({ intl }: { intl: ReturnType<typeof useIntl> }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-neutral-border px-1.5 py-0.5 text-xs font-medium text-neutral">
      {intl.formatMessage(contentEditorIntelligencePanelMessages.glossaryUntranslatable)}
    </span>
  );
}

function ConceptTermRow({
  term,
  showUntranslatableBadge = false,
}: {
  term: ContentEditorGlossaryConceptTerm;
  showUntranslatableBadge?: boolean;
}) {
  const intl = useIntl();
  const status = termStatus(term, intl);

  const metadata = [term.termType, term.partOfSpeech, term.gender]
    .map(readableLabel)
    .filter((value): value is string => Boolean(value));

  return (
    <div className="flex min-h-9 items-center gap-2 rounded-lg bg-input/30 px-2.5 py-1.5">
      <Badge variant="outline" size="sm">
        {canonicalizeLocale(term.locale) ?? term.locale}
      </Badge>
      <Box
        display="flex"
        minWidth="0"
        flexSize="grow"
        flexWrap="wrap"
        alignY="center"
        spacing="0.75u"
      >
        <p className="min-w-24 flex-1 break-words text-sm font-medium leading-tight text-foreground">
          {term.text}
        </p>
        <Row spacing="0.5u" wrap="wrap" constrainChildren={false} width="auto">
          {showUntranslatableBadge ? (
            <UntranslatableBadge intl={intl} />
          ) : (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-xs font-medium",
                status.className,
              )}
            >
              <TermStatusIcon status={status.status} />
              {status.label}
            </span>
          )}
          {metadata.map((value) => (
            <span
              key={value}
              className="rounded-md bg-background/20 px-1.5 py-0.5 text-xs text-muted-foreground"
            >
              {value}
            </span>
          ))}
        </Row>
      </Box>
      <CopyButton
        value={term.text}
        label={intl.formatMessage(contentEditorIntelligencePanelMessages.copyGlossaryTerm)}
        size="icon-xs"
        disabled={!term.text.trim()}
      />
    </div>
  );
}

function CollapsedTermRow({
  term,
  showUntranslatableBadge = false,
}: {
  term: ContentEditorGlossaryConceptTerm;
  showUntranslatableBadge?: boolean;
}) {
  const intl = useIntl();
  const status = termStatus(term, intl);
  return (
    <Box
      display="flex"
      alignY="center"
      alignX="spaceBetween"
      spacing="1.5u"
      paddingX="1.5u"
      paddingY="0.75u"
    >
      <Text tagName="span" minWidth="0" lineClamp={1} size="small" weight="medium" tone="content">
        {term.text}
      </Text>
      {showUntranslatableBadge ? (
        <UntranslatableBadge intl={intl} />
      ) : (
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-xs font-medium",
            status.className,
          )}
        >
          <TermStatusIcon status={status.status} />
          {status.label}
        </span>
      )}
    </Box>
  );
}

function resolveConceptDisplayTerms(concept: ContentEditorGlossaryConcept) {
  const isUntranslatable = concept.translatable === false;
  const fallbackSourceTerm: ContentEditorGlossaryConceptTerm[] = concept.primaryTerm.trim()
    ? [
        {
          id: `${concept.id}:primary`,
          locale: concept.sourceTerms[0]?.locale ?? "source",
          text: concept.primaryTerm,
        },
      ]
    : [];
  const sourceTerms = concept.sourceTerms.length > 0 ? concept.sourceTerms : fallbackSourceTerm;
  const hasTargetTerms = concept.targetTerms.length > 0;

  if (isUntranslatable) {
    return {
      isUntranslatable: true,
      sourceTerms,
      targetTerms: [] as ContentEditorGlossaryConceptTerm[],
      collapsedTerms: sourceTerms,
    };
  }

  if (hasTargetTerms) {
    return {
      isUntranslatable: false,
      sourceTerms,
      targetTerms: concept.targetTerms,
      collapsedTerms: concept.targetTerms,
    };
  }

  return {
    isUntranslatable: false,
    sourceTerms,
    targetTerms: [] as ContentEditorGlossaryConceptTerm[],
    collapsedTerms: sourceTerms,
  };
}

export function ContentEditorGlossaryConceptCard({
  concept,
  teamName,
  expanded,
  onToggle,
}: {
  concept: ContentEditorGlossaryConcept;
  teamName?: string;
  expanded: boolean;
  onToggle: () => void;
}) {
  const intl = useIntl();
  const contentId = `glossary-concept-${concept.id.replaceAll(/[^a-zA-Z0-9_-]/g, "-")}`;
  const { isUntranslatable, sourceTerms, targetTerms, collapsedTerms } =
    resolveConceptDisplayTerms(concept);

  return (
    <Box tagName="article" overflow="hidden" borderRadius="panel" background="faint">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 px-3 py-(--editor-item-py-tight) text-start transition-colors hover:bg-background/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        aria-expanded={expanded}
        aria-controls={contentId}
        aria-label={intl.formatMessage(
          expanded
            ? contentEditorIntelligencePanelMessages.glossaryConceptCollapse
            : contentEditorIntelligencePanelMessages.glossaryConceptExpand,
        )}
        onClick={onToggle}
      >
        <Row
          tagName="span"
          spacing="1u"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
          minWidth="0"
        >
          <span className="truncate text-base font-semibold text-foreground">
            {concept.primaryTerm}
          </span>
          <Badge variant="secondary" weight="regular" maxWidth="full">
            <Text tagName="span" lineClamp={1} size="inherit">
              {concept.glossaryName}
            </Text>
          </Badge>
          {teamName ? (
            <Badge variant="outline" weight="regular" maxWidth="full">
              <Text tagName="span" lineClamp={1} size="inherit">
                {teamName}
              </Text>
            </Badge>
          ) : null}
        </Row>
        {createElement(expanded ? CaretUpIcon : CaretDownIcon, {
          className: "size-4 shrink-0 text-muted-foreground",
          "aria-hidden": true,
        })}
      </button>

      {!expanded ? (
        <Box
          paddingX="1.5u"
          paddingBottom="1u"
          display="flex"
          flexDirection="column"
          spacing="0.5u"
        >
          {collapsedTerms.map((term) => (
            <CollapsedTermRow
              key={term.id}
              term={term}
              showUntranslatableBadge={isUntranslatable}
            />
          ))}
        </Box>
      ) : null}

      <div id={contentId} className={cn("px-3 pb-2.5", !expanded && "hidden")}>
        {concept.definition || concept.subject ? (
          <div className="mb-2 rounded-lg bg-input/20 px-2.5 py-2">
            {concept.definition ? (
              <Text size="small" lineHeight="relaxed" tone="content">
                {concept.definition}
              </Text>
            ) : null}
            {concept.subject ? (
              <Box tagName="p" textSize="xsmall" textTone="subtle" paddingTop="0.25u">
                {concept.subject}
              </Box>
            ) : null}
          </div>
        ) : null}

        <Rows spacing="1u">
          <Rows spacing="0.5u">
            {sourceTerms.map((term) => (
              <ConceptTermRow
                key={term.id}
                term={term}
                showUntranslatableBadge={isUntranslatable}
              />
            ))}
          </Rows>
          {targetTerms.length > 0 ? (
            <Rows spacing="0.5u">
              {targetTerms.map((term) => (
                <ConceptTermRow key={term.id} term={term} />
              ))}
            </Rows>
          ) : null}
        </Rows>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 pb-2 pt-1">
        {concept.glossaryUrl?.startsWith("/org/") ? (
          <Link
            href={concept.glossaryUrl}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <FormattedMessage {...contentEditorIntelligencePanelMessages.openGlossary} />
          </Link>
        ) : null}
        {concept.conceptUrl?.startsWith("/org/") ? (
          <Link
            href={concept.conceptUrl}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <FormattedMessage {...contentEditorIntelligencePanelMessages.openConcept} />
          </Link>
        ) : null}
      </div>
    </Box>
  );
}
