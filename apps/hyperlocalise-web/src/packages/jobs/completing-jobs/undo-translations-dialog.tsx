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
import { useId, useState } from "react";
import { ArrowUUpLeftIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Label } from "@/components/ui/label";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

import { undoTranslationsMessages as messages } from "./undo-translations-dialog.messages";

const ALL_LANGUAGES = "all";

/** Asks before the translations that a job saved are undone, and in which language. */
export function UndoTranslationsDialog({
  open,
  onOpenChange,
  locales,
  onUndo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The languages of the job. With one, there is nothing to choose. */
  locales: readonly string[];
  /** Without a language, all of them are undone. */
  onUndo: (options: { targetLocale?: string }) => void;
}) {
  const intl = useIntl();
  const languageId = useId();
  const [language, setLanguage] = useState(ALL_LANGUAGES);

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setLanguage(ALL_LANGUAGES);
      }}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      cancelLabel={<FormattedMessage {...messages.cancel} />}
      confirmLabel={<FormattedMessage {...messages.confirm} />}
      icon={ArrowUUpLeftIcon}
      destructive
      onConfirm={() => {
        onUndo(language === ALL_LANGUAGES ? {} : { targetLocale: language });
        setLanguage(ALL_LANGUAGES);
      }}
    >
      {locales.length > 1 ? (
        <Box display="grid" spacing="1u">
          <Label htmlFor={languageId}>
            <FormattedMessage {...messages.language} />
          </Label>
          <Select value={language} onValueChange={(next) => next && setLanguage(next)}>
            <SelectTrigger id={languageId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_LANGUAGES} label={intl.formatMessage(messages.allLanguages)}>
                <FormattedMessage {...messages.allLanguages} />
              </SelectItem>
              {locales.map((locale) => (
                <SelectItem
                  key={locale}
                  value={locale}
                  label={formatLocaleOptionLabel(intl, locale)}
                >
                  <Language locale={locale} />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Box>
      ) : null}
    </ConfirmDialog>
  );
}
