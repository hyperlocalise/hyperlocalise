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
import { expect, screen, userEvent, waitFor } from "storybook/test";

import type { VisualWorkflowSourceUploadTriggerConfig } from "@/lib/visual-workflows/schema/types";

import { SourceFilePickerDialog } from "./source-file-picker-dialog";
import type { SourcePaths } from "./source-paths";
import { SourceUploadFields } from "./source-upload-fields";

const PROJECTS = [
  { id: "web", name: "Website" },
  { id: "app", name: "Mobile app" },
];

const FILES: SourcePaths = {
  paths: ["locales/en/home.json", "locales/en/checkout.json", "docs/start.md"],
  failed: false,
  onRetry: () => {},
};

const meta = {
  title: "Packages/Workflows/Choosing source files",
  decorators: [
    (Story) => (
      <main className="max-w-md p-6">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function FieldsStory() {
  const [config, setConfig] = useState<VisualWorkflowSourceUploadTriggerConfig>({
    kind: "trigger.source_upload",
    projectId: "web",
    pathPatterns: ["locales/en/**"],
  });
  const [pickerProjectId, setPickerProjectId] = useState<string>();
  return (
    <SourceUploadFields
      config={config}
      onChangeConfig={setConfig}
      projects={PROJECTS}
      browsing={{
        files: FILES,
        pickerProjectId,
        onPickerProjectChange: setPickerProjectId,
        pickerFiles: FILES,
      }}
    />
  );
}

/** Which uploads start a workflow, and which files of the project that covers now. */
export const Filter: Story = {
  render: () => <FieldsStory />,
  play: async ({ canvas }) => {
    await expect(canvas.getByText("locales/en/home.json")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: /Browse/ }));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeVisible());
  },
};

function PickerStory({ files }: { files: SourcePaths }) {
  const [projectId, setProjectId] = useState("web");
  return (
    <SourceFilePickerDialog
      open
      onOpenChange={() => {}}
      projects={PROJECTS}
      projectId={projectId}
      onProjectChange={setProjectId}
      patterns={["locales/en/**"]}
      maxPicks={20}
      files={files}
      onConfirm={() => {}}
    />
  );
}

export const Picker: Story = {
  render: () => <PickerStory files={FILES} />,
};

export const PickerCouldNotLoad: Story = {
  render: () => <PickerStory files={{ paths: undefined, failed: true, onRetry: () => {} }} />,
};
