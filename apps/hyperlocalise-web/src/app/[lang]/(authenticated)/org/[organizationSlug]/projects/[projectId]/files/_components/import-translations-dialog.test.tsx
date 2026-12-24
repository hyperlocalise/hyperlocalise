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
// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ImportTranslationsDialog } from "./import-translations-dialog";

const IMPORT_ID = "00000000-0000-4000-8000-000000000001";
const mocks = vi.hoisted(() => ({
  startUpload: vi.fn(),
  importTranslations: vi.fn(),
  translationImport: vi.fn(),
  putFile: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      storedFile: { startUpload: mocks.startUpload },
      project: {
        importTranslations: mocks.importTranslations,
        translationImport: mocks.translationImport,
      },
    },
    loading: false,
  }),
}));

const BILINGUAL_XLIFF = `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2">
  <file original="checkout" source-language="en-US" target-language="fr-FR" datatype="plaintext">
    <body>
      <trans-unit id="title"><source>Checkout</source><target>Paiement</target></trans-unit>
      <trans-unit id="cta"><source>Pay now</source><target></target></trans-unit>
    </body>
  </file>
</xliff>`;

function createQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function dialogTree(
  queryClient: QueryClient,
  {
    branch,
    sourcePaths = ["locales/en.json"],
    initialSourcePath = "locales/en.json",
    targetLocales = ["fr"],
    canApprove,
  }: {
    branch?: string;
    sourcePaths?: string[];
    initialSourcePath?: string | null;
    targetLocales?: string[];
    canApprove?: boolean;
  } = {},
) {
  return (
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <ImportTranslationsDialog
          open
          onOpenChange={() => undefined}
          organizationSlug="acme"
          projectId="project_1"
          sourcePaths={sourcePaths}
          initialSourcePath={initialSourcePath}
          targetLocales={targetLocales}
          branch={branch}
          canApprove={canApprove}
        />
      </IntlProvider>
    </QueryClientProvider>
  );
}

async function chooseFiles(files: File[]) {
  const input = document.querySelector('input[type="file"]');
  expect(input).toBeInstanceOf(HTMLInputElement);
  // The file input is hidden behind its button.
  await userEvent.upload(input as HTMLInputElement, files, { pointerEventsCheck: 0 });
}

function jsonFile() {
  return new File(['{"greeting":"Salut"}'], "fr.json", { type: "application/json" });
}

/** The import bodies sent to go-svc, read like the form fields they replaced. */
function postedForms() {
  return mocks.importTranslations.mock.calls.map(([, , body]) => ({
    get: (key: string) => (body as Record<string, unknown>)[key] ?? null,
  }));
}

beforeEach(() => {
  mocks.startUpload.mockResolvedValue({
    uploadId: "upload-1",
    upload: { url: "https://s3.example/put", method: "PUT", headers: null, expiresAt: "" },
  });
  mocks.putFile.mockResolvedValue(new Response(null, { status: 200 }));
  mocks.importTranslations.mockResolvedValue({ import: { id: IMPORT_ID } });
  mocks.translationImport.mockImplementation(async (_slug, _projectId, importId) => {
    expect(importId).toBe(IMPORT_ID);
    return {
      import: {
        id: IMPORT_ID,
        filename: "fr.json",
        sourcePath: "locales/en.json",
        locale: "fr",
        importStatus: "approved",
        state: { status: "imported", imported: 12, empty: 3, unmatched: 1 },
      },
    };
  });
  vi.stubGlobal("fetch", mocks.putFile);
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("ImportTranslationsDialog", () => {
  it("sends the selected version branch so imports bind that file", async () => {
    render(dialogTree(createQueryClient(), { branch: "feature-checkout" }));
    await chooseFiles([jsonFile()]);
    await userEvent.click(screen.getByRole("button", { name: "Import file" }));

    const [form] = postedForms();
    expect(form?.get("sourcePath")).toBe("locales/en.json");
    expect(form?.get("locale")).toBe("fr");
    expect(form?.get("branch")).toBe("feature-checkout");
    expect(form?.get("status")).toBe("needs_review");
  });

  it("suggests each file's language from its folder, and keeps files with the same name apart", async () => {
    const inFolder = (path: string) => {
      const file = new File(["<resources/>"], "strings.xml", { type: "text/xml", lastModified: 1 });
      Object.defineProperty(file, "webkitRelativePath", { value: path });
      return file;
    };
    render(
      dialogTree(createQueryClient(), {
        sourcePaths: ["app/res/values/strings.xml"],
        initialSourcePath: null,
        targetLocales: ["fr", "de"],
      }),
    );
    expect(screen.getByRole("button", { name: "Choose folder" })).toBeTruthy();
    await chooseFiles([
      inFolder("res/values-fr/strings.xml"),
      inFolder("res/values-de/strings.xml"),
    ]);
    expect(await screen.findByText("res/values-fr/strings.xml")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Import 2 files" }));

    expect(postedForms().map((form) => [form.get("sourcePath"), form.get("locale")])).toEqual([
      ["app/res/values/strings.xml", "fr"],
      ["app/res/values/strings.xml", "de"],
    ]);
  });

  it("does not take a folder's source file for the project's only language", async () => {
    const file = new File(["<resources/>"], "strings.xml", { type: "text/xml" });
    Object.defineProperty(file, "webkitRelativePath", { value: "res/values/strings.xml" });
    render(
      dialogTree(createQueryClient(), {
        sourcePaths: ["app/res/values/strings.xml"],
        initialSourcePath: null,
      }),
    );
    await chooseFiles([file]);
    expect(await screen.findByText("Choose a locale")).toBeTruthy();
  });

  it("omits branch when the files page is on the default line", async () => {
    render(dialogTree(createQueryClient()));
    await chooseFiles([jsonFile()]);
    await userEvent.click(screen.getByRole("button", { name: "Import file" }));

    const [form] = postedForms();
    expect(form?.get("branch")).toBeNull();
  });

  it("shows what each import saved once it finishes", async () => {
    render(dialogTree(createQueryClient()));
    await chooseFiles([jsonFile()]);
    await userEvent.click(screen.getByRole("button", { name: "Import file" }));

    expect(await screen.findByText("Translations imported")).toBeTruthy();
    expect(screen.getByText("12 imported")).toBeTruthy();
    expect(screen.getByText("3 empty, skipped")).toBeTruthy();
    expect(screen.getByText("1 no match")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Open in editor/ }).getAttribute("href")).toBe(
      "/org/acme/projects/project_1/files/content-editor?sourcePath=locales%2Fen.json&locale=fr",
    );
  });

  it("lists the files left out when the person stops part way", async () => {
    let finishFirst: (value: unknown) => void = () => {};
    mocks.importTranslations.mockImplementationOnce(
      () => new Promise((resolve) => (finishFirst = resolve)),
    );
    render(dialogTree(createQueryClient(), { targetLocales: ["fr", "de"] }));
    await chooseFiles([
      jsonFile(),
      new File(['{"greeting":"Hallo"}'], "de.json", { type: "application/json" }),
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Import 2 files" }));
    await userEvent.click(await screen.findByRole("button", { name: "Stop" }));
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveProperty("disabled", true);
    finishFirst({ import: { id: IMPORT_ID } });

    expect(await screen.findByText("Not imported. You stopped before this one.")).toBeTruthy();
    expect(mocks.importTranslations).toHaveBeenCalledTimes(1);
  });

  it("approves nothing when review is still wanted", async () => {
    render(dialogTree(createQueryClient()));
    await chooseFiles([jsonFile()]);
    await userEvent.click(screen.getByRole("button", { name: "None" }));
    expect(
      screen.getByText(
        "Rows whose text changed need review in the Content Editor. Unchanged rows keep their status.",
      ),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Import file" }));

    expect(postedForms()[0]?.get("status")).toBe("needs_review");
  });

  it("approves every row only when asked", async () => {
    render(dialogTree(createQueryClient()));
    await chooseFiles([jsonFile()]);
    await userEvent.click(screen.getByRole("button", { name: "All rows" }));
    await userEvent.click(screen.getByRole("button", { name: "Import file" }));

    expect(postedForms()[0]?.get("status")).toBe("approved");
  });

  it("keeps approved translations unless asked to replace them", async () => {
    render(dialogTree(createQueryClient()));
    await chooseFiles([jsonFile()]);
    expect(
      screen
        .getByRole("checkbox", { name: "Replace approved translations" })
        .getAttribute("aria-checked"),
    ).toBe("false");
    await userEvent.click(screen.getByRole("button", { name: "Import file" }));

    expect(postedForms()[0]?.get("overwriteApproved")).toBe(false);
    expect(postedForms()[0]?.get("allowEqualToSource")).toBe(false);
  });

  it("replaces approved translations when an approver asks", async () => {
    render(dialogTree(createQueryClient()));
    await chooseFiles([jsonFile()]);
    await userEvent.click(screen.getByRole("button", { name: "Changed rows" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Replace approved translations" }));
    await userEvent.click(screen.getByRole("button", { name: "Import file" }));

    expect(postedForms()[0]?.get("status")).toBe("approve_changed");
    expect(postedForms()[0]?.get("overwriteApproved")).toBe(true);
  });

  it("only offers review, and never replacing approved text, to someone who cannot approve", async () => {
    render(dialogTree(createQueryClient(), { canApprove: false }));
    await chooseFiles([jsonFile()]);

    expect(
      screen.getByText(
        "Imported translations wait for review. Only reviewers and managers can approve on import.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Changed rows" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Replace approved translations" })).toBeNull();
    // Rows equal to the source are not approved text, so this stays theirs to choose.
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Import rows that match the source text" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Import file" }));

    expect(postedForms()[0]?.get("status")).toBe("needs_review");
    expect(postedForms()[0]?.get("overwriteApproved")).toBe(false);
    expect(postedForms()[0]?.get("allowEqualToSource")).toBe(true);
  });

  it("reads the target locale and source file from a bilingual XLIFF file", async () => {
    render(
      dialogTree(createQueryClient(), {
        sourcePaths: ["checkout/acme-checkout.xliff", "locales/en.json"],
        initialSourcePath: null,
        targetLocales: ["de-DE", "fr-FR"],
      }),
    );
    await chooseFiles([new File([BILINGUAL_XLIFF], "acme-checkout.fr.xliff")]);

    expect(await screen.findByText("fr-FR · from file")).toBeTruthy();
    expect(screen.getByText("checkout/acme-checkout.xliff")).toBeTruthy();
    expect(screen.getByText("1 of 2 units translated")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Import file" }));
    const [form] = postedForms();
    expect(form?.get("sourcePath")).toBe("checkout/acme-checkout.xliff");
    expect(form?.get("locale")).toBe("fr-FR");
  });

  it("imports each translated locale of a String Catalog", async () => {
    const catalog = JSON.stringify({
      sourceLanguage: "en",
      strings: {
        greeting: {
          localizations: {
            en: { stringUnit: { value: "Hello" } },
            fr: { stringUnit: { value: "Bonjour" } },
            de: { stringUnit: { value: "Hallo" } },
            ja: { stringUnit: { value: "" } },
          },
        },
      },
    });
    render(
      dialogTree(createQueryClient(), {
        sourcePaths: ["ios/Localizable.xcstrings", "locales/en.json"],
        initialSourcePath: null,
        targetLocales: ["de-DE", "fr-FR", "ja-JP"],
      }),
    );
    await chooseFiles([new File([catalog], "Localizable.xcstrings")]);

    expect(await screen.findByText("de-DE · from file")).toBeTruthy();
    expect(screen.getByText("fr-FR · from file")).toBeTruthy();
    expect(screen.queryByText("ja-JP · from file")).toBeNull();

    // One catalog is one file, imported once per locale.
    await userEvent.click(screen.getByRole("button", { name: "Import file" }));
    const forms = postedForms();
    expect(forms.map((form) => form.get("locale"))).toEqual(["de-DE", "fr-FR"]);
    expect(forms.every((form) => form.get("sourcePath") === "ios/Localizable.xcstrings")).toBe(
      true,
    );
  });

  it("accepts an XLIFF file for a JSON source but not another format", async () => {
    render(dialogTree(createQueryClient()));
    await chooseFiles([new File(['msgid "a"'], "fr.po")]);

    expect(
      await screen.findByText("Upload a .json file or an XLIFF file for this source file."),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Import file" }));
    expect(
      screen.getByText("Some files can't import into the source file you chose."),
    ).toBeTruthy();
    expect(postedForms()).toHaveLength(0);

    await userEvent.click(screen.getByRole("button", { name: "Remove fr.po" }));
    await chooseFiles([new File([BILINGUAL_XLIFF], "fr.xliff")]);
    await userEvent.click(await screen.findByRole("button", { name: "Import file" }));
    expect(postedForms()[0]?.get("sourcePath")).toBe("locales/en.json");
  });

  it("reads the target locale and source file from the names of JSON files", async () => {
    render(
      dialogTree(createQueryClient(), {
        sourcePaths: ["locales/checkout.json", "locales/account.json"],
        initialSourcePath: null,
        targetLocales: ["de-DE", "fr-FR"],
      }),
    );
    await chooseFiles([
      new File(['{"pay":"Payer"}'], "checkout.fr-FR.json"),
      new File(['{"name":"Name"}'], "account.de-DE.json"),
    ]);
    await userEvent.click(await screen.findByRole("button", { name: "Import 2 files" }));

    await waitFor(() => expect(postedForms()).toHaveLength(2));
    expect(postedForms().map((form) => [form.get("sourcePath"), form.get("locale")])).toEqual([
      ["locales/checkout.json", "fr-FR"],
      ["locales/account.json", "de-DE"],
    ]);
  });

  it("asks for a locale before importing when the file names none", async () => {
    render(dialogTree(createQueryClient(), { targetLocales: ["de", "fr"] }));
    await chooseFiles([new File(['{"greeting":"Salut"}'], "messages.json")]);
    await userEvent.click(screen.getByRole("button", { name: "Import file" }));

    expect(
      screen.getByText("Choose a source file and a target locale for each file."),
    ).toBeTruthy();
    expect(postedForms()).toHaveLength(0);
  });
});
