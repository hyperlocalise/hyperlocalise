"use client";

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
import { expect, fn, screen, waitFor } from "storybook/test";

import { GuidelinePanel, GuidelineText } from "./guideline-panel";
import { StyleGuidePanel } from "./style-guide-panel";

const ready = { isPending: false, isError: false, refetch: fn() };
const styleGuide = {
  ...ready,
  content: "## Voice\n\nAddress the reader as **tu**, and keep sentences short.",
};

const meta = {
  title: "CAT/Guidelines beside the editor",
  component: GuidelinePanel,
  // As wide and high as the panel beside the strings.
  decorators: [
    (Story) => (
      <div className="h-[40rem] w-[22rem] border border-border bg-background text-foreground">
        <Story />
      </div>
    ),
  ],
  args: {
    isRefreshing: false,
    styleGuide,
    documents: {
      ...ready,
      items: [
        {
          id: "voice",
          title: "Voice guide",
          locales: [],
          mandatory: true,
          status: "ready",
          source: null,
        },
        {
          id: "legal",
          title: "Legal terms",
          locales: ["fr", "de"],
          mandatory: false,
          status: "processing",
          source: null,
        },
      ],
    },
    styleGuideLink: <a href="#settings" />,
    guidelinesLink: <a href="#guidelines" />,
    renderDocumentLink: (documentId, link) => <a href={`#${documentId}`} {...link} />,
    renderDocumentText: () => (
      <GuidelineText state={{ ...ready, content: "Write as if you talk to a colleague." }} />
    ),
  },
} satisfies Meta<typeof GuidelinePanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Guidelines: Story = {
  play: async ({ userEvent }) => {
    await waitFor(() => expect(screen.getByText("Voice guide")).toBeVisible());
    await userEvent.click(screen.getByRole("button", { name: "Show Voice guide" }));
    await waitFor(() =>
      expect(screen.getByText("Write as if you talk to a colleague.")).toBeVisible(),
    );
  },
};

export const NoGuidelines: Story = { args: { documents: { ...ready, items: [] } } };

export const Failed: Story = {
  args: { documents: { ...ready, isError: true, items: [] } },
};

/** Plans without guidelines show only the style guide. */
export const StyleGuideOnly: Story = {
  render: () => (
    <StyleGuidePanel
      isRefreshing={false}
      styleGuide={styleGuide}
      settingsLink={<a href="#settings" />}
    />
  ),
};
