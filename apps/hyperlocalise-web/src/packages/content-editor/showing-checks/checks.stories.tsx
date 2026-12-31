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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorAddToDictionary } from "./add-to-dictionary";
import { ContentEditorFormatCheckStatusIcon } from "./format-check-status-icon";
import { ContentEditorFormatChecks } from "./format-checks";
import { ContentEditorEditorFormatChecksSection } from "./format-checks-section";
import { ContentEditorSideBySideQaStatus } from "./row-check-status";
import {
  ContentEditorSideBySideInlineQa,
  ContentEditorSideBySideQaChecking,
  ContentEditorSideBySideQaLines,
} from "./row-checks";
import {
  SpellcheckDictionaryProvider,
  type SpellcheckDictionaryContextValue,
} from "./spellcheck-dictionary";

const CHECKS: ContentEditorFormatCheck[] = [
  {
    id: "placeholders",
    label: "Placeholders",
    message: "Missing {workspaceName}",
    status: "fail",
    relatedTokens: ["{workspaceName}"],
  },
  {
    id: "spelling-1",
    label: "Spelling",
    message: "Unknown word: Arbeitsbereihc. Suggestion: Arbeitsbereich.",
    status: "warn",
    category: "spelling",
    relatedTokens: ["Arbeitsbereihc", "Arbeitsbereich"],
  },
  {
    id: "guideline-1",
    label: "Guideline",
    message: "Address the reader formally.",
    status: "warn",
    reasoningAvailable: true,
    passageId: "passage-1",
  },
  { id: "tags", label: "Tags", message: "All tags are in place.", status: "pass" },
];

const DICTIONARY: SpellcheckDictionaryContextValue = {
  acceptedWords: [],
  caseSensitiveWords: [],
  dictionaries: [
    { id: "product", name: "Product names", status: "active", priority: 1 },
    { id: "brand", name: "Brand", status: "active", priority: 2 },
  ],
  defaultDictionaryId: "product",
  locale: "de-DE",
  canAddWords: true,
  addWord: async () => undefined,
  isAdding: false,
};

const meta = {
  title: "CAT/Checks",
  decorators: [
    (Story) => (
      <SpellcheckDictionaryProvider value={DICTIONARY}>
        <Box padding="3u">
          <Story />
        </Box>
      </SpellcheckDictionaryProvider>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Panel: Story = {
  render: () => (
    <ContentEditorEditorFormatChecksSection
      formatChecks={CHECKS}
      isLoading={false}
      onExplain={fn()}
    />
  ),
};

/** What an AI model left in a saved translation by mistake. It is a warning: a person decides. */
export const StrayText: Story = {
  render: () => (
    <Rows spacing="2u">
      <Text>Verlauf wird geladen 加载</Text>
      <ContentEditorEditorFormatChecksSection
        formatChecks={[
          {
            id: "qa-stray-text",
            label: "Stray text",
            message:
              "Target has Han characters, which neither the target language nor the source uses.",
            status: "warn",
            category: "qa",
            relatedTokens: ["Han"],
          },
        ]}
        isLoading={false}
      />
    </Rows>
  ),
};

/** A space that the translation dropped beside a tag, so two words touch. */
export const SpacesAroundTags: Story = {
  render: () => (
    <Rows spacing="2u">
      <Text>{"Upgrade unter<link>Abrechnung</link>"}</Text>
      <ContentEditorEditorFormatChecksSection
        formatChecks={[
          {
            id: "qa-tag-spaces",
            label: "Spaces around tags",
            message: "The spaces around tags differ from the source: missing space before <link>.",
            status: "warn",
            category: "qa",
            relatedTokens: ["<link>"],
          },
        ]}
        isLoading={false}
      />
    </Rows>
  ),
};

export const PanelLoading: Story = {
  render: () => <ContentEditorEditorFormatChecksSection formatChecks={[]} isLoading />,
};

export const NothingToCheck: Story = {
  render: () => <ContentEditorFormatChecks checks={[]} />,
};

export const AddToDictionary: Story = {
  render: () => <ContentEditorAddToDictionary word="Arbeitsbereihc" />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Add to dictionary" }));
    await expect(await screen.findByRole("radio", { name: /Product names/ })).toBeChecked();
  },
};

function PanelExample() {
  const [checks, setChecks] = useState(CHECKS);
  return (
    <SpellcheckDictionaryProvider
      value={{
        ...DICTIONARY,
        addWord: async () => {
          setChecks(CHECKS.filter((check) => check.category !== "spelling"));
        },
      }}
    >
      <ContentEditorEditorFormatChecksSection
        formatChecks={checks}
        isLoading={false}
        onExplain={fn()}
      />
    </SpellcheckDictionaryProvider>
  );
}

/** The word is no longer flagged, and its place in the list says why. */
export const WordAdded: Story = {
  render: () => <PanelExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Add to dictionary" }));
    await userEvent.click(await screen.findByRole("button", { name: "Add word" }));
    await waitFor(() => expect(canvas.getByText("Added")).toBeVisible());
    await expect(canvas.getByText("“Arbeitsbereihc” is in Product names now.")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Add to dictionary" })).toBeNull();
  },
};

function RowExample() {
  const [text, setText] = useState("Arbeitsbereihc löschen?");
  return (
    <ContentEditorSideBySideInlineQa
      formatChecks={CHECKS.filter((check) => check.id !== "spelling-1" || text.includes("hc"))}
      targetText={text}
      onFix={setText}
      onExplain={fn()}
    />
  );
}

export const OpenRow: Story = {
  render: () => <RowExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Fix" }));
    await expect(canvas.queryByRole("button", { name: "Fix" })).not.toBeInTheDocument();
  },
};

function AiExample({
  text: initial,
  checks,
}: {
  text: string;
  checks: ContentEditorFormatCheck[];
}) {
  const [text, setText] = useState(initial);
  return (
    <Rows spacing="1u">
      <Text>{text}</Text>
      <ContentEditorSideBySideInlineQa
        formatChecks={checks.filter((check) => text.includes(check.relatedTokens![0]!))}
        targetText={text}
        onFix={setText}
      />
    </Rows>
  );
}

/** What AI finds while someone types: a wrong German case and a wrong Japanese kanji. */
export const GrammarWhileTyping: Story = {
  render: () => (
    <Rows spacing="3u">
      <AiExample
        text="Speichern Sie der Datei, bevor Sie fortfahren."
        checks={[
          {
            id: "qa-grammar:case",
            label: "Grammar",
            status: "warn",
            category: "qa",
            message: "“speichern” takes the accusative case. Suggestion: die Datei",
            relatedTokens: ["der Datei", "die Datei"],
          },
        ]}
      />
      <AiExample
        text="お客様の以見をお聞かせください。"
        checks={[
          {
            id: "spelling-ai:kanji",
            label: "Spelling",
            status: "warn",
            category: "spelling",
            message: "Wrong kanji for “opinion”. Suggestion: 意見",
            relatedTokens: ["以見", "意見"],
          },
        ]}
      />
    </Rows>
  ),
};

/** A translation that is still the one of a close memory match, for another source text. */
export const UneditedMemoryMatch: Story = {
  render: () => (
    <Rows spacing="1u">
      <Text>Votre facture est prête à être téléchargée</Text>
      <ContentEditorSideBySideInlineQa
        formatChecks={[
          {
            id: "qa-unedited-match",
            label: "Unedited TM match",
            status: "warn",
            category: "qa",
            message:
              "Same as the translation of a close TM match, “Your invoice is ready to download” (88%). Check whether it needs a change.",
          },
        ]}
        targetText="Votre facture est prête à être téléchargée"
        onFix={fn()}
      />
    </Rows>
  ),
};

export const OtherRows: Story = {
  render: () => (
    <Rows spacing="2u">
      <ContentEditorSideBySideQaLines formatChecks={CHECKS} onActivate={fn()} />
      <ContentEditorSideBySideQaChecking />
      <Row spacing="1u">
        <ContentEditorSideBySideQaStatus formatChecks={CHECKS} />
        <ContentEditorSideBySideQaStatus formatChecks={CHECKS.slice(3)} />
        <ContentEditorSideBySideQaStatus formatChecks={[]} isLoading />
        <ContentEditorFormatCheckStatusIcon status="warn" />
      </Row>
    </Rows>
  ),
};
