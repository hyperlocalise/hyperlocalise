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
import { Language } from "@/components/ui/language";
import type { SemanticIntent } from "@/components/ui/semantic-intent";
import { Badge } from "@/components/ui/badge";
import type { MouseEvent, ReactNode } from "react";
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
import { Text } from "@/components/ui/typography";
import { useRangeSelection } from "@/hooks/use-range-selection";
import { cn } from "@/lib/primitives/cn";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import {
  TermUsageDot,
  usageStatusMessages,
} from "@/packages/glossaries/describing-terms/term-usage-status";
import { glossaryConceptListMessages as messages } from "../glossary-concept-list.messages";
import type { GlossaryConceptSummary, GlossaryTableLanguage } from "../glossary-concept";
import { orderTerms } from "./glossary-term-lead";

type ConceptTerm = GlossaryConceptSummary["terms"][number];

const flaggedTermClass: Partial<Record<GlossaryTermUsageStatus, string>> = {
  deprecated: "bg-warning-muted text-warning",
  forbidden: "bg-destructive-muted text-destructive",
};

function TermCell({ terms, emphasize }: { terms: ConceptTerm[]; emphasize?: boolean }) {
  const intl = useIntl();
  if (terms.length === 0) {
    return (
      <Text tagName="span" size="small" tone="subtle">
        <FormattedMessage {...messages.missingTerm} />
      </Text>
    );
  }
  const ordered = orderTerms(terms);
  return (
    <Rows spacing="0.25u" minWidth="0">
      {ordered.map((term, index) => {
        const status = glossaryTermUsageStatus(term);
        const flagged = status ? flaggedTermClass[status] : undefined;
        if (status && flagged) {
          return (
            <Row
              key={term.id}
              spacing="1u"
              alignY="center"
              wrap="wrap"
              constrainChildren={false}
              width="auto"
              minWidth="0"
            >
              <span
                className={cn(
                  "text-sm line-through",
                  status === "forbidden" ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {term.term}
              </span>
              {/* oxlint-disable-next-line hyperlocalise/status-badge -- How a term may be used, not how far work is. */}
              <Badge intent={status === "forbidden" ? "destructive" : "warning"} appearance="muted">
                {intl.formatMessage(usageStatusMessages[status])}
              </Badge>
            </Row>
          );
        }
        // The first usable term is the one to use; alternatives sit quieter below it.
        const lead = index === 0;
        return (
          <Row key={term.id} spacing="1u" alignY="center" width="auto" minWidth="0">
            {status ? (
              <TermUsageDot status={status} />
            ) : (
              <span className="relative size-1.5 shrink-0">
                <VisuallyHidden>{intl.formatMessage(messages.reviewDraft)}</VisuallyHidden>
              </span>
            )}
            <Tooltip disabled={Boolean(status)}>
              <TooltipTrigger
                render={
                  <span
                    className={cn(
                      "min-w-0 break-words",
                      lead ? "text-sm text-foreground" : "text-sm text-muted-foreground",
                      lead && emphasize && "font-semibold",
                    )}
                  />
                }
              >
                {term.term}
              </TooltipTrigger>
              <TooltipContent>{intl.formatMessage(messages.reviewDraft)}</TooltipContent>
            </Tooltip>
          </Row>
        );
      })}
    </Rows>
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
  sourceLanguage,
  targetLanguages,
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
  sourceLanguage: GlossaryTableLanguage;
  targetLanguages: GlossaryTableLanguage[];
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
  const stop = (event: MouseEvent) => event.stopPropagation();
  const select = useRangeSelection({
    ids: concepts.map((concept) => concept.id),
    selectedCount,
    onSelect: onSelectConcepts,
  });
  return (
    <Box overflow="hidden" borderRadius="panel" border="standard">
      <Table
        layout="fixed"
        minWidth={targetLanguages.length > 1 ? "xlarge" : "none"}
        rowHover
        stackBelow="small"
      >
        <TableHeader background="muted">
          <TableRow>
            {selectable ? (
              <TableHead width="icon">
                <Checkbox
                  aria-label={intl.formatMessage(messages.selectAllOnPage)}
                  checked={allSelected ? true : someSelected ? "indeterminate" : false}
                  disabled={selectionLocked || concepts.length === 0}
                  onCheckedChange={onTogglePage}
                />
              </TableHead>
            ) : null}
            {/* With no target languages, the source column takes the free width. */}
            <TableHead width={targetLanguages.length > 0 ? "third" : "fill"}>
              <FormattedMessage
                {...messages.sourceTermColumn}
                values={{ locale: <Language locale={sourceLanguage.locale} show="code" /> }}
              />
            </TableHead>
            {targetLanguages.map((language) => (
              <TableHead key={language.locale}>
                <Language locale={language.locale} show="name" />
              </TableHead>
            ))}
            <TableHead width="narrow">
              <FormattedMessage {...messages.reviewColumn} />
            </TableHead>
            <TableHead width="icon" hideLabel>
              <FormattedMessage {...messages.actionsColumn} />
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {concepts.map((concept) => {
            const selected = isSelected(concept.id);
            const termsFor = (locale: string) =>
              concept.terms.filter((term) => term.locale === locale);
            const sourceTerms = termsFor(sourceLanguage.locale);
            return (
              <TableRow
                key={concept.id}
                selected={selected}
                alignY="top"
                onClick={() => onOpen(concept.id)}
              >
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
                <TableRowHeader weight="regular">
                  {sourceTerms.length > 0 ? (
                    <TermCell terms={sourceTerms} emphasize />
                  ) : (
                    <Text tagName="span" size="small" weight="semibold" tone="content">
                      {concept.primaryTerm}
                    </Text>
                  )}
                  {concept.definition ? (
                    <Tooltip whenTruncated>
                      <TooltipTrigger
                        render={
                          <p className="mt-0.5 truncate ps-3 text-xs text-muted-foreground" />
                        }
                      >
                        {concept.definition}
                      </TooltipTrigger>
                      <TooltipContent>{concept.definition}</TooltipContent>
                    </Tooltip>
                  ) : null}
                </TableRowHeader>
                {targetLanguages.map((language) => (
                  <TableCell key={language.locale} label={language.name}>
                    <TermCell terms={termsFor(language.locale)} />
                  </TableCell>
                ))}
                <TableCell label={intl.formatMessage(messages.reviewColumn)}>
                  <ReviewBadge status={concept.reviewStatus} />
                </TableCell>
                <TableCell align="end" onClick={stop}>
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
                      <DotsThreeIcon weight="bold" className="size-4" />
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
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {footer}
    </Box>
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
        <Text tagName="span" size="inherit">
          <FormattedMessage {...messages.legendQa} />
        </Text>
        {children}
      </Row>
    </Box>
  );
}
