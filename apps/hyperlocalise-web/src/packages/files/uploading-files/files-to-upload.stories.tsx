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
import { expect, fn, userEvent } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";
import { SelectionResultNotice } from "@/components/ui/selection-result";

import { FilesToUpload, type UploadTranslations } from "./files-to-upload";
import { fileKey } from "./picked-files";
import { translatedUpload } from "./translated-upload";

function pickedFile(path: string, kilobytes = 2) {
  const file = new File(["x".repeat(kilobytes * 1024)], path.split("/").at(-1) ?? path);
  Object.defineProperty(file, "webkitRelativePath", { value: path });
  return file;
}

const CHECKOUT = pickedFile("marketing/new-checkout.json");
const SETTINGS = pickedFile("settings.yaml", 1);
const XLIFF = pickedFile("checkout/acme-checkout.xliff", 48);
const CATALOG = pickedFile("ios/Localizable.xcstrings", 210);

const PROJECT_LOCALES = ["de-DE", "fr-FR", "ja-JP"];

const xliffInto = (locale: string | null) =>
  translatedUpload(
    {
      format: "xliff",
      sourceLocale: "en-US",
      totalUnits: 150,
      targets: [{ locale, translatedUnits: 142 }],
    },
    PROJECT_LOCALES,
    true,
  );

const CATALOG_UPLOAD = translatedUpload(
  {
    format: "xcstrings",
    sourceLocale: "en",
    totalUnits: 150,
    targets: [
      { locale: "de", translatedUnits: 98 },
      { locale: "fr", translatedUnits: 120 },
      { locale: "pt-BR", translatedUnits: 40 },
    ],
  },
  PROJECT_LOCALES,
  true,
);

const translations = (...uploads: Array<[File, ReturnType<typeof translatedUpload>]>) =>
  ({
    uploads: new Map(uploads.map(([file, upload]) => [fileKey(file), upload])),
    onIncludeChange: fn(),
    status: "needs_review",
    onStatusChange: fn(),
    protections: { allowEqualToSource: false, overwriteApproved: false },
    onProtectionsChange: fn(),
    canApprove: true,
  }) satisfies UploadTranslations;

const meta = {
  title: "Packages/Files/Uploading files/Files To Upload",
  component: FilesToUpload,
  parameters: { layout: "padded" },
  args: {
    files: [CHECKOUT, SETTINGS],
    projectSourceLocale: "en-US",
    deleteMissingKeys: { checked: false, onCheckedChange: fn() },
    onRemoveFile: fn(),
    onUpload: fn(),
  },
} satisfies Meta<typeof FilesToUpload>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ReadyToUpload: Story = {
  play: async ({ args, canvas }) => {
    await expect(canvas.getByText("2 files selected (max 10).")).toBeVisible();
    await expect(
      canvas.queryByRole("checkbox", { name: "Keep translations approved" }),
    ).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Upload" }));
    await expect(args.onUpload).toHaveBeenCalled();
  },
};

/** Where a changed source text sends approved translations back to review. */
export const KeepApproved: Story = {
  args: { keepApproved: { checked: true, onCheckedChange: fn() } },
  play: async ({ canvas }) => {
    const keep = canvas.getByRole("checkbox", { name: "Keep translations approved" });
    await expect(keep).toBeChecked();
    await expect(keep).toHaveAccessibleDescription(/typo or punctuation/);
  },
};

export const Checking: Story = {
  args: { checking: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Upload" })).toBeDisabled();
  },
};

/** Each file says how far it is, and the bar counts the bytes of all of them. */
export const Uploading: Story = {
  args: {
    files: [CHECKOUT, XLIFF, CATALOG, SETTINGS],
    uploading: true,
    progress: { completed: 1, total: 4 },
    sending: new Map([
      [fileKey(CHECKOUT), { state: "uploaded" }],
      [fileKey(XLIFF), { state: "finishing" }],
      [fileKey(CATALOG), { state: "sending", sent: 105 * 1024 }],
    ]),
    onStop: fn(),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("105 KB of 210 KB · 50%")).toBeVisible();
    await expect(canvas.getByText("48 KB · Finishing")).toBeVisible();
    await expect(canvas.getByText("1 KB · Waiting")).toBeVisible();
    await expect(await canvas.findByText("155 KB of 261 KB · 59%")).toBeVisible();
  },
};

/** One file fails and the rest go on. The bar leaves its bytes out. */
export const UploadingAfterAFailure: Story = {
  args: {
    ...Uploading.args,
    sending: new Map([
      [fileKey(CHECKOUT), { state: "failed", reason: "The file is empty" }],
      [fileKey(XLIFF), { state: "uploaded" }],
      [fileKey(CATALOG), { state: "sending", sent: 160 * 1024 }],
    ]),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Couldn't upload: The file is empty")).toBeVisible();
    await expect(canvas.getByText("160 KB of 210 KB · 76%")).toBeVisible();
  },
};

/** One file shows it too. Its server work goes on after the last byte. */
export const FinishingOneFile: Story = {
  args: {
    files: [CATALOG],
    uploading: true,
    progress: { completed: 0, total: 1 },
    sending: new Map([[fileKey(CATALOG), { state: "finishing" }]]),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Finishing the upload")).toBeVisible();
  },
};

/** Some files uploaded. The others are still in the list, each with its own reason. */
export const UploadedInPart: Story = {
  args: {
    result: (
      <SelectionResultNotice
        result={{
          title: "2 files uploaded",
          reasons: ["Couldn't upload 2 files"],
        }}
        onDismiss={() => undefined}
      />
    ),
    sending: new Map([
      [
        fileKey(CHECKOUT),
        {
          state: "failed",
          reason: "The file is not valid JSON. Line 12 has a comma too many.",
        },
      ],
      [fileKey(SETTINGS), { state: "failed", reason: null }],
    ]),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^Couldn't upload: The file is not valid JSON/)).toBeVisible();
    await expect(canvas.getByText("2 files uploaded")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Upload" })).toBeEnabled();
  },
};

export const UploadFailed: Story = {
  args: {
    result: <FailureNotice title="Couldn't upload 1 file" onDismiss={() => undefined} />,
    files: [CHECKOUT],
    sending: new Map([
      [fileKey(CHECKOUT), { state: "failed", reason: "This branch is protected." }],
    ]),
  },
};

export const WithTranslations: Story = {
  args: { files: [XLIFF], translations: translations([XLIFF, xliffInto("fr-FR")]) },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByText(/^Bilingual ·/)).toBeVisible();
    const include = canvas.getByRole("checkbox", { name: /^Also import the French/ });
    await expect(include).toBeChecked();
    await expect(canvas.getByRole("combobox", { name: "Approve" })).toHaveTextContent("None");
    await userEvent.click(include);
    await expect(args.translations?.onIncludeChange).toHaveBeenCalledWith(XLIFF, false);
  },
};

export const StringCatalog: Story = {
  args: { files: [CATALOG], translations: translations([CATALOG, CATALOG_UPLOAD]) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^String Catalog · .*→ 3 languages$/)).toBeVisible();
    await expect(
      canvas.getByRole("checkbox", { name: /^Also import translations for German.*French/ }),
    ).toBeChecked();
    await expect(canvas.getByText(/de-DE 98 of 150, fr-FR 120 of 150/)).toBeVisible();
    await expect(canvas.getByText(/isn't a target language, so it's skipped/)).toBeVisible();
  },
};

export const NotATargetLocale: Story = {
  args: { files: [XLIFF], translations: translations([XLIFF, xliffInto("fr-CA")]) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/isn't a target language of this project/)).toBeVisible();
    await expect(canvas.queryByRole("checkbox", { name: /Also import/ })).toBeNull();
  },
};

/** Its text isn't source text here, so nothing uploads until it is removed. */
export const WrongSourceLocale: Story = {
  args: {
    files: [XLIFF, SETTINGS],
    projectSourceLocale: "de-DE",
    wrongSourceLocales: new Map([[fileKey(XLIFF), "en-US"]]),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/source language is .*, but this project translates from/),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Upload" })).toBeDisabled();
  },
};

const LONG = pickedFile(
  "apps/ios/Hyperlocalise/Resources/onboarding/Localizable-onboarding-experiment-variant-b [approved by legal].xcstrings",
  18_400,
);

/** Every option at once, long paths, and a file that names no locale. */
export const WorstCase: Story = {
  args: {
    files: [LONG, XLIFF, CHECKOUT, pickedFile("a.po", 0), CATALOG],
    keepApproved: { checked: false, onCheckedChange: fn() },
    wrongSourceLocales: new Map([[fileKey(CATALOG), "zh-Hant-HK"]]),
    translations: translations([LONG, CATALOG_UPLOAD], [XLIFF, xliffInto(null)]),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("listitem")).toHaveLength(5);
    await expect(canvas.getByText(/doesn't name its target language/)).toBeVisible();
  },
};
