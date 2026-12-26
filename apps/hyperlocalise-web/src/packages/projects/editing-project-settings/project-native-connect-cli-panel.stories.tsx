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

import { ProjectNativeConnectCliPanel } from "./project-native-connect-cli-panel";

const meta = {
  title: "Packages/Projects/Editing project settings/Command line",
  component: ProjectNativeConnectCliPanel,
  args: {
    projectId: "project_1",
    sourceLocale: "en-US",
    targetLocales: ["de-DE", "ja-JP"],
    apiKeysLink: <a href="#api-keys" />,
  },
} satisfies Meta<typeof ProjectNativeConnectCliPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The config needs languages, so it gets examples. */
export const WithoutLanguages: Story = { args: { sourceLocale: null, targetLocales: [] } };
