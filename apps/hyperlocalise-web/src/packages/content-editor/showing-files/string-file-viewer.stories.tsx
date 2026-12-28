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
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { Box } from "@/components/ui/layout/box";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";

import {
  ANDROID_XML,
  longCsv,
  longJson,
  longSrt,
  longXml,
  SAMPLE_ANIMATION,
  SAMPLE_CSV,
  SAMPLE_JSON,
  SAMPLE_SRT,
  SAMPLE_SVG,
  SAMPLE_XLIFF,
  SAMPLE_XML,
  SEMICOLON_CSV,
  textFileUrl,
  WHITE_ICON_SVG,
  WORST_CSV,
  WORST_JSON,
  WORST_VTT,
  WORST_XLIFF,
} from "./string-files.fixture";
import { ContentEditorStringFileViewerPane } from "./string-file-viewer";

const meta = {
  title: "Packages/Content editor/Showing files/String File Viewer",
  component: ContentEditorStringFileViewerPane,
  parameters: { layout: "fullscreen" },
  args: {
    role: "target",
    src: textFileUrl(SAMPLE_CSV),
    filename: "tickets.csv",
    locale: "fr-FR",
    onBlockClick: fn(),
  },
  render: (args) => (
    <div className="h-screen">
      <ContentEditorStringFileViewerPane {...args} />
    </div>
  ),
} satisfies Meta<typeof ContentEditorStringFileViewerPane>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Table: Story = {
  play: async ({ args, canvasElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole("cell", { name: "Billet journée" }),
    );
    await expect(args.onBlockClick).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Billet journée" }),
    );
  },
};

export const Subtitles: Story = {
  args: { src: textFileUrl(SAMPLE_SRT), filename: "welcome.srt" },
};

export const Drawing: Story = {
  args: { src: textFileUrl(SAMPLE_SVG), filename: "ticket.svg" },
};

export const Animation: Story = {
  args: {
    src: textFileUrl("{}"),
    filename: "welcome.lottie",
    readAnimation: async () => SAMPLE_ANIMATION,
  },
};

export const Xliff: Story = {
  args: { src: textFileUrl(SAMPLE_XLIFF), filename: "guide.xlf" },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "Guide de voyage" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "À prendre" })).toBeVisible();
    await expect(canvas.getByText("Untranslated")).toBeVisible();
    await expect(canvasElement.textContent).not.toContain("<");
    await userEvent.click(canvas.getByText("ville portuaire"));
    await expect(args.onBlockClick).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Bienvenue dans la ville portuaire. Lisez les conditions avant de commencer.",
      }),
    );
  },
};

export const Xml: Story = {
  args: { src: textFileUrl(SAMPLE_XML), filename: "guide.xml" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "Tarifs" })).toBeVisible();
    await expect(canvas.getByText("openingHours")).toBeVisible();
  },
};

export const FileText: Story = {
  args: { src: textFileUrl(SAMPLE_JSON), filename: "messages.json" },
};

export const NotTranslated: Story = { args: { src: null } };

const WORST_CASES = {
  table: { name: "Table", filename: "worst.csv", text: WORST_CSV },
  semicolons: { name: "Semicolons", filename: "excel.csv", text: SEMICOLON_CSV },
  longTable: { name: "20,000 rows", filename: "long.csv", text: longCsv(20_000) },
  subtitles: { name: "Subtitles", filename: "worst.vtt", text: WORST_VTT },
  longSubtitles: { name: "3,000 subtitles", filename: "long.srt", text: longSrt(3_000) },
  text: { name: "One long line", filename: "worst.json", text: WORST_JSON },
  longText: { name: "20,000 lines", filename: "long.json", text: longJson(20_000) },
  xliff: { name: "XLIFF", filename: "worst.xlf", text: WORST_XLIFF },
  android: { name: "Android", filename: "strings.xml", text: ANDROID_XML },
  longXml: { name: "20,000 paragraphs", filename: "long.xml", text: longXml(20_000) },
  cdata: {
    name: "HTML in XML",
    filename: "post.xml",
    text: "<post><body><![CDATA[<h2>Salut</h2><p>Un <b>mot</b><img src=x onerror=alert(1)></p>]]></body></post>",
  },
  brokenXml: { name: "Broken XML", filename: "broken.xml", text: "<doc><p>Not closed" },
  icon: { name: "White icon", filename: "icon.svg", text: WHITE_ICON_SVG },
  broken: { name: "Broken drawing", filename: "broken.svg", text: "<svg" },
  empty: { name: "Empty", filename: "empty.csv", text: "" },
};
type WorstCaseName = keyof typeof WORST_CASES;

/** Files made to break the viewer. The switch is for this story only. */
function WorstCase() {
  const [name, setName] = useState<WorstCaseName>("table");
  const { filename, text } = WORST_CASES[name];
  return (
    <div className="flex h-screen flex-col">
      <Box padding="1u" flexSize="fixed" overflow="scrollX">
        <SegmentedControl aria-label="File" size="compact" value={name} onValueChange={setName}>
          {(Object.keys(WORST_CASES) as WorstCaseName[]).map((key) => (
            <SegmentedControlItem key={key} value={key}>
              {WORST_CASES[key].name}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </Box>
      <Box flexSize="fill">
        <ContentEditorStringFileViewerPane
          key={name}
          role="target"
          src={textFileUrl(text)}
          filename={filename}
          locale="de-DE"
        />
      </Box>
    </div>
  );
}

export const WorstCases: Story = {
  render: () => <WorstCase />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("columnheader", { name: "max_length" });

    await userEvent.click(canvas.getByRole("radio", { name: "20,000 rows" }));
    await canvas.findByRole("cell", { name: "Row 0" });
    // Only the rows near the screen are drawn.
    await waitFor(() => expect(canvas.getAllByRole("row").length).toBeLessThan(200));

    await userEvent.click(canvas.getByRole("radio", { name: "20,000 paragraphs" }));
    await canvas.findByText("Paragraph 0");
    await waitFor(() => expect(canvas.getAllByRole("paragraph").length).toBeLessThan(200));

    await userEvent.click(canvas.getByRole("radio", { name: "HTML in XML" }));
    await canvas.findByRole("heading", { name: "Salut" });
    await expect(canvasElement.querySelector("img")).toBeNull();

    // A file that is not XML after all shows its text.
    await userEvent.click(canvas.getByRole("radio", { name: "Broken XML" }));
    await canvas.findByText("<doc><p>Not closed");

    await userEvent.click(canvas.getByRole("radio", { name: "Broken drawing" }));
    await canvas.findByText("Couldn't show this file");
  },
};
