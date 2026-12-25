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
import type { CSSProperties } from "react";
import { expect } from "storybook/test";

import { Box } from "./layout/box";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import {
  Text,
  TypographyBlockquote,
  TypographyInlineCode,
  TypographyLarge,
  TypographyLead,
  TypographyMuted,
  TypographyP,
  TypographySmall,
  typographyAlignments,
  typographyBreaks,
  typographyCapitalizations,
  typographyFlexSizes,
  typographyNumerics,
  typographySizes,
  typographyTones,
  typographyWeights,
  typographyWrapStyles,
} from "./typography";

const meta = {
  title: "UI/Typography/Text",
  component: Text,
  subcomponents: { TypographyInlineCode, TypographyBlockquote },
  tags: ["autodocs"],
  args: {
    children: "Ship consistent translations with fewer manual handoffs.",
    size: "medium",
    tone: "content",
    weight: "regular",
  },
  argTypes: {
    children: { control: "text" },
    size: { control: "select", options: [...typographySizes, "inherit", "editor"] },
    tone: { control: "select", options: typographyTones },
    weight: { control: "inline-radio", options: typographyWeights },
    alignment: { control: "inline-radio", options: typographyAlignments },
    breakBehavior: { control: "inline-radio", options: typographyBreaks },
    capitalization: { control: "inline-radio", options: typographyCapitalizations },
    flexSize: { control: "inline-radio", options: typographyFlexSizes },
    numeric: { control: "inline-radio", options: typographyNumerics },
    maxWidth: { control: "text" },
    wrapStyle: { control: "inline-radio", options: typographyWrapStyles },
  },
} satisfies Meta<typeof Text>;

export default meta;
type Story = StoryObj<typeof meta>;

/** `small` is the usual size inside the app, and `medium` suits longer reading. */
export const Default: Story = {};

/** Each size has its own line height. */
export const Sizes: Story = {
  render: () => (
    <Rows spacing="1u">
      {typographySizes.map((size) => (
        <Text key={size} size={size}>
          Text {size}
        </Text>
      ))}
    </Rows>
  ),
};

/** `subtle` is for details beside the main text. The others say what a message means. */
export const Tones: Story = {
  render: () => (
    <Rows spacing="1u">
      {typographyTones.map((tone) => (
        <Text key={tone} tone={tone}>
          Tone {tone}
        </Text>
      ))}
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Tone critical")).toBeInTheDocument();
    await expect(canvas.getByText("Tone subtle")).toBeInTheDocument();
  },
};

/** `lineClamp` cuts long text off after a number of lines. */
export const LineClamp: Story = {
  render: () => (
    <Box maxWidth="form">
      <Rows spacing="2u">
        <Text size="small" lineClamp={1}>
          Teams use one line for file names, activity previews and other text that must stay compact
          in a list.
        </Text>
        <Text size="small" lineClamp={2}>
          Two lines suit a description under a title. Teams use it for projects, glossaries and
          other things that people compare in a grid of cards, where every card should have about
          the same height.
        </Text>
      </Rows>
    </Box>
  ),
};

/** Set `maxWidth` on long copy, so its lines stay short enough to read. */
export const LineLength: Story = {
  render: () => (
    <Text size="small" tone="subtle" maxWidth="36rem">
      Translators see the glossary, the screenshots and the last approved translation beside each
      string, so they can decide without leaving the editor. Reviewers see the same, with the
      changes since their last visit.
    </Text>
  ),
};

/** Crosses out what no longer counts, such as a check that somebody fixed or ignored. */
export const CrossedOut: Story = {
  render: () => (
    <Text size="small" tone="subtle" decoration="line-through">
      Missing placeholder
    </Text>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Missing placeholder")).toHaveStyle({
      textDecorationLine: "line-through",
    });
  },
};

/** `editor` follows the text size that the translator chose, for source and target text. */
export const EditorSize: Story = {
  args: { size: "editor", children: "Bản dịch đã sẵn sàng để xem lại." },
  decorators: [
    (Story) => (
      <div
        style={{ "--editor-font-size": "18px", "--editor-line-height": "26px" } as CSSProperties}
      >
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Bản dịch/)).toHaveStyle({
      fontSize: "18px",
      lineHeight: "26px",
    });
  },
};

/** Next to other things, `grow` takes the free space and `minWidth="0"` lets the text be cut off. */
export const InARow: Story = {
  render: () => (
    <div className="w-64">
      <Row spacing="1u" alignY="center">
        <Text flexSize="grow" lineClamp={1} minWidth="0" size="small">
          marketing-homepage-hero-headline.json
        </Text>
        <Text flexSize="fixed" numeric="tabular" size="xsmall" tone="subtle">
          128 words
        </Text>
      </Row>
    </div>
  ),
};

/** Text inside other text keeps its size and changes only what it sets. */
export const InheritedSize: Story = {
  render: () => (
    <Text size="small" tone="subtle">
      Assigned to{" "}
      <Text tagName="span" size="inherit" weight="semibold" tone="content">
        Localization team
      </Text>
    </Text>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Localization team")).toHaveStyle({
      fontSize: "14px",
      fontWeight: "600",
    });
  },
};

/** Code, keys, IDs and file paths. Inside a sentence, use `TypographyInlineCode`. */
export const Code: Story = {
  render: () => (
    <Rows spacing="1u">
      <Text font="mono" size="small">
        checkout.pay_button
      </Text>
      <Text size="small">
        Use <TypographyInlineCode>provider.sync()</TypographyInlineCode> to refresh source strings.
      </Text>
    </Rows>
  ),
};

/** `numeric="tabular"` lines up digits, so a number does not shift as it changes. */
export const Numbers: Story = {
  render: () => (
    <Rows spacing="0.5u">
      <Text numeric="tabular" size="small">
        1,111,111 words
      </Text>
      <Text numeric="tabular" size="small">
        8,888,888 words
      </Text>
    </Rows>
  ),
};

/** `breakBehavior` lets a hash or an email address wrap in a narrow place. */
export const LongWords: Story = {
  render: () => (
    <div className="w-40">
      <Text breakBehavior="all" font="mono" size="xsmall">
        3f786850e387550fdab836ed7e6dc881de23001b
      </Text>
      <Text breakBehavior="word" size="small">
        mina.chen.localization.manager@example-company.com
      </Text>
    </div>
  ),
  play: async ({ canvas }) => {
    const hash = canvas.getByText(/^3f786850/);
    await expect(hash.scrollWidth).toBeLessThanOrEqual(hash.clientWidth);
  },
};

/** `capitalization="label"` is for the name of a small group. */
export const GroupLabel: Story = {
  args: {
    children: "Group label",
    capitalization: "label",
    size: "xsmall",
    weight: "medium",
    tone: "subtle",
  },
};

/** `preserveWhitespace` keeps the line breaks of text from people or files. */
export const PreservedLineBreaks: Story = {
  args: {
    children: "First line of a source string\nSecond line of the same string",
    size: "small",
    preserveWhitespace: true,
  },
};

/** `loose` gives a passage more air, and `snug` and `none` suit labels. */
export const LineHeight: Story = {
  render: () => (
    <Box maxWidth="form">
      <Rows spacing="2u">
        {(["none", "snug", undefined, "relaxed", "loose"] as const).map((lineHeight) => (
          <Text key={lineHeight ?? "default"} lineHeight={lineHeight} size="small">
            Translators see this note next to the string, so keep it short and say where the text
            appears, who reads it and what must stay in English.
          </Text>
        ))}
      </Rows>
    </Box>
  ),
};

/** `TypographyBlockquote` sets a passage apart. */
export const Quote: Story = {
  render: () => (
    <TypographyBlockquote>Preserve product names and ICU placeholders.</TypographyBlockquote>
  ),
};

export const Wrappers: Story = {
  tags: ["!autodocs"],
  render: () => (
    <Rows spacing="2u">
      <TypographyLead>Ship consistent translations with fewer manual handoffs.</TypographyLead>
      <TypographyP>Refresh source strings before you translate.</TypographyP>
      <TypographyLarge>Large emphasis text</TypographyLarge>
      <TypographySmall>Small supporting text</TypographySmall>
      <TypographyMuted>Muted metadata and timestamps</TypographyMuted>
    </Rows>
  ),
};

const scriptSamples = [
  { lang: "de", text: "Bestellübersicht prüfen" },
  { lang: "vi", text: "Ổ đĩa và Ấn phẩm đã sẵn sàng" },
  { lang: "ru", text: "Проверьте заказ" },
  { lang: "th", text: "ตรวจสอบคำสั่งซื้อที่นี่" },
  { lang: "ar", text: "راجِع طلبك" },
  { lang: "hi", text: "अपने ऑर्डर की समीक्षा करें" },
  { lang: "ja", text: "ご注文内容の確認" },
  { lang: "ko", text: "주문 내용을 확인하세요" },
];

/**
 * Set `lang` on text in another language than the page. Tall and detailed scripts then get one
 * pixel more in the two smallest sizes, and no slant.
 */
export const EveryScript: Story = {
  render: () => (
    <Rows spacing="1.5u">
      {scriptSamples.map(({ lang, text }) => (
        <Row key={lang} spacing="3u" alignY="baseline">
          <Text size="small" lang={lang}>
            {text}
          </Text>
          <Text size="xsmall" lang={lang} data-testid={`${lang}-label`}>
            {text}
          </Text>
          <Text size="xxsmall" lang={lang}>
            {text}
          </Text>
        </Row>
      ))}
    </Rows>
  ),
  play: async ({ canvas }) => {
    for (const lang of ["de", "vi", "ru"]) {
      await expect(canvas.getByTestId(`${lang}-label`)).toHaveStyle({
        fontSize: "12px",
        lineHeight: "16px",
      });
    }
    for (const lang of ["th", "ar", "hi", "ja", "ko"]) {
      await expect(canvas.getByTestId(`${lang}-label`)).toHaveStyle({
        fontSize: "13px",
        lineHeight: "18px",
      });
    }
    await expect(canvas.getByTestId("ko-label")).toHaveStyle({ wordBreak: "keep-all" });
  },
};

/** Text on one line is cut at its end only, so the marks above and below its letters stay. */
export const CutOffKeepsMarks: Story = {
  render: () => (
          <div style={{ width: 96 }}>
        {scriptSamples.map(({ lang, text }) => (
          <Row key={lang} spacing="0">
            <Text size="small" lang={lang} lineClamp={1} data-testid={lang}>
              {text} {text}
            </Text>
          </Row>
        ))}
      </div>
  ),
  play: async ({ canvas }) => {
    for (const { lang } of scriptSamples) {
      const text = canvas.getByTestId(lang);
      await expect(text).toHaveStyle({ overflowX: "clip", overflowY: "visible" });
      await expect(text.clientWidth).toBeLessThanOrEqual(96);
      // How `Tooltip whenTruncated` finds out that text is cut.
      await expect(text.scrollWidth).toBeGreaterThan(text.clientWidth);
    }
  },
};
