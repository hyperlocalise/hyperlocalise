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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState, type ComponentProps } from "react";

import { Button } from "./button";
import { Calendar } from "./calendar";
import { DateInput, DatePickerButton, DateRangeInput } from "./date-input";
import { Field, FieldDescription, FieldError, FieldLabel } from "./field";

const meta = {
  title: "UI/Date Input",
  component: DateInput,
  tags: ["autodocs"],
  args: {
    value: "2026-10-16",
    onValueChange: () => undefined,
    clearable: true,
    disabled: false,
  },
  argTypes: {
    size: { control: "inline-radio", options: ["compact", "sm", "default", "lg"] },
    value: { control: false },
    min: { control: "text" },
    max: { control: "text" },
    today: { control: "text" },
  },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DateInput>;
export default meta;

type Story = StoryObj<typeof meta>;

function Demo(props: Partial<ComponentProps<typeof DateInput>>) {
  const [value, setValue] = useState(props.value ?? "");
  return <DateInput {...props} value={value} onValueChange={setValue} />;
}

/** A day people type or pick. It follows the order of day, month and year in their language. */
export const Default: Story = {
  render: (args) => (
    <Field>
      <FieldLabel>Due date</FieldLabel>
      <Demo {...args} />
    </Field>
  ),
};

/** Type a day outside the limits, or something that is not a date, to see what it says. */
export const MinAndMax: Story = {
  render: (args) => (
    <Field>
      <FieldLabel>Date worked</FieldLabel>
      <Demo {...args} min="2026-10-05" max="2026-10-20" today="2026-10-20" clearable={false} />
      <FieldDescription>From Oct 5 to Oct 20.</FieldDescription>
    </Field>
  ),
};

/** Empty, small, disabled, and with an error from the form around it. */
export const States: Story = {
  render: () => (
    <div className="flex flex-col gap-4">
      <Field>
        <FieldLabel>Empty</FieldLabel>
        <Demo />
      </Field>
      <Field>
        <FieldLabel>Small</FieldLabel>
        <Demo value="2026-10-16" size="sm" />
      </Field>
      <Field>
        <FieldLabel>Disabled</FieldLabel>
        <Demo value="2026-10-16" disabled />
      </Field>
      <Field>
        <FieldLabel>With an error</FieldLabel>
        <Demo value="2026-10-16" />
        <FieldError>This is before the task starts.</FieldError>
      </Field>
    </div>
  ),
};

function RangeDemo(props: Partial<ComponentProps<typeof DateRangeInput>>) {
  const [value, setValue] = useState({ from: "2026-10-05", to: "2026-10-16" });
  return (
    <DateRangeInput
      fromLabel="From"
      toLabel="To"
      {...props}
      value={value}
      onValueChange={setValue}
    />
  );
}

/** Two dates that belong together. The end can't come before the start. */
export const Range: Story = {
  render: () => (
    <div className="flex flex-col gap-6">
      <RangeDemo />
      <RangeDemo labels="visible" size="sm" />
    </div>
  ),
};

function ButtonDemo() {
  const [value, setValue] = useState("2026-10-16");
  return (
    <DatePickerButton
      label="Due date"
      value={value}
      onValueChange={setValue}
      trigger={<Button variant="outline" size="sm" />}
    >
      {value || "No due date"}
    </DatePickerButton>
  );
}

/** For a date shown as text or in a toolbar. */
export const FromAButton: Story = { render: () => <ButtonDemo /> };

function CalendarDemo() {
  const [range, setRange] = useState<readonly [string, string]>(["2026-10-12", "2026-11-04"]);
  return (
    <Calendar
      mode="range"
      months={2}
      min="2026-09-10"
      today="2026-10-16"
      value={range}
      onValueChange={setRange}
    />
  );
}

/** The calendar on its own, for a page where the dates stay in view. */
export const CalendarRange: Story = { render: () => <CalendarDemo /> };
