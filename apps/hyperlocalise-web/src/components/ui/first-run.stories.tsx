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
import {
  ArrowRightIcon,
  CheckIcon,
  MagnifyingGlassIcon,
  TranslateIcon,
  UsersIcon,
} from "@phosphor-icons/react";
import { GlossariesIcon } from "@/components/ui/app-icons";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { Button } from "./button";
import { FirstRun, FirstRunLine, FirstRunMark, FirstRunRows, FirstRunSheet } from "./first-run";

const SKETCH = [
  { source: "w-16", target: "w-12" },
  { source: "w-20", target: "w-14" },
  { source: "w-12", target: "w-16" },
  { source: "w-14", target: "w-10" },
] as const;

/** A term, an arrow, and the translation the unicorn writes. */
function TermsPreview() {
  return (
    <FirstRunSheet>
      <FirstRunRows
        rows={SKETCH}
        renderRow={({ source, target }, delay) => (
          <>
            <FirstRunLine width={source} />
            <ArrowRightIcon className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" />
            <FirstRunLine width={target} delay={delay} />
            <FirstRunMark delay={delay}>
              <CheckIcon weight="bold" className="size-3.5 text-foreground" />
            </FirstRunMark>
          </>
        )}
      />
    </FirstRunSheet>
  );
}

const FEATURES = [
  {
    icon: TranslateIcon,
    title: "One translation per term",
    description: "Agents and people use the same words every time.",
  },
  {
    icon: MagnifyingGlassIcon,
    title: "Checked as you translate",
    description: "A string that uses another word is marked for review.",
  },
  {
    icon: UsersIcon,
    title: "Shared by your team",
    description: "Use one glossary in as many projects as you like.",
  },
];

const meta = {
  title: "UI/FirstRun",
  component: FirstRun,
  tags: ["autodocs"],
  args: {
    title: "Keep your terms consistent",
    description: "A glossary holds the words that must always be translated the same way.",
    features: FEATURES,
    preview: <TermsPreview />,
    action: <Button>Create glossary</Button>,
  },
} satisfies Meta<typeof FirstRun>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What the feature is for, one action to start, and three points on how it helps. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("region", { name: "Keep your terms consistent" }),
    ).toBeInTheDocument();
    await expect(canvas.getAllByRole("listitem")).toHaveLength(3);
    await expect(canvas.getByRole("button", { name: "Create glossary" })).toBeInTheDocument();
  },
};

/** Add a second, quieter way in when there is one, such as an import. */
export const WithSecondaryAction: Story = {
  args: { secondaryAction: <Button variant="ghost">Import a file</Button> },
};

/** The sketch is hidden from screen readers, so never put a fact only in the picture. */
export const DecorativePreview: Story = {
  play: async ({ canvas, canvasElement }) => {
    const sketch = canvasElement.querySelector("img");
    await expect(sketch?.closest("[aria-hidden=true]")).not.toBeNull();
    await expect(canvas.queryByRole("img")).not.toBeInTheDocument();
  },
};

/** `padding="roomy"` makes the sheet look like a document, with its title above the rows. */
export const DocumentPreview: Story = {
  args: {
    title: "Tell agents how you write",
    description: "Agents read your guidelines before they translate.",
    action: <Button>Upload guideline</Button>,
    preview: (
      <FirstRunSheet padding="roomy">
        <GlossariesIcon className="size-3.5 text-muted-foreground" />
        <FirstRunRows
          rows={["w-28", "w-20", "w-24", "w-16"]}
          renderRow={(width, delay) => (
            <>
              <FirstRunLine width={width} />
              <FirstRunMark delay={delay}>
                <CheckIcon weight="bold" className="size-3.5 text-foreground" />
              </FirstRunMark>
            </>
          )}
        />
      </FirstRunSheet>
    ),
  },
};

/** On a phone the sketch goes under the text, and the points stack. */
export const OnAPhone: Story = {
  globals: { viewport: { value: "mobile1", isRotated: false } },
};

/** Long text wraps, and the actions move to a second line. */
export const LongText: Story = {
  args: {
    title:
      "Behalten Sie die Übersetzung Ihrer wichtigsten Fachbegriffe in allen Projekten im Blick",
    description:
      "Ein Glossar enthält die Wörter, die in jeder Sprache immer gleich übersetzt werden müssen, damit Produkt, Hilfe und Marketing dieselben Begriffe verwenden.",
    action: <Button>Neues Glossar für dieses Team erstellen</Button>,
    secondaryAction: <Button variant="ghost">Begriffe aus einer Datei importieren</Button>,
  },
};
