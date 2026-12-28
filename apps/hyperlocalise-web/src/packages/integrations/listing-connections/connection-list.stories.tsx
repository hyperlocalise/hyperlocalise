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

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { Text } from "@/components/ui/typography";

import { ConnectionList } from "./connection-list";

function ExampleList() {
  const done = useDoneMark();
  return (
    <ConnectionList
      connections={[
        { id: "1", displayName: "Marketing team" },
        { id: "2", displayName: "Support team with a long name that needs a lot of room" },
      ]}
      done={done}
      renderDetails={() => (
        <Text size="xsmall" tone="subtle">
          API key ending in wxyz
        </Text>
      )}
      renderActions={(connection) => (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => done.show("Saved", connection.id)}
        >
          Save
        </Button>
      )}
    />
  );
}

const meta = {
  title: "Packages/Integrations/Listing connections/Connection list",
  component: ExampleList,
  parameters: { layout: "padded" },
} satisfies Meta<typeof ExampleList>;

export default meta;

export const Default: StoryObj<typeof meta> = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: "Save" })[0]!);
    await canvas.findByText("Saved");
  },
};
