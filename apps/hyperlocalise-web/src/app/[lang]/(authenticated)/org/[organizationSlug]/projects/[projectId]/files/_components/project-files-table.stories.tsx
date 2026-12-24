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

import {
  projectFilesSample,
  TYPICAL_FILES,
  UNREADABLE_SAMPLE_PATH,
  WORST_FILES,
} from "./project-files-samples.fixture";
import { createProjectFileRecord } from "./project-files.fixture";
import { ProjectFilesTable } from "./project-files-table";

const HOUR_MS = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR_MS).toISOString();

const job = (status: "queued" | "running" | "failed" | "succeeded") => ({
  id: `job_${status}`,
  status,
  createdAt: ago(1),
  type: "file" as const,
});

const meta = {
  title: "App/Project/Files/Table",
  component: ProjectFilesTable,
  parameters: { layout: "padded" },
  args: {
    ...projectFilesSample(TYPICAL_FILES, {
      "marketing/home.json": { uploadedAt: ago(26) },
      "marketing/pricing.json": { uploadedAt: ago(2) },
      "marketing/partners.docx": { uploadedAt: ago(24 * 90) },
      "app/mobile/en.xcstrings": { uploadedAt: ago(0.2), latestJob: job("running") },
    }),
    onSelectFile: fn(),
    fileActions: {
      organizationSlug: "acme",
      projectId: "project_1",
      highlightLocale: "fr",
      onDownloadFile: fn(),
    },
  },
} satisfies Meta<typeof ProjectFilesTable>;

export default meta;
type Story = StoryObj<typeof meta>;

function row(canvasElement: HTMLElement, sourcePath: string) {
  return canvasElement
    .querySelector("file-tree-container")
    ?.shadowRoot?.querySelector<HTMLElement>(`[data-source-path="${sourcePath}"]`);
}

export const Default: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText("Translated")).toBeVisible();
    await waitFor(() => {
      void expect(row(canvasElement, "marketing/pricing.json")).toHaveTextContent(
        /10 left.*72%.*36.*2 hours ago/,
      );
    });
    // Its strings have a column, so the status says that work is going on.
    await expect(row(canvasElement, "app/mobile/en.xcstrings")).toHaveTextContent("Running");
  },
};

const send = {
  destinationProjectId: "project_2",
  destinationProjectName: "Help center and onboarding emails for partners",
  locale: "de-DE",
  sentAt: ago(48),
  replacedInDestination: false,
};

/** Names that differ only at the end, deep folders, other scripts, notes, failed work. */
export const WorstCase: Story = {
  args: {
    ...projectFilesSample(WORST_FILES, {
      "web/messages/en.po": { latestJob: job("failed"), uploadedAt: ago(24 * 200) },
      "prices.xlsx": { latestJob: job("queued"), uploadedAt: ago(30) },
      "newsletter.html": { latestJob: job("succeeded"), uploadedAt: ago(24 * 6) },
    }),
    fileSends: new Map([
      ["newsletter.html", [{ ...send, sourcePath: "newsletter.html", changedSinceSent: true }]],
      ["a.md", [{ ...send, sourcePath: "a.md", changedSinceSent: false }]],
    ]),
    fileReceipts: new Map([
      [
        "mobile/android/app/src/main/res/values/strings.xml",
        {
          sourcePath: "mobile/android/app/src/main/res/values/strings.xml",
          fromProjectName: "Marketing website, all regions and brands",
          locale: "en",
          receivedAt: ago(5),
          replaced: null,
          sentAutomatically: true,
        },
      ],
    ]),
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      void expect(row(canvasElement, UNREADABLE_SAMPLE_PATH)).toHaveTextContent("Couldn't read");
      void expect(row(canvasElement, "newsletter.html")).toHaveTextContent("Changed since sent");
    });
  },
};

/** Too narrow for columns, so each file has two lines. */
export const Phone: Story = {
  args: WorstCase.args,
  decorators: [
    (Story) => (
      <div className="w-80">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas, canvasElement }) => {
    await waitFor(() => {
      void expect(row(canvasElement, "a.md")).toHaveTextContent("1 left");
      void expect(row(canvasElement, "a.md")).toHaveTextContent("Sent");
    });
    await expect(canvas.queryByText("Translated")).toBeNull();
  },
};

/** A project with no target language has no work to count yet. */
export const NoLanguage: Story = {
  args: { fileProgress: [] },
};

export const SearchFiles: Story = {
  play: async ({ canvas, canvasElement }) => {
    await userEvent.type(canvas.getByRole("searchbox", { name: "Search files" }), "mobile");
    await waitFor(() => {
      void expect(row(canvasElement, "app/mobile/en.xcstrings")).toBeTruthy();
      void expect(row(canvasElement, "marketing/home.json")).toBeFalsy();
    });
  },
};

/** 1,000 files, the most the page loads. */
export const ManyFiles: Story = {
  args: {
    files: Array.from({ length: 1000 }, (_, index) =>
      createProjectFileRecord({
        sourcePath: `help/section-${index % 40}/article-${index}.md`,
        filename: `article-${index}.md`,
        latestJob: null,
      }),
    ),
    fileProgress: [],
    selectedSourcePath: null,
  },
};
