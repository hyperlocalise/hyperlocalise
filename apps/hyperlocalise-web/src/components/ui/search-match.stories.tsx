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

import { Rows } from "./layout/rows";
import { SearchMatch, SearchMatchProvider } from "./search-match";
import { phraseMatcher, wordsMatcher } from "./search-match-ranges";
import { Text } from "./typography";

const meta = {
  title: "UI/Search Match",
  component: SearchMatch,
  tags: ["autodocs"],
  args: { text: "Send this file for review" },
  decorators: [
    (Story) => (
      <SearchMatchProvider matcher={phraseMatcher("review")}>
        <Story />
      </SearchMatchProvider>
    ),
  ],
} satisfies Meta<typeof SearchMatch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("review")).toHaveAttribute("data-slot", "search-match");
  },
};

/** Names match every word, in any order. */
export const Words: Story = {
  render: () => (
    <SearchMatchProvider matcher={wordsMatcher("spring app")}>
      <Rows spacing="1u">
        <Text>
          <SearchMatch text="App texts for the spring release" />
        </Text>
        <Text tone="subtle" size="small">
          <SearchMatch text="Spring campaign, mobile app" />
        </Text>
      </Rows>
    </SearchMatchProvider>
  ),
};

/** Letters that belong together stay together, and a match can go over two lines. */
export const Scripts: Story = {
  render: () => (
    <Rows spacing="1u">
      {(
        [
          ["ar", "راجع", "راجع الترجمة ثم راجعها مرة أخرى"],
          ["ja", "確認", "翻訳を確認してから送信してください"],
          ["th", "ตรวจ", "ตรวจสอบคำแปลก่อนส่ง"],
          [
            "de",
            "Übersetzungen prüfen",
            "Bitte alle neuen Übersetzungen prüfen, bevor sie live gehen",
          ],
        ] as const
      ).map(([lang, query, text]) => (
        <SearchMatchProvider key={lang} matcher={phraseMatcher(query)}>
          <Text dir="auto" lang={lang}>
            <SearchMatch text={text} />
          </Text>
        </SearchMatchProvider>
      ))}
    </Rows>
  ),
};
