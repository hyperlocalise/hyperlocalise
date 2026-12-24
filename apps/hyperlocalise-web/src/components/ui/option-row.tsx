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
import { useId, type ComponentProps, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { propertyMenuMessages } from "@/components/ui/property-menu.messages";
import { PropertyPill } from "@/components/ui/property-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

/**
 * One option of a dialog: its name, then its value, which opens a list. Rows in the same dialog
 * line up, and on phones the value goes below the name.
 */
export function OptionRow({
  label,
  help,
  error,
  children,
}: {
  label: ReactNode;
  /** What the value that is chosen means. */
  help?: ReactNode;
  /** What is wrong with the value, in red below it. */
  error?: string | null;
  /**
   * An `OptionSelect`, `OptionMultiSelect`, `OptionCheckbox`, `OptionInput` or
   * `PropertyMenu showCaret`.
   */
  children: ReactNode;
}) {
  const labelId = useId();
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="grid grid-cols-1 py-1 text-sm sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-x-3 sm:py-0.5"
    >
      <span id={labelId} className="pt-1 text-muted-foreground">
        {label}
      </span>
      <div className="min-w-0">
        {/* A value has 8px of its own, which this takes back. */}
        <div className="-ms-2 flex min-h-7 flex-wrap items-center gap-x-1">{children}</div>
        {error ? <FieldError data-slot="field-error">{error}</FieldError> : null}
        {help ? <p className="text-xs text-pretty text-muted-foreground">{help}</p> : null}
      </div>
    </div>
  );
}

type Option<T extends string> = {
  value: T;
  label: string;
  /** A line below the option that explains it. */
  description?: string;
  /** A picture or color to know it by at a glance. */
  icon?: ReactNode;
};

/** Pick one of a few values in an `OptionRow`. For a long list to search, use `PropertyMenu`. */
export function OptionSelect<T extends string>({
  label,
  value,
  options,
  disabled,
  onValueChange,
}: {
  /** Names it for screen readers, most often as the row does. */
  label: string;
  value: T;
  options: readonly Option<T>[];
  disabled?: boolean;
  onValueChange: (value: T) => void;
}) {
  const chosenIcon = options.find((option) => option.value === value)?.icon;
  return (
    <Select
      value={value}
      items={[...options]}
      disabled={disabled}
      onValueChange={(next) => {
        const chosen = options.find((option) => option.value === next);
        if (chosen) onValueChange(chosen.value);
      }}
    >
      <SelectTrigger
        aria-label={label}
        variant="ghost"
        size="compact"
        textSize="small"
        leading={
          chosenIcon ? (
            // As wide as the icon of a `PropertyPill`, so that the values of all rows line up.
            <span className="flex w-3.5 shrink-0 justify-center">{chosenIcon}</span>
          ) : null
        }
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false} width="content">
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            description={option.description}
            leading={option.icon}
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Tick any of a few values in an `OptionRow`. The list stays open, and the row names them all. */
export function OptionMultiSelect<T extends string>({
  label,
  value,
  options,
  empty,
  icon,
  disabled,
  onValueChange,
}: {
  label: string;
  value: ReadonlySet<T>;
  options: readonly Omit<Option<T>, "description">[];
  /** Says that nothing is chosen, such as "Text only". */
  empty: string;
  /** Stands for the field, as its value can be several things. */
  icon?: ReactNode;
  disabled?: boolean;
  onValueChange: (value: ReadonlySet<T>) => void;
}) {
  const intl = useIntl();
  const chosen = options.filter((option) => value.has(option.value));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <PropertyPill showCaret icon={icon} empty={chosen.length === 0} disabled={disabled} />
        }
      >
        <VisuallyHidden>
          {intl.formatMessage(propertyMenuMessages.name, { name: label })}
        </VisuallyHidden>{" "}
        {chosen.length > 0
          ? intl.formatList(
              chosen.map((option) => option.label),
              { type: "unit" },
            )
          : empty}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" minWidth="xs">
        {options.map((option) => (
          <DropdownMenuCheckboxItem
            key={option.value}
            checked={value.has(option.value)}
            onCheckedChange={(checked) => {
              const next = new Set(value);
              if (checked) next.add(option.value);
              else next.delete(option.value);
              onValueChange(next);
            }}
          >
            {option.icon}
            {option.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Turns one thing on or off in an `OptionRow`. `children` says what happens when it is ticked. */
export function OptionCheckbox({
  checked,
  disabled,
  onCheckedChange,
  children,
}: {
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <span className="flex min-w-0 items-start gap-2 ps-2">
      <Checkbox
        id={id}
        align="text"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onCheckedChange(next === true)}
      />
      <label htmlFor={id} className="min-w-0 text-pretty wrap-anywhere">
        {children}
      </label>
    </span>
  );
}

/** A short value to type in an `OptionRow`, such as an amount. The row shows its `error`. */
export function OptionInput({
  label,
  value,
  icon,
  width = "small",
  invalid = false,
  onValueChange,
  ...props
}: Pick<
  ComponentProps<typeof InputGroupInput>,
  "placeholder" | "disabled" | "maxLength" | "inputMode" | "autoFocus"
> & {
  /** Names it for screen readers, most often as the row does. */
  label: string;
  value: string;
  /** Stands before the text, such as a currency. */
  icon?: ReactNode;
  width?: "small" | "full";
  invalid?: boolean;
  onValueChange: (value: string) => void;
}) {
  return (
    <div className="w-full py-0.5 ps-2">
      <InputGroup width={width} disabled={props.disabled}>
        {icon ? <InputGroupAddon>{icon}</InputGroupAddon> : null}
        <InputGroupInput
          {...props}
          aria-label={label}
          aria-invalid={invalid || undefined}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
        />
      </InputGroup>
    </div>
  );
}
