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
import { Language } from "@/components/ui/language";
import { TranslateIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { glossaryConceptListMessages as messages } from "../glossary-concept-list.messages";
import type { GlossaryTableLanguage } from "../glossary-concept";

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
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              disabled={languages.length === 0}
              render={
                <Button type="button" variant="pill" size="icon-compact" aria-label={label} />
              }
            />
          }
        >
          <TranslateIcon />
        </TooltipTrigger>
        <TooltipContent side="bottom">{label}</TooltipContent>
      </Tooltip>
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
              <Language locale={language.locale} />
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
