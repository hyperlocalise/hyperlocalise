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
import { useState } from "react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { customFieldsFixture, worstCaseFieldsFixture } from "./custom-fields.fixture";
import { CustomFieldsPageView } from "./custom-fields-page-view";

const meta = {
  title: "Packages/Custom fields/Defining fields/Page",
  component: CustomFieldsPageView,
  parameters: { pageText: { disable: true } },
  args: {
    fields: customFieldsFixture,
    isPending: false,
    loadError: null,
    canManage: true,
    actions: {
      save: fn(),
      remove: fn(async () => undefined),
      reorder: fn(async () => undefined),
      loadUsage: fn(async () => ({ jobCount: 12, projectCount: 3 })),
    },
    onRetry: fn(),
  },
  render: function PageStory(args) {
    const [fields, setFields] = useState(args.fields);
    return (
      <CustomFieldsPageView
        {...args}
        fields={fields}
        actions={{
          ...args.actions,
          save: async (draft, field) => {
            await args.actions.save(draft, field);
            const saved = {
              ...draft,
              id: field?.id ?? "new-field",
              key: field?.key ?? "new_field",
              options: draft.options.map((option, index) => ({
                id: option.id ?? `new-option-${index}`,
                value: option.value,
              })),
            };
            setFields((current = []) =>
              field
                ? current.map((item) => (item.id === field.id ? saved : item))
                : [...current, saved],
            );
            return saved;
          },
          remove: async (field) => {
            await args.actions.remove(field);
            setFields((current = []) => current.filter((item) => item.id !== field.id));
          },
          // As the app does: the new order shows at once, and goes back if it can't be saved.
          reorder: async (ids) => {
            const before = fields;
            setFields((current = []) =>
              current.toSorted((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)),
            );
            try {
              await args.actions.reorder(ids);
            } catch (error) {
              setFields(before);
              throw error;
            }
          },
        }}
      />
    );
  },
} satisfies Meta<typeof CustomFieldsPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Everyone in the workspace can look at the fields. Managers change them. */
export const ReadOnly: Story = { args: { canManage: false } };

export const Empty: Story = { args: { fields: [] } };

export const Loading: Story = { args: { fields: undefined, isPending: true } };

export const NotLoaded: Story = {
  args: { fields: undefined, loadError: "Couldn't load the custom fields" },
};

/** Choices of a list can be typed one after another. */
export const AddsAField: Story = {
  tags: ["!autodocs"],
  args: { fields: [] },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add field" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox", { name: "Name" }), "Region");
    await userEvent.click(dialog.getByRole("button", { name: "Add field" }));
    await waitFor(() => expect(args.actions.save).toHaveBeenCalled());
    await expect(await canvas.findByText("Region")).toBeVisible();
  },
};

/** Deleting says how many jobs and projects lose a value. */
export const DeletesAField: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Delete Budget" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await waitFor(() => expect(dialog.getByText(/jobs \(12\) and projects \(3\)/)).toBeVisible());
    await expect(args.actions.loadUsage).toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Delete field" }));
    // The row says so before it goes, and can't be changed any more.
    await waitFor(() => expect(canvas.getByText("Removed")).toBeVisible());
    await expect(canvas.queryByRole("button", { name: "Edit Budget" })).toBeNull();
    await waitFor(() => expect(canvas.queryByText("Budget")).toBeNull(), { timeout: 4000 });
  },
};

const rowNames = (canvasElement: HTMLElement) =>
  within(canvasElement)
    .getAllByRole("listitem")
    .map((row) => row.querySelector("[dir=auto]")?.textContent);

/** With the mouse, the two rows slide past each other, or fade for less motion. With a key, they change places at once. */
export const MovesAField: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const [first, second] = rowNames(canvasElement);
    const moving = () =>
      canvas.getAllByRole("listitem").filter((row) => row.getAnimations().length > 0).length;

    await userEvent.click(canvas.getByRole("button", { name: `Move ${first} down` }));
    await waitFor(() => expect(rowNames(canvasElement).slice(0, 2)).toEqual([second, first]));
    await expect(moving()).toBe(2);
    await waitFor(() => expect(moving()).toBe(0));

    const up = canvas.getByRole("button", { name: `Move ${first} up` });
    up.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(rowNames(canvasElement).slice(0, 2)).toEqual([first, second]));
    await expect(moving()).toBe(0);
    await expect(up).toHaveFocus();
  },
};

/** Long names, a name in Arabic, one letter, markup, and a list of 64 choices. */
export const WorstCase: Story = { args: { fields: worstCaseFieldsFixture } };

/** An order that can't be saved goes back the way it came, and says why. */
export const OrderNotSaved: Story = {
  tags: ["!autodocs"],
  args: {
    actions: {
      ...meta.args.actions,
      reorder: fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 400));
        throw new Error("The server didn't answer.");
      }),
    },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const before = rowNames(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: `Move ${before[0]} down` }));
    await waitFor(() => expect(rowNames(canvasElement)[0]).toBe(before[1]));
    await waitFor(() => expect(rowNames(canvasElement)).toEqual(before));
    await expect(
      canvas.getAllByRole("listitem").filter((row) => row.getAnimations().length > 0),
    ).toHaveLength(2);
    await waitFor(() => expect(canvas.getByText(/The server didn't answer/)).toBeVisible());
  },
};
