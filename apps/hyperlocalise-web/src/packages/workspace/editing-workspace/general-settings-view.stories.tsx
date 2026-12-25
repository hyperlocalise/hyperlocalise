"use client";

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
import { expect, userEvent } from "storybook/test";

import { AiSwitch } from "@/packages/ai/switching-ai/ai-switch";
import { SettingsSection } from "@/components/settings/settings-section";
import { Button } from "@/components/ui/button";

import { GeneralSettingsView } from "./general-settings-view";
import { SampleWorkspaceRow } from "./sample-workspace-row";
import { WorkspaceSettingsFormView, type WorkspaceField } from "./workspace-settings-form-view";

type PreviewProps = {
  canUpdateWorkspace: boolean;
  initialEditing: WorkspaceField | null;
  pending: boolean;
  initialSampleLoaded: boolean;
};

function GeneralSettingsPreview({
  canUpdateWorkspace,
  initialEditing,
  pending,
  initialSampleLoaded,
}: PreviewProps) {
  const [savedName, setSavedName] = useState("Hyperlocalise");
  const [savedSlug, setSavedSlug] = useState("hyperlocalise");
  const [name, setName] = useState(savedName);
  const [slug, setSlug] = useState(savedSlug);
  const [editing, setEditing] = useState(initialEditing);
  const [sampleLoaded, setSampleLoaded] = useState(initialSampleLoaded);
  const [aiDisabled, setAiDisabled] = useState(false);
  return (
    <div className="mx-auto w-full max-w-[860px] p-6">
      <GeneralSettingsView
        workspace={
          <WorkspaceSettingsFormView
            canUpdateWorkspace={canUpdateWorkspace}
            name={name}
            slug={slug}
            editing={editing}
            isPending={pending}
            hasChanges={name.trim() !== savedName || slug.trim().toLowerCase() !== savedSlug}
            onEdit={setEditing}
            onNameChange={setName}
            onSlugChange={setSlug}
            onCancel={() => {
              setName(savedName);
              setSlug(savedSlug);
              setEditing(null);
            }}
            onSave={() => {
              setSavedName(name.trim());
              setSavedSlug(slug.trim().toLowerCase());
              setName(name.trim());
              setSlug(slug.trim().toLowerCase());
              setEditing(null);
            }}
          />
        }
        ai={
          <SettingsSection title="AI">
            <AiSwitch
              scope="workspace"
              aiDisabled={aiDisabled}
              canChange={canUpdateWorkspace}
              isSaving={false}
              onChange={setAiDisabled}
            />
          </SettingsSection>
        }
        sampleData={
          canUpdateWorkspace ? (
            <SampleWorkspaceRow
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSampleLoaded(!sampleLoaded)}
                >
                  {sampleLoaded ? "Remove sample data" : "Load sample data"}
                </Button>
              }
            />
          ) : null
        }
      />
    </div>
  );
}

const meta = {
  title: "Packages/Workspace/Editing workspace/General",
  component: GeneralSettingsPreview,
  parameters: { layout: "fullscreen" },
  args: {
    canUpdateWorkspace: true,
    initialEditing: null,
    pending: false,
    initialSampleLoaded: false,
  },
} satisfies Meta<typeof GeneralSettingsPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "General" })).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Workspace details" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Load sample data" })).toBeInTheDocument();
  },
};

export const EditingName: Story = {
  args: { initialEditing: "name" },
};

export const EditingSlug: Story = {
  args: { initialEditing: "slug" },
};

export const Saving: Story = {
  args: { initialEditing: "name", pending: true },
};

export const ReadOnly: Story = {
  args: { canUpdateWorkspace: false },
};

export const SampleDataLoaded: Story = {
  args: { initialSampleLoaded: true },
};

export const EditAndSave: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Edit Workspace name" }));
    const input = canvas.getByRole("textbox", { name: "Workspace name" });
    await userEvent.clear(input);
    await userEvent.type(input, "Acme");
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(canvas.getByText("Acme")).toBeInTheDocument();
  },
};
