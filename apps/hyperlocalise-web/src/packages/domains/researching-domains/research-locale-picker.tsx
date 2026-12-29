"use client";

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
import { CaretDownIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LanguageFlag } from "@/components/ui/language";
import { ViewToolbar, ViewToolbarControls, ViewToolbarViews } from "@/components/ui/view-toolbar";

import { researchLocalePickerMessages as messages } from "./research-locale-picker.messages";

/** More would take the room of what people came for, so the rest are in a menu. */
const MOST_IN_LINE = 6;

export type ResearchLocale = {
  id: string;
  /** The language and the country, such as "French (France)". */
  label: string;
  /** Gives the flag. */
  locale: string;
};

/** The languages of a domain in one line. Every research page is about the one that is picked. */
export function ResearchLocalePicker({
  locales,
  localeId,
  onLocaleChange,
  onEditLocales,
}: {
  locales: readonly ResearchLocale[];
  localeId: string;
  onLocaleChange: (localeId: string) => void;
  /** Left out for people who may not change the domain's locales. */
  onEditLocales?: () => void;
}) {
  const intl = useIntl();
  // One language left over takes less room by its name than as a menu.
  const inLine = locales.length <= MOST_IN_LINE + 1 ? locales.length : MOST_IN_LINE;
  const isPickedInMenu = locales.findIndex(({ id }) => id === localeId) >= inLine;
  const shown = isPickedInMenu
    ? [...locales.slice(0, inLine - 1), ...locales.filter(({ id }) => id === localeId)]
    : locales.slice(0, inLine);
  const more = locales.filter((locale) => !shown.includes(locale));
  return (
    <ViewToolbar variant="page">
      <ViewToolbarViews
        label={intl.formatMessage(messages.localeLabel)}
        views={shown.map(({ id, label, locale }) => ({
          id,
          label,
          kind: "system",
          icon: <LanguageFlag locale={locale} />,
        }))}
        selectedViewId={localeId}
        onSelectView={onLocaleChange}
      />
      <ViewToolbarControls>
        {more.length > 0 ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button type="button" variant="ghost" size="sm">
                  <FormattedMessage {...messages.moreLocales} values={{ count: more.length }} />
                  <CaretDownIcon data-icon="inline-end" />
                </Button>
              }
            />
            <DropdownMenuContent align="end">
              {more.map(({ id, label, locale }) => (
                <DropdownMenuItem key={id} onClick={() => onLocaleChange(id)}>
                  <LanguageFlag locale={locale} />
                  {label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        {onEditLocales ? (
          <Button type="button" size="sm" variant="ghost" onClick={onEditLocales}>
            <PencilSimpleIcon data-icon="inline-start" />
            <FormattedMessage {...messages.editLocales} />
          </Button>
        ) : null}
      </ViewToolbarControls>
    </ViewToolbar>
  );
}
