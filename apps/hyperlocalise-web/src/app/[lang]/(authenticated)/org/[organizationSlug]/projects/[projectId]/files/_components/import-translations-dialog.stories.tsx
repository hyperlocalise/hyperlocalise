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
import { http, HttpResponse } from "msw";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import type { TranslationFileImportState } from "@/lib/projects/files/translation-file-import-state-schema";

import { ImportTranslationsDialog } from "./import-translations-dialog";
import type { StartedTranslationImport } from "./translation-import-results";

const IMPORT_PATH = "*/v1/orgs/:organizationSlug/projects/:projectId/files/translations/import";
const UPLOADS_PATH = "*/v1/orgs/:organizationSlug/uploads";
const SIGNED_PUT_URL = "https://storage.example/staged-upload";

const BILINGUAL_XLIFF = `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2">
  <file original="checkout" source-language="en-US" target-language="fr-FR" datatype="plaintext">
    <body>
      <trans-unit id="title"><source>Checkout</source><target>Paiement</target></trans-unit>
      <trans-unit id="cta"><source>Pay now</source><target>Payer</target></trans-unit>
      <trans-unit id="back"><source>Back</source><target></target></trans-unit>
    </body>
  </file>
</xliff>`;

const GERMAN_XLIFF = BILINGUAL_XLIFF.replace('target-language="fr-FR"', 'target-language="de-DE"');

const startedImports: StartedTranslationImport[] = [
  {
    key: "fr",
    sourcePath: "checkout/acme-checkout.xliff",
    locale: "fr-FR",
    importId: "file_fr",
    startError: null,
  },
  {
    key: "es",
    sourcePath: "checkout/acme-checkout.xliff",
    locale: "es-ES",
    importId: "file_es",
    startError: null,
  },
];

function importHandlers(states: Record<string, TranslationFileImportState>, putStatus = 200) {
  return [
    http.post(UPLOADS_PATH, () =>
      HttpResponse.json(
        {
          uploadId: "upload_fr",
          upload: { method: "PUT", url: SIGNED_PUT_URL, headers: {}, expiresAt: "" },
        },
        { status: 201 },
      ),
    ),
    http.put(SIGNED_PUT_URL, () => new HttpResponse(null, { status: putStatus })),
    http.post(IMPORT_PATH, () =>
      HttpResponse.json({ import: { id: "file_fr", status: "queued" } }),
    ),
    http.get(`${IMPORT_PATH}/:importId`, ({ params }) => {
      const importId = String(params.importId);
      return HttpResponse.json({
        import: {
          id: importId,
          filename: "acme-checkout.xliff",
          sourcePath: "checkout/acme-checkout.xliff",
          locale: importId === "file_es" ? "es-ES" : "fr-FR",
          importStatus: "approved",
          state: states[importId] ?? { status: "queued" },
        },
      });
    }),
  ];
}

const meta = {
  title: "App/Project/Files/Import translations dialog",
  component: ImportTranslationsDialog,
  args: {
    open: true,
    onOpenChange: () => undefined,
    organizationSlug: "acme",
    projectId: "project_website",
    sourcePaths: ["checkout/acme-checkout.xliff", "locales/en.json", "marketing/home.json"],
    targetLocales: ["de-DE", "es-ES", "fr-FR"],
    branch: null,
  },
  parameters: {
    msw: {
      handlers: importHandlers({
        file_fr: { status: "imported", imported: 142, empty: 8, unmatched: 0 },
        file_es: { status: "importing" },
      }),
    },
  },
} satisfies Meta<typeof ImportTranslationsDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

async function addFiles(files: File[]) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("file input missing");
  await userEvent.upload(input, files, { pointerEventsCheck: 0 });
}

export const Empty: Story = {
  play: async () => {
    const body = within(document.body);
    await waitFor(() => expect(body.getByText("Import translations")).toBeVisible());
    await waitFor(async () =>
      expect(await body.findByRole("button", { name: "Choose files" })).toBeVisible(),
    );
  },
};

export const BilingualFiles: Story = {
  play: async () => {
    await addFiles([
      new File([BILINGUAL_XLIFF], "acme-checkout.fr.xliff"),
      new File([GERMAN_XLIFF.replace("de-DE", "pt-BR")], "acme-checkout.pt.xliff"),
    ]);
    const body = within(document.body);
    await waitFor(() => expect(body.getByText("French (France)")).toBeVisible());
    await waitFor(() => expect(body.getAllByText("2 of 3 units translated")[0]).toBeVisible());
    await waitFor(() =>
      expect(body.getByText(/isn't a target locale\. Choose one\./)).toBeVisible(),
    );
    await waitFor(() => expect(body.getByRole("button", { name: "Import 2 files" })).toBeVisible());
  },
};

export const MissingLocale: Story = {
  play: async () => {
    await addFiles([new File(['{"greeting":"Salut"}'], "home.json")]);
    const body = within(document.body);
    await waitFor(() =>
      expect(body.getByText("The file doesn't say its locale. Choose one.")).toBeVisible(),
    );
    await expect(body.getByRole("button", { name: "Import file" })).toBeDisabled();
    await userEvent.click(body.getByRole("button", { name: "Target locale: Choose a locale" }));
    await userEvent.click(await screen.findByRole("option", { name: /French/ }));
    await waitFor(() => expect(body.getByRole("button", { name: "Import file" })).toBeEnabled());
  },
};

const LONG_SOURCE =
  "apps/ios/Hyperlocalise/Resources/en.lproj/Localizable-onboarding-experiment-variant-b.strings";

/** Long paths, a file for another format, one for no locale, and a phrase of many locales. */
export const WorstCase: Story = {
  args: {
    sourcePaths: [LONG_SOURCE, "checkout/acme-checkout.xliff", "locales/en.json"],
    targetLocales: ["de-DE", "es-419", "fr-FR", "ar-AE", "zh-Hant-HK", "pt-BR"],
  },
  play: async () => {
    const strings = new File(
      ['"save" = "儲存";'],
      "Localizable-onboarding-experiment-variant-b.strings",
    );
    Object.defineProperty(strings, "webkitRelativePath", {
      value:
        "Hyperlocalise/Resources/zh-Hant-HK.lproj/Localizable-onboarding-experiment-variant-b.strings",
    });
    await addFiles([
      strings,
      new File([BILINGUAL_XLIFF], "acme-checkout.fr.xliff"),
      new File([BILINGUAL_XLIFF.replace("fr-FR", "en-GB")], "acme-checkout.en-GB.xliff"),
      new File(['msgid "a"'], "a.po"),
      new File(
        ['{"greeting":"Salut"}'],
        "Q3 übersetzung — FINAL (revised) v12 [approved by legal].json",
      ),
    ]);
    const body = within(document.body);
    await waitFor(() => expect(body.getAllByRole("listitem")).toHaveLength(5));
    await waitFor(() => expect(body.getByText(/^Files that need a choice/)).toBeVisible());
  },
};

export const CannotApprove: Story = {
  args: { canApprove: false },
  play: async () => {
    await waitFor(() =>
      expect(screen.getByText(/Imported translations wait for review/)).toBeVisible(),
    );
  },
};

export const NoTargetLocales: Story = {
  args: { targetLocales: [] },
  play: async () => {
    await waitFor(() => expect(screen.getByText(/^Add target locales/)).toBeVisible());
  },
};

export const Importing: Story = {
  args: { initialImports: startedImports },
  play: async () => {
    const body = within(document.body);
    await waitFor(() => expect(body.getByText("142 imported")).toBeVisible());
    await waitFor(() => expect(body.getByText("Importing translations")).toBeVisible());
    await waitFor(() => expect(body.getByText("Importing…")).toBeVisible());
    await waitFor(() =>
      expect(
        body.getByText("You can close this. A notice appears when the import finishes."),
      ).toBeVisible(),
    );
  },
};

export const WaitingForSource: Story = {
  args: { initialImports: startedImports.slice(0, 1) },
  parameters: {
    msw: { handlers: importHandlers({ file_fr: { status: "waiting_for_source" } }) },
  },
  play: async () => {
    const body = within(document.body);
    await waitFor(() => expect(body.getByText("Reading the source file…")).toBeVisible());
  },
};

export const Imported: Story = {
  args: { initialImports: startedImports },
  parameters: {
    msw: {
      handlers: importHandlers({
        file_fr: { status: "imported", imported: 142, empty: 8, unmatched: 0 },
        file_es: { status: "imported", imported: 120, empty: 4, unmatched: 26 },
      }),
    },
  },
  play: async () => {
    const body = within(document.body);
    await waitFor(() => expect(body.getByText("Translations imported")).toBeVisible());
    await waitFor(() => expect(body.getByText("26 no match")).toBeVisible());
    await expect(body.getAllByRole("link", { name: /Open in editor/ })).toHaveLength(2);
    await waitFor(() => expect(body.getByRole("button", { name: "Done" })).toBeVisible());
  },
};

export const SomeFailed: Story = {
  args: { initialImports: startedImports },
  parameters: {
    msw: {
      handlers: importHandlers({
        file_fr: { status: "imported", imported: 142, empty: 8, unmatched: 0 },
        file_es: { status: "failed", error: "source_ingest_failed" },
      }),
    },
  },
  play: async () => {
    const body = within(document.body);
    await waitFor(() => expect(body.getByText("Some imports didn't finish")).toBeVisible());
    await waitFor(() =>
      expect(
        body.getByText("Couldn't read the source file, so nothing was imported."),
      ).toBeVisible(),
    );
  },
};

async function importFrenchXliff() {
  await addFiles([new File([BILINGUAL_XLIFF], "acme-checkout.fr.xliff")]);
  const body = within(document.body);
  await waitFor(() => expect(body.getByText("French (France)")).toBeVisible());
  await userEvent.click(body.getByRole("button", { name: "Import file" }));
  return body;
}

export const UploadsAndImports: Story = {
  args: { initialSourcePath: "checkout/acme-checkout.xliff" },
  play: async () => {
    const body = await importFrenchXliff();
    await waitFor(() => expect(body.getByText("142 imported")).toBeVisible());
    await waitFor(() => expect(body.getByText("Translations imported")).toBeVisible());
  },
};

export const StorageRefusesUpload: Story = {
  args: { initialSourcePath: "checkout/acme-checkout.xliff" },
  parameters: { msw: { handlers: importHandlers({}, 403) } },
  play: async () => {
    const body = await importFrenchXliff();
    await waitFor(() =>
      expect(body.getByText("Couldn't start the import. Try again.")).toBeVisible(),
    );
    await waitFor(() => expect(body.getByText("Some imports didn't finish")).toBeVisible());
  },
};
