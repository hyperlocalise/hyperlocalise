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
import { useState } from "react";
import { CaretUpDownIcon, CheckIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type {
  GlossaryImportColumnTarget,
  GlossaryImportInspection,
} from "@/lib/go-svc/go-svc-client.types";
import { canonicalizeLocale, getLocaleLabel } from "@/lib/i18n/locales";
import { cn } from "@/lib/primitives/cn";

import {
  GLOSSARY_IMPORT_COLUMN_FIELDS,
  glossaryImportFieldMessage,
} from "./glossary-import-labels";
import { glossaryImportMessages as messages } from "./glossary-import.messages";

function targetLabel(target: GlossaryImportColumnTarget, intl: IntlShape): string {
  if (target.kind === "ignore") return intl.formatMessage(messages.targetIgnore);
  if (target.kind === "locale") return `${getLocaleLabel(target.value)} · ${target.value}`;
  const message = glossaryImportFieldMessage(target.value);
  return message ? intl.formatMessage(message) : target.value;
}

type ColumnUsing = (target: GlossaryImportColumnTarget, exceptHeader: string) => string | null;

/** The table that says what each column of an uploaded file holds. */
export function GlossaryImportColumnMapping({
  inspection,
  targets,
  columnUsing,
  disabled = false,
  onTargetChange,
}: {
  inspection: GlossaryImportInspection;
  /** What each column holds, by its name. Unmatched columns have no entry. */
  targets: ReadonlyMap<string, GlossaryImportColumnTarget>;
  columnUsing: ColumnUsing;
  disabled?: boolean;
  onTargetChange: (header: string, target: GlossaryImportColumnTarget) => void;
}) {
  return (
    <Box overflow="scrollX" borderRadius="panel" border="standard">
      <table className="w-full min-w-[640px] table-fixed text-sm">
        <thead className="bg-muted/40 text-start text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="w-1/5 px-3 py-2 text-start font-medium">
              <FormattedMessage {...messages.columnHeader} />
            </th>
            <th scope="col" className="px-3 py-2 text-start font-medium">
              <FormattedMessage {...messages.sampleHeader} />
            </th>
            <th scope="col" className="w-1/2 px-3 py-2 text-start font-medium">
              <FormattedMessage {...messages.targetHeader} />
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {inspection.columns.map((column) => {
            const target = targets.get(column.header);
            return (
              <tr key={column.header} className={cn(!target && "bg-warning-muted/40")}>
                <th scope="row" className="px-3 py-2.5 text-start font-medium wrap-anywhere">
                  {column.header}
                </th>
                <td className="px-3 py-2.5 text-muted-foreground">
                  <Text tagName="span" lineClamp={2} breakBehavior="anywhere" size="inherit">
                    {column.sample.join(" · ")}
                  </Text>
                </td>
                <td className="px-3 py-2.5">
                  <ColumnTargetPicker
                    header={column.header}
                    target={target}
                    inspection={inspection}
                    columnUsing={columnUsing}
                    disabled={disabled}
                    onChange={(next) => onTargetChange(column.header, next)}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Box>
  );
}

function ColumnTargetPicker({
  header,
  target,
  inspection,
  columnUsing,
  disabled,
  onChange,
}: {
  header: string;
  target: GlossaryImportColumnTarget | undefined;
  inspection: GlossaryImportInspection;
  columnUsing: ColumnUsing;
  disabled: boolean;
  onChange: (target: GlossaryImportColumnTarget) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const matches = (...texts: string[]) =>
    !needle || texts.some((text) => text.toLowerCase().includes(needle));

  const label = target
    ? targetLabel(target, intl)
    : intl.formatMessage(open ? messages.chooseTarget : messages.noExactMatch);
  const locales = inspection.availableLocales.filter((locale) =>
    matches(locale, getLocaleLabel(locale)),
  );
  const fields = GLOSSARY_IMPORT_COLUMN_FIELDS.map((field) => ({
    field,
    label: targetLabel({ kind: "field", value: field }, intl),
  })).filter((entry) => matches(entry.field, entry.label));
  const typed = canonicalizeLocale(query.trim());
  const typedLocale =
    typed &&
    !inspection.availableLocales.some((locale) => locale.toLowerCase() === typed.toLowerCase())
      ? typed
      : null;

  function select(next: GlossaryImportColumnTarget) {
    onChange(next);
    setOpen(false);
    setQuery("");
  }

  function item(next: GlossaryImportColumnTarget, text: string) {
    const usedBy = columnUsing(next, header);
    const selected = target?.kind === next.kind && target.value === next.value;
    return (
      <CommandItem
        key={`${next.kind}:${next.value ?? ""}`}
        value={`${next.kind}:${next.value ?? ""}`}
        disabled={usedBy !== null}
        onSelect={() => select(next)}
        className="gap-2"
      >
        <span className="min-w-0 flex-1 truncate">{text}</span>
        {usedBy !== null ? (
          <span className="max-w-32 truncate text-xs text-muted-foreground">
            <FormattedMessage {...messages.targetInUse} values={{ column: usedBy }} />
          </span>
        ) : null}
        <CheckIcon aria-hidden className={cn("size-4", !selected && "invisible")} />
      </CommandItem>
    );
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger
        disabled={disabled}
        render={
          <Button
            type="button"
            variant="outline"
            className={cn(
              "w-full justify-between gap-2 bg-background px-3 font-normal",
              !target && "border-warning-border text-warning",
              target?.kind === "ignore" && "text-muted-foreground",
            )}
            aria-label={intl.formatMessage(messages.targetPickerLabel, {
              column: header,
              target: label,
            })}
          />
        }
      >
        {target ? null : <WarningIcon aria-hidden className="size-4 shrink-0" />}
        <span className="min-w-0 flex-1 truncate text-start">{label}</span>
        <CaretUpDownIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" width="lg" padding="0" sideOffset={6}>
        <Command shouldFilter={false}>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder={intl.formatMessage(messages.targetSearch)}
          />
          <CommandList>
            <CommandEmpty>
              <FormattedMessage {...messages.targetEmpty} />
            </CommandEmpty>
            {locales.length > 0 || typedLocale ? (
              <CommandGroup heading={intl.formatMessage(messages.targetLanguages)}>
                {locales.map((locale) => {
                  const text = targetLabel({ kind: "locale", value: locale }, intl);
                  return item(
                    { kind: "locale", value: locale },
                    locale === inspection.sourceLocale
                      ? intl.formatMessage(messages.sourceLanguageMark, { language: text })
                      : text,
                  );
                })}
                {typedLocale
                  ? item(
                      { kind: "locale", value: typedLocale },
                      intl.formatMessage(messages.targetAddLocale, {
                        locale: targetLabel({ kind: "locale", value: typedLocale }, intl),
                      }),
                    )
                  : null}
              </CommandGroup>
            ) : null}
            {fields.length > 0 ? (
              <CommandGroup heading={intl.formatMessage(messages.targetFields)}>
                {fields.map((entry) => item({ kind: "field", value: entry.field }, entry.label))}
              </CommandGroup>
            ) : null}
            {matches(intl.formatMessage(messages.targetIgnore)) ? (
              <CommandGroup>
                {item({ kind: "ignore" }, intl.formatMessage(messages.targetIgnore))}
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
