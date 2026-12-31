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
import { ListToolbar } from "@/components/ui/list-toolbar";
import type { MouseEvent, ReactNode } from "react";
import { useIntl } from "react-intl";

import { CellText } from "@/components/ui/cell-text";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { Language } from "@/components/ui/language";
import { Rows } from "@/components/ui/layout/rows";
import { RowName } from "@/components/ui/row-name";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";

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
  const intl = useIntl();
  const table = useTableLayout("provider-concepts");
  const columns: GroupedTableColumn<ProviderConcept>[] = [
    {
      id: "term",
      label: <Language locale={sourceLocale} show="name" />,
      name: intl.formatMessage(messages.sourceTermColumn, { locale: sourceLocale }),
      primary: true,
      sortValue: ({ primaryTerm }) => primaryTerm,
      cell: ({ id, primaryTerm }) => (
        <RowName
          name={renderConceptLink(id, {
            className: "hover:underline",
            onClick: (event) => event.stopPropagation(),
            children: primaryTerm,
          })}
          fullName={primaryTerm}
        />
      ),
    },
    {
      id: "subject",
      label: intl.formatMessage(messages.subjectLabel),
      width: "medium",
      minRem: 8,
      sortValue: ({ subject }) => subject,
      cell: ({ subject }) => subject && <CellText tone="subtle">{subject}</CellText>,
    },
    {
      id: "definition",
      label: intl.formatMessage(messages.definitionLabel),
      width: "text",
      minRem: 12,
      maxRem: 60,
      sortValue: ({ definition }) => definition,
      cell: ({ definition }) => definition && <CellText lang="">{definition}</CellText>,
    },
  ];
  return (
    <Rows spacing="1u">
      <ListToolbar controls={<TableColumnsMenu columns={columns} table={table} />} />
      <ListTable
        ariaLabel={intl.formatMessage(messages.conceptsTitle)}
        columns={columns}
        table={table}
        rows={concepts}
        things="concepts"
        getRowId={({ id }) => id}
        onRowClick={({ id }) => onOpen(id)}
      />
    </Rows>
  );
}
