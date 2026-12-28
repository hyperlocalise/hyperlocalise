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

import { ProviderConceptTable } from "./provider-concept-table";

const meta = {
  title: "Packages/Glossaries/Browsing concepts/Provider concepts",
  component: ProviderConceptTable,
  parameters: { layout: "padded" },
  args: {
    sourceLocale: "en-US",
    concepts: [
      {
        id: "concept-1",
        primaryTerm: "Agency",
        definition: "A person or company that acts for another.",
        subject: "Accounts",
      },
      { id: "concept-2", primaryTerm: "Invoice", definition: "", subject: "" },
    ],
    renderConceptLink: (conceptId, props) => (
      <a href={`/org/acme/glossaries/glossary-1/concepts/${conceptId}`} {...props} />
    ),
    onOpen: fn(),
  },
} satisfies Meta<typeof ProviderConceptTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Agency" })).toHaveAttribute(
      "href",
      "/org/acme/glossaries/glossary-1/concepts/concept-1",
    );
  },
};
