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
import { expect, fn, userEvent, waitFor } from "storybook/test";

import { createProjectFileRecord } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files.fixture";

import { ContentEditorFilesSidebar } from "./content-editor-files-sidebar";

type SampleFile = readonly [path: string, total: number, translated: number, approved: number];

const TYPICAL: readonly SampleFile[] = [
  ["marketing/home.json", 48, 48, 48],
  ["marketing/pricing.json", 36, 26, 14],
  ["marketing/partners.docx", 60, 60, 41],
  ["app/mobile/en.xcstrings", 120, 0, 0],
];

/** Long and look-alike names, every kind of file, other scripts, deep folders, tiny and huge files. */
const HIDDEN_PATH = "apps/storefront/src/modules/account/locales/en/account.json";
const UNREADABLE_PATH = "Kampagnen 2026/Q3/Pr\u00e9isentatioun.pptx";
const WORST: readonly SampleFile[] = [
  [
    "apps/storefront/src/modules/checkout/locales/en/checkout-payment-confirmation-errors.json",
    1284,
    1271,
    0,
  ],
  [
    "apps/storefront/src/modules/checkout/locales/en/checkout-payment-confirmation-emails.json",
    3,
    3,
    2,
  ],
  [HIDDEN_PATH, 1, 0, 0],
  [
    "Kampagnen 2026/Q3/Benachrichtigungseinstellungen und Datenschutzerkl\u00e4rung (\u00fcberarbeitet) v12-final.docx",
    312,
    140,
    31,
  ],
  [
    "Kampagnen 2026/Q3/Benachrichtigungseinstellungen und Datenschutzerkl\u00e4rung (\u00fcberarbeitet) v13-final.docx",
    312,
    312,
    312,
  ],
  [UNREADABLE_PATH, 60, 7, 0],
  ["mobile/ios/en.lproj/Localizable.strings", 940, 752, 188],
  ["mobile/ios/en.lproj/Localizable.stringsdict", 22, 22, 18],
  ["mobile/android/app/src/main/res/values/strings.xml", 880, 528, 528],
  ["web/messages/en.po", 73, 73, 29],
  ["web/messages/messages.en.xliff", 73, 36, 0],
  ["java/messages_en.properties", 9000, 0, 0],
  ["legal/\u738b\u79c0\u82f1 \u5951\u7d04\u66f8.pdf", 40, 0, 0],
  [
    "legal/\u0633\u064a\u0627\u0633\u0629 \u0627\u0644\u062e\u0635\u0648\u0635\u064a\u0629.md",
    12,
    12,
    12,
  ],
  ["video/onboarding-walkthrough-2026-08-14.srt", 140, 126, 126],
  ["images/hero-banner@2x.png", 1, 0, 0],
  ["prices.xlsx", 210, 210, 0],
  ["newsletter.html", 18, 18, 18],
  ["a.md", 1, 0, 0],
];

function sampleArgs(samples: readonly SampleFile[]) {
  return {
    files: samples.map(([sourcePath]) =>
      createProjectFileRecord({
        sourcePath,
        filename: sourcePath.slice(sourcePath.lastIndexOf("/") + 1),
        latestJob: null,
        isHidden: sourcePath === HIDDEN_PATH,
        ...(sourcePath === UNREADABLE_PATH
          ? { ingestState: "failed" as const, ingestError: "The file is protected by a password" }
          : {}),
      }),
    ),
    fileProgress: samples.map(([sourcePath, total, translated, approved]) => ({
      sourcePath,
      translationProgress: Math.floor((translated / total) * 100),
      approvalProgress: Math.floor((approved / total) * 100),
      phrases: { total, translated, approved },
    })),
    selectedSourcePath: samples[0]?.[0] ?? null,
  };
}

const meta = {
  title: "Content Editor/Files Panel",
  component: ContentEditorFilesSidebar,
  parameters: { layout: "fullscreen" },
  args: {
    ...sampleArgs(TYPICAL),
    onSelectFile: fn(),
    onSelectAllFiles: fn(),
    onHiddenFilesHiddenChange: fn(),
    fileActions: {
      organizationSlug: "acme",
      projectId: "project_1",
      highlightLocale: "fr",
      onDownloadFile: fn(),
      onSetFileHidden: fn(),
    },
  },
  argTypes: { className: { control: false } },
  decorators: [
    // The width the panel opens at.
    (Story) => (
      <div className="h-dvh w-70">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ContentEditorFilesSidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

function row(canvasElement: HTMLElement, sourcePath: string) {
  return canvasElement
    .querySelector("file-tree-container")
    ?.shadowRoot?.querySelector<HTMLElement>(`[data-source-path="${sourcePath}"]`);
}

export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await waitFor(() => {
      void expect(row(canvasElement, "marketing/pricing.json")).toHaveTextContent("10 left");
      void expect(row(canvasElement, "marketing/partners.docx")).toHaveTextContent("19 to review");
      void expect(row(canvasElement, "marketing/home.json")).toHaveTextContent("Approved");
    });
    // Its folder holds nothing else, so the row says where the file is.
    await expect(row(canvasElement, "app/mobile/en.xcstrings")).toHaveTextContent("app / mobile");
    await userEvent.click(row(canvasElement, "app/mobile/en.xcstrings")!);
    await expect(args.onSelectFile).toHaveBeenCalledWith("app/mobile/en.xcstrings");
  },
};

/** Names that differ only at the end, deep folders, other scripts, and very small and large files. */
export const WorstCase: Story = {
  args: sampleArgs(WORST),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      void expect(row(canvasElement, UNREADABLE_PATH)).toHaveTextContent("Couldn't read");
      void expect(row(canvasElement, HIDDEN_PATH)).toHaveTextContent("Hidden");
    });
  },
};

/** As narrow as people can drag it. */
export const Narrowest: Story = {
  args: sampleArgs(WORST),
  decorators: [
    (Story) => (
      <div className="h-full w-56">
        <Story />
      </div>
    ),
  ],
};

export const SearchByFolder: Story = {
  args: sampleArgs(WORST),
  play: async ({ canvas, canvasElement }) => {
    await userEvent.type(canvas.getByRole("searchbox", { name: "Search files" }), "android");
    await waitFor(() => {
      void expect(
        row(canvasElement, "mobile/android/app/src/main/res/values/strings.xml"),
      ).toBeTruthy();
      void expect(row(canvasElement, "a.md")).toBeFalsy();
    });
  },
};

export const NoFiles: Story = {
  args: { files: [], fileProgress: [], selectedSourcePath: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No files yet")).toBeVisible();
  },
};
