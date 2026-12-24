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
import { useId, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { SearchField } from "@/components/ui/search-field";
import {
  ViewToolbarActiveFilters,
  ViewToolbarFilterMenu,
  ViewToolbarViews,
} from "@/components/ui/view-toolbar";
import { LanguageFlag } from "@/components/ui/language";
import { QA_FILTER_ALL } from "./qa-filters-store";
import type { QaSearchStore } from "./qa-search-store";
import { useQaSearchCommit } from "./use-qa-search-commit";
import { qaMessages as m } from "./qa.messages";

export type QaFilterOption = { value: string; label: string; icon?: ReactNode };

/** A small set of mutually exclusive options shown as pressed buttons. */
export function QaSegmentedControl({
  label,
  value,
  onChange,
  options,
  disabled,
  hideLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: QaFilterOption[];
  disabled?: boolean;
  hideLabel?: boolean;
}) {
  const labelId = useId();
  return (
    <Rows spacing="1u">
      <span id={labelId} className={hideLabel ? "sr-only" : "text-sm leading-snug font-medium"}>
        {label}
      </span>
      <ButtonGroup aria-labelledby={labelId}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Button
              key={option.value}
              type="button"
              size="sm"
              variant={selected ? "secondary" : "outline"}
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => {
                if (!selected) onChange(option.value);
              }}
            >
              {option.label}
            </Button>
          );
        })}
      </ButtonGroup>
    </Rows>
  );
}

export type QaFindingFilterKey = "projectId" | "locale" | "checkType" | "severity" | "status";

type MenuField = Exclude<QaFindingFilterKey, "status">;
export type QaCountedOption = QaFilterOption & { count?: number };

/** go-svc refuses a longer search. */
const SEARCH_MAX_LENGTH = 256;
const STATUSES = ["open", "ignored", "resolved"] as const;

/**
 * The bar above the findings: review status as views, and severity, check, language and project
 * in the filter menu, with the ones in use below. The search works together with all of them.
 */
export const QaFindingFilterBar = observer(function QaFindingFilterBar({
  values,
  search,
  isSearching,
  locales,
  checks,
  projects,
  total,
  onChange,
  onClear,
}: {
  values: Record<Exclude<QaFindingFilterKey, "projectId">, string> & { projectId?: string };
  search: QaSearchStore;
  /** Findings for the search are on their way. */
  isSearching?: boolean;
  locales: readonly QaCountedOption[];
  checks: readonly QaCountedOption[];
  /** Pass to show the project filter (workspace scope). */
  projects?: readonly QaCountedOption[];
  /** Findings that match the filters, once known. */
  total?: number;
  onChange: (key: QaFindingFilterKey, value: string) => void;
  onClear: () => void;
}) {
  const intl = useIntl();
  useQaSearchCommit(search);
  const fields: {
    id: MenuField;
    label: string;
    value: string;
    options: readonly QaCountedOption[];
  }[] = [
    {
      id: "severity",
      label: intl.formatMessage(m.severity),
      value: values.severity,
      options: [
        { value: "error", label: intl.formatMessage(m.errorsFilter) },
        { value: "warning", label: intl.formatMessage(m.warningsFilter) },
      ],
    },
    {
      id: "checkType",
      label: intl.formatMessage(m.check),
      value: values.checkType,
      options: checks,
    },
    {
      id: "locale",
      label: intl.formatMessage(m.language),
      value: values.locale,
      options: locales.map((option) => ({
        ...option,
        icon: <LanguageFlag locale={option.value} />,
      })),
    },
    ...(projects
      ? [
          {
            id: "projectId" as const,
            label: intl.formatMessage(m.projects),
            value: values.projectId ?? QA_FILTER_ALL,
            options: projects,
          },
        ]
      : []),
  ];
  const active = fields.filter((field) => field.value !== QA_FILTER_ALL);
  return (
    <Rows spacing="1u">
      <Row
        spacing="1.5u"
        spacingY="1u"
        alignX="spaceBetween"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
      >
        <ViewToolbarViews
          views={[...STATUSES, QA_FILTER_ALL].map((id) => ({
            id,
            label: intl.formatMessage(id === QA_FILTER_ALL ? m.all : m[id as "open"]),
            kind: "system" as const,
          }))}
          selectedViewId={values.status}
          onSelectView={(status) => onChange("status", status)}
        />
        <Row
          width="auto"
          spacing="1.5u"
          spacingY="1u"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
        >
          {total !== undefined ? (
            <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular" role="status">
              {intl.formatMessage(m.resultCount, { count: total })}
            </Text>
          ) : null}
          {/* The column beside the findings has the same filters where it fits. */}
          <Box hideAbove="large">
            <ViewToolbarFilterMenu<MenuField>
              ariaLabel={intl.formatMessage(m.filterFindings)}
              categories={fields.map((field) => ({
                id: field.id,
                label: field.label,
                options: field.options.map((option) => ({
                  value: option.value,
                  label: option.label,
                  icon: option.icon,
                  badge: option.count === undefined ? undefined : intl.formatNumber(option.count),
                })),
              }))}
              selectedValues={Object.fromEntries(active.map((field) => [field.id, [field.value]]))}
              onToggleValue={(field, value) =>
                onChange(field, values[field] === value ? QA_FILTER_ALL : value)
              }
              activeCount={active.length}
            />
          </Box>
          <SearchField
            pageSearch
            size="compact"
            width="medium"
            maxLength={SEARCH_MAX_LENGTH}
            value={search.draft}
            onValueChange={(value) => search.setDraft(value)}
            pending={search.draft !== "" && (search.isWaiting || isSearching)}
            label={intl.formatMessage(m.searchFindings)}
            placeholder={intl.formatMessage(m.searchFindingsPlaceholder)}
          />
        </Row>
      </Row>
      <ViewToolbarActiveFilters<MenuField>
        filters={active.map((field) => ({
          id: field.id,
          field: field.id,
          fieldLabel: field.label,
          valueLabel:
            field.options.find((option) => option.value === field.value)?.label ?? field.value,
        }))}
        onRemove={(field) => onChange(field, QA_FILTER_ALL)}
        onClearAll={onClear}
      />
    </Rows>
  );
});
