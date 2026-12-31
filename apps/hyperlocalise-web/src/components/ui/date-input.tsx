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
import { CalendarBlankIcon } from "@phosphor-icons/react";
import * as SDK from "@ui-sdk/react/date-picker";
import { datePattern, parseDate } from "@ui-sdk/react/date";
import { renderElement } from "@ui-sdk/react/primitive";
import { useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useIntl, type IntlShape } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { calendarDay, displayTimeZone } from "@/lib/time-zone/calendar-day";

import { Button } from "./button";
import { CalendarMonths } from "./calendar";
import type { FieldControlSize } from "./control-size";
import { dateInputMessages as messages } from "./date-input.messages";
import { Field, FieldLabel } from "./field";
import { InputGroup, InputGroupAddon, InputGroupButton } from "./input-group";
import { inputVariants } from "./input";
import { useTopLayerContainer } from "./popout-document";
import { POPUP_MOTION_CLASS_NAME } from "./popup-motion";
import { useViewOnly, ViewOnlyValue } from "./view-only-fields";
import { formatFullDay } from "@/lib/time-zone/format-timestamp";

type DateRules = {
  /** The first and the last day allowed, as ISO days. */
  min?: string;
  max?: string;
  /** Today's day, when it is not the viewer's own, such as the UTC days of Reports. */
  today?: string;
};

type DateValueProps = DateRules & {
  /** An ISO day such as "2026-10-16", without a time or a time zone. Empty without a date. */
  value: string;
  /** Runs once a whole, allowed date is picked or typed, or the date is cleared. */
  onValueChange: (value: string) => void;
  disabled?: boolean;
  /** False where a date can be changed but not removed. */
  clearable?: boolean;
};

function formatDay(intl: IntlShape, day: string) {
  return formatFullDay(day, intl);
}

/** The state both the field and the button share. */
function useDatePicker({
  value,
  onValueChange,
  min,
  max,
  today,
  disabled,
  clearable = true,
}: DateValueProps) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const container = useTopLayerContainer();
  const root: ComponentProps<typeof SDK.DatePicker> = {
    locale: intl.locale,
    timeZone: displayTimeZone(intl),
    today,
    min,
    max,
    disabled,
    open,
    onOpenChange: setOpen,
    presentation: "auto",
    container,
    value: value || null,
    onValueChange: (next, details) => {
      const day = typeof next === "string" ? next : "";
      if (day || clearable) onValueChange(day);
      else details.cancel();
    },
  };
  const clear = () => {
    onValueChange("");
    setOpen(false);
  };
  return { root, setOpen, onClear: clearable && value ? clear : undefined };
}

function DatePickerPopup({
  children,
  anchor,
  today,
  onClear,
}: {
  children?: ReactNode;
  /** What the popup opens beside, when the date's field is inside the popup. */
  anchor?: Element | null;
  today?: string;
  /** Left out when there is nothing to clear. */
  onClear?: () => void;
}) {
  const intl = useIntl();
  return (
    <SDK.DatePickerContent
      aria-label={intl.formatMessage(messages.chooseDate)}
      anchor={anchor}
      align="start"
      sideOffset={4}
      className={cn(
        "scrollbar-gutter-both flex w-auto flex-col items-center gap-2 rounded-2xl bg-popover p-3 text-sm text-popover-foreground shadow-floating ring-1 ring-border outline-hidden",
        "data-[presentation=sheet]:max-h-[85dvh] data-[presentation=sheet]:overflow-y-auto data-[presentation=sheet]:rounded-b-none",
        POPUP_MOTION_CLASS_NAME,
      )}
    >
      {children}
      <CalendarMonths />
      <div className="flex w-full items-center justify-between gap-2">
        <SDK.DatePickerPreset
          value={today ?? calendarDay(new Date(), displayTimeZone(intl))}
          render={<Button type="button" variant="ghost" size="xs" disabledLook="hidden" />}
        >
          {intl.formatMessage(messages.today)}
        </SDK.DatePickerPreset>
        {onClear ? (
          <Button type="button" variant="ghost" size="xs" onClick={onClear}>
            {intl.formatMessage(messages.clear)}
          </Button>
        ) : null}
      </div>
    </SDK.DatePickerContent>
  );
}

/** The text input of a picker, and what is wrong with the date typed in it. */
function TypedDate({
  min,
  max,
  size,
  trigger,
  wrong,
  "aria-label": label,
  "aria-invalid": invalid,
  ...props
}: Pick<DateRules, "min" | "max"> & {
  size?: FieldControlSize;
  trigger?: ReactNode;
  /** Whether the text typed is not an allowed date. */
  wrong: boolean;
} & Pick<
    ComponentProps<"input">,
    "id" | "aria-label" | "aria-invalid" | "autoFocus" | "required"
  >) {
  const intl = useIntl();
  const [typed, setTyped] = useState("");
  const pattern = datePattern(intl.locale);
  const explain = () => {
    const day = parseDate(typed, intl.locale);
    if (day && min && day < min) {
      return intl.formatMessage(messages.tooEarly, { date: formatDay(intl, min) });
    }
    if (day && max && day > max) {
      return intl.formatMessage(messages.tooLate, { date: formatDay(intl, max) });
    }
    return intl.formatMessage(messages.invalid, { example: pattern.example });
  };
  return (
    <>
      <InputGroup size={size}>
        <SDK.DatePickerInput
          {...props}
          aria-label={label}
          {...(invalid ? { "aria-invalid": invalid } : {})}
          placeholder={pattern.placeholder}
          onInput={(event) => setTyped(event.currentTarget.value)}
          // ui-sdk names the slot itself, and the group's focus ring looks for this one.
          render={(input) =>
            renderElement("input", { ...input, "data-slot": "input-group-control" })
          }
          className={cn(
            inputVariants({ size }),
            "h-full min-w-0 flex-1 rounded-none border-0 bg-transparent tabular-nums shadow-none ring-0 focus-visible:ring-0 aria-invalid:ring-0",
          )}
        />
        {trigger}
      </InputGroup>
      {wrong ? (
        <SDK.DatePickerHint role="alert" className="text-xs text-destructive">
          {explain()}
        </SDK.DatePickerHint>
      ) : null}
    </>
  );
}

/**
 * A date people can type or pick from a calendar, in the order their language writes it. Put it in
 * a `Field`, or give it an `aria-label`. The value changes when Enter is pressed or the field is
 * left, never halfway through typing.
 */
export function DateInput({
  size = "default",
  calendar = true,
  required,
  id,
  autoFocus,
  "aria-label": label,
  "aria-invalid": invalid,
  ...date
}: DateValueProps & {
  size?: FieldControlSize;
  /** False beside a `Calendar` that already shows the date. */
  calendar?: boolean;
} & Pick<
    ComponentProps<"input">,
    "id" | "aria-label" | "aria-invalid" | "autoFocus" | "required"
  >) {
  const intl = useIntl();
  const { root, onClear } = useDatePicker(date);
  const viewOnly = useViewOnly();
  if (viewOnly) {
    return (
      <ViewOnlyValue id={id} label={label}>
        {date.value ? formatDay(intl, date.value) : null}
      </ViewOnlyValue>
    );
  }
  return (
    <SDK.DatePicker {...root} className="flex w-full min-w-0 flex-col gap-1">
      {({ invalid: wrong }) => (
        <>
          <TypedDate
            wrong={wrong}
            id={id}
            size={size}
            min={date.min}
            max={date.max}
            required={required}
            autoFocus={autoFocus}
            aria-label={label}
            aria-invalid={invalid}
            trigger={
              calendar ? (
                <InputGroupAddon align="inline-end">
                  <SDK.DatePickerTrigger
                    aria-label={intl.formatMessage(messages.chooseDate)}
                    render={<InputGroupButton size="icon-xs" />}
                  >
                    <CalendarBlankIcon aria-hidden />
                  </SDK.DatePickerTrigger>
                </InputGroupAddon>
              ) : null
            }
          />
          {calendar ? <DatePickerPopup today={date.today} onClear={onClear} /> : null}
        </>
      )}
    </SDK.DatePicker>
  );
}

/**
 * A button that opens a calendar, for a date shown as text or in a toolbar. `trigger` is the
 * button and `children` its text. `label` names the field in the popup where the date can be typed,
 * and comes before a chosen date in the button's name.
 */
export function DatePickerButton({
  label,
  trigger,
  children,
  ...date
}: DateValueProps & {
  label: string;
  trigger: ComponentProps<typeof SDK.DatePickerTrigger>["render"];
  children: ReactNode;
}) {
  const { root, setOpen, onClear } = useDatePicker(date);
  // Escape closes the popup without taking what was typed, though that also leaves the field.
  const discard = useRef(false);
  const labelId = useId();
  const textId = useId();
  const [anchor, setAnchor] = useState<Element | null>(null);
  return (
    <SDK.DatePicker
      {...root}
      onOpenChange={(open, details) => {
        discard.current = !open && details.reason === "escape-key";
        setOpen(open);
      }}
      onValueChange={(next, details) => {
        if (details.reason === "input-commit" && discard.current) {
          details.cancel();
          return;
        }
        root.onValueChange?.(next, details);
        // Enter in the field is a choice, like a press on a day. Leaving the field is not.
        if (details.reason === "input-commit" && details.event?.type === "keydown") {
          // Closing moves focus to the button, which this same Enter would then press and open again.
          details.event.preventDefault();
          setOpen(false);
        }
      }}
      className="contents"
    >
      {({ invalid: wrong }) => (
        <>
          <span id={labelId} hidden>
            {label}
          </span>
          <SDK.DatePickerTrigger
            ref={setAnchor}
            // "Due date Oct 16", in place of ui-sdk's English name. Empty, the text says it all.
            aria-labelledby={date.value ? `${labelId} ${textId}` : textId}
            render={trigger}
          >
            <span id={textId} className="contents">
              {children}
            </span>
          </SDK.DatePickerTrigger>
          <DatePickerPopup anchor={anchor} today={date.today} onClear={onClear}>
            <div className="flex w-full flex-col gap-1">
              <TypedDate wrong={wrong} size="sm" min={date.min} max={date.max} aria-label={label} />
            </div>
          </DatePickerPopup>
        </>
      )}
    </SDK.DatePicker>
  );
}

export type DateRangeValue = { from: string; to: string };

/**
 * Two dates for a filter. Either can stay empty, for "since" and "until". When one passes the
 * other, the other follows it, so the range is never the wrong way round.
 */
export function DateRangeInput({
  value,
  onValueChange,
  fromLabel,
  toLabel,
  labels = "hidden",
  size,
  fromId,
  toId,
  "aria-invalid": invalid,
  ...rules
}: DateRules & {
  value: DateRangeValue;
  onValueChange: (value: DateRangeValue) => void;
  fromLabel: string;
  toLabel: string;
  /** `visible` puts each label above its date. Hidden ones are for a row that has its own label. */
  labels?: "hidden" | "visible";
  size?: FieldControlSize;
  fromId?: string;
  toId?: string;
  "aria-invalid"?: boolean;
  disabled?: boolean;
}) {
  const setFrom = (from: string) =>
    onValueChange({ from, to: value.to && from > value.to ? from : value.to });
  const setTo = (to: string) =>
    onValueChange({ from: to && to < value.from ? to : value.from, to });
  const from = { ...rules, id: fromId, size, value: value.from, onValueChange: setFrom };
  const to = { ...rules, id: toId, size, value: value.to, onValueChange: setTo };

  if (labels === "visible") {
    return (
      <div data-slot="date-range-input" className="@container w-full">
        <div className="grid grid-cols-1 gap-3 @sm:grid-cols-2">
          <Field>
            <FieldLabel size="xsmall" tone="subtle">
              {fromLabel}
            </FieldLabel>
            <DateInput {...from} aria-invalid={invalid} />
          </Field>
          <Field>
            <FieldLabel size="xsmall" tone="subtle">
              {toLabel}
            </FieldLabel>
            <DateInput {...to} aria-invalid={invalid} />
          </Field>
        </div>
      </div>
    );
  }
  return (
    <div
      data-slot="date-range-input"
      className="flex w-full min-w-0 flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-2"
    >
      <DateInput {...from} aria-label={fromLabel} aria-invalid={invalid} />
      <span aria-hidden className="hidden shrink-0 py-1 text-muted-foreground sm:inline">
        –
      </span>
      <DateInput {...to} aria-label={toLabel} aria-invalid={invalid} />
    </div>
  );
}
