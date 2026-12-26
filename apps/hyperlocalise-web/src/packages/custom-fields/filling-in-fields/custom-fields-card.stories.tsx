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

import {
  customFieldValuesFixture,
  jobFieldsFixture,
  worstCaseFieldsFixture,
  worstCaseValuesFixture,
} from "@/packages/custom-fields/defining-fields/custom-fields.fixture";

import { CustomFieldsCard } from "./custom-fields-card";

const meta = {
  title: "Packages/Custom fields/Filling in fields/Card",
  component: CustomFieldsCard,
  tags: ["autodocs"],
  args: {
    target: "job",
    fields: jobFieldsFixture,
    values: customFieldValuesFixture,
    canEdit: true,
    setUpLink: <a href="#settings" />,
    onSave: fn(async () => undefined),
  },
  render: function CardStory(args) {
    const [values, setValues] = useState(args.values);
    return (
      <CustomFieldsCard
        {...args}
        values={values}
        onSave={async (changed) => {
          await args.onSave(changed);
          setValues((current) => ({ ...current, ...changed }));
        }}
      />
    );
  },
} satisfies Meta<typeof CustomFieldsCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A job made elsewhere, such as with the API, can lack a required value. */
export const RequiredMissing: Story = { args: { values: {} } };

export const ReadOnly: Story = { args: { canEdit: false, setUpLink: undefined } };

/** Only what people changed is saved. */
export const SavesChanges: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    const dialog = within(await screen.findByRole("dialog"));
    const order = dialog.getByRole("textbox", { name: /PO number/ });
    await userEvent.clear(order);
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(args.onSave).not.toHaveBeenCalled();
    await expect(order).toHaveFocus();
    await userEvent.type(order, "PO-7");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(args.onSave).toHaveBeenCalledWith({ [jobFieldsFixture[1]!.id]: "PO-7" });
    await expect(await canvas.findByText("PO-7")).toBeInTheDocument();
  },
};

/** What people typed stays when it can't be saved. */
export const NotSaved: Story = {
  tags: ["!autodocs"],
  args: {
    onSave: fn(async () => {
      throw new Error("The server took too long to answer.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox", { name: /PO number/ }), "9");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(dialog.getByText("The server took too long to answer.")).toBeVisible(),
    );
    await expect(dialog.getByRole("textbox", { name: /PO number/ })).toHaveValue("PO-204189");
  },
};

export const WorstCase: Story = {
  args: { fields: worstCaseFieldsFixture, values: worstCaseValuesFixture },
};

export const WorstCaseReadOnly: Story = {
  args: { ...WorstCase.args, canEdit: false, setUpLink: undefined },
};
