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
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { useFailureNotice } from "@/components/ui/failure-notice";

import { AutomationOwnerPicker, type AutomationOwner } from "./automation-owner-picker";

const PEOPLE: AutomationOwner[] = [
  { id: "ada", name: "Ada Lovelace", email: "ada@example.com" },
  { id: "grace", name: "grace@example.com", email: "grace@example.com" },
];

const meta = {
  title: "Packages/Automations/Owner picker",
  decorators: [
    (Story) => (
      <main className="flex max-w-md flex-col items-start gap-3 p-6">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function OwnerStory({ failing = false }: { failing?: boolean }) {
  const [ownerId, setOwnerId] = useState("ada");
  const failure = useFailureNotice();
  return (
    <>
      <AutomationOwnerPicker
        people={PEOPLE}
        status="ready"
        ownerId={ownerId}
        failure={failure}
        onSave={async (id) => {
          if (failing) throw new Error("Only admins can change the owner.");
          setOwnerId(id);
        }}
      />
      {failure.notice}
    </>
  );
}

async function chooseGrace() {
  await userEvent.click(await screen.findByRole("option", { name: /grace@example\.com/ }));
}

export const ChangeOwner: Story = {
  render: () => <OwnerStory />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Owner: Ada Lovelace" }));
    await chooseGrace();
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await expect(
      canvas.getByRole("button", { name: "Owner: grace@example.com" }),
    ).toBeInTheDocument();
  },
};

export const NotChanged: Story = {
  render: () => <OwnerStory failing />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Owner: Ada Lovelace" }));
    await chooseGrace();
    await waitFor(() =>
      expect(canvas.getByRole("alert")).toHaveTextContent("Only admins can change the owner."),
    );
  },
};
