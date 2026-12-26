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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { MiddleCutText } from "./middle-cut-text";
import { PickList, PickRow } from "./pick-row";
import { StatusBadge } from "./status-badge";

const meta = {
  title: "UI/Pick Row",
  component: PickRow,
  tags: ["autodocs"],
  args: { checked: false, onCheckedChange: () => {}, title: "Pricing" },
  render: () => <Example />,
} satisfies Meta<typeof PickRow>;

export default meta;
type Story = StoryObj<typeof meta>;

function Example() {
  const [chosen, setChosen] = useState<readonly string[]>(["pricing"]);
  const row = (id: string) => ({
    checked: chosen.includes(id),
    onCheckedChange: (checked: boolean) =>
      setChosen(checked ? [...chosen, id] : chosen.filter((other) => other !== id)),
  });
  return (
    <div className="w-96 max-w-full">
      <PickList label="Pages">
        <PickRow
          {...row("pricing")}
          title="Pricing"
          detail={<MiddleCutText>webflow/pages/marketing/2026/pricing.json</MiddleCutText>}
          trailing={<StatusBadge status="done">Ready</StatusBadge>}
        />
        <PickRow
          {...row("privacy")}
          title="Datenschutz-Grundverordnung und Benachrichtigungseinstellungen für Geschäftskunden"
          problem="Webflow took too long to answer. Try again in 12 minutes."
          trailing={<StatusBadge status="failed">Last push failed</StatusBadge>}
        />
        <PickRow
          {...row("careers")}
          disabled
          title="Careers"
          trailing={<StatusBadge status="queued">Nothing approved</StatusBadge>}
        />
      </PickList>
    </div>
  );
}

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText(/^Datenschutz/));
    await expect(canvas.getByRole("checkbox", { name: /^Datenschutz/ })).toBeChecked();
    await userEvent.click(canvas.getByText("Careers"));
    await expect(canvas.getByRole("checkbox", { name: /^Careers/ })).not.toBeChecked();
  },
};
