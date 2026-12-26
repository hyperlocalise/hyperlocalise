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
import { NoValue } from "@/components/ui/no-value";
import type { MouseEvent, ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Language } from "@/components/ui/language";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";

import { glossaryConceptListMessages as messages } from "./glossary-concept-list.messages";

export type ProviderConcept = {
  id: string;
  /** The term to call it by, in the glossary's source language. */
  primaryTerm: string;
  definition: string;
  subject: string;
};

/** What the link to a concept needs. Spread it on the link. */
export type ConceptLinkProps = {
  className: string;
  onClick: (event: MouseEvent) => void;
  children: ReactNode;
};

/** The concepts of a glossary that a TMS keeps, which people can read but not change here. */
export function ProviderConceptTable({
  concepts,
  sourceLocale,
  renderConceptLink,
  onOpen,
}: {
  concepts: readonly ProviderConcept[];
  sourceLocale: string;
  renderConceptLink: (conceptId: string, props: ConceptLinkProps) => ReactNode;
  onOpen: (conceptId: string) => void;
}) {
  return (
    <Table minWidth="large" stackBelow="small" frame="outline" rowHover>
      <TableHeader background="muted">
        <TableRow>
          <TableHead>
            <Language locale={sourceLocale} show="name" />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.definitionLabel} />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.subjectLabel} />
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {concepts.map((concept) => (
          <TableRow key={concept.id} onClick={() => onOpen(concept.id)}>
            <TableRowHeader>
              {renderConceptLink(concept.id, {
                className: "hover:underline",
                onClick: (event) => event.stopPropagation(),
                children: concept.primaryTerm,
              })}
            </TableRowHeader>
            <TableCell
              tone="subtle"
              overflow="truncate"
              maxWidth="large"
              label={
                concept.definition ? undefined : <FormattedMessage {...messages.definitionLabel} />
              }
            >
              {concept.definition || <NoValue />}
            </TableCell>
            <TableCell label={<FormattedMessage {...messages.subjectLabel} />} tone="subtle">
              {concept.subject || <NoValue />}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
