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
import { expect, waitFor } from "storybook/test";

import { Box } from "./layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "./layout/rows";
import {
  Text,
  Title,
  TypographyBlockquote,
  TypographyH1,
  TypographyH2,
  TypographyH3,
  TypographyH4,
  TypographyInlineCode,
  TypographyLarge,
  TypographyLead,
  TypographyMuted,
  TypographyP,
  TypographySmall,
  typographyTones,
} from "./typography";

const meta = {
  title: "UI/Typography",
  component: Text,
} satisfies Meta<typeof Text>;

export default meta;
type Story = StoryObj<typeof meta>;

const textSizes = ["xxlarge", "xlarge", "large", "medium", "small", "xsmall", "xxsmall"] as const;
const titleSizes = ["xlarge", "large", "medium", "small", "xsmall", "xxsmall"] as const;

export const Overview: Story = {
  render: () => (
    <Rows spacing="2u">
      <Title size="xlarge">Localization dashboard</Title>
      <Title size="large">Review queue</Title>
      <Title size="medium">Provider sync</Title>
      <Title size="small">Glossary updates</Title>
      <Text size="xlarge" tone="subtle">
        Ship consistent translations with fewer manual handoffs.
      </Text>
      <Text>
        Use <TypographyInlineCode>provider.sync()</TypographyInlineCode> to refresh source strings.
      </Text>
      <TypographyBlockquote>Preserve product names and ICU placeholders.</TypographyBlockquote>
      <Text size="large" weight="bold">
        Large emphasis text
      </Text>
      <Text size="small" weight="medium">
        Small supporting text
      </Text>
      <Text size="small" tone="subtle">
        Muted metadata and timestamps
      </Text>
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Localization dashboard")).toBeInTheDocument();
    await expect(canvas.getByText("Muted metadata and timestamps")).toBeInTheDocument();
  },
};

export const TextSizes: Story = {
  render: () => (
    <Rows spacing="1u">
      {textSizes.map((size) => (
        <Text key={size} size={size}>
          Text {size}
        </Text>
      ))}
    </Rows>
  ),
};

export const TitleSizes: Story = {
  render: () => (
    <Rows spacing="2u">
      {titleSizes.map((size) => (
        <Title key={size} size={size}>
          Title {size}
        </Title>
      ))}
    </Rows>
  ),
};

export const TitleRoles: Story = {
  parameters: {
    viewport: {
      options: {
        narrow: { name: "Narrow", styles: { width: "375px", height: "720px" } },
        wide: { name: "Wide", styles: { width: "1280px", height: "800px" } },
      },
    },
  },
  globals: { viewport: { value: "wide", isRotated: false } },
  render: () => (
    <Rows spacing="4u">
      <div>
        <Title tagName="h1" typographyRole="page-title">
          Localization dashboard
        </Title>
        <Title tagName="h2" typographyRole="section-title">
          Review queue
        </Title>
        <Title tagName="h3" typographyRole="label-title" tone="subtle">
          Source text
        </Title>
        <Title tagName="h3" typographyRole="card-title">
          Glossary updates
        </Title>
      </div>
      <Title tagName="h2" typographyRole="display">
        Ship globally
      </Title>
    </Rows>
  ),
  play: async ({ canvas }) => {
    const pageTitle = canvas.getByRole("heading", { name: "Localization dashboard", level: 1 });
    const sectionTitle = canvas.getByRole("heading", { name: "Review queue", level: 2 });
    const cardTitle = canvas.getByRole("heading", { name: "Glossary updates", level: 3 });
    const displayTitle = canvas.getByRole("heading", { name: "Ship globally", level: 2 });
    const wide = window.matchMedia("(min-width: 48rem)").matches;

    await expect(pageTitle).toHaveStyle({ fontSize: "24px" });
    await expect(sectionTitle).toHaveStyle({ fontSize: "18px" });
    await expect(cardTitle).toHaveStyle({ fontSize: "16px" });
    await expect(displayTitle).toHaveStyle({ fontSize: wide ? "60px" : "30px" });
  },
};

export const TitleRolesNarrow: Story = {
  ...TitleRoles,
  globals: { viewport: { value: "narrow", isRotated: false } },
};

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

export const AlignmentAndClamp: Story = {
  render: () => (
    <Rows spacing="3u">
      <Rows spacing="1u">
        <Text alignment="start">Aligned start</Text>
        <Text alignment="center">Aligned center</Text>
        <Text alignment="end">Aligned end</Text>
      </Rows>
      <Box width="full">
        <Title size="small" lineClamp={1}>
          This title truncates to a single line instead of wrapping onto the next row.
        </Title>
        <Text lineClamp={2}>
          This paragraph clamps after two lines. Teams use it for filenames, activity previews, and
          other copy that must stay compact without a one-off className.
        </Text>
      </Box>
      <Text wrapStyle="balance">Balanced wrapping for headings and short marketing sentences.</Text>
      <Text capitalization="uppercase" size="small" weight="medium">
        Uppercase label
      </Text>
      <Text capitalization="label" size="xsmall" weight="medium" tone="subtle">
        Group label
      </Text>
      <Text size="small" preserveWhitespace>
        {"First line of a source string\nSecond line of the same string"}
      </Text>
    </Rows>
  ),
};

export const Wrappers: Story = {
  render: () => (
    <div className="flex max-w-3xl flex-col gap-4 p-6">
      <TypographyH1>Localization dashboard</TypographyH1>
      <TypographyH2>Review queue</TypographyH2>
      <TypographyH3>Provider sync</TypographyH3>
      <TypographyH4>Glossary updates</TypographyH4>
      <TypographyLead>Ship consistent translations with fewer manual handoffs.</TypographyLead>
      <TypographyP>
        Use <TypographyInlineCode>provider.sync()</TypographyInlineCode> to refresh source strings.
      </TypographyP>
      <TypographyBlockquote>Preserve product names and ICU placeholders.</TypographyBlockquote>
      <TypographyLarge>Large emphasis text</TypographyLarge>
      <TypographySmall>Small supporting text</TypographySmall>
      <TypographyMuted>Muted metadata and timestamps</TypographyMuted>
    </div>
  ),
};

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

export const FontNumbersAndBreaks: Story = {
  render: () => (
    <Box maxWidth="form">
      <Rows spacing="1u">
        <Text font="mono" size="small">
          checkout.pay_button
        </Text>
        <Text numeric="tabular" size="small">
          1,111,111 words
        </Text>
        <Text numeric="tabular" size="small">
          8,888,888 words
        </Text>
        <Text size="xxsmall" weight="medium">
          Micro text
        </Text>
        <div className="w-40">
          <Text breakBehavior="all" font="mono" size="xsmall">
            3f786850e387550fdab836ed7e6dc881de23001b
          </Text>
          <Text breakBehavior="word" size="small">
            minh.nguyen.localization.manager@example-company.com
          </Text>
        </div>
      </Rows>
    </Box>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Micro text")).toHaveStyle({
      fontSize: "11px",
      lineHeight: "16px",
    });
    const hash = canvas.getByText(/^3f786850/);
    await expect(hash.scrollWidth).toBeLessThanOrEqual(hash.clientWidth);
  },
};

const rightToLeftSamples = [
  { lang: "ar", title: "مراجعة الترجمات", text: "تنتظر 186 جملة موافقة المراجع قبل الإصدار." },
  { lang: "he", title: "סקירת תרגומים", text: "186 מחרוזות ממתינות לאישור לפני הגרסה." },
];

/** Arabic and Hebrew use Google Sans, and Arabic letters stay joined at every Title size. */
export const ArabicAndHebrew: Story = {
  globals: { direction: "rtl" },
  render: () => (
    <div className="flex max-w-2xl flex-col gap-8 p-6">
      {rightToLeftSamples.map(({ lang, title, text }) => (
        <div key={lang} lang={lang} className="flex flex-col gap-3">
          <Title>{title}</Title>
          <TypographyBlockquote>{text}</TypographyBlockquote>
        </div>
      ))}
    </div>
  ),
  play: async ({ canvas }) => {
    const title = canvas.getByText("مراجعة الترجمات");
    await waitFor(() => expect(getComputedStyle(title).letterSpacing).toBe("normal"));
    await expect(getComputedStyle(title).fontFamily).toMatch(/^"?Google Sans"?,/);
  },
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
