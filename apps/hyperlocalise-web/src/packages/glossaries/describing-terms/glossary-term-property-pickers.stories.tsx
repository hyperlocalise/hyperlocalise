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
import { expect, screen, waitFor } from "storybook/test";

import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { Rows } from "@/components/ui/layout/rows";
import { glossaryTermStatusValues } from "@/lib/glossary/glossary-term-properties";

import {
  GenderDisplay,
  GenderPicker,
  GlossaryTermMetadataFields,
  PartOfSpeechDisplay,
  PartOfSpeechPicker,
  StatusLabel,
  TermStatusIcon,
  TermTypeDisplay,
  TermTypePicker,
  type GlossaryTermMetadataDraft,
} from "./glossary-term-property-pickers";

function Fields() {
  const [value, setValue] = useState<GlossaryTermMetadataDraft>({
    partOfSpeech: "",
    gender: null,
    termType: null,
    status: "draft",
  });
  return <GlossaryTermMetadataFields value={value} onChange={setValue} />;
}

const meta = {
  title: "Packages/Glossaries/Describing terms/Term properties",
  parameters: { layout: "centered" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** All properties of a new term, in one row. */
export const AllFields: Story = {
  render: () => <Fields />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Part of speech: not set" }));
    await userEvent.click(await screen.findByRole("option", { name: "Proper noun" }));
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Part of speech: Proper noun" })).toBeVisible(),
    );
  },
};

export const Pickers: Story = {
  render: () => (
    <Rows spacing="1u">
      <PartOfSpeechPicker value="noun" onValueChange={() => {}} />
      <GenderPicker value="feminine" onValueChange={() => {}} />
      <TermTypePicker value="abbreviation" onValueChange={() => {}} />
    </Rows>
  ),
};

/** For people who can't edit the term. A dash stands for a property that is not set. */
export const ReadOnly: Story = {
  render: () => (
    <DescriptionList>
      <DescriptionItem label="Part of speech">
        <PartOfSpeechDisplay value="noun" />
      </DescriptionItem>
      <DescriptionItem label="Gender">
        <GenderDisplay value="feminine" />
      </DescriptionItem>
      <DescriptionItem label="Type">
        <TermTypeDisplay value={null} />
      </DescriptionItem>
    </DescriptionList>
  ),
};

export const Statuses: Story = {
  render: () => (
    <Rows spacing="1u">
      {glossaryTermStatusValues.map((status) => (
        <StatusLabel key={status} status={status} />
      ))}
      <TermStatusIcon status="preferred" className="size-6" />
    </Rows>
  ),
};
