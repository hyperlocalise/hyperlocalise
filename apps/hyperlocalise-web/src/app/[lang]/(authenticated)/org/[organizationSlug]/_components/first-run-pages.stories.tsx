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
import Link from "next/link";
import { expect, fn } from "storybook/test";

import { DictionariesEmptyState } from "@/packages/dictionaries/browsing-dictionaries/dictionaries-empty-state";
import { GlossariesEmptyState } from "@/packages/glossaries/browsing-glossaries/glossaries-empty-state";
import { ConnectProviderButton } from "@/packages/glossaries/browsing-glossaries/connect-provider-button";
import { GuidelinesEmptyState } from "@/packages/guidelines/browsing-guidelines/guidelines-empty-state";
import { PageShell } from "@/components/ui/page-shell";

const meta = {
  title: "App/Workspace/Empty states",
  // Only the empty part of each page: the page around it brings the title.
  parameters: { layout: "fullscreen", pageText: { disable: true } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Glossaries: Story = {
  render: () => (
    <PageShell>
      <GlossariesEmptyState
        onCreate={fn()}
        secondaryAction={
          <ConnectProviderButton integrationsLink={<a href="/org/acme/integrations" />} />
        }
      />
    </PageShell>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Create glossary" })).toBeInTheDocument();
  },
};

export const Dictionaries: Story = {
  render: () => (
    <PageShell>
      <DictionariesEmptyState onCreate={fn()} />
    </PageShell>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Create dictionary" })).toBeInTheDocument();
  },
};

export const Guidelines: Story = {
  render: () => (
    <div className="mx-auto w-full max-w-4xl p-6">
      <GuidelinesEmptyState addLink={<Link href="/org/acme/knowledge/upload" />} />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("link", { name: "Upload guideline" })).toHaveAttribute(
      "href",
      "/org/acme/knowledge/upload",
    );
  },
};
