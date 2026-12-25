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
import { useState } from "react";
import { fn } from "storybook/test";

import { ProjectSourceLocalePicker, ProjectTargetLocalesPicker } from "./project-locale-picker";

const meta = {
  title: "Packages/Projects/Editing projects/Project locale picker",
  component: ProjectTargetLocalesPicker,
  args: { value: ["fr-FR", "zu-ZA"], sourceLocale: "en-US", onChange: fn() },
} satisfies Meta<typeof ProjectTargetLocalesPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: function TargetLocalesStory(args) {
    const [value, setValue] = useState(args.value);
    return <ProjectTargetLocalesPicker {...args} value={value} onChange={setValue} />;
  },
};

export const NoneChosen: Story = {
  args: { value: [], error: "Select at least one valid target locale." },
};

/** The source locale can't change once the project has strings. */
export const SourceLocale: Story = {
  render: () => (
    <ProjectSourceLocalePicker
      value="en-US"
      onChange={fn()}
      disabled
      description="The source locale can't change, because the project has strings."
    />
  ),
};
