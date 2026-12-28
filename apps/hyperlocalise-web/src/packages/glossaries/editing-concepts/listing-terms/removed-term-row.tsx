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
import { ArrowCounterClockwiseIcon, TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Row } from "@/components/ui/layout/row";
import { TableCell, TableRow } from "@/components/ui/table";
import { Text } from "@/components/ui/typography";

import { glossaryConceptEditorMessages as messages } from "../glossary-concept-editor.messages";
import { TERM_COLUMNS } from "./term-row";

/** A term that goes on Save. It keeps its place, so people can take it back. */
export function RemovedTermRow({ term, onUndo }: { term: string; onUndo: () => void }) {
  const intl = useIntl();
  return (
    <TableRow background="muted">
      <TableCell colSpan={TERM_COLUMNS}>
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <TrashIcon className="shrink-0 text-destructive" aria-hidden />
          <Text tagName="span" size="inherit" tone="subtle" decoration="line-through">
            {term}
          </Text>
          <Text tagName="span" size="inherit" role="status">
            <FormattedMessage {...messages.termRemovedOnSave} />
          </Text>
          <Button
            type="button"
            size="sm"
            variant="outline"
            autoFocus
            aria-label={intl.formatMessage(messages.undoRemoveTerm, { term })}
            onClick={onUndo}
          >
            <ArrowCounterClockwiseIcon />
            <FormattedMessage {...doneMarkMessages.undo} />
          </Button>
        </Row>
      </TableCell>
    </TableRow>
  );
}
