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
import { FunnelSimpleIcon, XIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";
import { translationQaFindingCheckTypes } from "@/lib/qa/types";
import { qaCheckLabel } from "./qa-findings-table";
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

/**
 * Linear-style findings header: review status as pills on the left, every other filter in one
 * menu on the right, and the filters in use as removable chips below.
 */
export function QaFindingFilterBar({
  values,
  locales,
  projects,
  total,
  isFiltered,
  onChange,
  onClear,
}: {
  values: Record<Exclude<QaFindingFilterKey, "projectId">, string> & { projectId?: string };
  locales: string[];
  /** Pass to show the project filter (workspace scope). */
  projects?: QaFilterOption[];
  /** Findings that match the filters, once known. */
  total?: number;
  isFiltered: boolean;
  onChange: (key: QaFindingFilterKey, value: string) => void;
  onClear: () => void;
}) {
  const intl = useIntl();
  const all = { value: QA_FILTER_ALL, label: intl.formatMessage(m.all) };
  const fields: {
    key: Exclude<QaFindingFilterKey, "status">;
    label: string;
    value: string;
    options: QaFilterOption[];
  }[] = [
    {
      key: "severity",
      label: intl.formatMessage(m.severity),
      value: values.severity,
      options: [
        all,
        { value: "error", label: intl.formatMessage(m.errorsFilter) },
        { value: "warning", label: intl.formatMessage(m.warningsFilter) },
      ],
    },
    ...(projects
      ? [
          {
            key: "projectId" as const,
            label: intl.formatMessage(m.projects),
            value: values.projectId ?? QA_FILTER_ALL,
            options: [all, ...projects],
          },
        ]
      : []),
    {
      key: "locale",
      label: intl.formatMessage(m.language),
      value: values.locale,
      options: [all, ...locales.map((value) => ({ value, label: value }))],
    },
    {
      key: "checkType",
      label: intl.formatMessage(m.check),
      value: values.checkType,
      options: [
        all,
        ...translationQaFindingCheckTypes.map((value) => ({
          value,
          label: qaCheckLabel(value, intl),
        })),
      ],
    },
  ];
  const chips = fields
    .filter((field) => field.value !== QA_FILTER_ALL)
    .map((field) => ({
      key: field.key,
      label: field.label,
      value: field.options.find((option) => option.value === field.value)?.label ?? field.value,
    }));
  const filterLabel = intl.formatMessage(m.filterFindings);
  const statusOptions = [
    ...(["open", "ignored", "resolved"] as const).map((value) => ({
      value,
      label: intl.formatMessage(m[value]),
    })),
    all,
  ];

  return (
    <Rows spacing="1u">
      <Row spacing="0.75u" alignY="center" wrap="wrap" constrainChildren={false}>
        <SegmentedControl
          aria-label={intl.formatMessage(m.status)}
          variant="pill"
          size="compact"
          value={values.status}
          onValueChange={(status) => onChange("status", status)}
        >
          {statusOptions.map((option) => (
            <SegmentedControlItem key={option.value} value={option.value}>
              {option.label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <Row spacing="1.5u" pushToEnd alignY="center" width="auto">
          {total !== undefined ? (
            <Text size="xsmall" tone="subtle" numeric="tabular" role="status">
              {intl.formatMessage(m.resultCount, { count: total })}
            </Text>
          ) : null}
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger
                render={
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="pill"
                        size="icon-compact"
                        aria-label={filterLabel}
                        className={cn(chips.length > 0 && "text-foreground")}
                      />
                    }
                  />
                }
              >
                <FunnelSimpleIcon aria-hidden className="size-3.5" />
                {chips.length ? (
                  <span
                    aria-hidden
                    className="absolute end-0.5 top-0.5 size-1.5 rounded-full bg-primary-solid"
                  />
                ) : null}
              </TooltipTrigger>
              <TooltipContent>{filterLabel}</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" width="xs">
              {fields.map((field) => (
                <DropdownMenuSub key={field.key}>
                  <DropdownMenuSubTrigger>{field.label}</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent maxHeight="large">
                    <DropdownMenuRadioGroup
                      value={field.value}
                      onValueChange={(value) => onChange(field.key, String(value))}
                    >
                      {field.options.map((option) => (
                        <DropdownMenuRadioItem key={option.value} value={option.value}>
                          {option.label}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </Row>
      </Row>
      {chips.length || isFiltered ? (
        <Row spacing="0.75u" alignY="center" wrap="wrap" constrainChildren={false}>
          {chips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex h-6 max-w-72 items-center gap-1.5 rounded-md bg-muted ps-2 pe-0.5 text-xs text-muted-foreground"
            >
              {chip.label}
              <Text tagName="span" lineClamp={1} tone="content" size="inherit">
                {chip.value}
              </Text>
              <Button
                variant="quiet"
                size="icon-xs"
                aria-label={intl.formatMessage(m.removeFilter, chip)}
                onClick={() => onChange(chip.key, QA_FILTER_ALL)}
                className="size-5 rounded-sm hover:bg-background/60"
              >
                <XIcon aria-hidden className="size-3" />
              </Button>
            </span>
          ))}
          <Button
            variant="link"
            onClick={onClear}
            tone="muted"
            size="xs"
            className="ms-auto font-normal hover:no-underline"
          >
            {intl.formatMessage(m.clearAll)}
          </Button>
        </Row>
      ) : null}
    </Rows>
  );
}
