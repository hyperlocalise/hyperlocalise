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
import { expect, fn, userEvent, waitFor } from "storybook/test";

import { AiSwitch } from "@/packages/ai/switching-ai/ai-switch";
import { useTextSetting } from "@/components/settings/use-text-setting";
import { SettingsSection } from "@/components/settings/settings-section";
import { Button } from "@/components/ui/button";

import { GeneralSettingsView } from "./general-settings-view";
import { SampleWorkspaceRow } from "./sample-workspace-row";
import { WorkspaceSettingsFormView } from "./workspace-settings-form-view";

type PreviewProps = {
  canUpdateWorkspace: boolean;
  initialSampleLoaded: boolean;
  onSave: (value: string) => Promise<unknown>;
  savedName?: string;
  savedSlug?: string;
};

function GeneralSettingsPreview({
  canUpdateWorkspace,
  initialSampleLoaded,
  onSave,
  savedName = "Hyperlocalise",
  savedSlug = "hyperlocalise",
}: PreviewProps) {
  const failed = "Couldn't update the workspace";
  const name = useTextSetting({
    saved: savedName,
    check: (value) => (value ? null : "Enter a workspace name."),
    onSave,
    failed,
  });
  const slug = useTextSetting({ saved: savedSlug, onSave, failed });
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
    initialSampleLoaded: false,
    onSave: fn(async () => undefined),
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

export const ReadOnly: Story = {
  args: { canUpdateWorkspace: false },
};

export const SampleDataLoaded: Story = {
  args: { initialSampleLoaded: true },
};

export const EditAndSave: Story = {
  play: async ({ args, canvas }) => {
    const input = canvas.getByRole("textbox", { name: "Workspace name" });
    await userEvent.clear(input);
    await userEvent.type(input, "Acme");
    await userEvent.click(canvas.getByRole("button", { name: "Save Workspace name" }));
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await expect(args.onSave).toHaveBeenCalledWith("Acme");
    await expect(input).toHaveValue("Acme");
  },
};

const LONGEST = {
  // The server takes names of 120 characters and slugs of 80.
  savedName:
    "Northwind Industries Holdings (EMEA) Benachrichtigungseinstellungen, Übersetzungsmanagement und Lokalisierung v12 – 2026",
  savedSlug: "northwind-industries-holdings-emea-uebersetzungsmanagement-und-lokalisierung-v12",
};

export const WorstCase: Story = {
  args: {
    ...LONGEST,
    onSave: fn(() =>
      Promise.reject(
        new Error(
          "Use 2 to 80 lowercase letters and numbers, with single hyphens between words, and no reserved words, such as “test” or “demo”.",
        ),
      ),
    ),
  },
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Workspace name" }), "{Backspace}");
    await userEvent.type(canvas.getByRole("textbox", { name: "Workspace slug" }), "3{Enter}");
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Use 2 to 80");
  },
};

export const WorstCaseReadOnly: Story = { args: { ...LONGEST, canUpdateWorkspace: false } };
