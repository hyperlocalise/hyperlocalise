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
import { ConceptPicture } from "@/packages/glossaries/showing-pictures/concept-picture";
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";
import { resolveProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import { Column } from "@/components/ui/layout/column";
import type { SemanticIntent } from "@/components/ui/semantic-intent";
import { createElement, type ReactNode } from "react";
import { CaretDownIcon, CaretUpIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Language } from "@/components/ui/language";
import { CopyButton } from "@/components/ui/copy-button";
import { ExpandableContent } from "@/components/ui/expandable-content";
import { canonicalizeLocale } from "@/lib/i18n/locales";

import { editGlossaryTermMessages } from "./edit-glossary-term.messages";
import { glossaryConceptCardMessages } from "./glossary-concept-card.messages";
import type {
  ContentEditorGlossaryConcept,
  ContentEditorGlossaryConceptTerm,
} from "@/packages/strings/describing-strings/string-types";
import { Text, Title } from "@/components/ui/typography";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";

import {
  normalizedCatGlossaryTermStatus,
  type ContentEditorGlossaryTermStatus,
} from "./glossary-term-status";

function readableLabel(value: string | null | undefined) {
  if (!value) return null;
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function termStatus(term: ContentEditorGlossaryConceptTerm, intl: ReturnType<typeof useIntl>) {
  const status = normalizedCatGlossaryTermStatus(term);
  const labels = {
    preferred: glossaryConceptCardMessages.glossaryPreferred,
    admitted: glossaryConceptCardMessages.glossaryAdmitted,
    draft: glossaryConceptCardMessages.glossaryDraft,
    not_recommended: glossaryConceptCardMessages.glossaryNotRecommended,
    obsolete: glossaryConceptCardMessages.glossaryObsolete,
  } satisfies Record<ContentEditorGlossaryTermStatus, MessageDescriptor>;
  const intents = {
    preferred: "success",
    admitted: "info",
    draft: "warning",
    not_recommended: "destructive",
    obsolete: "neutral",
  } satisfies Record<ContentEditorGlossaryTermStatus, SemanticIntent>;
  return { status, label: intl.formatMessage(labels[status]), intent: intents[status] };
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
    <Badge intent="neutral" appearance="outline">
      {intl.formatMessage(glossaryConceptCardMessages.glossaryUntranslatable)}
    </Badge>
  );
}

/** What the glossary says about using a concept or one of its terms, under the thing it is about. */
function GlossaryNote({ note }: { note: string | null | undefined }) {
  const text = note?.trim();
  if (!text) return null;
  return (
    <Box paddingTop="0.5u">
      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...glossaryConceptCardMessages.glossaryNote} />
      </Text>
      <ExpandableContent>
        <Text
          tagName="div"
          size="small"
          lineHeight="relaxed"
          tone="content"
          breakBehavior="word"
          preserveWhitespace
          dir="auto"
          lang=""
        >
          {text}
        </Text>
      </ExpandableContent>
    </Box>
  );
}

function ConceptTermRow({
  term,
  showUntranslatableBadge = false,
  onEdit,
}: {
  term: ContentEditorGlossaryConceptTerm;
  showUntranslatableBadge?: boolean;
  onEdit?: (term: ContentEditorGlossaryConceptTerm) => void;
}) {
  const intl = useIntl();
  const status = termStatus(term, intl);

  const metadata = [term.termType, term.partOfSpeech, term.gender]
    .map(readableLabel)
    .filter((value): value is string => Boolean(value));

  return (
    <Box display="flex" alignY="start" spacing="1u" paddingY="0.5u">
      <Text tagName="span" size="xsmall" tone="subtle">
        <Language locale={canonicalizeLocale(term.locale) ?? term.locale} show="code" />
      </Text>
      <Box display="flex" minWidth="0" flexSize="grow" flexWrap="wrap" alignY="center" spacing="1u">
        <Column minWidth="6rem" alignY="center">
          <Text size="small" weight="medium" lineHeight="snug" breakBehavior="word" tone="content">
            {term.text}
          </Text>
        </Column>
        <Row spacing="0.5u" wrap="wrap" constrainChildren={false} width="auto">
          {showUntranslatableBadge ? (
            <UntranslatableBadge intl={intl} />
          ) : (
            // oxlint-disable-next-line hyperlocalise/status-badge -- How a term may be used, not how far work is.
            <Badge intent={status.intent} appearance="outline">
              <TermStatusIcon status={status.status} />
              {status.label}
            </Badge>
          )}
          {metadata.map((value) => (
            <Text tagName="span" key={value} size="xsmall" tone="subtle">
              {value}
            </Text>
          ))}
        </Row>
        <Box width="full">
          <GlossaryNote note={term.note} />
        </Box>
      </Box>
      <CopyButton
        value={term.text}
        label={intl.formatMessage(glossaryConceptCardMessages.copyGlossaryTerm)}
        variant="quiet"
        size="icon-xs"
        disabled={!term.text.trim()}
      />
      {onEdit ? (
        <Button
          type="button"
          variant="quiet"
          size="icon-xs"
          aria-label={intl.formatMessage(editGlossaryTermMessages.editTerm, { term: term.text })}
          onClick={() => onEdit(term)}
        >
          <PencilSimpleIcon />
        </Button>
      ) : null}
    </Box>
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
    <Box display="flex" alignY="center" alignX="spaceBetween" spacing="1.5u" paddingY="0.25u">
      <Text tagName="span" minWidth="0" lineClamp={1} size="small" weight="medium" tone="content">
        {term.text}
      </Text>
      {showUntranslatableBadge ? (
        <UntranslatableBadge intl={intl} />
      ) : (
        // oxlint-disable-next-line hyperlocalise/status-badge -- How a term may be used, not how far work is.
        <Badge intent={status.intent} appearance="outline">
          <TermStatusIcon status={status.status} />
          {status.label}
        </Badge>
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

/** Renders the app's link to a page of the glossary. */
export type GlossaryLinkRenderer = (props: {
  href: string;
  className: string;
  children: ReactNode;
}) => ReactNode;

const LINK_CLASS_NAME =
  "inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground";

export function ContentEditorGlossaryConceptCard({
  concept,
  expanded,
  onToggle,
  renderLink,
  mark,
  onEditTerm,
}: {
  concept: ContentEditorGlossaryConcept;
  expanded: boolean;
  onToggle: () => void;
  renderLink: GlossaryLinkRenderer;
  /** Says that the concept was just added or changed. It takes the place of the glossary's name. */
  mark?: ReactNode;
  /** Puts a pencil on each term. Left out where people can't change the glossary. */
  onEditTerm?: (term: ContentEditorGlossaryConceptTerm) => void;
}) {
  const contentId = `glossary-concept-${concept.id.replaceAll(/[^a-zA-Z0-9_-]/g, "-")}`;
  const { isUntranslatable, sourceTerms, targetTerms, collapsedTerms } =
    resolveConceptDisplayTerms(concept);

  return (
    <Box tagName="article" borderRadius="medium" background="faint" padding="1.5u">
      <button
        type="button"
        className="touch-area relative flex w-full items-center justify-between min-h-7 gap-3 rounded-sm text-start focus-visible:outline-2 focus-visible:outline-ring"
        aria-expanded={expanded}
        aria-controls={contentId}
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
          <Title tagName="span" typographyRole="group-title" tone="content" breakBehavior="word">
            {concept.primaryTerm}
          </Title>
          {mark ?? (
            <Row tagName="span" spacing="0.5u" alignY="center" width="auto" minWidth="0">
              <ProjectIconTile
                icon={resolveProjectIcon(concept.glossaryIcon, concept.glossaryId)}
                size="xs"
              />
              <Text tagName="span" lineClamp={1} size="small" tone="subtle">
                {concept.glossaryName}
              </Text>
            </Row>
          )}
        </Row>
        {createElement(expanded ? CaretUpIcon : CaretDownIcon, {
          className: "size-4 shrink-0 text-muted-foreground",
          "aria-hidden": true,
        })}
      </button>

      {!expanded ? (
        <Box display="flex" flexDirection="column" spacing="0.5u">
          {collapsedTerms.map((term) => (
            <CollapsedTermRow
              key={term.id}
              term={term}
              showUntranslatableBadge={isUntranslatable}
            />
          ))}
        </Box>
      ) : null}

      {/* Shown closed as well: a picture says more about a term than its name does. */}
      {concept.pictureUrl ? (
        <Box paddingY="0.5u">
          <ConceptPicture name={concept.primaryTerm} imageUrl={concept.pictureUrl} size="small" />
        </Box>
      ) : null}

      <Box id={contentId} display={expanded ? "block" : "none"}>
        {concept.definition || concept.subject || concept.note?.trim() ? (
          <Box paddingTop="0.25u" paddingBottom="1u">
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
            <GlossaryNote note={concept.note} />
          </Box>
        ) : null}

        <Rows spacing="1u">
          <Rows spacing="0.5u">
            {sourceTerms.map((term) => (
              <ConceptTermRow
                key={term.id}
                term={term}
                showUntranslatableBadge={isUntranslatable}
                // Without source terms the row shows the concept's name, which is no term to edit.
                onEdit={concept.sourceTerms.length > 0 ? onEditTerm : undefined}
              />
            ))}
          </Rows>
          {targetTerms.length > 0 ? (
            <Rows spacing="0.5u">
              {targetTerms.map((term) => (
                <ConceptTermRow key={term.id} term={term} onEdit={onEditTerm} />
              ))}
            </Rows>
          ) : null}
        </Rows>
      </Box>

      <Box paddingTop="0.5u">
        <Row spacing="1.5u" spacingY="0.5u" alignY="center" wrap="wrap" constrainChildren={false}>
          {concept.glossaryUrl?.startsWith("/org/")
            ? renderLink({
                href: concept.glossaryUrl,
                className: LINK_CLASS_NAME,
                children: <FormattedMessage {...glossaryConceptCardMessages.openGlossary} />,
              })
            : null}
          {concept.conceptUrl?.startsWith("/org/")
            ? renderLink({
                href: concept.conceptUrl,
                className: LINK_CLASS_NAME,
                children: <FormattedMessage {...glossaryConceptCardMessages.openConcept} />,
              })
            : null}
        </Row>
      </Box>
    </Box>
  );
}
