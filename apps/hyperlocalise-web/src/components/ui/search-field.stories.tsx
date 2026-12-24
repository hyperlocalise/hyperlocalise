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
import { expect, waitFor } from "storybook/test";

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
  tags: ["autodocs"],
  args: {
    label: "Search files",
    placeholder: "Search files",
    value: "",
    onValueChange: () => {},
    variant: "outline",
    pending: false,
    disabled: false,
  },
  argTypes: {
    size: { control: "inline-radio", options: ["compact", "sm", "default"] },
    value: { control: false },
    action: { control: false },
  },
} satisfies Meta<typeof SearchField>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Finds things in a list on the page. Escape or the button at the end empties it. */
export const Default: Story = {
  render: (args) => <Demo {...args} />,
  play: async ({ canvas, userEvent }) => {
    const search = canvas.getByRole("searchbox", { name: "Search files" });
    await userEvent.type(search, "homepage");
    await expect(search).toHaveValue("homepage");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(search).toHaveValue(""));
  },
};

/** Empty, filled, waiting for results, with a shortcut hint, and turned off. */
export const States: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <Demo />
      <Demo value="homepage" />
      <Demo value="homepage" pending />
      <Demo pageSearch />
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
