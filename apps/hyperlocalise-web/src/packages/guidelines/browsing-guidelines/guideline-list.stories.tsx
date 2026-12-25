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
import { expect, fn, screen, waitFor, within } from "storybook/test";

import {
  exampleGuideline,
  notionSource,
} from "@/packages/guidelines/editing-guidelines/guidelines.fixture";

import { GuidelineList, type ListedGuideline } from "./guideline-list";

const guidelines: ListedGuideline[] = [
  { ...exampleGuideline({ mandatory: true }), linkedProjects: null },
  {
    ...exampleGuideline({ id: "notion", title: "Tone of voice", source: notionSource }),
    linkedProjects: null,
  },
  {
    ...exampleGuideline({
      id: "tone",
      title: "Tone for French",
      filename: "tone-fr.md",
      locales: ["fr-FR"],
      isGlobal: false,
    }),
    linkedProjects: [{ id: "app", name: "Mobile app" }],
  },
  {
    ...exampleGuideline({
      id: "menu",
      title: "Scanned menu",
      filename: "menu.pdf",
      isGlobal: false,
      status: "failed",
      errorCode: "no_text",
    }),
    linkedProjects: [],
  },
  {
    ...exampleGuideline({ id: "new", title: "Just uploaded", status: "processing" }),
    linkedProjects: null,
  },
];

const state = { loading: false, error: null, onRetry: fn(), upToDate: true };

const meta = {
  title: "Packages/Guidelines/Browsing guidelines/List",
  component: GuidelineList,
  parameters: { layout: "padded" },
  args: {
    guidelines,
    state,
    inProject: false,
    canUpdate: true,
    showActions: true,
    addLink: <a href="#add">Add</a>,
    renderGuidelineLink: ({ id, title }) => <a href={`#${id}`}>{title}</a>,
    renderProjectLink: (project, className) => (
      <a href={`#${project.id}`} className={className}>
        {project.name}
      </a>
    ),
    onAlwaysApplyChange: async () => undefined,
    onDelete: fn(async () => undefined),
    onUnassign: fn(async () => undefined),
    onAssign: fn(async () => undefined),
    takeAdded: () => [],
  },
} satisfies Meta<typeof GuidelineList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The question names the projects that stop using it, and the row says so before it goes. */
export const Delete: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const row = canvas.getByText("Tone for French").closest("tr")!;
    await userEvent.click(within(row).getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete Tone for French?" });
    await expect(within(dialog).getByText("1 project stops using it")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete guideline" }));
    await waitFor(() => expect(args.onDelete).toHaveBeenCalledWith("tone"));
    await expect(await within(row).findByText("Deleted")).toBeInTheDocument();
  },
};

/** What failed shows under the row of the guideline it is about. */
export const UpdateFailed: Story = {
  args: {
    onAlwaysApplyChange: async () => {
      throw new Error("Only admins can change guidelines.");
    },
  },
  play: async ({ canvas, userEvent }) => {
    const row = canvas.getByText("Tone for French").closest("tr")!;
    await userEvent.click(within(row).getByRole("switch"));
    await waitFor(() =>
      expect(row.nextElementSibling).toHaveTextContent("Only admins can change guidelines."),
    );
  },
};

/** An unassigned guideline can come back, so its row stays with Undo. */
export const ProjectUnassign: Story = {
  args: {
    inProject: true,
    canUpdate: false,
    guidelines: guidelines.map((guideline) => ({
      ...guideline,
      canUnassign: guideline.id === "tone",
    })),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Unassign" }));
    await expect(
      await canvas.findByRole("button", { name: "Undo unassigning Tone for French" }),
    ).toHaveFocus();
  },
};

export const ProjectEmpty: Story = {
  args: { inProject: true, canUpdate: false, guidelines: [], emptyReason: "not-for-project" },
};

export const ReadOnly: Story = {
  args: { canUpdate: false, showActions: false, addLink: undefined },
};

export const FirstRun: Story = { args: { guidelines: [] } };

export const Loading: Story = {
  args: { guidelines: [], state: { ...state, loading: true, upToDate: false } },
};

export const LoadFailed: Story = {
  args: { guidelines: [], state: { ...state, error: new Error("The server is down.") } },
};
