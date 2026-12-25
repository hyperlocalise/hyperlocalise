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

import { PageShell } from "@/components/ui/page-shell";

import { ConnectProviderButton } from "./connect-provider-button";
import { GlossariesEmptyState } from "./glossaries-empty-state";

const meta = {
  title: "Packages/Glossaries/Browsing glossaries/Empty state",
  component: GlossariesEmptyState,
  // Only the empty part of the page: the page around it brings the title.
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  decorators: [
    (Story) => (
      <PageShell>
        <Story />
      </PageShell>
    ),
  ],
  args: {
    onCreate: fn(),
    secondaryAction: (
      <ConnectProviderButton integrationsLink={<a href="/org/acme/integrations" />} />
    ),
  },
} satisfies Meta<typeof GlossariesEmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Create glossary" }));
    await expect(args.onCreate).toHaveBeenCalledOnce();
  },
};
