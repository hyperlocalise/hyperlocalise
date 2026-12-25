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

import { FailureNotice } from "@/components/ui/failure-notice";

import { StyleGuideSettings } from "./style-guide-settings";

const meta = {
  title: "Packages/Projects/Editing project settings/Style guide",
  component: StyleGuideSettings,
  args: {
    values: {
      name: "Mobile app",
      identifier: "MOB",
      description: "Screens, push messages and store texts of the app.",
      translationContext: "Friendly and short. Say **you**, never *the user*.",
      sourceLocale: "en-US",
      targetLocales: ["de-DE", "ja-JP", "ar"],
    },
    errors: {},
    isSaving: false,
    isDirty: true,
    done: null,
    failure: null,
    onChange: fn(),
    onSubmit: fn((event) => event.preventDefault()),
  },
} satisfies Meta<typeof StyleGuideSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const SaveFailed: Story = {
  args: {
    failure: (
      <FailureNotice
        title="Couldn't save the project settings"
        reason="Only project managers can change them."
      />
    ),
  },
};
