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
import { fn } from "storybook/test";

import { deliveryFixture } from "./distribution-delivery.fixture";
import { LanguageMapping } from "./language-mapping";

const meta = {
  title: "Packages/Releases/Delivering languages/Mapping",
  component: LanguageMapping,
  args: {
    delivery: deliveryFixture,
    canEdit: true,
    onBack: fn(),
    onOpenSettings: fn(),
    onReview: fn(),
    onSaveRule: fn(async () => deliveryFixture),
    onRemoveRule: fn(async () => deliveryFixture),
  },
} satisfies Meta<typeof LanguageMapping>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NoRules: Story = {
  args: {
    delivery: {
      ...deliveryFixture,
      live: null,
      next: { ...deliveryFixture.next, languageMapping: {} },
      mappings: [],
      exportCodes: [],
    },
  },
};

/** A rule for a language that is gone blocks the next release. */
export const Unmatched: Story = {
  args: {
    delivery: {
      ...deliveryFixture,
      mappings: [{ ...deliveryFixture.mappings[0]!, target: "pt-BR", status: "unmatched" }],
      removedMappings: [{ alias: "ain", target: "ja-JP" }],
    },
  },
};

export const ReadOnly: Story = { args: { canEdit: false } };
