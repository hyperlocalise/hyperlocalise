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
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Language } from "@/components/ui/language";
import { Rows } from "@/components/ui/layout/rows";
import { SearchField } from "@/components/ui/search-field";
import { Text } from "@/components/ui/typography";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { glossaryConceptEditorMessages as messages } from "../glossary-concept-editor.messages";

/** A list this short is quicker to read than to search. */
const SHORT_LIST = 8;

/** Asks which language a new term is in. */
export function TermLanguageDialog({
  open,
  onOpenChange,
  locales,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locales: readonly string[];
  onPick: (locale: string) => void;
}) {
  const intl = useIntl();
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase(intl.locale);
  const found = locales.filter((locale) =>
    `${formatLocaleDisplayName(intl, locale)} ${locale}`
      .toLocaleLowerCase(intl.locale)
      .includes(query),
  );
  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        setSearch("");
        onOpenChange(nextOpen);
      }}
      size="md"
      title={<FormattedMessage {...messages.chooseTermLanguage} />}
      description={<FormattedMessage {...messages.chooseTermLanguageDescription} />}
      top={
        locales.length > SHORT_LIST ? (
          <SearchField
            autoFocus
            label={intl.formatMessage(messages.searchTermLanguage)}
            placeholder={intl.formatMessage(messages.searchTermLanguage)}
            value={search}
            onValueChange={setSearch}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (query && found[0]) {
                setSearch("");
                onPick(found[0]);
              }
            }}
          />
        ) : undefined
      }
      closeOnly={<FormattedMessage {...messages.cancelTermLanguage} />}
    >
      {found.length > 0 ? (
        <Rows spacing="0.25u">
          {found.map((locale) => (
            <Button
              key={locale}
              variant="ghost"
              align="start"
              onClick={() => {
                setSearch("");
                onPick(locale);
              }}
            >
              <Language locale={locale} />
            </Button>
          ))}
        </Rows>
      ) : (
        <Text role="status" size="small" tone="subtle">
          <FormattedMessage {...messages.noTermLanguage} />
        </Text>
      )}
    </FormDialog>
  );
}
