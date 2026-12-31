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
import { XIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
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
import { SwitchValue } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useViewOnly, ViewOnlyValue } from "@/components/ui/view-only-fields";
import { OptionalMark } from "@/components/ui/optional-mark";
import { UnsavedMark } from "@/components/ui/unsaved-mark";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useRequired } from "@/components/ui/use-form-mistakes";
import { cn } from "@/lib/primitives/cn";

/**
 * One option of a dialog: its name, then its value, which opens a list. Rows in the same dialog
 * line up, and on phones the value goes below the name.
 */
export function OptionRow({
  label,
  help,
  error,
  optional = false,
  unsaved = false,
  children,
}: {
  label: ReactNode;
  /** What the value that is chosen means. */
  help?: ReactNode;
  /** What is wrong with the value, in red below it. */
  error?: ReactNode;
  /** Says "Optional" after the name, for a value that people can leave empty. */
  optional?: boolean;
  /** Says "Not saved" after the value, for one that was changed in a `SaveForm`. */
  unsaved?: boolean;
  /**
   * An `OptionSelect`, `OptionMultiSelect`, `OptionCheckbox`, `OptionInput`, `OptionText` or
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
        {optional ? (
          <>
            {" "}
            <OptionalMark />
          </>
        ) : null}
      </span>
      <div className="min-w-0">
        {/* A value has 8px of its own, which this takes back. */}
        <div className="-ms-2 flex min-w-0 items-start gap-x-3">
          <div
            className={cn(
              "flex min-h-7 min-w-0 flex-wrap items-center gap-x-1",
              unsaved
                ? "has-data-[slot=input-group]:flex-1 has-data-[slot=textarea]:flex-1"
                : "flex-1",
            )}
          >
            {children}
          </div>
          {unsaved ? (
            <span className="flex min-h-7 items-center">
              <UnsavedMark />
            </span>
          ) : null}
        </div>
        {error ? <FieldError data-slot="field-error">{error}</FieldError> : null}
        {help ? <p className="text-xs text-pretty text-muted-foreground">{help}</p> : null}
      </div>
    </div>
  );
}

/**
 * A group of `OptionRow`s under a short title, for a dialog that sets up many things. A line sets
 * it apart from what is above.
 */
export function OptionSection({
  start,
  title,
  badge,
  value,
  actions,
  children,
}: {
  /** Before the title, such as the `SortableHandle` of a list that people put in order. */
  start?: ReactNode;
  title: ReactNode;
  /** After the title, such as a `Badge` that says what this one is among others. */
  badge?: ReactNode;
  /** What the whole section is about, beside its title, such as an `OptionSelect`. */
  value?: ReactNode;
  /** Buttons for the whole section at the end of the line, such as Remove. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-1 border-t border-border pt-3 pb-1"
    >
      <div className="flex min-h-7 flex-wrap items-start gap-x-2">
        {start}
        <div
          className={cn(
            // Buttons too wide to stay beside the title go below it.
            "flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-x-1",
            // The value lines up with the values of the rows below.
            value && "sm:grid sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-x-3",
          )}
        >
          <h3 id={titleId} className="min-w-0 py-1 text-sm font-semibold wrap-anywhere">
            {title}
          </h3>
          {badge ? (
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 ps-1">{badge}</div>
          ) : null}
          {value ? <div className="flex min-w-0 sm:-ms-2">{value}</div> : null}
        </div>
        {actions ? <div className="flex shrink-0">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

type Option<T extends string> = {
  value: T;
  label: string;
  /** A line below the option that explains it. */
  description?: string;
  /** A picture or color to know it by at a glance. */
  icon?: ReactNode;
  /** Can't be chosen now. `description` says why. */
  disabled?: boolean;
};

/**
 * Several `OptionSelect`s side by side, for filters above a list whose values say what they are:
 * "Anyone", "All changes", "Any time". Give each a value and an icon for no filter too.
 */
export function OptionLine({ children }: { children: ReactNode }) {
  // A value has 8px of its own, which this takes back.
  return <div className="-ms-2 flex flex-wrap items-center gap-1">{children}</div>;
}

/** Pick one of a few values in an `OptionRow`. For a long list to search, use `PropertyMenu`. */
export function OptionSelect<T extends string>({
  label,
  value,
  options,
  placeholder,
  disabled,
  onValueChange,
}: {
  /** Names it for screen readers, most often as the row does. */
  label: string;
  /** Empty while nothing is chosen, when there is a `placeholder`. */
  value: T | "";
  options: readonly Option<T>[];
  /** What to do while nothing is chosen, such as "Choose a project". */
  placeholder?: string;
  disabled?: boolean;
  onValueChange: (value: T) => void;
}) {
  const viewOnly = useViewOnly();
  const chosenIcon = options.find((option) => option.value === value)?.icon;
  if (viewOnly) {
    return (
      <span className="flex min-w-0 ps-2">
        <ViewOnlyValue label={label} icon={chosenIcon}>
          {options.find((option) => option.value === value)?.label ?? value}
        </ViewOnlyValue>
      </span>
    );
  }
  return (
    <Select
      value={value || null}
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
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false} width="content">
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            disabled={option.disabled}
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
  options: readonly Omit<Option<T>, "description" | "disabled">[];
  /** Says that nothing is chosen, such as "Text only". */
  empty: string;
  /** Stands for the field, as its value can be several things. */
  icon?: ReactNode;
  disabled?: boolean;
  onValueChange: (value: ReadonlySet<T>) => void;
}) {
  const intl = useIntl();
  const viewOnly = useViewOnly();
  const chosen = options.filter((option) => value.has(option.value));
  if (viewOnly) {
    return (
      <span className="flex min-w-0 ps-2">
        <ViewOnlyValue label={label} icon={icon}>
          {chosen.length > 0
            ? intl.formatList(
                chosen.map((option) => option.label),
                { type: "unit" },
              )
            : empty}
        </ViewOnlyValue>
      </span>
    );
  }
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
  label,
  checked,
  disabled,
  onCheckedChange,
  children,
}: {
  /** Names it for screen readers when `children` alone says too little, such as "Read". */
  label?: string;
  /** `indeterminate` is for a checkbox above others, of which only some are ticked. */
  checked: boolean | "indeterminate";
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  const viewOnly = useViewOnly();
  if (viewOnly) {
    return (
      <span className="flex min-w-0 flex-wrap items-center gap-x-3 ps-2">
        <SwitchValue checked={checked === true} />
        <span className="min-w-0 text-pretty wrap-anywhere">{children}</span>
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-start gap-2 ps-2">
      <Checkbox
        id={id}
        aria-label={label}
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

/**
 * One of several things that an `OptionRow` holds, such as a person on a task: what it is, then a
 * value of its own, then a button that takes it away. A long name and a long value don't share a
 * line.
 */
export function OptionEntry({
  icon,
  name,
  muted = false,
  removeLabel,
  disabled,
  onRemove,
  children,
}: {
  /** A person's avatar, or an icon. */
  icon: ReactNode;
  name: string;
  /** For something that is no longer there. */
  muted?: boolean;
  /** Names the button, with the name of the entry: "Remove Ana Ruiz". */
  removeLabel: string;
  disabled?: boolean;
  onRemove: () => void;
  /** An `OptionSelect` or `OptionMultiSelect` for this entry alone. */
  children?: ReactNode;
}) {
  const viewOnly = useViewOnly();
  return (
    <div className="flex w-full min-w-0 items-start gap-1">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1">
        <span className="flex min-h-7 min-w-0 flex-1 basis-36 items-center gap-2 ps-2">
          <span className="flex w-5 shrink-0 justify-center [&_svg:not([class*=size-])]:size-4">
            {icon}
          </span>
          <bdi className={cn("min-w-0 wrap-anywhere", muted && "text-muted-foreground")}>
            {name}
          </bdi>
        </span>
        {/* At the end of its line, so the values of all entries line up. */}
        {children ? <span className="ms-auto flex min-w-0">{children}</span> : null}
      </div>
      {viewOnly ? null : (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={disabled}
          aria-label={removeLabel}
          onClick={onRemove}
        >
          <XIcon />
        </Button>
      )}
    </div>
  );
}

/** A short value to type in an `OptionRow`, such as an amount. The row shows its `error`. */
export function OptionInput({
  label,
  value,
  icon,
  width = "small",
  invalid = false,
  required,
  onValueChange,
  ...props
}: Pick<
  ComponentProps<typeof InputGroupInput>,
  | "placeholder"
  | "disabled"
  | "maxLength"
  | "dir"
  | "lang"
  | "inputMode"
  | "autoFocus"
  | "spellCheck"
  | "autoCapitalize"
  | "autoCorrect"
  | "onBlur"
  | "onKeyDown"
> & {
  /** Names it for screen readers, most often as the row does. */
  label: string;
  value: string;
  /** Stands before the text, such as a currency. */
  icon?: ReactNode;
  /** `code` is for a few letters or digits. */
  width?: "code" | "small" | "full";
  invalid?: boolean;
  /** What to enter. In a `FormDialog`, nothing is sent, and it shows, while this is empty. */
  required?: string;
  onValueChange: (value: string) => void;
}) {
  const missing = useRequired(value, required);
  return (
    <div className={cn("py-0.5 ps-2", width !== "code" && "w-full")}>
      <InputGroup width={width} disabled={props.disabled}>
        {icon ? <InputGroupAddon>{icon}</InputGroupAddon> : null}
        <InputGroupInput
          {...props}
          aria-label={label}
          aria-invalid={invalid || missing !== undefined || undefined}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
        />
      </InputGroup>
      <FieldError>{missing}</FieldError>
    </div>
  );
}

/** Several lines of text in an `OptionRow`, which grow as people type. The row shows its `error`. */
export function OptionText({
  label,
  invalid = false,
  onValueChange,
  ...props
}: Pick<
  ComponentProps<typeof Textarea>,
  "placeholder" | "disabled" | "maxLength" | "font" | "spellCheck" | "dir"
> & {
  /** Names it for screen readers, most often as the row does. */
  label: string;
  value: string;
  invalid?: boolean;
  onValueChange: (value: string) => void;
}) {
  return (
    <div className="w-full py-0.5 ps-2">
      <Textarea
        {...props}
        minHeight="line"
        maxHeight="large"
        aria-label={label}
        aria-invalid={invalid || undefined}
        onChange={(event) => onValueChange(event.target.value)}
      />
    </div>
  );
}
