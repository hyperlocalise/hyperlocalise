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
import { expect, fn, screen, waitFor } from "storybook/test";

import { assignableMembersFixture } from "@/packages/queries/tracking-queries/listed-issues.fixture";

import { CreateIssueDialog } from "./create-issue-dialog";

const meta = {
  title: "Packages/Queries/Creating queries/Create Issue Dialog",
  component: CreateIssueDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    projectId: "project_website",
    selectedProjectId: "",
    onSelectProject: fn(),
    project: {
      members: assignableMembersFixture,
      isLoadingMembers: false,
      columns: [],
      templates: { defaultTemplateKey: null, assigneeByTemplate: [] },
      areTemplatesMissing: false,
      localesProjectId: "project_website",
      targetLocales: ["de-DE", "fr-FR"],
      isLoadingLocales: false,
    },
    images: { upload: async () => ({ url: "https://placehold.co/640x360/png?text=New+image" }) },
    onCreate: fn(async () => {}),
  },
  render: function Render({ selectedProjectId: initial, onSelectProject, ...args }) {
    const [selectedProjectId, setSelectedProjectId] = useState(initial);
    return (
      <CreateIssueDialog
        {...args}
        selectedProjectId={selectedProjectId}
        onSelectProject={(projectId) => {
          onSelectProject(projectId);
          setSelectedProjectId(projectId);
        }}
      />
    );
  },
} satisfies Meta<typeof CreateIssueDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ userEvent, args }) => {
    await userEvent.type(await screen.findByLabelText("Title"), "What does this refer to?");
    await userEvent.click(screen.getByRole("button", { name: "Create query" }));
    await waitFor(() =>
      expect(args.onCreate).toHaveBeenCalledWith(
        expect.objectContaining({ title: "What does this refer to?", status: "open" }),
      ),
    );
    await waitFor(() => expect(args.onOpenChange).toHaveBeenCalledWith(false));
  },
};

/** Outside a project, it asks for one first. */
export const ChooseProject: Story = {
  args: {
    projectId: undefined,
    projects: [
      { id: "project_website", name: "Website", targetLocales: ["de-DE"] },
      { id: "project_mobile", name: "Mobile app", targetLocales: ["ja-JP"] },
    ],
  },
};

/** From a string, with its text and a template. It can be asked for every language at once. */
export const AboutString: Story = {
  args: {
    stringLink: {
      translationKeyId: "key_1",
      segmentId: "segment_1",
      sourcePath: "marketing/home.json",
      targetLocale: "de-DE",
      defaultTitle: "Needs context for the button",
      defaultDescription: "Launch faster",
    },
    initialTemplateKey: "tpl_context_request",
  },
  play: async ({ userEvent, args }) => {
    const language = await screen.findByRole("combobox", { name: "Language" });
    await expect(language).toHaveTextContent("German");
    await userEvent.click(language);
    await userEvent.click(await screen.findByRole("option", { name: "All languages" }));
    await waitFor(() => expect(language).toHaveTextContent("All languages"));
    await userEvent.click(screen.getByRole("button", { name: "Create query" }));
    await waitFor(() =>
      expect(args.onCreate).toHaveBeenCalledWith(
        expect.objectContaining({ translationKeyId: "key_1", targetLocale: undefined }),
      ),
    );
  },
};

/** A string that isn't in the project yet has only the file and the open language. */
export const AboutStringOfFile: Story = {
  args: {
    stringLink: {
      segmentId: "segment_1",
      sourcePath: "marketing/home.json",
      targetLocale: "de-DE",
    },
  },
  play: async ({ userEvent, args }) => {
    await userEvent.type(await screen.findByLabelText("Title"), "Where is this shown?");
    await expect(screen.queryByRole("combobox", { name: "Language" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Create query" }));
    await waitFor(() =>
      expect(args.onCreate).toHaveBeenCalledWith(
        expect.objectContaining({ targetLocale: "de-DE" }),
      ),
    );
  },
};

/** Text properties are picked in the menu and typed in the form, where screen readers reach them. */
export const AddingTextProperties: Story = {
  play: async ({ userEvent, args }) => {
    await userEvent.type(await screen.findByLabelText("Title"), "Where is this shown?");
    await userEvent.click(screen.getByRole("button", { name: "More properties" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Set source path" }));
    const path = await screen.findByLabelText("Source path");
    await waitFor(() => expect(path).toHaveFocus());
    await userEvent.type(path, "marketing/home.json");
    await userEvent.click(screen.getByRole("button", { name: "More properties" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Add link…" }));
    const label = await screen.findByLabelText("Link label");
    await waitFor(() => expect(label).toHaveFocus());
    await userEvent.type(label, "Tracker");
    await userEvent.type(screen.getByLabelText("Link URL"), "https://example.com/1");
    await userEvent.click(screen.getByRole("button", { name: "Create query" }));
    await waitFor(() =>
      expect(args.onCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          sourcePath: "marketing/home.json",
          linkLabel: "Tracker",
          linkUrl: "https://example.com/1",
        }),
      ),
    );
  },
};

/** The app says why, and what was written stays. */
export const NotCreated: Story = {
  args: {
    onCreate: fn(async () => {
      throw new Error("offline");
    }),
  },
  play: async ({ userEvent, args }) => {
    await userEvent.type(await screen.findByLabelText("Title"), "What does this refer to?");
    await userEvent.click(screen.getByRole("button", { name: "Create query" }));
    await waitFor(() => expect(args.onCreate).toHaveBeenCalled());
    await expect(screen.getByLabelText("Title")).toHaveValue("What does this refer to?");
    await waitFor(() => expect(screen.getByText("Couldn't create this query")).toBeVisible());
  },
};
