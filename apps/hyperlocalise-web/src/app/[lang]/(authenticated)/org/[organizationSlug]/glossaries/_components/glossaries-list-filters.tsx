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
import { PlusIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { GlossarySort } from "@/lib/go-svc/go-svc-client.types";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { COMMON_LOCALES } from "@/lib/i18n/locales";

import type { GlossaryFilterField, GlossaryFilterValues } from "../store/glossaries-page-store";
import { glossariesListFiltersMessages as messages } from "./glossaries-list-filters.messages";

const fieldMessages: Record<GlossaryFilterField, MessageDescriptor> = {
  projectId: messages.project,
  locale: messages.language,
  source: messages.source,
};

const sortMessages: Record<GlossarySort, MessageDescriptor> = {
  updated_desc: messages.sortUpdatedDesc,
  updated_asc: messages.sortUpdatedAsc,
  created_desc: messages.sortCreatedDesc,
  name_asc: messages.sortNameAsc,
  name_desc: messages.sortNameDesc,
};
const sortOptions = Object.keys(sortMessages) as GlossarySort[];

type ProjectOption = { id: string; name: string };

function filterValueLabel(
  field: GlossaryFilterField,
  value: string,
  projects: readonly ProjectOption[],
  intl: IntlShape,
) {
  if (field === "locale") return formatLocaleDisplayName(intl, value);
  if (field === "source") {
    return intl.formatMessage(
      value === "native" ? messages.sourceWorkspace : messages.sourceExternal,
    );
  }
  return (
    projects.find((project) => project.id === value)?.name ??
    intl.formatMessage(messages.unknownProject)
  );
}

/** Filter chips, the match count and the sort menu above the glossary library. */
export function GlossariesListFilters({
  filters,
  projects,
  sort,
  hasActiveFilters,
  shownCount,
  totalCount,
  onFilterChange,
  onClearAll,
  onSortChange,
}: {
  filters: GlossaryFilterValues;
  projects: readonly ProjectOption[];
  sort: GlossarySort;
  /** True for a search too, which has no chip of its own. */
  hasActiveFilters: boolean;
  shownCount: number;
  /** Null when the library's size is not known, as with a live TMS. */
  totalCount: number | null;
  onFilterChange: (field: GlossaryFilterField, value: string | null) => void;
  onClearAll: () => void;
  onSortChange: (sort: GlossarySort) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const active = (["projectId", "locale", "source"] as const).flatMap((field) => {
    const value = filters[field];
    return value ? [{ field, value }] : [];
  });
  const groups: { field: GlossaryFilterField; values: readonly string[] }[] = [
    { field: "source", values: ["native", "external_tms"] },
    { field: "projectId", values: projects.map((project) => project.id) },
    { field: "locale", values: COMMON_LOCALES },
  ];

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {active.map(({ field, value }) => {
        const fieldName = intl.formatMessage(fieldMessages[field]);
        return (
          <span
            key={field}
            className="inline-flex h-7 max-w-72 items-center gap-1 rounded-full bg-primary-muted ps-2.5 pe-1 text-xs font-medium text-primary"
          >
            <span className="truncate">
              <FormattedMessage
                {...messages.chip}
                values={{
                  field: fieldName,
                  value: filterValueLabel(field, value, projects, intl),
                }}
              />
            </span>
            <Button
              type="button"
              variant="quiet"
              size="icon-xs"
              className="size-5 rounded-full"
              aria-label={intl.formatMessage(messages.removeFilter, { field: fieldName })}
              onClick={() => onFilterChange(field, null)}
            >
              <XIcon />
            </Button>
          </span>
        );
      })}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger render={<Button type="button" variant="pill" size="compact" />}>
          <PlusIcon data-icon="inline-start" />
          <FormattedMessage {...messages.addFilter} />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-0">
          <Command>
            <CommandInput placeholder={intl.formatMessage(messages.searchFilters)} />
            <CommandList label={intl.formatMessage(messages.addFilter)}>
              <CommandEmpty>
                <FormattedMessage {...messages.noFilters} />
              </CommandEmpty>
              {groups.map(({ field, values }) => {
                const fieldName = intl.formatMessage(fieldMessages[field]);
                return values.length > 0 ? (
                  <CommandGroup key={field} heading={fieldName}>
                    {values.map((value) => {
                      const label = filterValueLabel(field, value, projects, intl);
                      const checked = filters[field] === value;
                      return (
                        <CommandItem
                          key={value}
                          value={`${fieldName} ${label} ${value}`}
                          data-checked={checked || undefined}
                          aria-checked={checked}
                          onSelect={() => {
                            setOpen(false);
                            onFilterChange(field, checked ? null : value);
                          }}
                        >
                          <span className="truncate">{label}</span>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                ) : null;
              })}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {hasActiveFilters ? (
        <Button type="button" variant="ghost" size="compact" onClick={onClearAll}>
          <FormattedMessage {...messages.clearAll} />
        </Button>
      ) : null}
      <div className="ms-auto flex items-center gap-3">
        {totalCount === null ? null : (
          <span role="status" className="text-xs text-muted-foreground tabular-nums">
            <FormattedMessage
              {...messages.count}
              values={{ shown: shownCount, total: totalCount }}
            />
          </span>
        )}
        <Select value={sort} onValueChange={(value) => value && onSortChange(value)}>
          <SelectTrigger
            size="sm"
            className="w-auto"
            aria-label={intl.formatMessage(messages.sort)}
          >
            <SelectValue>{intl.formatMessage(sortMessages[sort])}</SelectValue>
          </SelectTrigger>
          <SelectContent align="end">
            {sortOptions.map((option) => (
              <SelectItem
                key={option}
                value={option}
                label={intl.formatMessage(sortMessages[option])}
              >
                <FormattedMessage {...sortMessages[option]} />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
