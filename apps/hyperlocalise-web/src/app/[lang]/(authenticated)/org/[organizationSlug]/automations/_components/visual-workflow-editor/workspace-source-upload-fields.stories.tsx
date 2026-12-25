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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import type { VisualWorkflowSourceUploadTriggerConfig } from "@/lib/visual-workflows/schema/types";

import type { SourceUploadProjectFiles } from "./source-upload-project-files";
import { WorkspaceSourceUploadFields } from "./workspace-source-upload-fields";

const PROJECTS = [
  { id: "proj_web", name: "Web app" },
  { id: "proj_docs", name: "Docs site" },
];

const PROJECT_PATHS: Record<string, string[]> = {
  proj_web: [
    "locales/en/app.json",
    "locales/en/checkout.json",
    "locales/en/settings/profile.json",
    "locales/en/settings/billing.json",
    "locales/fr/app.json",
    "content/blog/launch.md",
    "content/blog/pricing.mdx",
    "README.md",
  ],
  proj_docs: ["docs/intro.md", "docs/guides/setup.md", "docs/guides/[beta] api.md"],
};

const storyProjectFiles: SourceUploadProjectFiles = {
  organizationSlug: "acme",
  load: async (projectId) => PROJECT_PATHS[projectId] ?? [],
};

function Playground({
  initial,
  withFiles = false,
}: {
  initial: VisualWorkflowSourceUploadTriggerConfig;
  withFiles?: boolean;
}) {
  const [config, setConfig] = useState(initial);
  const [queryClient] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <div className="w-[360px] rounded-xl border border-border bg-card p-4">
        <WorkspaceSourceUploadFields
          config={config}
          onChangeConfig={setConfig}
          projects={PROJECTS}
          projectFiles={withFiles ? storyProjectFiles : undefined}
        />
      </div>
    </QueryClientProvider>
  );
}

const meta = {
  title: "App/Automations/Visual workflow/Source upload settings",
  component: Playground,
  args: { initial: { kind: "trigger.source_upload" } },
} satisfies Meta<typeof Playground>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EveryFile: Story = {};

export const GlobPatterns: Story = {
  args: {
    initial: {
      kind: "trigger.source_upload",
      pathPatterns: ["locales/en/**/*.json", "*.{md,mdx}"],
    },
  },
};

export const RegexWithAnError: Story = {
  args: {
    initial: {
      kind: "trigger.source_upload",
      uploads: "new",
      pathSyntax: "regex",
      pathPatterns: ["^locales/en/.*\\.json$", "(unclosed"],
    },
  },
};

export const OncePerSyncOrUpload: Story = {
  args: {
    initial: { kind: "trigger.source_upload", startRun: "batch", skipUnchanged: true },
  },
};

export const MatchCount: Story = {
  args: {
    withFiles: true,
    initial: {
      kind: "trigger.source_upload",
      projectId: "proj_web",
      pathPatterns: ["locales/en/**", "/README.md"],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("5 of 8 files in Web app match")).toBeInTheDocument();
  },
};

export const BrowseFiles: Story = {
  args: {
    withFiles: true,
    initial: {
      kind: "trigger.source_upload",
      projectId: "proj_web",
      pathPatterns: ["*.mdx", "/README.md"],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    await userEvent.click(await canvas.findByRole("button", { name: "Browse files" }));
    const dialog = within(await body.findByRole("dialog"));
    await userEvent.click(await dialog.findByRole("button", { name: "Open locales" }));
    await userEvent.click(await dialog.findByRole("checkbox", { name: "locales/en" }));
    await expect(await dialog.findByText("Whole folder")).toBeInTheDocument();

    // Picks stay with their project: another project starts empty, and coming back restores them.
    await userEvent.click(await dialog.findByRole("button", { name: /^Project:/ }));
    await userEvent.click(await body.findByRole("option", { name: /Docs site/ }));
    await expect(await dialog.findByRole("checkbox", { name: "docs" })).toBeInTheDocument();
    await expect(dialog.queryByRole("button", { name: "Remove README.md" })).toBeNull();
    await userEvent.click(await dialog.findByRole("button", { name: /^Project:/ }));
    await userEvent.click(await body.findByRole("option", { name: /Web app/ }));
    await expect(
      await dialog.findByRole("button", { name: "Remove README.md" }),
    ).toBeInTheDocument();
    await expect(
      await dialog.findByRole("button", { name: "Remove locales/en/" }),
    ).toBeInTheDocument();
  },
};
