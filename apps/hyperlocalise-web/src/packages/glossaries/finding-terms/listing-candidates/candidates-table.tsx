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
import { type DoneMarkState } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { type RemovedRowState } from "@/hooks/use-removed-row";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useRangeSelection } from "@/hooks/use-range-selection";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";

import { glossaryFindTermsMessages as messages } from "../glossary-find-terms.messages";

import type { GlossaryTermCandidate, GlossaryTermExample } from "../glossary-term-search";

/** The words found, each with where it was found and buttons to add or ignore it. */
export function CandidatesTable({
  candidates,
  handledRow,
  restoredMark,
  restoring,
  ignoredTerm,
  onRestore,
  busy,
  disabled,
  selectedCount,
  isSelected,
  onSelect,
  onToggleAll,
  onAdd,
  onIgnore,
  failedTerm,
  failure,
}: {
  candidates: readonly GlossaryTermCandidate[];
  /** Keeps the term that was just added or ignored in its place. */
  handledRow: RemovedRowState<GlossaryTermCandidate>;
  restoredMark: DoneMarkState;
  restoring: boolean;
  /** The term that was ignored in its own row, which can come back. */
  ignoredTerm: string | null | undefined;
  onRestore: (term: string) => void;
  busy: boolean;
  disabled: boolean;
  selectedCount: number;
  isSelected: (term: string) => boolean;
  onSelect: (terms: readonly string[], checked: boolean) => void;
  onToggleAll: () => void;
  onAdd: (term: string) => void;
  onIgnore: (term: string) => void;
  /** The row whose action failed, and the notice that says so. */
  failedTerm: string | null | undefined;
  failure: ReactNode;
}) {
  const intl = useIntl();
  const allSelected = candidates.length > 0 && selectedCount === candidates.length;
  const select = useRangeSelection({
    ids: candidates.map(({ term }) => term),
    selectedCount,
    onSelect,
  });
  return (
    <Table
      minWidth="xlarge"
      stackBelow="small"
      frame="outline"
      busy={busy}
      aria-labelledby="glossary-find-terms-heading"
    >
      <TableHeader>
        <TableRow>
          <TableHead width="icon">
            <Checkbox
              checked={allSelected || (selectedCount > 0 && "indeterminate")}
              disabled={disabled}
              onCheckedChange={onToggleAll}
              aria-label={intl.formatMessage(messages.selectAll)}
            />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.columnTerm} />
          </TableHead>
          <TableHead numeric>
            <FormattedMessage {...messages.columnUses} />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.columnExample} />
          </TableHead>
          <TableHead hideLabel>
            <FormattedMessage {...messages.columnActions} />
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {handledRow.rows.map(({ term, occurrences, examples }) => {
          const handledMark = handledRow.markAt(term);
          return (
            <TableRow key={term} selected={isSelected(term)} alignY="top">
              <TableCell stackAtStart>
                <Checkbox
                  checked={isSelected(term)}
                  disabled={disabled || handledMark !== null}
                  onCheckedChange={(checked, { shiftKey }) =>
                    select(term, checked === true, shiftKey)
                  }
                  aria-label={intl.formatMessage(messages.selectTerm, { term })}
                />
              </TableCell>
              <TableCell maxWidth="medium">
                <Text weight="medium" breakBehavior="anywhere" size="inherit">
                  {term}
                </Text>
              </TableCell>
              <TableCell label={<FormattedMessage {...messages.columnUses} />} numeric>
                {intl.formatNumber(occurrences)}
              </TableCell>
              <TableCell maxWidth="large">
                <Rows spacing="1u">
                  <CandidateExamples term={term} examples={examples} />
                  {term === failedTerm ? failure : null}
                </Rows>
              </TableCell>
              <TableCell>
                <Row spacing="1u" alignX="end" alignY="center" width="auto">
                  {handledMark ?? restoredMark.markAt(term)}
                  {handledMark ? (
                    term === ignoredTerm ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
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
                        size="sm"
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
                        size="sm"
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
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function CandidateExamples({
  term,
  examples,
}: {
  term: string;
  examples: readonly GlossaryTermExample[];
}) {
  const intl = useIntl();
  const [expanded, setExpanded] = useState(false);
  const more = examples.length - 1;
  return (
    <Rows spacing="1u">
      {(expanded ? examples : examples.slice(0, 1)).map((example, index) => (
        <Rows key={index} spacing="0.25u">
          <Text size="inherit" breakBehavior="anywhere" wrapStyle="pretty">
            {example.before}
            <Text tagName="span" size="inherit" weight="semibold">
              {example.match}
            </Text>
            {example.after}
          </Text>
          <Text size="xsmall" tone="subtle" breakBehavior="anywhere">
            {example.sourcePath ? (
              <FormattedMessage
                {...messages.examplePlace}
                values={{ project: example.projectName, file: example.sourcePath }}
              />
            ) : (
              example.projectName
            )}
          </Text>
        </Rows>
      ))}
      {more > 0 ? (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          width="content"
          flushStart
          aria-expanded={expanded}
          aria-label={intl.formatMessage(
            expanded ? messages.fewerExamplesFor : messages.moreExamplesFor,
            { count: more, term },
          )}
          onClick={() => setExpanded(!expanded)}
        >
          <FormattedMessage
            {...(expanded ? messages.fewerExamples : messages.moreExamples)}
            values={{ count: more }}
          />
        </Button>
      ) : null}
    </Rows>
  );
}
