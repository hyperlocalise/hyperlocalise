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
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { Button } from "@/components/ui/button";

import {
  ContentEditorSegmentSendBackDialog,
  ContentEditorSegmentSendBackProvider,
  useContentEditorSegmentSendBack,
} from "./send-back";

const meta = {
  title: "CAT/Send Back",
  component: ContentEditorSegmentSendBackDialog,
  args: {
    externalStringId: "string-1",
    isPending: false,
    onClose: fn(),
    onSendBack: fn(async () => ({ notifiedUserIds: ["translator-1"] })),
  },
} satisfies Meta<typeof ContentEditorSegmentSendBackDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    const body = within(document.body);
    await userEvent.type(await body.findByRole("textbox"), "Use the informal form here.");
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await expect(args.onSendBack).toHaveBeenCalledWith({
      externalStringId: "string-1",
      reason: "Use the informal form here.",
    });
  },
};

export const Sending: Story = { args: { isPending: true } };

function SendBackButton() {
  const sendBack = useContentEditorSegmentSendBack();
  const string = { id: "string-1", targetText: "Speichern", status: "reviewed" as const };
  return <Button onClick={() => sendBack?.requestSendBack(string)}>Send back</Button>;
}

export const FromAString: Story = {
  render: (args) => (
    <ContentEditorSegmentSendBackProvider
      enabled
      isPending={args.isPending}
      onSendBack={args.onSendBack}
    >
      <SendBackButton />
    </ContentEditorSegmentSendBackProvider>
  ),
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Send back" }));
    const dialog = await within(document.body).findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
  },
};
