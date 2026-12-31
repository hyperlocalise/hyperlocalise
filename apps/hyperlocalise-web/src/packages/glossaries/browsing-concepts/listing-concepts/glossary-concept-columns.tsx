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
import { TIME_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import { FormattedMessage, useIntl } from "react-intl";

import { Language } from "@/components/ui/language";
import type { TableControlledColumn } from "@/components/ui/table-column-head";
import type { TABLE_COLUMN_REM } from "@/components/ui/table-column-layout";
import { useTableLayout } from "@/components/ui/use-table-layout";

import { GLOSSARY_CONCEPTS_TABLE_ID, languageColumnId } from "../concept-sort";
import type { GlossaryTableLanguage } from "../glossary-concept";
import { glossaryConceptListMessages as messages } from "../glossary-concept-list.messages";

export const useGlossaryConceptsLayout = () => useTableLayout(GLOSSARY_CONCEPTS_TABLE_ID);

export type GlossaryConceptColumn = TableControlledColumn & {
  width: keyof typeof TABLE_COLUMN_REM;
};

/** The columns of the concepts, for the table and for the menu above it. */
export function useGlossaryConceptColumns({
  sourceLanguage,
  targetLanguages,
  onHideLanguage,
}: {
  sourceLanguage: GlossaryTableLanguage;
  /** The ones on show. The languages menu picks them. */
  targetLanguages: readonly GlossaryTableLanguage[];
  onHideLanguage: (locale: string) => void;
}): GlossaryConceptColumn[] {
  const intl = useIntl();
  return [
    {
      id: "source",
      primary: true,
      width: "fill",
      name: intl.formatMessage(messages.sourceTermColumn, { locale: sourceLanguage.locale }),
      label: (
        <FormattedMessage
          {...messages.sourceTermColumn}
          values={{ locale: <Language locale={sourceLanguage.locale} show="code" /> }}
        />
      ),
    },
    ...targetLanguages.map(({ locale, name }): GlossaryConceptColumn => ({
      id: languageColumnId(locale),
      width: "wide",
      minRem: 8,
      maxRem: 30,
      name,
      label: <Language locale={locale} show="name" />,
      onHide: () => onHideLanguage(locale),
    })),
    {
      id: "review",
      kind: "status",
      width: "compact",
      minRem: 7.5,
      label: intl.formatMessage(messages.reviewColumn),
    },
    {
      id: "updated",
      kind: "date",
      ...TIME_COLUMN_SIZE,
      label: intl.formatMessage(messages.updatedColumn),
    },
    {
      id: "actions",
      actions: true,
      width: "icon",
      label: intl.formatMessage(messages.actionsColumn),
    },
  ];
}
