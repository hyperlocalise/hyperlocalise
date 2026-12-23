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

const meta = {
  title: "UI/AgentProgress",
  component: AgentProgress,
} satisfies Meta<typeof AgentProgress>;

export default meta;
type Story = StoryObj;

export const Overview: Story = {
  render: () => (
    <div className="flex max-w-md flex-col gap-6 p-6">
      <AgentLoader label="Translating" />
      <AgentProgress value={null} aria-label="Preparing" />
      <AgentProgress value={0} aria-label="ko-KR" />
      <AgentProgress value={65} aria-label="de-DE" />
      <AgentProgress value={100} aria-label="fr-FR" />
      <AgentProgress value={35} unicorn={false} aria-label="ja-JP" />
    </div>
  ),
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByRole("img", { name: "Translating" })).toBeVisible());
    await expect(canvas.getByRole("progressbar", { name: "de-DE" })).toHaveAttribute(
      "aria-valuenow",
      "65",
    );
    await expect(canvas.getByRole("progressbar", { name: "Preparing" })).not.toHaveAttribute(
      "aria-valuenow",
    );
  },
};

/** What replaces the bar for two seconds when an agent finishes. It stays here so it can be seen. */
export const Finish: Story = {
  render: () => (
    <div className="flex w-28 flex-col gap-6 p-6">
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
          onDone={() => undefined}
        />
      ))}
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("progressbar", { name: "fr-FR" })).toHaveAttribute(
      "aria-valuenow",
      "100",
    );
  },
};
