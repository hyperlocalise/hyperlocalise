// @vitest-environment happy-dom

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
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { Button } from "./button";
import { Checkbox } from "./checkbox";
import { Combobox, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxList } from "./combobox";
import {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "./field";
import { Input } from "./input";
import { InputGroup, InputGroupInput, InputGroupTextarea } from "./input-group";
import { PasswordInput } from "./password-input";
import { RadioGroup, RadioGroupItem } from "./radio-group";
import { SegmentedControl, SegmentedControlItem } from "./segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";
import { Switch } from "./switch";
import { Textarea } from "./textarea";

afterEach(cleanup);

const controls: Array<[name: string, role: string, control: ReactNode]> = [
  ["Input", "textbox", <Input key="c" />],
  ["Textarea", "textbox", <Textarea key="c" />],
  [
    "InputGroupInput",
    "textbox",
    <InputGroup key="c">
      <InputGroupInput />
    </InputGroup>,
  ],
  [
    "InputGroupTextarea",
    "textbox",
    <InputGroup key="c">
      <InputGroupTextarea />
    </InputGroup>,
  ],
  [
    "Select",
    "combobox",
    <Select key="c">
      <SelectTrigger>
        <SelectValue placeholder="Choose" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="fr">French</SelectItem>
      </SelectContent>
    </Select>,
  ],
  [
    "Combobox",
    "combobox",
    <Combobox key="c" items={["French"]} itemToValue={(item) => item} itemToLabel={(item) => item}>
      <ComboboxInput />
      <ComboboxContent>
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem key={item} value={item}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>,
  ],
  ["Checkbox", "checkbox", <Checkbox key="c" />],
  ["Switch", "switch", <Switch key="c" />],
  [
    "RadioGroup",
    "radiogroup",
    <RadioGroup key="c">
      <RadioGroupItem value="a">A</RadioGroupItem>
    </RadioGroup>,
  ],
  [
    "SegmentedControl",
    "radiogroup",
    <SegmentedControl key="c">
      <SegmentedControlItem value="a">A</SegmentedControlItem>
    </SegmentedControl>,
  ],
];

describe("Field", () => {
  it.each(controls)("links the label, help text and error to %s", async (_name, role, control) => {
    const view = (error?: string) => (
      <Field>
        <FieldLabel>Language</FieldLabel>
        {control}
        <FieldDescription>Reviewers see this.</FieldDescription>
        <FieldError>{error}</FieldError>
      </Field>
    );
    const { rerender } = render(view());

    const element = await screen.findByRole(role, { name: "Language" });
    await waitFor(() => expect(element).toHaveAccessibleDescription("Reviewers see this."));
    expect(element).not.toHaveAttribute("aria-invalid", "true");

    rerender(view("Choose a language."));
    await waitFor(() =>
      expect(element).toHaveAccessibleDescription("Reviewers see this. Choose a language."),
    );
    expect(element).toHaveAttribute("aria-invalid", "true");

    rerender(view());
    await waitFor(() => expect(element).toHaveAccessibleDescription("Reviewers see this."));
    expect(element).not.toHaveAttribute("aria-invalid", "true");
  });

  it("links a password input", async () => {
    render(
      <Field>
        <FieldLabel>Token</FieldLabel>
        <PasswordInput showLabel="Show" hideLabel="Hide" />
        <FieldError>It has expired.</FieldError>
      </Field>,
    );
    const input = await screen.findByLabelText("Token");
    await waitFor(() => expect(input).toHaveAccessibleDescription("It has expired."));
  });

  it("links a button that opens a picker, and keeps its text in the name", async () => {
    render(
      <Field>
        <FieldLabel>Project</FieldLabel>
        <FieldControl render={<Button>Mobile checkout</Button>} />
        <FieldError>Choose a project.</FieldError>
      </Field>,
    );
    const button = await screen.findByRole("button", { name: "Project Mobile checkout" });
    await waitFor(() => expect(button).toHaveAccessibleDescription("Choose a project."));
  });

  it("names a group of checkboxes without renaming each one", () => {
    render(
      <FieldSet>
        <FieldLegend variant="label">Languages</FieldLegend>
        <label>
          <Checkbox /> French
        </label>
        <label>
          <Checkbox /> German
        </label>
      </FieldSet>,
    );
    expect(screen.getByRole("group", { name: "Languages" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "French" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "German" })).toBeInTheDocument();
  });

  it("keeps ids and descriptions the caller sets", async () => {
    render(
      <>
        <Field>
          <FieldLabel htmlFor="slug">Slug</FieldLabel>
          <Input id="slug" aria-describedby="count" />
          <FieldError>Use lowercase letters.</FieldError>
        </Field>
        <p id="count">6 of 20</p>
      </>,
    );
    const input = screen.getByRole("textbox", { name: "Slug" });
    expect(input.id).toBe("slug");
    await waitFor(() =>
      expect(input).toHaveAccessibleDescription("6 of 20 Use lowercase letters."),
    );
  });

  it("toggles a checkbox and a switch from their labels", async () => {
    const user = userEvent.setup();
    const onChecked = vi.fn();
    const onSwitched = vi.fn();
    render(
      <>
        <Field>
          <FieldLabel>Remember</FieldLabel>
          <Checkbox onCheckedChange={onChecked} />
        </Field>
        <Field>
          <FieldLabel htmlFor="sync">Sync</FieldLabel>
          <Switch id="sync" onCheckedChange={onSwitched} />
        </Field>
      </>,
    );
    await user.click(screen.getByText("Remember"));
    await user.click(screen.getByText("Sync"));
    expect(onChecked).toHaveBeenCalledTimes(1);
    expect(onSwitched).toHaveBeenCalledTimes(1);
  });

  it("lists several different errors once each", () => {
    render(
      <Field>
        <FieldLabel>Name</FieldLabel>
        <Input />
        <FieldError
          errors={[
            { message: "Too long." },
            { message: "Already used." },
            { message: "Too long." },
          ]}
        />
      </Field>,
    );
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Too long.",
      "Already used.",
    ]);
  });

  it("announces every error that shows at once", () => {
    render(
      <>
        <Field>
          <FieldLabel>Name</FieldLabel>
          <Input />
          <FieldError>Enter a name.</FieldError>
        </Field>
        <Field>
          <FieldLabel>Files</FieldLabel>
          <Input />
          <FieldError>Choose a file.</FieldError>
        </Field>
      </>,
    );
    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
      "Enter a name.",
      "Choose a file.",
    ]);
  });

  it("announces an error outside a field", () => {
    render(<FieldError>It couldn’t be saved.</FieldError>);
    expect(screen.getByRole("alert")).toHaveTextContent("It couldn’t be saved.");
  });
});
