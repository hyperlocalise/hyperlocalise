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
import { FormattedMessage, useIntl } from "react-intl";

import { FormDialog } from "@/components/ui/form-dialog";
import { Language } from "@/components/ui/language";
import { PickList, PickRow } from "@/components/ui/pick-row";

import { projectPeoplePanelMessages as messages } from "../project-sharing.messages";
import { languageChoices } from "./language-choices";

export function OwningTeamLanguagesDialog({
  teamName,
  targetLocales,
  initialLocales,
  isSaving,
  failure,
  onOpenChange,
  onSubmit,
}: {
  teamName: string;
  targetLocales: string[];
  initialLocales: string[];
  isSaving: boolean;
  failure: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSubmit: (locales: string[]) => void;
}) {
  const intl = useIntl();
  const [locales, setLocales] = useState<string[]>(initialLocales);
  const [localeChoices] = useState(() => languageChoices(targetLocales, initialLocales));

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (open || !isSaving) onOpenChange(open);
      }}
      title={<FormattedMessage {...messages.owningTeamLanguagesTitle} />}
      description={
        <FormattedMessage
          {...messages.owningTeamLanguagesDescription}
          values={{ team: teamName }}
        />
      }
      showDescription
      submitLabel={<FormattedMessage {...messages.save} />}
      pending={isSaving}
      failure={failure}
      note={
        locales.length === 0 ? (
          <FormattedMessage {...messages.allLanguagesNote} />
        ) : (
          <FormattedMessage {...messages.languageCount} values={{ count: locales.length }} />
        )
      }
      onSubmit={() => onSubmit(locales)}
    >
      <PickList label={intl.formatMessage(messages.languagesLabel)}>
        {localeChoices.map((locale) => (
          <PickRow
            key={locale}
            checked={locales.includes(locale)}
            disabled={isSaving}
            onCheckedChange={(checked) =>
              setLocales((current) =>
                checked
                  ? [...new Set([...current, locale])]
                  : current.filter((item) => item !== locale),
              )
            }
            title={<Language locale={locale} />}
          />
        ))}
      </PickList>
    </FormDialog>
  );
}
