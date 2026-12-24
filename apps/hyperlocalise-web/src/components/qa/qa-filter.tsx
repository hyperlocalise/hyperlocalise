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
import { useId } from "react";
import { useIntl } from "react-intl";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  ViewToolbarViews,
} from "@/components/ui/view-toolbar";
import { QA_FILTER_ALL } from "./qa-filters-store";
import { qaMessages as m } from "./qa.messages";

export type QaFilterOption = { value: string; label: string };

export function QaFilter({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: QaFilterOption[];
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <Field width="sm">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
      >
        <SelectTrigger id={id} aria-label={label} width="full">
          <SelectValue>
            {options.find((option) => option.value === value)?.label ?? value}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value} label={option.label}>
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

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

const STATUSES = ["open", "ignored", "resolved"] as const;

/**
 * The bar above the findings: review status as views, and severity, check, language and project
 * in the filter menu, with the ones in use below.
 */
export function QaFindingFilterBar({
  values,
  locales,
  checks,
  projects,
  total,
  onChange,
  onClear,
}: {
  values: Record<Exclude<QaFindingFilterKey, "projectId">, string> & { projectId?: string };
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
      options: locales,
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
    <Box>
      <ViewToolbar className="border-0 bg-transparent px-0 pt-0">
        <ViewToolbarViews
          views={[...STATUSES, QA_FILTER_ALL].map((id) => ({
            id,
            label: intl.formatMessage(id === QA_FILTER_ALL ? m.all : m[id as "open"]),
            kind: "system" as const,
          }))}
          selectedViewId={values.status}
          onSelectView={(status) => onChange("status", status)}
        />
        <ViewToolbarControls className="ms-auto gap-2">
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
        </ViewToolbarControls>
      </ViewToolbar>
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
    </Box>
  );
}
