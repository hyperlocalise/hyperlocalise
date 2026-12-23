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
import { useState, type ComponentProps } from "react";

import { InputGroupButton } from "./input-group";
import { ExpandingSearchField, SearchField } from "./search-field";
import { Rows } from "./layout/rows";

type Props = Partial<ComponentProps<typeof SearchField>>;

function Demo({ value: initial = "", ...props }: Props) {
  const [value, setValue] = useState(initial);
  return (
    <SearchField
      label="Search files"
      placeholder="Search files"
      {...props}
      value={value}
      onValueChange={setValue}
    />
  );
}

function ExpandingDemo({ value: initial = "" }: { value?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <ExpandingSearchField
      label="Search terms"
      placeholder="Search terms"
      value={value}
      onValueChange={setValue}
    />
  );
}

const meta = {
  title: "UI/SearchField",
  component: SearchField,
  args: { value: "", onValueChange: () => {} },
} satisfies Meta<typeof SearchField>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Empty, filled, waiting for results, with a shortcut hint, and turned off. */
export const States: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <Demo />
      <Demo value="homepage" />
      <Demo value="homepage" pending />
      <Demo shortcut={["/"]} />
      <Demo value="homepage" disabled />
    </Rows>
  ),
};

/** `compact` is the round field of list toolbars. */
export const Sizes: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <Demo size="default" width="large" value="default" />
      <Demo size="sm" width="medium" value="sm" />
      <Demo size="compact" width="small" value="compact" />
    </Rows>
  ),
};

/** When people press a button to search, instead of results following the text. */
export const WithAction: Story = {
  render: () => (
    <Demo value="checkout" action={<InputGroupButton type="submit">Search</InputGroupButton>} />
  ),
};

/** `plain` sits at the top of a popup that has its own border. */
export const Plain: Story = {
  render: () => (
    <div className="w-72 rounded-xl border border-border">
      <Demo variant="plain" />
    </div>
  ),
};

/** Takes the space of a button until someone needs it. */
export const Expanding: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <ExpandingDemo />
      <ExpandingDemo value="invoice" />
    </Rows>
  ),
};
