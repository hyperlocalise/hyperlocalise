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
import { expect, waitFor } from "storybook/test";

import { AgentLoader, AgentProgress, AgentProgressFinish } from "./agent-progress";
import { Box } from "./layout/box";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { Progress } from "./progress";
import { Text } from "./typography";

const meta = {
  title: "UI/AgentProgress",
  component: AgentProgress,
  subcomponents: { AgentLoader, AgentProgressFinish },
  tags: ["autodocs"],
  args: { value: 65, unicorn: true, "aria-label": "German" },
  argTypes: { value: { control: "number" } },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof AgentProgress>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Name it with `aria-label`, since the bar has no text of its own. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("progressbar", { name: "German" })).toHaveAttribute(
      "aria-valuenow",
      "65",
    );
  },
};

/** `value={null}` while there is nothing to count yet. */
export const Preparing: Story = {
  args: { value: null, "aria-label": "Preparing" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("progressbar", { name: "Preparing" })).not.toHaveAttribute(
      "aria-valuenow",
    );
  },
};

/** In a long list, `unicorn={false}` leaves only the bar. A few unicorns are enough. */
export const WithoutUnicorn: Story = { args: { unicorn: false } };

/** `width="small"` is for a bar inside a row. It is as long as a `Progress` with the same width. */
export const InARow: Story = {
  render: () => (
    <Rows spacing="1u">
      <Row spacing="1u" alignY="center">
        <AgentProgress value={65} width="small" aria-label="German" />
        <Text size="small">German</Text>
      </Row>
      <Row spacing="1u" alignY="center">
        <Progress value={40} size="medium" tone="neutral" width="small" aria-label="French" />
        <Text size="small">French, stopped</Text>
      </Row>
    </Rows>
  ),
  play: async ({ canvas }) => {
    const width = (name: string) =>
      canvas.getByRole("progressbar", { name }).getBoundingClientRect().width;
    await expect(width("German")).toBe(width("French"));
  },
};

/** `AgentLoader` marks an agent that is working, for a line of text or a row. */
export const Loader: Story = {
  render: () => <AgentLoader label="Translating" />,
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByRole("img", { name: "Translating" })).toBeVisible());
  },
};

/**
 * `AgentProgressFinish` replaces the bar for two seconds when an agent finishes. It stays here so it
 * can be seen.
 */
export const Finish: Story = {
  render: () => (
    <Rows spacing="3u">
      {[
        ["fr-FR", "Fini !"],
        ["ja-JP", "完成！"],
        ["is-IS", null],
      ].map(([locale, word]) => (
        <AgentProgressFinish
          key={locale}
          word={word}
          lang={locale!}
          aria-label={locale!}
          width="small"
          onDone={() => undefined}
        />
      ))}
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("progressbar", { name: "fr-FR" })).toHaveAttribute(
      "aria-valuenow",
      "100",
    );
  },
};
