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
import { expect, fn, waitFor } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";

import { CommentComposer } from "./comment-composer";

const onSend = fn();

function Example(props: Partial<Parameters<typeof CommentComposer>[0]>) {
  const [value, setValue] = useState(props.value ?? "");
  return (
    <CommentComposer
      sendLabel="Comment"
      placeholder="Add a comment…"
      mentions={{
        search: () => ({
          users: [
            {
              kind: "user",
              id: "user:grace",
              userId: "11111111-1111-4111-8111-111111111111",
              displayName: "Grace Hopper",
              email: "grace@example.com",
              avatarUrl: null,
            },
          ],
          issues: [],
        }),
      }}
      images={{ upload: async () => ({ url: "/images/claude.png" }) }}
      {...props}
      onSend={onSend}
      value={value}
      onChange={setValue}
    />
  );
}

const meta = {
  title: "Packages/Documents/Commenting/Comment composer",
  component: CommentComposer,
  render: (args) => <Example {...args} />,
  args: {
    value: "",
    onChange: fn(),
    onSend,
    sendLabel: "Comment",
    placeholder: "Add a comment…",
  },
  decorators: [
    (Story) => (
      <Box maxWidth="form" padding="2u">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof CommentComposer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The @ button opens the list of people, and Ctrl or ⌘ with Enter sends. */
export const Empty: Story = {
  play: async ({ canvas, userEvent }) => {
    onSend.mockClear();
    const field = await canvas.findByRole("textbox");
    await expect(canvas.getByRole("button", { name: "Comment" })).toBeDisabled();
    await userEvent.click(field);
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await expect(onSend).not.toHaveBeenCalled();
    await userEvent.type(field, "Short enough?");
    await userEvent.click(canvas.getByRole("button", { name: "Mention someone" }));
    const list = await waitFor(() => {
      const found = document.querySelector("[role=option]");
      if (!found) throw new Error("The list is not open yet.");
      return found;
    });
    await userEvent.click(list);
    await expect(await canvas.findByText("@Grace Hopper")).toBeVisible();
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await expect(onSend).toHaveBeenCalledTimes(1);
  },
};

/** What was not sent stays in the box, with the reason under it. */
export const NotSent: Story = {
  args: {
    value: "Thanks, then I’ll keep it short.",
    failure: <FailureNotice title="Couldn't send the comment" reason="You are offline." />,
  },
};

/** Changing a comment that is already there. */
export const Editing: Story = {
  args: {
    value: "“Jetzt kaufen” fits on every phone.",
    sendLabel: "Save",
    sendIcon: false,
    onCancel: fn(),
  },
};
