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
import { useState, type ComponentProps } from "react";
import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor } from "storybook/test";

import {
  APP_SHELL_STORY_ORGANIZATION_SLUG,
  APP_SHELL_STORY_PROJECT_ID,
  AppShellStoryFrame,
} from "@/components/app-shell/app-shell.stories.fixture";
import { moveWithFilesList } from "@/components/app-shell/files-and-editor-transition";
import { Button } from "@/components/ui/button";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import {
  projectFilesSample,
  TYPICAL_FILES,
  WORST_FILES,
} from "@/packages/files/browsing-files/project-files-samples.fixture";

import { ProjectFileContentEditorEarly } from "./project-file-content-editor-loading";
import { createProjectFileRecord } from "./project-files.fixture";
import { ProjectFilesPageContent } from "./project-files-page-content";

const HOUR_MS = 3_600_000;

function filesHandlers(
  samples: typeof TYPICAL_FILES,
  {
    projectMs = 0,
    branchesMs = 0,
    filesMs = 0,
    progressMs = 0,
    fails = false,
    targetLocales = ["fr-FR", "de-DE", "ja-JP"],
    branches = [DEFAULT_PROJECT_BRANCH_NAME],
  }: {
    projectMs?: number;
    branchesMs?: number;
    filesMs?: number | "infinite";
    progressMs?: number | "infinite";
    fails?: boolean;
    targetLocales?: string[];
    branches?: string[];
  } = {},
) {
  const { files, fileProgress } = projectFilesSample(samples);
  const project = {
    id: APP_SHELL_STORY_PROJECT_ID,
    name: "Website",
    sourceLocale: "en",
    targetLocales,
  };
  return [
    http.get("*/v1/orgs/:organizationSlug/projects/:projectId", async () => {
      await delay(projectMs);
      return HttpResponse.json({ project });
    }),
    http.get("*/v1/orgs/:organizationSlug/projects", () =>
      HttpResponse.json({ projects: [project] }),
    ),
    http.get("*/v1/orgs/:organizationSlug/projects/:projectId/files/branches", async () => {
      await delay(branchesMs);
      return HttpResponse.json({
        branches: branches.map((name, index) => ({ name, isDefault: index === 0 })),
      });
    }),
    http.get("*/v1/orgs/:organizationSlug/projects/:projectId/file-progress", async () => {
      await delay(progressMs);
      return HttpResponse.json({ files: fileProgress });
    }),
    http.get("*/v1/orgs/:organizationSlug/projects/:projectId/files", async ({ request }) => {
      await delay(filesMs);
      if (fails) return HttpResponse.json({ error: "internal_error" }, { status: 500 });
      const limit = Number(new URL(request.url).searchParams.get("limit") ?? files.length);
      return HttpResponse.json({
        files: files.slice(0, limit).map((file, index) =>
          createProjectFileRecord({
            ...file,
            filename: file.sourcePath.split("/").at(-1) ?? "",
            latestJob: null,
            uploadedAt: new Date(Date.now() - Math.min(index + 1, 24) ** 3 * HOUR_MS).toISOString(),
          } as Parameters<typeof createProjectFileRecord>[0]),
        ),
      });
    }),
  ];
}

const meta = {
  title: "App/Files/Page",
  component: ProjectFilesPageContent,
  parameters: {
    layout: "fullscreen",
    phone: { firstRow: "file-tree-container" },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/en/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/projects/${APP_SHELL_STORY_PROJECT_ID}/files`,
      },
    },
    msw: { handlers: filesHandlers(TYPICAL_FILES) },
  },
  args: {
    organizationSlug: APP_SHELL_STORY_ORGANIZATION_SLUG,
    projectId: APP_SHELL_STORY_PROJECT_ID,
  },
  decorators: [
    (Story) => (
      <AppShellStoryFrame>
        <Story />
      </AppShellStoryFrame>
    ),
  ],
} satisfies Meta<typeof ProjectFilesPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

function row(canvasElement: HTMLElement, sourcePath: string) {
  return canvasElement
    .querySelector("file-tree-container")
    ?.shadowRoot?.querySelector<HTMLElement>(`[data-source-path="${sourcePath}"]`);
}

export const Default: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByRole("heading", { level: 1, name: "Files" })).toBeVisible();
    await waitFor(() => {
      void expect(row(canvasElement, "marketing/pricing.json")).toHaveTextContent("10 left");
    });
  },
};

const NAVIGATION = {
  pathname: `/en/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/projects/${APP_SHELL_STORY_PROJECT_ID}/files`,
};
/** For the check on a phone, which looks how high the list starts. */
const NO_LIST = { firstRow: "" };
const LONG_BRANCH = "feature/HL-2131-checkout-confirmation-emails-for-returning-customers";

/** Every kind of file, long and look-alike names, other scripts, deep folders, huge and tiny files. */
export const WorstCase: Story = {
  parameters: { msw: { handlers: filesHandlers(WORST_FILES) } },
};

/** The longest language name, a long branch and a search that finds nothing. */
export const LongChoices: Story = {
  parameters: {
    msw: {
      handlers: filesHandlers(WORST_FILES, {
        targetLocales: ["zh-Hant-TW"],
        branches: [DEFAULT_PROJECT_BRANCH_NAME, LONG_BRANCH],
      }),
    },
    nextjs: {
      appDirectory: true,
      navigation: { ...NAVIGATION, query: { branch: LONG_BRANCH } },
    },
  },
};

export const NothingFound: Story = {
  play: async ({ canvas }) => {
    await userEvent.type(
      await canvas.findByRole("searchbox", { name: "Search files" }),
      "Benachrichtigungseinstellungen",
    );
    // One is in the field, and one below the message that nothing was found.
    await waitFor(() =>
      expect(canvas.getAllByRole("button", { name: "Clear search" })).toHaveLength(2),
    );
    await userEvent.click(canvas.getAllByRole("button", { name: "Clear search" })[1]!);
    await expect(canvas.getByRole("searchbox", { name: "Search files" })).toHaveValue("");
    await userEvent.type(canvas.getByRole("searchbox", { name: "Search files" }), "pricing.docx");
  },
};

export const NoFiles: Story = {
  parameters: { msw: { handlers: filesHandlers([]) }, phone: NO_LIST },
};

/** One file with one string, all done. */
export const OneFile: Story = {
  parameters: { msw: { handlers: filesHandlers([["a.md", 1, 1, 1]]) } },
};

/** More files than the page loads at once, with millions of strings. */
export const ThousandFiles: Story = {
  parameters: {
    msw: {
      handlers: filesHandlers(
        Array.from({ length: 1000 }, (_, index) => [
          `help/section-${index % 40}/article-${index}.md`,
          12_345,
          (index * 97) % 12_345,
          (index * 31) % 12_345,
        ]),
      ),
    },
  },
};

export const FilesFailed: Story = {
  parameters: {
    msw: { handlers: filesHandlers(TYPICAL_FILES, { fails: true }) },
    phone: NO_LIST,
  },
};

/** Everything arrives on its own, as on a slow connection. */
export const SlowConnection: Story = {
  parameters: {
    msw: {
      handlers: filesHandlers(WORST_FILES, {
        projectMs: 400,
        branchesMs: 800,
        filesMs: 1200,
        progressMs: 2000,
      }),
    },
  },
};

export const Loading: Story = {
  parameters: {
    phone: NO_LIST,
    msw: {
      handlers: filesHandlers(TYPICAL_FILES, { filesMs: "infinite", progressMs: "infinite" }),
    },
  },
};

/** The page and the editor in one place, as the app shows them after a click. */
function FilesThenEditor(props: ComponentProps<typeof ProjectFilesPageContent>) {
  const [isOpen, setIsOpen] = useState(false);
  const move = () =>
    moveWithFilesList(isOpen ? "page" : "editor", () => setIsOpen((open) => !open));
  return (
    <>
      {isOpen ? (
        <ProjectFileContentEditorEarly
          organizationSlug={props.organizationSlug}
          projectId={props.projectId}
        />
      ) : (
        <ProjectFilesPageContent {...props} />
      )}
      <Button onClick={move}>Move</Button>
    </>
  );
}

/** The list on the Files page becomes the files panel of the editor, and turns back into the list. */
export const OpensInTheEditor: Story = {
  // A narrow editor has no files panel for the list to go to.
  globals: { viewport: { value: "desktop", isRotated: false } },
  parameters: {
    nextjs: {
      navigation: {
        ...NAVIGATION,
        query: {
          sourcePath: "marketing/pricing.json",
          locale: "fr-FR",
          branch: DEFAULT_PROJECT_BRANCH_NAME,
        },
      },
    },
  },
  render: (args) => <FilesThenEditor {...args} />,
  play: async ({ canvas, canvasElement }) => {
    await waitFor(() => {
      void expect(row(canvasElement, "marketing/pricing.json")).toHaveTextContent("10 left");
    });
    const travels = () =>
      document
        .getAnimations()
        .some(
          ({ effect }) =>
            (effect as KeyframeEffect).pseudoElement === "::view-transition-group(files-list)",
        );
    const place = (name: string) => canvasElement.querySelector(`[data-files-list="${name}"]`);
    const move = () => userEvent.click(canvas.getByRole("button", { name: "Move" }));
    // The first time, the code of the editor may still be on its way, and nothing travels.
    await move();
    await waitFor(() => expect(place("editor")).toBeInTheDocument(), { timeout: 5000 });
    await waitFor(() =>
      expect(document.documentElement).not.toHaveAttribute("data-files-list-moves"),
    );
    for (const next of ["page", "editor"]) {
      await move();
      await waitFor(() => expect(travels()).toBe(true), { interval: 10 });
      await expect(place(next)).toBeInTheDocument();
      await waitFor(() => expect(travels()).toBe(false));
    }
    await waitFor(() => expect(row(canvasElement, "marketing/pricing.json")).toBeVisible());
  },
};
