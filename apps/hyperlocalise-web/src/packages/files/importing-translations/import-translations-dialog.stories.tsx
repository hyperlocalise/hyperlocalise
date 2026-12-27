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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import type { FileProgress } from "@/components/ui/file-progress";

import { ImportTranslationsDialog, type ReadTranslationFile } from "./import-translations-dialog";
import type { TranslationImportResult } from "./translation-import-results";

const CHECKOUT = "checkout/acme-checkout.xliff";

const NOTHING_FOUND: ReadTranslationFile = {
  sourcePath: null,
  locale: null,
  fileLocales: [],
  countedIn: "units",
  translatedUnits: null,
  totalUnits: null,
};

/** What each file says about itself, by its name. */
const READ: Record<string, readonly ReadTranslationFile[]> = {
  "acme-checkout.fr.xliff": [
    {
      ...NOTHING_FOUND,
      sourcePath: CHECKOUT,
      locale: "fr-FR",
      fileLocales: ["fr-FR"],
      translatedUnits: 2,
      totalUnits: 3,
    },
  ],
  "acme-checkout.pt.xliff": [{ ...NOTHING_FOUND, sourcePath: CHECKOUT, fileLocales: ["pt-BR"] }],
  "checkout.es.xliff": [{ ...NOTHING_FOUND, sourcePath: CHECKOUT, locale: "es-ES" }],
  "home.json": [{ ...NOTHING_FOUND, sourcePath: "marketing/home.json" }],
  "Localizable.xcstrings": ["de-DE", "fr-FR"].map((locale) => ({
    ...NOTHING_FOUND,
    sourcePath: "ios/Localizable.xcstrings",
    locale,
    fileLocales: ["de-DE", "fr-FR"],
    countedIn: "strings" as const,
    translatedUnits: 48,
    totalUnits: 52,
  })),
};

const FRENCH: TranslationImportResult = {
  key: "fr",
  sourcePath: CHECKOUT,
  locale: "fr-FR",
  importId: "file_fr",
  startError: null,
  state: { status: "imported", imported: 142, empty: 8, unmatched: 0 },
};
const SPANISH: TranslationImportResult = {
  ...FRENCH,
  key: "es",
  locale: "es-ES",
  importId: "file_es",
  state: { status: "importing" },
};

const meta = {
  title: "Packages/Files/Importing translations/Import Translations Dialog",
  component: ImportTranslationsDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onOpenChange: fn(),
    sourcePaths: [CHECKOUT, "locales/en.json", "marketing/home.json", "ios/Localizable.xcstrings"],
    targetLocales: ["de-DE", "es-ES", "fr-FR"],
    accept: ".json,.xliff,.xcstrings,.po,.strings",
    readFile: async (file) => READ[file.name] ?? [NOTHING_FOUND],
    canBelongTo: (filename, sourcePath) =>
      filename.endsWith(".xliff") || filename.split(".").at(-1) === sourcePath.split(".").at(-1),
    onImport: fn(),
    results: [],
    renderEditorLink: ({ locale }) => <a href={`#${locale}`} />,
  },
} satisfies Meta<typeof ImportTranslationsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

async function addFiles(files: readonly File[]) {
  await screen.findByRole("dialog");
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("file input missing");
  await userEvent.upload(input, [...files], { pointerEventsCheck: 0 });
}

export const Empty: Story = {
  play: async () => {
    await expect(await screen.findByRole("button", { name: "Choose files" })).toBeInTheDocument();
  },
};

/** A file for a locale that the project doesn't have needs a choice first. */
export const BilingualFiles: Story = {
  play: async () => {
    await addFiles([
      new File(["fr"], "acme-checkout.fr.xliff"),
      new File(["pt"], "acme-checkout.pt.xliff"),
    ]);
    await expect(await screen.findByText("French (France)")).toBeInTheDocument();
    await expect(screen.getByText("2 of 3 units translated")).toBeInTheDocument();
    await expect(screen.getByText(/isn't a target language\. Choose one\./)).toBeInTheDocument();
    await expect(screen.getByRole("button", { name: "Import 2 files" })).toBeDisabled();
  },
};

/** One file with two locales gives two imports. */
export const StringCatalog: Story = {
  play: async ({ args }) => {
    const file = new File(["catalog"], "Localizable.xcstrings");
    await addFiles([file]);
    await expect(await screen.findAllByText("48 of 52 strings translated")).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Import file" }));
    await expect(args.onImport).toHaveBeenCalledWith({
      files: ["de-DE", "fr-FR"].map((locale) =>
        expect.objectContaining({ sourcePath: "ios/Localizable.xcstrings", locale }),
      ),
      status: "needs_review",
      protections: { allowEqualToSource: false, overwriteApproved: false },
    });
  },
};

export const MissingLocale: Story = {
  play: async ({ args }) => {
    await addFiles([new File(["{}"], "home.json")]);
    await expect(
      await screen.findByText("The file doesn't say its language. Choose one."),
    ).toBeInTheDocument();
    const submit = screen.getByRole("button", { name: "Import file" });
    await expect(submit).toBeDisabled();
    await userEvent.click(
      screen.getByRole("button", { name: "Target language: Choose a language" }),
    );
    await userEvent.click(await screen.findByRole("option", { name: /French/ }));
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);
    await expect(args.onImport).toHaveBeenCalledWith(
      expect.objectContaining({
        files: [expect.objectContaining({ sourcePath: "marketing/home.json", locale: "fr-FR" })],
      }),
    );
  },
};

const LONG_SOURCE =
  "apps/ios/Hyperlocalise/Resources/en.lproj/Localizable-onboarding-experiment-variant-b.strings";

/** Long paths, a file for another format, one for no locale, and a phrase of many locales. */
export const WorstCase: Story = {
  args: {
    sourcePaths: [LONG_SOURCE, CHECKOUT, "locales/en.json"],
    targetLocales: ["de-DE", "es-419", "fr-FR", "ar-AE", "zh-Hant-HK", "pt-BR"],
    readFile: async (file) => {
      if (file.name.endsWith(".strings")) {
        return [{ ...NOTHING_FOUND, sourcePath: LONG_SOURCE, locale: "zh-Hant-HK" }];
      }
      if (file.name === "a.po") return [{ ...NOTHING_FOUND, sourcePath: "locales/en.json" }];
      return READ[file.name] ?? [NOTHING_FOUND];
    },
  },
  play: async () => {
    const strings = new File(["save"], "Localizable-onboarding-experiment-variant-b.strings");
    Object.defineProperty(strings, "webkitRelativePath", {
      value:
        "Hyperlocalise/Resources/zh-Hant-HK.lproj/Localizable-onboarding-experiment-variant-b.strings",
    });
    await addFiles([
      strings,
      new File(["fr"], "acme-checkout.fr.xliff"),
      new File(["pt"], "acme-checkout.pt.xliff"),
      new File(["po"], "a.po"),
      new File(["{}"], "Q3 übersetzung — FINAL (revised) v12 [approved by legal].json"),
    ]);
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(5));
    await expect(screen.getByText(/^Files that need a choice/)).toBeInTheDocument();
  },
};

export const CannotApprove: Story = {
  args: { canApprove: false },
  play: async () => {
    await expect(
      await screen.findByText(/Imported translations wait for review/),
    ).toBeInTheDocument();
  },
};

export const NoTargetLocales: Story = {
  args: { targetLocales: [] },
  play: async () => {
    await expect(await screen.findByText(/^Add target languages/)).toBeInTheDocument();
  },
};

/** Each file shows how far it is, and one that waits for its turn says so. */
export const Starting: Story = {
  render: function StartingImports(args) {
    const [sending, setSending] = useState<ReadonlyMap<string, FileProgress>>();
    return (
      <ImportTranslationsDialog
        {...args}
        starting={sending ? { completed: 0, total: 2, onStop: fn() } : null}
        sending={sending}
        onImport={({ files }) =>
          setSending(new Map([[files[0]!.key, { state: "sending", sent: 0.5 }]]))
        }
      />
    );
  },
  play: async () => {
    await addFiles([
      new File(["x".repeat(200 * 1024)], "acme-checkout.fr.xliff"),
      new File(["x".repeat(20 * 1024)], "checkout.es.xliff"),
    ]);
    const submit = await screen.findByRole("button", { name: "Import 2 files" });
    await userEvent.click(submit);
    await expect(await screen.findByText("100 KB of 200 KB \u00b7 50%")).toBeInTheDocument();
    await expect(screen.getByText("20 KB \u00b7 Waiting")).toBeInTheDocument();
  },
};

export const Importing: Story = {
  args: { results: [FRENCH, SPANISH] },
  play: async () => {
    const dialog = within(await screen.findByRole("dialog", { name: /Importing translations$/ }));
    await expect(dialog.getByText("142 imported")).toBeInTheDocument();
    await expect(dialog.getByText("Importing…")).toBeInTheDocument();
    await expect(
      dialog.getByText("You can close this. A notice appears when the import finishes."),
    ).toBeInTheDocument();
  },
};

export const WaitingForSource: Story = {
  args: { results: [{ ...FRENCH, state: { status: "waiting_for_source" } }] },
};

export const Imported: Story = {
  args: {
    results: [
      FRENCH,
      { ...SPANISH, state: { status: "imported", imported: 120, empty: 4, unmatched: 26 } },
    ],
  },
  play: async () => {
    const dialog = within(await screen.findByRole("dialog", { name: "Translations imported" }));
    await expect(dialog.getByText("26 no match")).toBeInTheDocument();
    await expect(dialog.getAllByRole("link", { name: /Open in editor/ })).toHaveLength(2);
    await expect(dialog.getByRole("button", { name: "Done" })).toBeInTheDocument();
  },
};

export const SomeFailed: Story = {
  args: {
    results: [
      FRENCH,
      { ...SPANISH, state: { status: "failed", error: "source_ingest_failed" } },
      {
        ...FRENCH,
        key: "de",
        locale: "de-DE",
        importId: null,
        state: null,
        startError: "Couldn't start the import. Try again.",
      },
    ],
  },
  play: async () => {
    const dialog = within(
      await screen.findByRole("dialog", { name: "Some imports didn't finish" }),
    );
    await expect(
      dialog.getByText("Couldn't read the source file, so nothing was imported."),
    ).toBeInTheDocument();
    await expect(dialog.getByText("Couldn't start the import. Try again.")).toBeInTheDocument();
  },
};
