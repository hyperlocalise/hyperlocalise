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

import { Rows } from "@/components/ui/layout/rows";

import { failedSample, finishedStrings, passedSample } from "./sample.fixture";
import { RiskyNote, SampleErrorLine, SampleTranslation } from "./sample-string-text";
import { SampleScore } from "./sample-text";

const meta = {
  title: "Packages/QA/Checking samples/Parts",
  component: SampleScore,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { result: failedSample },
} satisfies Meta<typeof SampleScore>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The score with what it rests on. */
export const Score: Story = {};
export const PassedScore: Story = { args: { result: passedSample } };

const withError = finishedStrings.find((string) => string.errors.length > 0)!;

/** A translation with its error, as the checking page and the list show it. */
export const StringWithError: Story = {
  render: () => (
    <Rows spacing="1u">
      <SampleTranslation string={withError} locale="de-DE" />
      <SampleErrorLine
        target={withError.target}
        locale="de-DE"
        error={withError.errors[0]!}
        onRemove={() => {}}
      />
      <RiskyNote estimate={47} />
    </Rows>
  ),
};
