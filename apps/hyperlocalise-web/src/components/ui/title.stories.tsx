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
import { Rows } from "./layout/rows";
import {
  Title,
  TypographyBlockquote,
  TypographyH1,
  TypographyH2,
  TypographyH3,
  TypographyH4,
  typographyTones,
  typographyWeights,
} from "./typography";

const meta = {
  title: "UI/Typography/Title",
  component: Title,
  tags: ["autodocs"],
  args: { children: "Review queue", tagName: "h2", typographyRole: "section-title" },
  argTypes: {
    children: { control: "text" },
    tagName: { control: "select", options: ["h1", "h2", "h3", "h4", "h5", "h6"] },
    typographyRole: {
      control: "select",
      options: [
        "display",
        "page-title",
        "section-title",
        "card-title",
        "group-title",
        "row-title",
        "label-title",
        "marketing-index",
        "marketing-page",
        "marketing-section",
        "marketing-subsection",
        "marketing-item",
      ],
    },
    size: { control: false },
    tone: { control: "select", options: typographyTones },
    weight: { control: "inline-radio", options: typographyWeights },
    visuallyHidden: { control: "boolean" },
  },
} satisfies Meta<typeof Title>;

export default meta;
type Story = StoryObj<typeof meta>;

const titleSizes = ["xlarge", "large", "medium", "small", "xsmall", "xxsmall"] as const;

/** Set the element for the outline of the page, and the role for how it looks. */
export const Default: Story = {};

/** What each role is for. */
export const Roles: Story = {
  render: () => (
    <Rows spacing="2u">
      <Title tagName="h1" typographyRole="page-title">
        Page title
      </Title>
      <Title tagName="h2" typographyRole="section-title">
        Section title
      </Title>
      <Title tagName="h3" typographyRole="card-title">
        Card title
      </Title>
      <Title tagName="h3" typographyRole="group-title">
        Group title
      </Title>
      <Title tagName="h3" typographyRole="label-title" tone="subtle">
        Label title
      </Title>
    </Rows>
  ),
};

/** For the marketing pages. They get smaller on a phone. */
export const MarketingRoles: Story = {
  render: () => (
    <Rows spacing="4u">
      <Title tagName="h1" typographyRole="marketing-index">
        Blog
      </Title>
      <Title tagName="h1" typographyRole="display">
        Talk with our team
      </Title>
      <Title tagName="h1" typographyRole="marketing-page">
        Launch a campaign in every language
      </Title>
      <Title tagName="h2" typographyRole="marketing-section">
        Why teams switch
      </Title>
      <Title tagName="h2" typographyRole="marketing-subsection">
        Compare the plans
      </Title>
      <Title tagName="h3" typographyRole="marketing-item">
        Translate your help center
      </Title>
    </Rows>
  ),
};

/** Sizes without a role are older and mostly for marketing pages. Use a role in the app. */
export const Sizes: Story = {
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

/** `lineClamp` cuts a long name off. */
export const LineClamp: Story = {
  render: () => (
    <Box maxWidth="form">
      <Title tagName="h2" typographyRole="section-title" lineClamp={1}>
        Marketing homepage and checkout strings for the spring release in twelve languages
      </Title>
    </Box>
  ),
};

export const RolesAtDesktopWidth: Story = {
  tags: ["!autodocs"],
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

export const RolesAtPhoneWidth: Story = {
  ...RolesAtDesktopWidth,
  globals: { viewport: { value: "narrow", isRotated: false } },
};

export const Wrappers: Story = {
  tags: ["!autodocs"],
  render: () => (
    <Rows spacing="2u">
      <TypographyH1>Localization dashboard</TypographyH1>
      <TypographyH2>Review queue</TypographyH2>
      <TypographyH3>Provider sync</TypographyH3>
      <TypographyH4>Glossary updates</TypographyH4>
    </Rows>
  ),
};

const rightToLeftSamples = [
  { lang: "ar", title: "مراجعة الترجمات", text: "تنتظر 186 جملة موافقة المراجع قبل الإصدار." },
  { lang: "he", title: "סקירת תרגומים", text: "186 מחרוזות ממתינות לאישור לפני הגרסה." },
];

/** Arabic and Hebrew use Google Sans, and Arabic letters stay joined at every Title size. */
export const ArabicAndHebrew: Story = {
  tags: ["!autodocs"],
  globals: { direction: "rtl" },
  render: () => (
    <div className="flex max-w-2xl flex-col gap-8">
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
    await expect(getComputedStyle(title).fontFamily).toMatch(/"?Google Sans"?(,|$)/);
  },
};
