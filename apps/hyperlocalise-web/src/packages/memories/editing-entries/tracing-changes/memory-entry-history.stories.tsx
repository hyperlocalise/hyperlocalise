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
import { expect, fn } from "storybook/test";

import type { MemoryEntryEvent } from "../memory-entry-details";
import { memoryEntryDetailsFixture } from "../memory-entry-details.fixture";
import { MemoryEntryHistory } from "./memory-entry-history";

const [created] = memoryEntryDetailsFixture.auditEvents;

function event(version: number, overrides: Partial<MemoryEntryEvent>): MemoryEntryEvent {
  return { ...created!, id: `event-${version}`, version, ...overrides };
}

const texts = (targetText: string) => ({
  sourceLocale: "en-US",
  targetLocale: "fr-FR",
  sourceText: "Pay {amount} now",
  targetText,
});

const events: MemoryEntryEvent[] = [
  event(1, {
    eventType: "imported",
    occurredAt: "2026-08-12T01:20:00.000Z",
    after: null,
    restorable: false,
  }),
  event(2, {
    eventType: "updated",
    changedFields: ["targetText"],
    before: texts("Régler {amount} maintenant"),
    after: texts("Payer {amount} maintenant"),
    occurredAt: "2026-08-18T03:05:00.000Z",
    restorable: true,
  }),
  event(3, {
    eventType: "reviewed",
    actorDisplayName: "Grace Hopper",
    changedFields: ["reviewStatus"],
    after: null,
    occurredAt: "2026-08-18T06:40:00.000Z",
    restorable: false,
  }),
  event(4, {
    eventType: "updated",
    actorKind: "system",
    actorDisplayName: null,
    changedFields: ["targetText"],
    before: texts("Payer {amount} maintenant"),
    after: texts("Payez {amount}"),
    occurredAt: "2026-08-19T02:10:00.000Z",
    restorable: true,
  }),
  event(5, {
    eventType: "updated",
    actorDisplayName: "Grace Hopper",
    changedFields: ["targetText"],
    attributes: { restoredFromVersion: 2 },
    before: texts("Payez {amount}"),
    after: texts("Payer {amount} maintenant"),
    occurredAt: "2026-08-19T04:30:00.000Z",
    restorable: false,
  }),
];

const meta = {
  title: "Packages/Memories/Editing entries/Entry history",
  component: MemoryEntryHistory,
  args: {
    events,
    canRestore: true,
    isRestoring: false,
    onRestore: fn(),
    now: Date.parse("2026-08-19T15:00:00.000Z"),
  },
} satisfies Meta<typeof MemoryEntryHistory>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Newest first. A version whose texts are known and no longer in use can come back. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const rows = canvas.getAllByRole("listitem");
    await expect(rows[0]).toHaveTextContent("Grace Hopper restored version 2");
    await expect(rows[0]).toHaveTextContent("Current version");
    await expect(rows[1]).toHaveTextContent("The entry was updated automatically");
    const restore = canvas.getAllByRole("button", { name: "Restore this version" });
    await expect(restore).toHaveLength(2);
    await userEvent.click(restore[1]!);
    await expect(args.onRestore).toHaveBeenCalledWith(2);
  },
};

export const ViewOnly: Story = {
  args: { canRestore: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
  },
};

export const Empty: Story = { args: { events: [] } };
