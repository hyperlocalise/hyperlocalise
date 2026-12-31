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

import { ShowSpacesProvider } from "./hidden-character-marks";
import { ContentEditorMessagePreview } from "./message-preview";

const meta = {
  title: "Packages/Strings/Showing messages/Message Preview",
  component: ContentEditorMessagePreview,
  args: { message: "Hi {name}, your export is ready" },
} satisfies Meta<typeof ContentEditorMessagePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const GlossaryTerms: Story = {
  args: {
    message: "Open the dashboard to see your export",
    highlightTokens: ["Dashboard", "export"],
    highlightStatus: "glossary",
    highlightWholeTerm: true,
  },
};

/** Characters that look like a space, or like nothing, are always marked. Point at one for its name. */
export const HiddenCharacters: Story = {
  args: {
    message:
      "Walk 100\u00a0km at 20\u202f% off with {name}, zero\u200bwidth and\ta tab, Power\u00a0off now",
    highlightTokens: ["Power\u00a0off"],
    highlightStatus: "glossary",
  },
};

/** With "Spaces and line breaks" on in the editor's View menu. */
export const SpacesAndLineBreaks: Story = {
  args: { message: "Two  spaces, 100\u00a0km \nand a second line with {name}" },
  decorators: [
    (Story) => (
      <ShowSpacesProvider value>
        <Story />
      </ShowSpacesProvider>
    ),
  ],
};

export const QaProblem: Story = {
  args: {
    message: "Öffne das Dashbord",
    highlightTokens: ["Dashbord"],
    highlightStatus: "fail",
  },
};

export const Markdown: Story = {
  args: { message: "Read [our guide](https://example.com/guide) **before** you start" },
};
