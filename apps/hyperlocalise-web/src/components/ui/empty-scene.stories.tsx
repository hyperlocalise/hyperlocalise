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

import { Button } from "./button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "./empty";
import { EmptyScene, type EmptySceneName } from "./empty-scene";
import { Grid } from "./layout/grid";
import { Rows } from "./layout/rows";
import { Text } from "./typography";

const meta = {
  title: "UI/EmptyScene",
  component: EmptyScene,
  tags: ["autodocs"],
  args: { scene: "pictures", size: "default" },
} satisfies Meta<typeof EmptyScene>;

export default meta;
type Story = StoryObj<typeof meta>;

const SCENES: { scene: EmptySceneName; use: string }[] = [
  { scene: "files", use: "Files, releases" },
  { scene: "pictures", use: "Screenshots" },
  { scene: "languages", use: "Projects, jobs" },
  { scene: "memory", use: "Dictionaries, translation memories, templates" },
  { scene: "globe", use: "Domains" },
  { scene: "question", use: "Queries" },
  { scene: "hello", use: "A new chat" },
  { scene: "rest", use: "All done" },
  { scene: "search", use: "A search or filters found nothing" },
  { scene: "lost", use: "Page not found" },
];

/** One scene alone. It is decorative, so screen readers skip it. */
export const Default: Story = {};

/** It goes first in the `EmptyHeader`, above the title. */
export const InAnEmptyPage: Story = {
  render: () => (
    <Empty frame="dashed">
      <EmptyHeader>
        <EmptyScene scene="pictures" />
        <EmptyTitle>No screenshots yet</EmptyTitle>
        <EmptyDescription>
          Upload screenshots so translators see each string in place.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button>Upload screenshots</Button>
      </EmptyContent>
    </Empty>
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[data-slot=empty-scene]")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  },
};

/** Each scene has its own places, so a page looks the same every time. */
export const Scenes: Story = {
  render: () => (
    <Grid columns={{ base: 1, small: 2, medium: 3 }} spacing="3u">
      {SCENES.map(({ scene, use }) => (
        <Rows key={scene} spacing="1u" alignX="center">
          <EmptyScene scene={scene} />
          <Text size="small" alignment="center">
            {use}
          </Text>
        </Rows>
      ))}
    </Grid>
  ),
};

const LANGUAGES: { locale: string; name: string }[] = [
  { locale: "de-DE", name: "German" },
  { locale: "vi-VN", name: "Vietnamese" },
  { locale: "ja-JP", name: "Japanese" },
  { locale: "ko-KR", name: "Korean" },
  { locale: "zh-CN", name: "Chinese" },
  { locale: "th-TH", name: "Thai" },
  { locale: "ar-SA", name: "Arabic" },
  { locale: "ur-PK", name: "Urdu" },
  { locale: "hi-IN", name: "Hindi" },
  { locale: "ta-IN", name: "Tamil" },
  { locale: "uk-UA", name: "Ukrainian" },
  { locale: "el-GR", name: "Greek" },
  { locale: "tr-TR", name: "Turkish" },
  { locale: "pl-PL", name: "Polish" },
  { locale: "es-ES", name: "Spanish" },
];

/**
 * With the project's `locales`, `languages` shows a letter people know the language by. Several
 * languages take turns, one a day.
 */
export const LettersOfTheProject: Story = {
  render: () => (
    <Grid columns={{ base: 1, small: 2, medium: 3 }} spacing="3u">
      {LANGUAGES.map(({ locale, name }) => (
        <Rows key={locale} spacing="1u" alignX="center">
          <EmptyScene scene="languages" locales={[locale]} />
          <Text size="small" alignment="center">
            {name}
          </Text>
        </Rows>
      ))}
    </Grid>
  ),
};

/** `question` uses the question mark of the language. */
export const QuestionMarks: Story = {
  render: () => (
    <Grid columns={{ base: 1, small: 2, medium: 3 }} spacing="3u">
      <EmptyScene scene="question" locales={["fr-FR"]} />
      <EmptyScene scene="question" locales={["es-ES"]} />
      <EmptyScene scene="question" locales={["ar-SA"]} />
    </Grid>
  ),
};

/** `size="small"` for narrow panels. */
export const Small: Story = { args: { scene: "hello", size: "small" } };
