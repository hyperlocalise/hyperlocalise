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
import { expect, within } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import {
  ContentEditorKeyPluralSourceForms,
  ContentEditorKeyPluralStackedForms,
  ContentEditorKeyPluralTargetForms,
} from "./key-plural-forms";
import { ContentEditorPluralFormsGate } from "./plural-forms-gate";
import { ContentEditorPluralSourceForms } from "./plural-source-forms";

const SOURCE = "{count, plural, one {# file in {folder}} other {# files in {folder}}}";

function OneMessage({
  layout,
  locale,
  initial,
  maxLength,
}: {
  layout: "stacked" | "condensed";
  locale: string;
  initial: string;
  maxLength?: number;
}) {
  const [value, setValue] = useState(initial);
  return (
    <Box padding="3u">
      <Rows spacing="2u">
        {layout === "condensed" ? (
          <ContentEditorPluralSourceForms sourceText={SOURCE} messageFormat="icu" locale={locale} />
        ) : null}
        <ContentEditorPluralFormsGate
          layout={layout}
          sourceText={SOURCE}
          messageFormat="icu"
          value={value}
          maxLength={maxLength}
          locale={locale}
          onChange={setValue}
          renderRaw={() => value}
        />
      </Rows>
    </Box>
  );
}

const CATEGORIES = [
  ["one", "%d file", "%d plik"],
  ["few", "%d files", "%d pliki"],
  ["many", "%d files", ""],
  ["other", "%d files", "pliku"],
] as const;

const FORMS: ContentEditorSegment[] = CATEGORIES.map(
  ([pluralCategory, sourceText, targetText], index) => ({
    id: pluralCategory,
    index,
    key: `files.${pluralCategory}`,
    sourceText,
    targetText,
    sourceLocale: "en",
    targetLocale: "pl",
    status: "pending",
    pluralCategory,
    pluralBase: "files",
  }),
);

function KeyPerForm({ layout }: { layout: "stacked" | "condensed" }) {
  const [forms, setForms] = useState(FORMS);
  const [focusedFormId, setFocusedFormId] = useState("one");
  const props = {
    forms,
    locale: "pl",
    focusedFormId,
    onFocusForm: setFocusedFormId,
    onFormChange: (id: string, targetText: string) =>
      setForms((all) => all.map((form) => (form.id === id ? { ...form, targetText } : form))),
  };
  return (
    <Box padding="3u">
      {layout === "stacked" ? (
        <ContentEditorKeyPluralStackedForms {...props} />
      ) : (
        <Rows spacing="2u">
          <ContentEditorKeyPluralSourceForms forms={forms} />
          <ContentEditorKeyPluralTargetForms {...props} editable />
        </Rows>
      )}
    </Box>
  );
}

const meta = {
  title: "CAT/Plural Forms",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const POLISH =
  "{count, plural, one {# plik w {folder}} few {# pliki w {folder}} many {# plików} other {}}";

export const Condensed: Story = {
  render: () => <OneMessage layout="condensed" locale="pl" initial={POLISH} />,
};

export const Stacked: Story = {
  render: () => <OneMessage layout="stacked" locale="pl" initial={POLISH} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("3 of 4 forms")).toBeVisible();
  },
};

/** Each form counts by itself against the limit of the string. */
export const CondensedWithLimit: Story = {
  render: () => <OneMessage layout="condensed" locale="pl" initial={POLISH} maxLength={17} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("1 over")).toBeVisible();
  },
};

export const StackedWithLimit: Story = {
  render: () => <OneMessage layout="stacked" locale="pl" initial={POLISH} maxLength={17} />,
};

export const SixArabicForms: Story = {
  render: () => <OneMessage layout="condensed" locale="ar" initial="" />,
};

export const KeyPerFormCondensed: Story = {
  render: () => <KeyPerForm layout="condensed" />,
};

export const KeyPerFormStacked: Story = {
  render: () => <KeyPerForm layout="stacked" />,
};
