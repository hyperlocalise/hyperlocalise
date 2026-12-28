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
import { fn } from "storybook/test";

import { createStarterSrxDocument } from "@/lib/i18n/srx/srx-document";

import { SrxEditor } from "./srx-editor";

const meta = {
  title: "Packages/Files/Changing files/SRX Editor",
  component: SrxEditor,
  parameters: { layout: "padded" },
  args: { model: createStarterSrxDocument(), onChange: fn() },
  render: function Example({ model: savedModel, ...args }) {
    const [model, setModel] = useState(savedModel);
    return <SrxEditor {...args} model={model} onChange={setModel} />;
  },
} satisfies Meta<typeof SrxEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const StarterRules: Story = {};
export const Disabled: Story = { args: { disabled: true } };
