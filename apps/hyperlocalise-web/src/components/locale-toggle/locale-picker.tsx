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
import { useId, useMemo, useState, type Ref } from "react";
import { CheckIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Grid } from "@/components/ui/layout/grid";
import { List, ListItem } from "@/components/ui/list";
import { Text, Title } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SearchField } from "@/components/ui/search-field";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { cn } from "@/lib/primitives/cn";

import { localeDialogMessages } from "./locale-dialog.messages";
import {
  buildLocalePickerEntries,
  groupLocalePickerEntries,
  type AppLocaleRegionGroup,
  type LocalePickerEntry,
} from "./locale-regions";

const REGION_GROUP_MESSAGES = {
  americas: localeDialogMessages.regionAmericas,
  "asia-pacific": localeDialogMessages.regionAsiaPacific,
  europe: localeDialogMessages.regionEurope,
} as const satisfies Record<AppLocaleRegionGroup, MessageDescriptor>;

export function LocalePicker({
  activeLocale,
  disabled = false,
  onSelect,
  searchInputRef,
}: {
  activeLocale: AppLocale;
  disabled?: boolean;
  onSelect: (locale: AppLocale) => void;
  searchInputRef?: Ref<HTMLInputElement>;
}) {
  const intl = useIntl();
  const [query, setQuery] = useState("");
  const entries = useMemo(() => buildLocalePickerEntries(intl.locale), [intl.locale]);
  const groups = groupLocalePickerEntries(entries, query);

  return (
    <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column" spacing="3u">
      <SearchField
        ref={searchInputRef}
        disabled={disabled}
        value={query}
        onValueChange={setQuery}
        label={intl.formatMessage(localeDialogMessages.searchAria)}
        placeholder={intl.formatMessage(localeDialogMessages.searchPlaceholder)}
      />

      <ScrollArea overscroll="contain" bleed="1u">
        <Box paddingBottom="0.5u">
          {groups.length === 0 ? (
            <Box
              tagName="p"
              paddingY="5u"
              textAlign="center"
              textSize="small"
              textTone="subtle"
              role="status"
            >
              <FormattedMessage {...localeDialogMessages.noResults} values={{ query }} />
            </Box>
          ) : (
            <Grid columns={{ small: 3, base: 1 }} spacingX="3u" spacingY="3u">
              {groups.map(({ group, entries: groupEntries }) => (
                <LocaleRegionColumn
                  key={group}
                  group={group}
                  entries={groupEntries}
                  activeLocale={activeLocale}
                  disabled={disabled}
                  onSelect={onSelect}
                />
              ))}
            </Grid>
          )}
        </Box>
      </ScrollArea>
    </Box>
  );
}

function LocaleRegionColumn({
  group,
  entries,
  activeLocale,
  disabled,
  onSelect,
}: {
  group: AppLocaleRegionGroup;
  entries: LocalePickerEntry[];
  activeLocale: AppLocale;
  disabled: boolean;
  onSelect: (locale: AppLocale) => void;
}) {
  const headingId = useId();

  return (
    <Rows tagName="section" aria-labelledby={headingId} spacing="1u">
      <Box paddingX="1u">
        <Title id={headingId} tagName="h3" typographyRole="group-title">
          <FormattedMessage {...REGION_GROUP_MESSAGES[group]} />
        </Title>
      </Box>
      <List spacing="0.25u">
        {entries.map((entry) => (
          <ListItem key={entry.locale}>
            <LocaleOptionButton
              entry={entry}
              isActive={entry.locale === activeLocale}
              disabled={disabled}
              onSelect={onSelect}
            />
          </ListItem>
        ))}
      </List>
    </Rows>
  );
}

function LocaleOptionButton({
  entry,
  isActive,
  disabled,
  onSelect,
}: {
  entry: LocalePickerEntry;
  isActive: boolean;
  disabled: boolean;
  onSelect: (locale: AppLocale) => void;
}) {
  return (
    <button
      type="button"
      lang={entry.locale}
      aria-current={isActive ? "true" : undefined}
      disabled={disabled}
      onClick={() => onSelect(entry.locale)}
      className={cn(
        "flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-start transition-colors outline-none hover:bg-accent-muted focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
        isActive && "bg-muted",
      )}
    >
      <span aria-hidden="true" className="font-flag text-base leading-5">
        {entry.flag}
      </span>
      <Box tagName="span" display="flex" minWidth="0" flexSize="grow" flexDirection="column">
        <Text tagName="span" lineClamp={1} size="small" weight="medium">
          {entry.nativeCountry}
        </Text>
        <Text tagName="span" lineClamp={1} size="xsmall" tone="subtle">
          {entry.nativeLanguage}
        </Text>
      </Box>
      {isActive ? (
        <>
          <CheckIcon className="mt-0.5 size-4 shrink-0 text-foreground" aria-hidden="true" />
          <VisuallyHidden>
            <FormattedMessage {...localeDialogMessages.currentLanguage} />
          </VisuallyHidden>
        </>
      ) : null}
    </button>
  );
}
