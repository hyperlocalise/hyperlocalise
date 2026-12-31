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
import { useState, type ReactNode } from "react";
import { EyeSlashIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { CellText } from "@/components/ui/cell-text";
import type { DoneMarkState } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import {
  ListTable,
  RowDetailsButton,
  type GroupedTableColumn,
} from "@/components/ui/grouped-table";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { RowName } from "@/components/ui/row-name";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { Text } from "@/components/ui/typography";
import { useTableLayout } from "@/components/ui/use-table-layout";
import type { RemovedRowState } from "@/hooks/use-removed-row";

import { glossaryFindTermsMessages as messages } from "../glossary-find-terms.messages";

import type { GlossaryTermCandidate, GlossaryTermExample } from "../glossary-term-search";

/** The words found, each with where it was found and buttons to add or ignore it. */
export function CandidatesTable({
  summary,
  handledRow,
  isPartial,
  isRefreshing,
  restoredMark,
  restoring,
  ignoredTerm,
  onRestore,
  disabled,
  selectedTerms,
  onSelect,
  onAdd,
  onIgnore,
  failedTerm,
  failure,
}: {
  /** Above the list, beside the menu of columns. */
  summary: ReactNode;
  /** The words, and the one that was just added or ignored, which keeps its place. */
  handledRow: RemovedRowState<GlossaryTermCandidate>;
  /** More words were found than these. */
  isPartial: boolean;
  isRefreshing: boolean;
  restoredMark: DoneMarkState;
  restoring: boolean;
  /** The term that was ignored in its own row, which can come back. */
  ignoredTerm: string | null | undefined;
  onRestore: (term: string) => void;
  disabled: boolean;
  selectedTerms: ReadonlySet<string>;
  onSelect: (terms: readonly string[], checked: boolean) => void;
  onAdd: (term: string) => void;
  onIgnore: (term: string) => void;
  /** The row whose action failed, and the notice that says so. */
  failedTerm: string | null | undefined;
  failure: ReactNode;
}) {
  const intl = useIntl();
  const table = useTableLayout("glossary-candidates");
  const [openTerms, setOpenTerms] = useState<ReadonlySet<string>>(new Set());
  const toggle = (term: string) =>
    setOpenTerms((current) => {
      const next = new Set(current);
      if (!next.delete(term)) next.add(term);
      return next;
    });
  const placeOf = ({ projectName, sourcePath }: GlossaryTermExample) =>
    sourcePath
      ? intl.formatMessage(messages.examplePlace, { project: projectName, file: sourcePath })
      : projectName;
  const hasExamples = handledRow.rows.some(({ examples }) => examples.length > 1);

  const columns: GroupedTableColumn<GlossaryTermCandidate>[] = [
    {
      id: "term",
      label: intl.formatMessage(messages.columnTerm),
      primary: true,
      sortValue: ({ term }) => term,
      cell: ({ term, examples }) => {
        const more = examples.length - 1;
        const isOpen = openTerms.has(term);
        return (
          <RowName
            leading={
              hasExamples ? (
                <RowDetailsButton
                  open={isOpen}
                  label={intl.formatMessage(
                    isOpen ? messages.fewerExamplesFor : messages.moreExamplesFor,
                    { count: more, term },
                  )}
                  onToggle={more > 0 ? () => toggle(term) : undefined}
                />
              ) : undefined
            }
            name={term}
            fullName={term}
            mark={restoredMark.markAt(term)}
          />
        );
      },
    },
    {
      id: "example",
      label: intl.formatMessage(messages.columnExample),
      width: "text",
      minRem: 12,
      maxRem: 60,
      cell: ({ examples: [example] }) =>
        example && (
          <CellText lang="">
            <ExampleText example={example} />
          </CellText>
        ),
    },
    {
      id: "place",
      label: intl.formatMessage(messages.columnPlace),
      width: "medium",
      minRem: 7,
      maxRem: 24,
      sortValue: ({ examples: [example] }) => example && placeOf(example),
      cell: ({ examples: [example] }) =>
        example && <CellText tone="subtle">{placeOf(example)}</CellText>,
    },
    {
      id: "uses",
      label: intl.formatMessage(messages.columnUses),
      numeric: true,
      width: "narrow",
      minRem: 5,
      sortValue: ({ occurrences }) => occurrences,
      cell: ({ occurrences }) => intl.formatNumber(occurrences),
    },
    {
      id: "actions",
      label: intl.formatMessage(messages.columnActions),
      hideLabel: true,
      actions: true,
      align: "end",
      width: "medium",
      cell: ({ term }) => {
        const handledMark = handledRow.markAt(term);
        return (
          <Row spacing="1u" alignX="end" alignY="center" constrainChildren={false}>
            {handledMark}
            {handledMark ? (
              term === ignoredTerm ? (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  pending={restoring}
                  aria-label={intl.formatMessage(messages.undoIgnoreTerm, { term })}
                  onClick={() => onRestore(term)}
                >
                  <FormattedMessage {...doneMarkMessages.undo} />
                </Button>
              ) : null
            ) : (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={disabled}
                  aria-label={intl.formatMessage(messages.ignoreTerm, { term })}
                  onClick={() => onIgnore(term)}
                >
                  <EyeSlashIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.ignore} />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={disabled}
                  aria-label={intl.formatMessage(messages.addTerm, { term })}
                  onClick={() => onAdd(term)}
                >
                  <PlusIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.add} />
                </Button>
              </>
            )}
          </Row>
        );
      },
    },
  ];

  return (
    <Rows spacing="1u">
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        {summary}
        <Row spacing="0" pushToEnd width="auto">
          <TableColumnsMenu columns={columns} table={table} />
        </Row>
      </Row>
      <ListTable
        ariaLabel={intl.formatMessage(messages.heading)}
        columns={columns}
        table={table}
        rows={handledRow.rows}
        isPartial={isPartial}
        isRefreshing={isRefreshing}
        getRowId={({ term }) => term}
        rowFailure={({ term }) => (term === failedTerm ? failure : null)}
        details={{
          isOpen: ({ term }) => openTerms.has(term),
          render: ({ examples }) =>
            examples.length > 1 ? (
              <Rows spacing="1u">
                {examples.map((example, index) => (
                  <Rows key={index} spacing="0.25u">
                    <Text
                      size="small"
                      breakBehavior="anywhere"
                      wrapStyle="pretty"
                      dir="auto"
                      lang=""
                    >
                      <ExampleText example={example} />
                    </Text>
                    <Text size="xsmall" tone="subtle" breakBehavior="anywhere">
                      {placeOf(example)}
                    </Text>
                  </Rows>
                ))}
              </Rows>
            ) : null,
        }}
        selection={{
          selectedIds: selectedTerms,
          onSelect,
          label: ({ term }) => intl.formatMessage(messages.selectTerm, { term }),
          allLabel: intl.formatMessage(messages.selectAll),
          disabled,
          isRowDisabled: ({ term }) => handledRow.markAt(term) !== null,
        }}
      />
    </Rows>
  );
}

function ExampleText({ example: { before, match, after } }: { example: GlossaryTermExample }) {
  return (
    <>
      {before}
      <Text tagName="span" size="inherit" weight="semibold">
        {match}
      </Text>
      {after}
    </>
  );
}
