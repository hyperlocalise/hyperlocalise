// @vitest-environment happy-dom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState, type ComponentProps } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { Button } from "./button";
import { DateInput, DatePickerButton, DateRangeInput } from "./date-input";
import { Field, FieldLabel } from "./field";
import { TimeInput } from "./time-input";

function type(input: HTMLElement, text: string) {
  fireEvent.focus(input);
  fireEvent.input(input, { target: { value: text } });
}

function DateDemo({
  locale = "en",
  onChange,
  ...props
}: Partial<ComponentProps<typeof DateInput>> & {
  locale?: string;
  onChange?: (value: string) => void;
}) {
  const [value, setValue] = useState(props.value ?? "2026-10-16");
  return (
    <IntlProvider locale={locale} messages={{}} onError={() => undefined}>
      <Field>
        <FieldLabel>Due date</FieldLabel>
        <DateInput
          {...props}
          value={value}
          onValueChange={(next) => {
            setValue(next);
            onChange?.(next);
          }}
        />
      </Field>
    </IntlProvider>
  );
}

describe("DateInput", () => {
  it.each([
    ["en", "10/16/2026", "10/18/2026"],
    ["de", "16.10.2026", "18.10.2026"],
  ])("shows and reads dates the way %s writes them", (locale, shown, typed) => {
    const onChange = vi.fn();
    render(<DateDemo locale={locale} onChange={onChange} />);
    const input = screen.getByLabelText<HTMLInputElement>("Due date");
    expect(input.value).toBe(shown);
    type(input, typed);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("2026-10-18");
  });

  it("says what is wrong, and keeps the date it had", () => {
    const onChange = vi.fn();
    render(<DateDemo min="2026-10-05" max="2026-10-20" onChange={onChange} />);
    const input = screen.getByLabelText("Due date");
    for (const [text, message] of [
      ["soon", /^Enter a date like/],
      ["10/1/2026", "Choose Oct 5, 2026 or later."],
      ["10/30/2026", "Choose Oct 20, 2026 or earlier."],
    ] as const) {
      type(input, text);
      fireEvent.keyDown(input, { key: "Enter" });
      expect(screen.getByRole("alert").textContent).toMatch(message);
      expect(input).toHaveAttribute("aria-invalid", "true");
    }
    expect(onChange).not.toHaveBeenCalled();
    type(input, "10/6/2026");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onChange).toHaveBeenCalledWith("2026-10-06");
  });

  it("picks a day from the calendar, and clears it", async () => {
    const onChange = vi.fn();
    render(<DateDemo onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Choose a date" }));
    const popup = await screen.findByRole("dialog", { name: "Choose a date" });
    fireEvent.click(within(popup).getByRole("gridcell", { name: /October 20, 2026/ }));
    expect(onChange).toHaveBeenLastCalledWith("2026-10-20");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Choose a date" }));
    fireEvent.click(await screen.findByRole("button", { name: "Clear" }));
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("puts the date back when one that has to stay is emptied", () => {
    const onChange = vi.fn();
    render(<DateDemo clearable={false} onChange={onChange} />);
    const input = screen.getByLabelText<HTMLInputElement>("Due date");
    type(input, "");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe("10/16/2026");
  });
});

describe("DatePickerButton", () => {
  it("takes a typed date, and closes on Enter", async () => {
    const onValueChange = vi.fn();
    render(
      <IntlProvider locale="en" messages={{}}>
        <DatePickerButton
          label="Due date"
          value=""
          onValueChange={onValueChange}
          trigger={<Button />}
        >
          No due date
        </DatePickerButton>
      </IntlProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "No due date" }));
    const input = await screen.findByRole("textbox", { name: "Due date" });
    type(input, "2027-03-15");
    // Otherwise the browser presses the button that gets focus next, which opens the popup again.
    expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false);
    expect(onValueChange).toHaveBeenCalledWith("2027-03-15");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("DatePickerButton and Escape", () => {
  it("drops what was typed", async () => {
    const onValueChange = vi.fn();
    render(
      <IntlProvider locale="en" messages={{}}>
        <DatePickerButton
          label="Due date"
          value="2026-10-16"
          onValueChange={onValueChange}
          trigger={<Button />}
        >
          Oct 16
        </DatePickerButton>
      </IntlProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Due date Oct 16" }));
    const input = await screen.findByRole("textbox", { name: "Due date" });
    input.focus();
    type(input, "2027-03-15");
    fireEvent.keyDown(input, { key: "Escape" });
    fireEvent.blur(input);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onValueChange).not.toHaveBeenCalled();
  });
});

describe("DateRangeInput", () => {
  it("moves the other date along when one passes it", () => {
    const onValueChange = vi.fn();
    render(
      <IntlProvider locale="en" messages={{}}>
        <DateRangeInput
          fromLabel="From"
          toLabel="To"
          value={{ from: "2026-10-05", to: "2026-10-16" }}
          onValueChange={onValueChange}
        />
      </IntlProvider>,
    );
    const enter = (label: string, text: string) => {
      const input = screen.getByLabelText(label);
      type(input, text);
      fireEvent.keyDown(input, { key: "Enter" });
    };
    enter("From", "11/1/2026");
    expect(onValueChange).toHaveBeenLastCalledWith({ from: "2026-11-01", to: "2026-11-01" });
    enter("To", "10/1/2026");
    expect(onValueChange).toHaveBeenLastCalledWith({ from: "2026-10-01", to: "2026-10-01" });
    enter("To", "");
    expect(onValueChange).toHaveBeenLastCalledWith({ from: "2026-10-05", to: "" });
  });
});

describe("TimeInput", () => {
  it.each([
    ["en", ["02", "30", "PM"]],
    ["de", ["14", "30"]],
  ])("follows the clock of %s", (locale, parts) => {
    render(
      <IntlProvider locale={locale} messages={{}} onError={() => undefined}>
        <Field>
          <FieldLabel>Start time</FieldLabel>
          <TimeInput value="14:30" onValueChange={() => undefined} />
        </Field>
      </IntlProvider>,
    );
    const group = screen.getByRole("group", { name: "Start time" });
    const inputs = [...group.querySelectorAll<HTMLInputElement>("input:not([type=hidden])")];
    expect(inputs.map((input) => input.value)).toEqual(parts);
  });
});
