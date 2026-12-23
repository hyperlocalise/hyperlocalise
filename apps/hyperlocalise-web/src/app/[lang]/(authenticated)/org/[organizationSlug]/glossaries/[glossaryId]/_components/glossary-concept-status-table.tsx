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
import type { MouseEvent, ReactNode } from "react";
import { CaretRightIcon, DotsThreeIcon, TranslateIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import type { GlossaryConceptPageResponse } from "@/lib/glossary/glossary-api.schema";
import {
  glossaryTermUsageStatus,
  glossaryTermUsageStatusValues,
  type GlossaryTermUsageStatus,
} from "@/lib/glossary/glossary";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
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
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/primitives/cn";
import { List, ListItem } from "@/components/ui/list";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { TOOLBAR_TOOL_CLASS, ToolbarTool } from "../../../_components/toolbar-tool";
import { glossaryConceptStatusTableMessages as messages } from "./glossary-concept-status-table.messages";
import { orderTerms } from "./glossary-term-lead";

export type GlossaryConceptSummary = GlossaryConceptPageResponse["concepts"][number];
type ConceptTerm = GlossaryConceptSummary["terms"][number];
export type GlossaryTableLanguage = { locale: string; name: string };

/** How many selected concepts the delete dialog names before summing up the rest. */
const DELETE_DIALOG_LISTED_CONCEPTS = 3;

export const usageStatusMessages: Record<GlossaryTermUsageStatus, MessageDescriptor> = {
  preferred: messages.statusPreferred,
  admitted: messages.statusAdmitted,
  deprecated: messages.statusDeprecated,
  forbidden: messages.statusForbidden,
};

const usageStatusDotClass: Record<GlossaryTermUsageStatus, string> = {
  preferred: "bg-success",
  admitted: "bg-primary",
  deprecated: "bg-warning",
  forbidden: "bg-destructive",
};

/** Deprecated and forbidden terms are the ones QA flags, so they stand out. */
const flaggedChipClass: Partial<Record<GlossaryTermUsageStatus, string>> = {
  deprecated: "border-warning-border bg-warning-muted text-warning",
  forbidden: "border-destructive-border bg-destructive-muted text-destructive",
};

const flaggedTermClass: Partial<Record<GlossaryTermUsageStatus, string>> = {
  deprecated: "bg-warning-muted text-warning",
  forbidden: "bg-destructive-muted text-destructive",
};

export function TermUsageDot({
  status,
  className,
}: {
  status: GlossaryTermUsageStatus;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("size-1.5 shrink-0 rounded-full", usageStatusDotClass[status], className)}
    />
  );
}

export function GlossaryTermStatusChips({
  active,
  total,
  counts,
  showClear,
  onSelect,
  onClear,
}: {
  active: "" | GlossaryTermUsageStatus;
  total: number;
  counts: Partial<Record<GlossaryTermUsageStatus, number>>;
  showClear: boolean;
  onSelect: (status: "" | GlossaryTermUsageStatus) => void;
  onClear: () => void;
}) {
  const intl = useIntl();
  return (
    <Row
      role="group"
      aria-label={intl.formatMessage(messages.termStatusLabel)}
      spacing="0.75u"
      alignY="center"
      wrap="wrap"
      constrainChildren={false}
      width="auto"
    >
      {/* `total` counts the concepts the list shows, which a status narrows: it is the
          count of all statuses only while none is picked. */}
      <StatusChip
        pressed={active === ""}
        onClick={() => onSelect("")}
        count={active === "" ? total : undefined}
      >
        <FormattedMessage {...messages.allStatuses} />
      </StatusChip>
      {glossaryTermUsageStatusValues.map((status) => (
        <StatusChip
          key={status}
          pressed={active === status}
          flaggedClassName={flaggedChipClass[status]}
          onClick={() => onSelect(active === status ? "" : status)}
          count={counts[status] ?? 0}
        >
          <TermUsageDot status={status} className="size-2" />
          {intl.formatMessage(usageStatusMessages[status])}
        </StatusChip>
      ))}
      {showClear ? (
        <Button type="button" variant="link" size="xs" tone="muted" onClick={onClear}>
          <FormattedMessage {...messages.clearFilters} />
        </Button>
      ) : null}
    </Row>
  );
}

function StatusChip({
  pressed,
  count,
  flaggedClassName,
  onClick,
  children,
}: {
  pressed: boolean;
  /** Left out when it is not known. */
  count?: number;
  flaggedClassName?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  // Deprecated and forbidden chips keep their warning colour whenever they hold
  // terms, so people notice them before filtering.
  const flagged = Boolean(flaggedClassName) && (count ?? 0) > 0;
  return (
    <Button
      type="button"
      variant="pill"
      size="compact"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "gap-1.5 text-sm",
        flagged && cn(flaggedClassName, "hover:text-current"),
        pressed && flagged && "ring-1 ring-current",
      )}
    >
      {children}
      {count === undefined ? null : (
        <span className={cn("tabular-nums", !flagged && "text-muted-foreground")}>{count}</span>
      )}
    </Button>
  );
}

export function GlossaryLanguagesMenu({
  languages,
  visibleLocales,
  onToggle,
}: {
  languages: GlossaryTableLanguage[];
  visibleLocales: string[];
  onToggle: (locale: string) => void;
}) {
  const intl = useIntl();
  const label = intl.formatMessage(messages.languagesButton, {
    shown: visibleLocales.length,
    total: languages.length,
  });
  return (
    <DropdownMenu>
      <ToolbarTool label={label}>
        <DropdownMenuTrigger
          disabled={languages.length === 0}
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className={TOOLBAR_TOOL_CLASS}
              aria-label={label}
            />
          }
        >
          <TranslateIcon />
        </DropdownMenuTrigger>
      </ToolbarTool>
      <DropdownMenuContent align="end" minWidth="xs">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...messages.languagesMenuLabel} />
          </DropdownMenuLabel>
          {languages.map((language) => (
            <DropdownMenuCheckboxItem
              key={language.locale}
              checked={visibleLocales.includes(language.locale)}
              closeOnSelect={false}
              onCheckedChange={() => onToggle(language.locale)}
            >
              <Box tagName="span" flexSize="grow">
                {language.name}
              </Box>
              <Text tagName="span" size="xsmall" tone="subtle">
                {language.locale}
              </Text>
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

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
              spacing="0.75u"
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
              <span
                className={cn(
                  "shrink-0 rounded-full px-1.5 text-2xs leading-4 font-semibold",
                  flagged,
                )}
              >
                {intl.formatMessage(usageStatusMessages[status])}
              </span>
            </Row>
          );
        }
        // The first usable term is the one to use; alternatives sit quieter below it.
        const lead = index === 0;
        return (
          <Row key={term.id} spacing="0.75u" alignY="center" width="auto" minWidth="0">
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

const reviewBadge: Record<string, { message: MessageDescriptor; className: string }> = {
  approved: { message: messages.reviewApproved, className: "bg-success-muted text-success" },
  proposed: { message: messages.reviewDraft, className: "bg-warning-muted text-warning" },
  rejected: {
    message: messages.reviewRejected,
    className: "bg-destructive-muted text-destructive",
  },
  superseded: { message: messages.reviewSuperseded, className: "bg-muted text-muted-foreground" },
};

function ReviewBadge({ status }: { status: string }) {
  const badge = reviewBadge[status] ?? reviewBadge.approved!;
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-xs leading-[18px] font-semibold",
        badge.className,
      )}
    >
      <FormattedMessage {...badge.message} />
    </span>
  );
}

export function GlossaryConceptStatusTable({
  concepts,
  sourceLanguage,
  targetLanguages,
  selectable,
  canDelete,
  isSelected,
  allSelected,
  someSelected,
  selectionLocked = false,
  onToggleSelected,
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
  onToggleSelected: (conceptId: string) => void;
  onTogglePage: () => void;
  onOpen: (conceptId: string) => void;
  onDelete: (concept: GlossaryConceptSummary) => void;
  footer?: ReactNode;
}) {
  const intl = useIntl();
  const stop = (event: MouseEvent) => event.stopPropagation();
  return (
    <Box overflow="hidden" borderRadius="panel" border="standard">
      <Table layout="fixed" minWidth={targetLanguages.length > 1 ? "xlarge" : "none"} rowHover>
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
              {intl.formatMessage(messages.sourceTermColumn, { locale: sourceLanguage.locale })}
            </TableHead>
            {targetLanguages.map((language) => (
              <TableHead key={language.locale}>{language.name}</TableHead>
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
                  <TableCell onClick={stop}>
                    <Checkbox
                      aria-label={intl.formatMessage(messages.selectConcept, {
                        term: concept.primaryTerm,
                      })}
                      checked={selected}
                      disabled={selectionLocked}
                      onCheckedChange={() => onToggleSelected(concept.id)}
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
                  <TableCell key={language.locale}>
                    <TermCell terms={termsFor(language.locale)} />
                  </TableCell>
                ))}
                <TableCell>
                  <ReviewBadge status={concept.reviewStatus} />
                </TableCell>
                <TableCell align="end" onClick={stop}>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          type="button"
                          variant="quiet"
                          size="icon-compact"
                          className="-my-1"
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
      paddingY="1.25u"
      textSize="small"
      textTone="subtle"
    >
      <Text tagName="span" numeric="tabular" size="inherit">
        {total > 0 ? intl.formatMessage(messages.pageRange, { from, to, total }) : null}
      </Text>
      <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
        <Box tagName="span" display="inline-flex" alignY="center" spacing="0.75u">
          <TermUsageDot status="preferred" />
          <FormattedMessage {...messages.statusPreferred} />
        </Box>
        <Box tagName="span" display="inline-flex" alignY="center" spacing="0.75u">
          <TermUsageDot status="admitted" />
          <FormattedMessage {...messages.statusAdmitted} />
        </Box>
        <Text tagName="span" size="inherit">
          <FormattedMessage {...messages.legendQa} />
        </Text>
        {children}
      </Row>
    </Box>
  );
}

export function GlossaryConceptBulkBar({
  count,
  languages,
  busy,
  canDelete,
  onClear,
  onChangeStatus,
  onDelete,
}: {
  count: number;
  languages: GlossaryTableLanguage[];
  busy: boolean;
  canDelete: boolean;
  onClear: () => void;
  onChangeStatus: (locale: string, status: GlossaryTermUsageStatus) => void;
  onDelete: () => void;
}) {
  const intl = useIntl();
  return (
    <div
      role="toolbar"
      aria-label={intl.formatMessage(messages.selectedCount, { count })}
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-neutral-solid px-3 py-1.5 text-sm text-neutral-foreground"
    >
      <Row spacing="1u" alignY="center" width="auto">
        <Text tagName="span" weight="semibold" numeric="tabular" size="inherit">
          {intl.formatMessage(messages.selectedCount, { count })}
        </Text>
        <span aria-hidden="true" className="h-4 w-px bg-neutral-foreground/25" />
        <button
          type="button"
          disabled={busy}
          className="rounded-sm px-1 text-sm text-neutral-foreground underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
          onClick={onClear}
        >
          <FormattedMessage {...messages.clearSelection} />
        </button>
        {busy ? <Spinner size="sm" /> : null}
      </Row>
      <Row spacing="0.5u" alignY="center" width="auto">
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={busy || languages.length === 0}
            render={
              <Button
                type="button"
                variant="ghost"
                size="compact"
                className="px-2 text-sm hover:bg-neutral-solid-hover hover:text-inherit aria-expanded:bg-neutral-solid-hover aria-expanded:text-inherit"
              />
            }
          >
            <FormattedMessage {...messages.changeStatus} />
            <CaretRightIcon className="size-3" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" minWidth="xs">
            {languages.map((language) => (
              <DropdownMenuSub key={language.locale}>
                <DropdownMenuSubTrigger>
                  <Box tagName="span" flexSize="grow">
                    {language.name}
                  </Box>
                  <Text tagName="span" size="xsmall" tone="subtle">
                    {language.locale}
                  </Text>
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent minWidth="xs">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>
                      {intl.formatMessage(messages.setStatusIn, { language: language.name })}
                    </DropdownMenuLabel>
                    {glossaryTermUsageStatusValues.map((status) => (
                      <DropdownMenuItem
                        key={status}
                        variant={status === "forbidden" ? "destructive" : "default"}
                        onClick={() => onChangeStatus(language.locale, status)}
                      >
                        <TermUsageDot status={status} className="size-2" />
                        {intl.formatMessage(usageStatusMessages[status])}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {canDelete ? (
          <button
            type="button"
            disabled={busy}
            onClick={onDelete}
            className="inline-flex h-7 items-center rounded-md px-2 text-sm font-semibold text-destructive-border hover:bg-neutral-solid-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
          >
            <FormattedMessage {...messages.deleteSelected} />
          </button>
        ) : null}
      </Row>
    </div>
  );
}

export function DeleteConceptsDialog({
  open,
  concepts,
  glossaryName,
  pending,
  progress,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  concepts: readonly GlossaryConceptSummary[];
  glossaryName: string;
  pending: boolean;
  /** Shown under the list while the concepts are deleted. */
  progress?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const intl = useIntl();
  const listed = concepts.slice(0, DELETE_DIALOG_LISTED_CONCEPTS);
  const rest = concepts.slice(DELETE_DIALOG_LISTED_CONCEPTS);
  const count = concepts.length;
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {intl.formatMessage(messages.deleteDialogTitle, { count })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {intl.formatMessage(messages.deleteDialogDescription, { glossaryName })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <List variant="divided" density="compact" frame="outline" size="small">
          {listed.map((concept) => (
            <ListItem key={concept.id}>
              <Row spacing="1.5u" alignX="spaceBetween" alignY="center">
                <Text tagName="span" minWidth="0" lineClamp={1} weight="medium" size="inherit">
                  {concept.primaryTerm}
                </Text>
                <Text tagName="span" flexSize="fixed" size="xsmall" tone="subtle" numeric="tabular">
                  {intl.formatMessage(messages.deleteDialogTermCount, { count: concept.termCount })}
                </Text>
              </Row>
            </ListItem>
          ))}
          {rest.length > 0 ? (
            <ListItem>
              <Text size="xsmall" tone="subtle">
                {intl.formatMessage(messages.deleteDialogMore, {
                  count: rest.length,
                  names: intl.formatList(rest.map((concept) => concept.primaryTerm)),
                })}
              </Text>
            </ListItem>
          ) : null}
        </List>
        <Box
          tagName="p"
          display="flex"
          alignY="start"
          spacing="1u"
          borderRadius="medium"
          background="critical"
          paddingX="1.5u"
          paddingY="1u"
          textSize="xsmall"
          textTone="critical"
        >
          <WarningIcon className="mt-0.5 size-3.5 shrink-0" />
          <FormattedMessage {...messages.deleteDialogWarning} />
        </Box>
        {progress}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>
            <FormattedMessage {...messages.deleteDialogCancel} />
          </AlertDialogCancel>
          <Button
            variant="destructive"
            pending={pending && !progress}
            disabled={pending || count === 0}
            onClick={onConfirm}
          >
            {intl.formatMessage(messages.deleteDialogConfirm, { count })}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
