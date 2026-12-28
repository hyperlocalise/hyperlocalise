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
import { expect, fn, userEvent, screen } from "storybook/test";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { serviceFixture } from "@/packages/integrations/browsing-integrations/connections.fixture";

import { ConnectionsRow } from "./connections-row";

const text = (defaultMessage: string) => ({ id: defaultMessage, defaultMessage });
const messages = {
  rowName: text("Semrush"),
  rowDescription: text("SEO and traffic data"),
  fetchFailed: text("Couldn't load connections"),
  saveFailed: text("Couldn't save the connection"),
  enabled: text("Turned on"),
  addConnection: text("Add connection"),
  displayNameLabel: text("Name"),
  cancel: text("Cancel"),
  save: text("Save"),
  disconnectBody: text("Automations can no longer use it."),
  disconnectWarning: text("To connect again, you need the key."),
};

function ExampleRow({ onAdd }: { onAdd: () => Promise<string> }) {
  return (
    <ConnectionsRow
      logo={serviceFixture("Semrush", "").logo}
      connections={[{ id: "1", displayName: "Marketing team", enabled: true }]}
      isLoading={false}
      isError={false}
      canManage
      messages={messages}
      failure={useFailureNotice()}
      renderKeyField={({ value, onValueChange }) => (
        <Field>
          <FieldLabel>Key</FieldLabel>
          <Input value={value} onChange={(event) => onValueChange(event.target.value)} />
        </Field>
      )}
      onAdd={onAdd}
      onDisconnect={async () => {}}
    />
  );
}

const meta = {
  title: "Packages/Integrations/Listing connections/Connections row",
  component: ExampleRow,
  args: { onAdd: fn(async () => "2") },
  parameters: { layout: "padded" },
} satisfies Meta<typeof ExampleRow>;

export default meta;

export const Default: StoryObj<typeof meta> = {
  play: async ({ args }) => {
    await userEvent.click(screen.getByRole("button", { name: "Manage" }));
    await userEvent.click(await screen.findByRole("button", { name: "Add connection" }));
    await userEvent.type(screen.getByLabelText("Key"), "new-key");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await expect(args.onAdd).toHaveBeenCalledWith({ displayName: "", key: "new-key" });
    await expect(await screen.findByRole("button", { name: "Add connection" })).toBeEnabled();
  },
};
