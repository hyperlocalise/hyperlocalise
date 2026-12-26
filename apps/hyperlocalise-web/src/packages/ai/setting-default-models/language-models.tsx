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
import { PlusIcon, XIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Section } from "@/components/ui/section";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAction } from "@/hooks/use-action";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { canonicalizeLocale, COMMON_LOCALES } from "@/lib/i18n/locales";

import { defaultModelsMessages } from "./default-models.messages";
import { languageModelsMessages as messages } from "./language-models.messages";

/** Languages that translate on a model of their own, and the one that all others use. */
export function LanguageModels<Choice>({
  locales,
  defaultModel,
  canManage,
  onAdd,
  onChange,
  onRemove,
  renderPicker,
}: {
  /** The languages with their own model. */
  locales: readonly string[];
  /** The model for translation, which the other languages use. */
  defaultModel: ReactNode;
  canManage: boolean;
  /** Gives the language a model of its own, to start with the one it uses now. */
  onAdd: (locale: string) => Promise<unknown>;
  /** Done once the choice is saved. */
  onChange: (locale: string, choice: Choice) => Promise<unknown>;
  /** The language goes back to the translation model. */
  onRemove: (locale: string) => Promise<unknown>;
  /** The picker of one language, which offers the models the workspace can use. */
  renderPicker: (
    language: { locale: string; label: string },
    picker: { isSaving: boolean; onChange: (choice: Choice) => void },
  ) => ReactNode;
}) {
  const intl = useIntl();
  const { formatMessage: t } = intl;
  const done = useDoneMark();
  const failure = useFailureNotice();
  const save = useAction({
    onStart: failure.clear,
    run: ({ write }: { locale: string; write: () => Promise<unknown> }) => write(),
    onDone: (_result, { locale }) => done.show(t(doneMarkMessages.saved), locale),
    onFail: () =>
      failure.show(t(defaultModelsMessages.saveFailed), t(defaultModelsMessages.saveFailedFix)),
  });
  const languages = locales
    .map((locale) => ({ locale, name: formatLocaleDisplayName(intl, locale) }))
    .toSorted((a, b) => a.name.localeCompare(b.name));

  return (
    <Section
      title={t(messages.title)}
      description={t(messages.description)}
      actions={
        canManage ? (
          <AddLanguage
            taken={locales}
            disabled={save.isPending}
            onAdd={(locale) => save.start({ locale, write: () => onAdd(locale) })}
          />
        ) : null
      }
    >
      {failure.notice}
      <Table aria-label={t(messages.title)} density="compact" frame="card" layout="fixed">
        <TableHeader background="muted">
          <TableRow>
            <TableHead width="third">{t(messages.language)}</TableHead>
            <TableHead>
              <Box paddingX="1u">{t(messages.modelColumn)}</Box>
            </TableHead>
            <TableHead width="icon" hideLabel>
              {t(messages.actions)}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {languages.map(({ locale, name }) => {
            const removeLabel = t(messages.remove, { language: name });
            return (
              <TableRow key={locale}>
                <TableCell weight="medium">
                  <Box display="flex" flexWrap="wrap" alignY="center" spacing="1u">
                    <Box hideBelow="small">
                      <Language locale={locale} />
                    </Box>
                    {/* A phone has room for the code and the whole name of the model. */}
                    <Box hideAbove="small">
                      <Language locale={locale} show="code" />
                    </Box>
                    {done.markAt(locale)}
                  </Box>
                </TableCell>
                <TableCell>
                  {renderPicker(
                    { locale, label: t(messages.model, { language: name }) },
                    {
                      isSaving: save.isPending,
                      onChange: (choice) =>
                        save.start({ locale, write: () => onChange(locale, choice) }),
                    },
                  )}
                </TableCell>
                <TableCell align="end">
                  {canManage ? (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            tone="muted"
                            aria-label={removeLabel}
                            disabled={save.isPending}
                            onClick={() => save.start({ locale, write: () => onRemove(locale) })}
                          />
                        }
                      >
                        <XIcon aria-hidden />
                      </TooltipTrigger>
                      <TooltipContent>{removeLabel}</TooltipContent>
                    </Tooltip>
                  ) : null}
                </TableCell>
              </TableRow>
            );
          })}
          <TableRow>
            <TableCell tone="subtle">
              {t(languages.length > 0 ? messages.otherLanguages : messages.allLanguages)}
            </TableCell>
            <TableCell tone="subtle">
              <Box display="flex" alignY="center" paddingX="1u">
                {defaultModel}
              </Box>
            </TableCell>
            <TableCell />
          </TableRow>
        </TableBody>
      </Table>
    </Section>
  );
}

/** A search such as "gsw-CH" as a language code. A word such as "french" is none. */
function typedLanguage(query: string): string | null {
  return /^[a-z]{2,3}([-_]|$)/i.test(query.trim()) ? canonicalizeLocale(query.trim()) : null;
}

/** A button that opens a searchable list of languages. Any other code can be typed. */
function AddLanguage({
  taken,
  disabled,
  onAdd,
}: {
  taken: readonly string[];
  disabled: boolean;
  onAdd: (locale: string) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const typed = typedLanguage(query);
  const isTaken = (locale: string) =>
    taken.some((item) => item.toLowerCase() === locale.toLowerCase());
  const options = COMMON_LOCALES.map((locale) => ({
    locale: locale as string,
    name: formatLocaleDisplayName(intl, locale),
  }))
    .filter(
      ({ locale, name }) =>
        !isTaken(locale) &&
        (locale.toLowerCase().includes(needle) || name.toLowerCase().includes(needle)),
    )
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .map(({ locale }) => locale);
  // A code that is not in the list, such as `gsw-CH`, is offered as typed.
  if (
    typed &&
    formatLocaleDisplayName(intl, typed) !== typed &&
    !isTaken(typed) &&
    !options.includes(typed)
  )
    options.push(typed);

  const close = () => {
    setOpen(false);
    setQuery("");
  };
  return (
    <Popover open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <PopoverTrigger
        render={<Button type="button" variant="outline" size="sm" disabled={disabled} />}
      >
        <PlusIcon aria-hidden />
        {intl.formatMessage(messages.add)}
      </PopoverTrigger>
      <PopoverContent align="end" padding="0" width="lg" sideOffset={6}>
        <Command filter={false} query={query} onQueryChange={setQuery}>
          <CommandInput placeholder={intl.formatMessage(messages.search)} />
          <CommandList>
            {options.length > 0 ? (
              <CommandGroup>
                {options.map((locale) => (
                  <CommandItem
                    key={locale}
                    value={locale}
                    onSelect={() => {
                      onAdd(locale);
                      close();
                    }}
                  >
                    <Box hideBelow="small">
                      <Language locale={locale} />
                    </Box>
                    {/* A phone has room for the code and the whole name of the model. */}
                    <Box hideAbove="small">
                      <Language locale={locale} show="code" />
                    </Box>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
          </CommandList>
          {/* After the list, because a listbox may only hold options. */}
          {options.length > 0 ? null : (
            <CommandEmpty>{intl.formatMessage(messages.noLanguage)}</CommandEmpty>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
