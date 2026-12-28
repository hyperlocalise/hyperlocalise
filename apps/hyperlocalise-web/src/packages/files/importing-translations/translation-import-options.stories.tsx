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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import type {
  TranslationImportProtections,
  TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { TranslationImportOptions } from "./translation-import-options";

const meta = {
  title: "Packages/Files/Importing translations/Import options",
  component: TranslationImportOptions,
  tags: ["autodocs"],
  args: {
    status: "needs_review",
    protections: { allowEqualToSource: false, overwriteApproved: false },
    onStatusChange: () => undefined,
    onProtectionsChange: () => undefined,
  },
  render: function Options(args) {
    const [status, setStatus] = useState<TranslationImportStatus>(args.status);
    const [protections, setProtections] = useState<TranslationImportProtections>(args.protections);
    return (
      <TranslationImportOptions
        {...args}
        status={status}
        onStatusChange={setStatus}
        protections={protections}
        onProtectionsChange={setProtections}
      />
    );
  },
} satisfies Meta<typeof TranslationImportOptions>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const EverythingReplaced: Story = {
  args: {
    status: "approved",
    protections: { allowEqualToSource: true, overwriteApproved: true },
  },
};

/** They can't approve, so they are told what happens instead. */
export const CannotApprove: Story = { args: { canApprove: false } };

export const Disabled: Story = { args: { disabled: true } };
