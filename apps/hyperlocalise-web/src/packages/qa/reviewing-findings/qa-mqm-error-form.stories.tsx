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

import { Rows } from "@/components/ui/layout/rows";

import { QaMqmErrorForm, QaMqmSelectableText, useQaMqmSpanSelection } from "./qa-mqm-error-form";

const meta = {
  title: "Packages/QA/Reviewing findings/QA MQM Error Form",
  component: QaMqmErrorForm,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    mode: "annotate",
    targetText: "Bonjour le monde",
    pending: false,
    onSubmit: fn(),
    onCancel: fn(),
  },
} satisfies Meta<typeof QaMqmErrorForm>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A reviewer marks an error that no check found. */
export const MarkError: Story = {};

/** A reviewer changes what kind of error a check found. */
export const Classify: Story = {
  args: {
    mode: "classify",
    initial: { dimension: "terminology", severity: "major" },
    onReset: fn(),
  },
};

/** The translation is on the page already, so people select the words there. */
export const TextOnPage: Story = {
  render: function Render(args) {
    const selection = useQaMqmSpanSelection(args.targetText);
    return (
      <Rows spacing="2u">
        <QaMqmSelectableText text={args.targetText} selection={selection} />
        <QaMqmErrorForm {...args} selection={selection} />
      </Rows>
    );
  },
};
