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
import { expect, fn, screen, userEvent } from "storybook/test";

import { createDefaultConfig } from "@/lib/visual-workflows/catalog/node-catalog";
import type {
  VisualCatalogType,
  VisualNodeConfig,
  VisualWorkflowRfNode,
} from "@/lib/visual-workflows/schema/types";

import { LanguageGroupsDialog } from "./language-groups-dialog";
import {
  TaskClaimAccessNote,
  TaskOpensAfterField,
  TaskSplitField,
  type CreateTaskConfig,
} from "./task-fields";
import type { LanguageGroup, WorkStepCount } from "./work-options";
import { WorkWhatConvertButton, WorkWhatLine, type WorkWhatPart } from "./work-what-line";

const COUNT: WorkStepCount = {
  status: "ready",
  stale: false,
  preview: {
    counts: { files: 12, languages: 4, strings: 1240, words: 9800 },
    languages: ["fr", "de", "ja", "es"],
    files: [],
  },
};

const GROUPS: LanguageGroup[] = [{ id: "tier1", name: "Tier 1", locales: ["fr", "de"] }];

const SCOPE = {
  files: { mode: "trigger" },
  languages: { mode: "only", locales: ["fr"] },
  strings: { state: "untranslated" },
};

function node(
  id: string,
  type: VisualCatalogType,
  patch: Record<string, unknown> = {},
): VisualWorkflowRfNode {
  const config = { ...createDefaultConfig(type), ...patch } as VisualNodeConfig;
  return {
    id,
    type,
    position: { x: 0, y: 0 },
    data: { catalogType: type, config, runStatus: "idle" },
  };
}

const meta = {
  title: "Packages/Workflows/Choosing work",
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

function LineStory({ count = COUNT }: { count?: WorkStepCount }) {
  const [step, setStep] = useState(() =>
    node("translate", "action.machine_translate", { projectId: "web", scope: SCOPE }),
  );
  const [openPart, setOpenPart] = useState<WorkWhatPart | null>(null);
  return (
    <WorkWhatLine
      node={step}
      nodes={[step]}
      edges={[]}
      stepTitle={() => "AI translate"}
      onChangeConfig={(config) => setStep({ ...step, data: { ...step.data, config } })}
      openPart={openPart}
      onOpenPartChange={setOpenPart}
      count={count}
      groups={{ value: GROUPS, loading: false }}
      fileOptions={{
        value: {
          files: [
            { sourceFileId: "home", path: "locales/en/home.json" },
            { sourceFileId: "checkout", path: "locales/en/checkout.json" },
          ],
          complete: true,
        },
        loading: false,
      }}
      projectLanguages={{ value: ["fr", "de", "ja", "es"], loading: false }}
      onManageGroups={() => {}}
    />
  );
}

/** Which files, languages and strings a step works on, as one sentence. */
export const Sentence: Story = {
  render: () => <LineStory />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /French/ }));
    const german = await screen.findByRole("checkbox", { name: /German/ });
    await userEvent.click(german);
    await expect(german).toBeChecked();
  },
};

/** The project isn't known yet, so nothing can be counted. */
export const NeedsAProject: Story = {
  render: () => <LineStory count={{ status: "needs_project" }} />,
};

/** A step from before the sentence existed. */
export const OlderStep: Story = {
  render: () => (
    <WorkWhatConvertButton
      node={node("translate", "action.machine_translate")}
      edges={[]}
      onChangeConfig={() => {}}
    />
  ),
};

const UPLOAD = node("upload", "trigger.source_upload");
const TRANSLATE = node("translate", "action.machine_translate", { scope: SCOPE });
const EDGES = [
  { id: "a", source: "upload", target: "translate" },
  { id: "b", source: "translate", target: "review" },
];

function TaskStory() {
  const [config, setConfig] = useState(
    () =>
      node("review", "action.create_task", { scope: SCOPE, assignmentMode: "claim" }).data
        .config as CreateTaskConfig,
  );
  const review: VisualWorkflowRfNode = {
    ...node("review", "action.create_task"),
    data: { catalogType: "action.create_task", config, runStatus: "idle" },
  };
  const change = (next: VisualNodeConfig) => setConfig(next as CreateTaskConfig);
  return (
    <div className="grid gap-4">
      <TaskSplitField config={config} count={COUNT} onChangeConfig={change} />
      <TaskClaimAccessNote config={config} />
      <TaskOpensAfterField
        node={review}
        config={config}
        nodes={[UPLOAD, TRANSLATE, review]}
        edges={EDGES}
        stepTitle={(id) => (id === "translate" ? "AI translate" : id)}
        onChangeConfig={change}
      />
    </div>
  );
}

/** How the work is divided into tasks, and what they wait for. */
export const Tasks: Story = {
  render: () => <TaskStory />,
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId("vw-create-task-makes")).toHaveTextContent("4");
  },
};

const onCreate = fn(async () => {});

/** The workspace's named sets of languages. */
export const LanguageGroups: Story = {
  render: () => (
    <LanguageGroupsDialog
      open
      onOpenChange={() => {}}
      groups={GROUPS}
      loadFailed={false}
      onRetryLoad={() => {}}
      onCreate={onCreate}
      onUpdate={async () => {}}
      onDelete={async () => {
        throw new Error("Not allowed");
      }}
      problemOf={() => "not_allowed"}
    />
  ),
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: /Delete.*Tier 1/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete group" }));
    await expect(
      await screen.findByText("Only workspace admins can change language groups."),
    ).toBeVisible();
  },
};
