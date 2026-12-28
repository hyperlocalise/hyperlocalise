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
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Badge } from "@/components/ui/badge";
import { Fragment, type MouseEvent, type ReactNode } from "react";
import { DotsThreeIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import {
  glossaryTermUsageStatus,
  type GlossaryTermUsageStatus,
} from "@/lib/glossary/glossary-term-properties";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import {
  TableColumnHead,
  TableColumnWidths,
  useTableColumnControls,
} from "@/components/ui/table-column-head";
import { tableColumnWidths, type TableSort } from "@/components/ui/table-column-layout";
import { RelativeTime } from "@/components/ui/relative-time";
import { RowName } from "@/components/ui/row-name";
import { StatusDot } from "@/components/ui/status-dot";
import { Text } from "@/components/ui/typography";
import { useIsPhone } from "@/components/ui/use-is-phone";
import { TableRowSizeProvider, useTableRowSize } from "@/components/ui/use-table-layout";
import { useRangeSelection } from "@/hooks/use-range-selection";
import { contentLang } from "@/lib/i18n/content-language";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import {
  TermUsageDot,
  usageStatusMessages,
} from "@/packages/glossaries/describing-terms/term-usage-status";
import { glossaryConceptListMessages as messages } from "../glossary-concept-list.messages";
import type { GlossaryConceptSummary, GlossaryTableLanguage } from "../glossary-concept";
import { languageOfColumn } from "../concept-sort";
import { useGlossaryConceptsLayout, type GlossaryConceptColumn } from "./glossary-concept-columns";
import { orderTerms } from "./glossary-term-lead";

type ConceptTerm = GlossaryConceptSummary["terms"][number];

const isFlagged = (status: GlossaryTermUsageStatus | null) =>
  status === "forbidden" || status === "deprecated";

/** A term with the sign of how it may be used. The first usable term is the one to use. */
function TermText({ term, isLead }: { term: ConceptTerm; isLead: boolean }) {
  const intl = useIntl();
  const status = glossaryTermUsageStatus(term);
  const flagged = isFlagged(status);
  return (
    <>
      {flagged ? null : status ? (
        <TermUsageDot status={status} />
      ) : (
        <StatusDot
          appearance="ring"
          size="small"
          label={intl.formatMessage(messages.reviewDraft)}
        />
      )}
      {flagged ? null : "\u00a0"}
      <Text
        tagName="span"
        size="inherit"
        tone={status === "forbidden" ? "critical" : isLead && !flagged ? "content" : "subtle"}
        decoration={flagged ? "line-through" : undefined}
        weight={isLead ? undefined : "regular"}
        dir="auto"
        lang={contentLang(term.locale)}
        breakBehavior="anywhere"
        minWidth="0"
      >
        {term.term}
      </Text>
      {status && flagged ? (
        <>
          {"\u00a0"}
          {/* oxlint-disable-next-line hyperlocalise/status-badge -- How a term may be used, not how far work is. */}
          <Badge intent={status === "forbidden" ? "destructive" : "warning"} appearance="muted">
            {intl.formatMessage(usageStatusMessages[status])}
          </Badge>
        </>
      ) : null}
    </>
  );
}

/** The terms of one language, best first: beside each other in the table, one a line on a phone. */
function TermList({ terms }: { terms: readonly ConceptTerm[] }) {
  const isPhone = useIsPhone();
  const [lead, ...others] = orderTerms(terms);
  if (!lead) return null;
  if (isPhone) {
    return (
      <Rows tagName="span" spacing="0.25u" minWidth="0">
        {[lead, ...others].map((term) => (
          <Row
            key={term.id}
            tagName="span"
            spacing="0"
            alignY="baseline"
            minWidth="0"
            constrainChildren={false}
          >
            <TermText term={term} isLead={term === lead} />
          </Row>
        ))}
      </Rows>
    );
  }
  return (
    <>
      <TermText term={lead} isLead />
      {others.length > 0 ? "\u2002" : null}
      <OtherTerms terms={others} />
    </>
  );
}

function OtherTerms({ terms }: { terms: readonly ConceptTerm[] }) {
  return terms.map((term, index) => (
    <Fragment key={term.id}>
      {index > 0 ? "\u2002" : null}
      <TermText term={term} isLead={false} />
    </Fragment>
  ));
}

/** The terms as plain text, for when the column is too narrow for them. */
function useTermsInWords() {
  const intl = useIntl();
  return (terms: readonly ConceptTerm[]) =>
    intl.formatList(
      orderTerms(terms).map((term) => {
        const status = glossaryTermUsageStatus(term);
        return status && isFlagged(status)
          ? intl.formatMessage(messages.termWithStatus, {
              term: term.term,
              status: intl.formatMessage(usageStatusMessages[status]),
            })
          : term.term;
      }),
      { type: "unit" },
    );
}

function TermCell({ terms }: { terms: readonly ConceptTerm[] }) {
  const inWords = useTermsInWords();
  const rowSize = useTableRowSize();
  const isPhone = useIsPhone();
  if (terms.length === 0) {
    return (
      <Text tagName="span" size="small" tone="subtle">
        <FormattedMessage {...messages.missingTerm} />
      </Text>
    );
  }
  const [lead, ...others] = orderTerms(terms);
  return (
    <Tooltip whenTruncated>
      <TooltipTrigger render={<Box minWidth="0" />}>
        {rowSize === "compact" || isPhone ? (
          <Text tagName="span" size="inherit" display="block" lineClamp={isPhone ? undefined : 1}>
            <TermList terms={terms} />
          </Text>
        ) : (
          // The term to use, and the others on the second line.
          <>
            <Text tagName="span" size="inherit" display="block" lineClamp={1}>
              <TermText term={lead!} isLead />
            </Text>
            {others.length > 0 ? (
              <Text tagName="span" size="inherit" display="block" lineClamp={1}>
                <OtherTerms terms={others} />
              </Text>
            ) : null}
          </>
        )}
      </TooltipTrigger>
      <TooltipContent>{inWords(terms)}</TooltipContent>
    </Tooltip>
  );
}

const reviewBadge: Record<string, { message: MessageDescriptor; status: StatusKind }> = {
  approved: { message: messages.reviewApproved, status: "done" },
  proposed: { message: messages.reviewDraft, status: "waiting" },
  rejected: {
    message: messages.reviewRejected,
    status: "failed",
  },
  superseded: { message: messages.reviewSuperseded, status: "stopped" },
};

function ReviewBadge({ status }: { status: string }) {
  const badge = reviewBadge[status] ?? reviewBadge.approved!;
  return (
    <StatusBadge status={badge.status}>
      <FormattedMessage {...badge.message} />
    </StatusBadge>
  );
}

export function GlossaryConceptTable({
  concepts,
  columns,
  sourceLanguage,
  sort,
  onSortChange,
  selectable,
  canDelete,
  isSelected,
  allSelected,
  someSelected,
  selectionLocked = false,
  selectedCount,
  onSelectConcepts,
  onTogglePage,
  onOpen,
  onDelete,
  footer,
}: {
  concepts: GlossaryConceptSummary[];
  /** From `useGlossaryConceptColumns`. */
  columns: readonly GlossaryConceptColumn[];
  sourceLanguage: GlossaryTableLanguage;
  sort: TableSort;
  /** Null is for the usual order. */
  onSortChange: (sort: TableSort | null) => void;
  selectable: boolean;
  canDelete: boolean;
  isSelected: (conceptId: string) => boolean;
  allSelected: boolean;
  someSelected: boolean;
  /** While a bulk action runs, the selection must stay as it was when it started. */
  selectionLocked?: boolean;
  selectedCount: number;
  onSelectConcepts: (conceptIds: readonly string[], selected: boolean) => void;
  onTogglePage: () => void;
  onOpen: (conceptId: string) => void;
  onDelete: (concept: GlossaryConceptSummary) => void;
  footer?: ReactNode;
}) {
  const intl = useIntl();
  const inWords = useTermsInWords();
  const stop = (event: MouseEvent) => event.stopPropagation();
  const select = useRangeSelection({
    ids: concepts.map((concept) => concept.id),
    selectedCount,
    onSelect: onSelectConcepts,
  });
  const table = useGlossaryConceptsLayout();
  const controls = useTableColumnControls({
    columns,
    layout: table.layout,
    onLayoutChange: table.onLayoutChange,
    sort,
    onSortChange,
  });
  const widths = tableColumnWidths(controls.shown, table.layout.widths, {
    hasCheckbox: selectable,
  });

  const cellOf = (concept: GlossaryConceptSummary, columnId: string) => {
    const locale = languageOfColumn(columnId);
    if (locale) return <TermCell terms={concept.terms.filter((term) => term.locale === locale)} />;
    if (columnId === "review") return <ReviewBadge status={concept.reviewStatus} />;
    return <RelativeTime value={concept.updatedAt} />;
  };

  return (
    <TableRowSizeProvider value={table.rowSize}>
      <Box ref={controls.root} overflow="hidden" borderRadius="panel" border="standard">
        <Table
          layout="fixed"
          density={table.rowSize === "compact" ? "one-line" : "two-lines"}
          minWidth={{ rem: widths.total }}
          maxHeight="large"
          stickyHeader
          stickyFirstColumn={selectable ? "after-checkbox" : true}
          stickyOn="above-phones"
          stickyLastColumn
          rowHover
          stackBelow="small"
          aria-label={intl.formatMessage(messages.termsTitle)}
        >
          <TableColumnWidths widths={widths} hasCheckbox={selectable} stacks />
          <TableHeader background="muted">
            <TableRow>
              {selectable ? (
                <TableHead alignY="middle">
                  <Checkbox
                    aria-label={intl.formatMessage(messages.selectAllOnPage)}
                    checked={allSelected ? true : someSelected ? "indeterminate" : false}
                    disabled={selectionLocked || concepts.length === 0}
                    onCheckedChange={onTogglePage}
                  />
                </TableHead>
              ) : null}
              {controls.shown.map((column) =>
                column.actions ? (
                  <TableHead key={column.id} hideLabel>
                    {column.label}
                  </TableHead>
                ) : (
                  <TableColumnHead key={column.id} column={column} controls={controls} sortable />
                ),
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {concepts.map((concept) => {
              const selected = isSelected(concept.id);
              const sourceTerms = concept.terms.filter(
                (term) => term.locale === sourceLanguage.locale,
              );
              return (
                <TableRow key={concept.id} selected={selected} onClick={() => onOpen(concept.id)}>
                  {selectable ? (
                    <TableCell stackAtStart onClick={stop}>
                      <Checkbox
                        aria-label={intl.formatMessage(messages.selectConcept, {
                          term: concept.primaryTerm,
                        })}
                        checked={selected}
                        disabled={selectionLocked}
                        onCheckedChange={(checked, { shiftKey }) =>
                          select(concept.id, checked === true, shiftKey)
                        }
                      />
                    </TableCell>
                  ) : null}
                  {controls.shown.map((column) =>
                    column.primary ? (
                      <TableRowHeader key={column.id} weight="regular">
                        <Box data-column-content={column.id} minWidth="0">
                          <RowName
                            name={
                              sourceTerms.length > 0 ? (
                                <TermList terms={sourceTerms} />
                              ) : (
                                concept.primaryTerm
                              )
                            }
                            fullName={
                              sourceTerms.length > 0 ? inWords(sourceTerms) : concept.primaryTerm
                            }
                            detail={
                              concept.definition ? (
                                <Tooltip whenTruncated>
                                  <TooltipTrigger
                                    render={
                                      <Text
                                        tagName="span"
                                        size="inherit"
                                        display="block"
                                        lineClamp={1}
                                      />
                                    }
                                  >
                                    {concept.definition}
                                  </TooltipTrigger>
                                  <TooltipContent>{concept.definition}</TooltipContent>
                                </Tooltip>
                              ) : null
                            }
                          />
                        </Box>
                      </TableRowHeader>
                    ) : column.actions ? (
                      <TableCell key={column.id} align="end" onClick={stop}>
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                type="button"
                                variant="quiet"
                                size="icon-xs"
                                aria-label={intl.formatMessage(messages.rowActions, {
                                  term: concept.primaryTerm,
                                })}
                              />
                            }
                          >
                            <DotsThreeIcon weight="bold" />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => onOpen(concept.id)}>
                              <FormattedMessage {...messages.openConcept} />
                            </DropdownMenuItem>
                            {canDelete ? (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  variant="destructive"
                                  disabled={selectionLocked}
                                  onClick={() => onDelete(concept)}
                                >
                                  <FormattedMessage {...messages.deleteConcept} />
                                </DropdownMenuItem>
                              </>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    ) : (
                      <TableCell key={column.id} label={column.label}>
                        <Box data-column-content={column.id} minWidth="0">
                          {cellOf(concept, column.id)}
                        </Box>
                      </TableCell>
                    ),
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <VisuallyHidden aria-live="polite">{controls.announcement}</VisuallyHidden>
        {footer}
      </Box>
    </TableRowSizeProvider>
  );
}

export function GlossaryConceptTableFooter({
  from,
  to,
  total,
  children,
}: {
  from: number;
  to: number;
  total: number;
  children?: ReactNode;
}) {
  const intl = useIntl();
  return (
    <Box
      display="flex"
      flexWrap="wrap"
      alignY="center"
      alignX="spaceBetween"
      spacing="1.5u"
      border="top"
      paddingX="2u"
      paddingY="1u"
      textSize="small"
      textTone="subtle"
    >
      <Text tagName="span" numeric="tabular" size="inherit">
        {total > 0 ? intl.formatMessage(messages.pageRange, { from, to, total }) : null}
      </Text>
      <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
        <Box tagName="span" display="inline-flex" alignY="center" spacing="1u">
          <TermUsageDot status="preferred" />
          <FormattedMessage {...usageStatusMessages.preferred} />
        </Box>
        <Box tagName="span" display="inline-flex" alignY="center" spacing="1u">
          <TermUsageDot status="admitted" />
          <FormattedMessage {...usageStatusMessages.admitted} />
        </Box>
        <Box tagName="span" display="inline-flex" alignY="center" spacing="1u">
          <StatusDot appearance="ring" size="small" />
          <FormattedMessage {...messages.reviewDraft} />
        </Box>
        <Text tagName="span" size="inherit">
          <FormattedMessage {...messages.legendQa} />
        </Text>
        {children}
      </Row>
    </Box>
  );
}
