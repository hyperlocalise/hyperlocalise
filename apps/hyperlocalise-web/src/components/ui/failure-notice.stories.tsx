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
import { expect, fn, userEvent } from "storybook/test";

import { Button } from "./button";
import { FailureNotice, useFailureNotice } from "./failure-notice";
import { Rows } from "./layout/rows";

const meta = {
  title: "UI/Failure Notice",
  component: FailureNotice,
  tags: ["autodocs"],
  args: {
    title: "Couldn't save the glossary",
    reason: "Another glossary has this name. Choose a different one.",
    onDismiss: fn(),
  },
  argTypes: { action: { control: false } },
} satisfies Meta<typeof FailureNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What was not done, then why and how to fix it. */
export const Default: Story = {};

/** With no reason to give, or one that repeats the title, only the title shows. */
export const TitleOnly: Story = { args: { reason: "Couldn't save the glossary." } };

/** Offer another way on under the reason. */
export const WithAction: Story = {
  args: {
    title: "Couldn't push to Braze",
    reason: "Braze did not answer in time.",
    action: (
      <Button size="sm" variant="outline">
        Try again
      </Button>
    ),
  },
};

/** Long names and addresses wrap inside a narrow panel. */
export const Narrow: Story = {
  args: {
    title: "Couldn't connect marketing-localization-production-eu-central.example.com",
    reason:
      "https://marketing-localization-production-eu-central.example.com/api/v2 did not answer.",
  },
  decorators: [
    (Story) => (
      <div className="w-64">
        <Story />
      </div>
    ),
  ],
};

function SaveForm() {
  const failure = useFailureNotice();
  return (
    <Rows spacing="2u">
      <Button
        onClick={() => failure.show("Couldn't save the glossary", new Error("The server is busy."))}
      >
        Save
      </Button>
      {failure.notice}
    </Rows>
  );
}

/** `useFailureNotice` keeps the last failure until people try again or close it. */
export const InAForm: Story = {
  render: () => <SaveForm />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("The server is busy.");
    await userEvent.click(canvas.getByRole("button", { name: "Dismiss" }));
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
  },
};
