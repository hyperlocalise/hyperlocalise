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
import type { ReactNode } from "react";
import { useIntl, FormattedMessage, type IntlShape, type MessageDescriptor } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarDisplayMenu,
  ViewToolbarFilterMenu,
} from "@/components/ui/view-toolbar";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { COMMON_LOCALES } from "@/lib/i18n/locales";

import type { GlossaryFilterField, GlossaryFilterValues, GlossarySort } from "../glossary-list";
import { glossariesListFiltersMessages as messages } from "./glossaries-list-filters.messages";

const FILTER_FIELDS = [
  "source",
  "projectId",
  "locale",
] as const satisfies readonly GlossaryFilterField[];

const FIELD_MESSAGES: Record<GlossaryFilterField, MessageDescriptor> = {
  projectId: messages.project,
  locale: messages.language,
  source: messages.source,
};

const SORT_MESSAGES: Record<GlossarySort, MessageDescriptor> = {
  updated_desc: messages.sortUpdatedDesc,
  updated_asc: messages.sortUpdatedAsc,
  created_desc: messages.sortCreatedDesc,
  name_asc: messages.sortNameAsc,
  name_desc: messages.sortNameDesc,
};
const SORT_OPTIONS = Object.keys(SORT_MESSAGES) as GlossarySort[];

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

/** The match count, filters and sort order above the glossary library. */
export function GlossariesListFilters({
  filters,
  offersSource = true,
  projects,
  sort,
  shownCount,
  totalCount,
  onFilterChange,
  onClearAll,
  onSortChange,
  columnsMenu,
}: {
  filters: GlossaryFilterValues;
  /** False when every glossary is from the workspace, so there is no source to pick. */
  offersSource?: boolean;
  projects: readonly ProjectOption[];
  sort: GlossarySort;
  shownCount: number;
  /** Null when the library's size is not known, as with a live TMS. */
  totalCount: number | null;
  onFilterChange: (field: GlossaryFilterField, value: string | null) => void;
  onClearAll: () => void;
  onSortChange: (sort: GlossarySort) => void;
  /** A `TableColumnsMenu`. */
  columnsMenu?: ReactNode;
}) {
  const intl = useIntl();
  const active = FILTER_FIELDS.flatMap((field) => {
    const value = filters[field];
    return value
      ? [
          {
            id: field,
            field,
            fieldLabel: intl.formatMessage(FIELD_MESSAGES[field]),
            valueLabel: filterValueLabel(field, value, projects, intl),
          },
        ]
      : [];
  });
  const values: Record<GlossaryFilterField, readonly string[]> = {
    source: ["native", "external_tms"],
    projectId: projects.map((project) => project.id),
    locale: COMMON_LOCALES,
  };

  return (
    <Box>
      <ViewToolbar variant="page">
        {totalCount === null ? null : (
          <Text tagName="span" role="status" size="xsmall" tone="subtle" numeric="tabular">
            <FormattedMessage
              {...messages.count}
              values={{ shown: shownCount, total: totalCount }}
            />
          </Text>
        )}
        <Box pushToEnd>
          <ViewToolbarControls>
            <ViewToolbarFilterMenu<GlossaryFilterField>
              categories={FILTER_FIELDS.filter((field) => offersSource || field !== "source").map(
                (field) => ({
                  id: field,
                  label: intl.formatMessage(FIELD_MESSAGES[field]),
                  options: values[field].map((value) => ({
                    value,
                    label: filterValueLabel(field, value, projects, intl),
                  })),
                }),
              )}
              selectedValues={Object.fromEntries(
                FILTER_FIELDS.flatMap((field) =>
                  filters[field] ? [[field, [filters[field]]]] : [],
                ),
              )}
              onToggleValue={(field, value) =>
                onFilterChange(field, filters[field] === value ? null : value)
              }
              activeCount={active.length}
            />
            <ViewToolbarDisplayMenu
              orderOptions={SORT_OPTIONS.map((value) => ({
                value,
                label: intl.formatMessage(SORT_MESSAGES[value]),
              }))}
              orderBy={sort}
              onOrderByChange={onSortChange}
            />
            {columnsMenu}
          </ViewToolbarControls>
        </Box>
      </ViewToolbar>
      <ViewToolbarActiveFilters
        filters={active}
        onRemove={(field) => onFilterChange(field, null)}
        onClearAll={onClearAll}
        variant="page"
      />
    </Box>
  );
}
