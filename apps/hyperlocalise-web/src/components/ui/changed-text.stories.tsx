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
import { expect } from "storybook/test";

import { ChangedText } from "./changed-text";
import { DescriptionItem, DescriptionList } from "./description-list";
import { Rows } from "./layout/rows";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table";
import { Text } from "./typography";

const meta = {
  title: "UI/ChangedText",
  component: ChangedText,
  tags: ["autodocs"],
  args: {
    before: "Your cart is empty right now",
    after: "Your basket is empty",
    locale: "en",
  },
  render: (args) => (
    <Text>
      <ChangedText {...args} />
    </Text>
  ),
} satisfies Meta<typeof ChangedText>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Only the words that changed are marked, so a reviewer finds them without comparing two texts. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const removed = [...canvasElement.querySelectorAll("del")];
    const added = [...canvasElement.querySelectorAll("ins")];
    await expect(removed.map((mark) => mark.lastChild?.textContent)).toEqual([
      "cart",
      " right now",
    ]);
    await expect(added.map((mark) => mark.lastChild?.textContent)).toEqual(["basket"]);
    // Not by color alone.
    await expect(removed[0]).toHaveStyle({ textDecorationLine: "line-through" });
    await expect(added[0]).toHaveStyle({ textDecorationLine: "underline" });
  },
};

/** Texts with little or nothing in common show the old one, an arrow and the new one. */
export const Replaced: Story = {
  render: () => (
    <Rows spacing="1u">
      <Text>
        <ChangedText before="Draft" after="Approved" />
      </Text>
      <Text>
        <ChangedText before="Payment page" after="Button on the cart page" />
      </Text>
    </Rows>
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll("svg")).toHaveLength(2);
  },
};

/** Set `whole` for dates, numbers, statuses and lists. Half a date is hard to read. */
export const WholeValues: Story = {
  render: () => (
    <DescriptionList>
      <DescriptionItem label="Due">
        <ChangedText whole before="Dec 28, 2026" after="Dec 30, 2026" />
      </DescriptionItem>
      <DescriptionItem label="Languages">
        <ChangedText whole before="German and French" after="German, French and Arabic" />
      </DescriptionItem>
      <DescriptionItem label="Status">
        <ChangedText whole before="Not recommended" after="Preferred" />
      </DescriptionItem>
    </DescriptionList>
  ),
};

/** With nothing on one side, the whole text is added or removed. */
export const AddedOrRemoved: Story = {
  render: () => (
    <Rows spacing="1u">
      <Text>
        <ChangedText before={null} after="Your basket is empty" />
      </Text>
      <Text>
        <ChangedText before="Your basket is empty" after={null} />
      </Text>
    </Rows>
  ),
};

/** In a table with a column for each version, `show` marks each side in its own column. */
export const SideBySide: Story = {
  render: ({ before, after, locale }) => (
    <Table frame="outline">
      <TableHeader>
        <TableRow>
          <TableHead>Release 4</TableHead>
          <TableHead>Release 5</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell>
            <ChangedText show="before" before={before} after={after} locale={locale} />
          </TableCell>
          <TableCell>
            <ChangedText show="after" before={before} after={after} locale={locale} />
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  ),
  play: async ({ canvas }) => {
    const [before, after] = canvas.getAllByRole("cell");
    await expect(before.querySelector("ins")).toBeNull();
    await expect(after.querySelector("del")).toBeNull();
  },
};

/** Pass `locale`: Japanese and Thai have no spaces, and Arabic reads from the right. */
export const Languages: Story = {
  render: () => (
    <Rows spacing="1u">
      <Text lang="de">
        <ChangedText
          locale="de"
          before="Ihr Warenkorb ist momentan leer"
          after="Ihr Einkaufswagen ist leer"
        />
      </Text>
      <Text lang="ja">
        <ChangedText locale="ja" before="カートは空です" after="バスケットは空です" />
      </Text>
      <Text lang="ar" dir="rtl">
        <ChangedText locale="ar" before="عربة التسوق فارغة الآن" after="سلة التسوق فارغة" />
      </Text>
      <Text lang="ar" dir="rtl">
        <ChangedText locale="ar" before="مسودة" after="معتمد" />
      </Text>
    </Rows>
  ),
};
