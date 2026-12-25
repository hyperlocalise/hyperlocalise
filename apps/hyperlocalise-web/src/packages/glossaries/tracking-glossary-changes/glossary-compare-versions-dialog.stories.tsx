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

import { GlossaryCompareVersionsDialog } from "./glossary-compare-versions-dialog";
import type { GlossaryConceptVersion } from "./glossary-concept-version";
import { glossaryHistoryFixture } from "./glossary-history.fixture";

function version(status: string): GlossaryConceptVersion {
  return {
    concept: {
      primaryTerm: "Agency",
      subject: "Accounts",
      definition: "A person or company that acts for another.",
      translatable: true,
      note: "",
      url: null,
    },
    terms: [
      {
        id: "term-1",
        locale: "fr-FR",
        term: "Agence",
        status,
        forbidden: false,
        reviewStatus: "approved",
        description: "",
        caseSensitive: false,
      },
    ],
  };
}

const meta = {
  title: "Packages/Glossaries/Tracking glossary changes/Compare versions dialog",
  component: GlossaryCompareVersionsDialog,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  args: {
    open: true,
    onOpenChange: fn(),
    events: glossaryHistoryFixture,
    compared: { before: "event-definition-0", after: "event-status" },
    onComparedChange: fn(),
    versions: { before: version("draft"), after: version("preferred") },
    retrying: false,
    onRetry: fn(),
  },
} satisfies Meta<typeof GlossaryCompareVersionsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async () => {
    const status = await screen.findByRole("rowheader", { name: /status.*Changed/i });
    await waitFor(() => expect(status).toBeVisible());
    await expect(status.closest("tr")).toHaveTextContent(/Draft.*Preferred/);
  },
};

export const Loading: Story = { args: { versions: undefined } };

export const NotLoaded: Story = {
  args: { versions: undefined, loadError: "The connection was lost." },
};
