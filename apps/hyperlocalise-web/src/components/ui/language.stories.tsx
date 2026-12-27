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
import { expect, within } from "storybook/test";

import { Badge } from "./badge";
import { Language, LanguageFlag, LanguageList, LanguageRoute } from "./language";
import { Rows } from "./layout/rows";
import { Row } from "./layout/row";
import { Column } from "./layout/column";
import { Text } from "./typography";

const MANY = ["de-DE", "ja-JP", "fr-FR", "es-ES", "pt-BR", "ko-KR", "it-IT", "nl-NL"];

const meta = {
  title: "UI/Language",
  component: Language,
  subcomponents: { LanguageList, LanguageRoute, LanguageFlag },
  tags: ["autodocs"],
  args: { locale: "de-DE", show: "full" },
  argTypes: { show: { control: "inline-radio", options: ["full", "name", "code"] } },
} satisfies Meta<typeof Language>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The flag is found first, the name is read, and the code settles which variant it is. */
export const Default: Story = {};

/** `name` is for running text. `code` is for narrow columns, with the name on hover. */
export const Forms: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <Language locale="fr-CA" />
      <Language locale="fr-CA" show="name" />
      <Language locale="fr-CA" show="code" />
    </Rows>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByText("French (Canada)")).toHaveLength(3);
  },
};

/**
 * Arabic, Catalan and Latin American Spanish belong to no single country, so a flag would be a wrong
 * guess. They get their letters in a color of their own. A country in the code brings its flag back.
 */
export const WithoutACountry: Story = {
  render: () => (
    <Rows spacing="1.5u">
      {["ar", "ar-EG", "ca", "es-419", "cy", "zh-Hant", "zh-TW"].map((locale) => (
        <Language key={locale} locale={locale} />
      ))}
    </Rows>
  ),
};

/** The text around it sets the size, weight and color. */
export const InOtherText: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <Text size="xsmall" tone="subtle">
        home.json · <Language locale="ja-JP" show="name" /> · 12 strings
      </Text>
      <Row spacing="1u">
        <Badge intent="neutral" appearance="muted">
          <Language locale="ko-KR" show="code" />
        </Badge>
      </Row>
    </Rows>
  ),
};

/** With a `limit`, the rest are one hover away. */
export const List: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <LanguageList locales={MANY} />
      <LanguageList locales={MANY} limit={3} />
      <LanguageList locales={MANY} show="code" limit={3} />
      <LanguageList locales={[]} empty="All languages" />
    </Rows>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByText("and 5 more languages")).toHaveLength(2);
  },
};

/** In a column of a table: the chips slide under each other as it gets narrow. */
export const Collapses: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <Row spacing="0">
        <Column width="18rem">
          <LanguageList locales={MANY} collapses />
        </Column>
      </Row>
      <Row spacing="0">
        <Column width="12rem">
          <LanguageList locales={MANY} collapses />
        </Column>
      </Row>
      <Row spacing="0">
        <Column width="8rem">
          <LanguageList locales={["zh-Hant-TW", "sr-Latn-RS"]} collapses />
        </Column>
      </Row>
    </Rows>
  ),
};

/** From the source to what it is translated into. The arrow turns around in right to left. */
export const Route: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <LanguageRoute source="en-US" targets={["de-DE"]} />
      <LanguageRoute source="en-US" targets={MANY} show="code" limit={2} />
    </Rows>
  ),
};

/** In a narrow place the name gives way, and the flag and code stay. */
export const Narrow: Story = {
  render: () => (
    <Column width="12rem">
      <Language locale="zh-HK" />
    </Column>
  ),
};
