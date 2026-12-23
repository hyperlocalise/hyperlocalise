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
import { expect, fn, userEvent, within, screen } from "storybook/test";

import { IssueSheetCreateIssueDialog } from "./issue-sheet-create-issue-dialog";
import { issueSheetMswHandlers } from "./issue-sheet-msw-handlers";
import {
  issueSheetOrganizationSlug,
  issueSheetProjectFixture,
  issueSheetProjectId,
} from "./issue-sheet.fixture";

const projects = [
  {
    id: issueSheetProjectFixture.id,
    name: issueSheetProjectFixture.name,
    targetLocales: issueSheetProjectFixture.targetLocales,
  },
  {
    id: "project_mobile",
    name: "Mobile app",
    targetLocales: ["ja-JP", "de-DE"],
  },
];

const meta = {
  title: "App/Queries/Create Dialog",
  component: IssueSheetCreateIssueDialog,
  parameters: {
    layout: "centered",
    msw: {
      handlers: issueSheetMswHandlers,
    },
  },
  args: {
    open: true,
    organizationSlug: issueSheetOrganizationSlug,
    projectId: issueSheetProjectId,
    projects,
    onOpenChange: fn(),
    onCreated: fn(async () => {}),
  },
} satisfies Meta<typeof IssueSheetCreateIssueDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ProjectScoped: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(await screen.findByRole("dialog", { name: "New query" })).toBeInTheDocument();
    await expect(await screen.findByLabelText("Title")).toBeInTheDocument();
    await expect(await screen.findByLabelText("Description")).toBeInTheDocument();
    await expect(await screen.findByLabelText("Status")).toBeInTheDocument();
    await expect(await screen.findByLabelText("Priority")).toBeInTheDocument();
    await expect(screen.queryByLabelText("Project")).not.toBeInTheDocument();
    await expect(
      await screen.findByRole("button", { name: "More properties" }),
    ).toBeInTheDocument();
    await expect(await screen.findByRole("button", { name: "Create query" })).toBeInTheDocument();
    await expect(await body.findByLabelText("Create more")).toBeInTheDocument();
  },
};

export const OrganizationScoped: Story = {
  args: {
    projectId: undefined,
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(await screen.findByRole("dialog", { name: "New query" })).toBeInTheDocument();
    await expect(await screen.findByLabelText("Project")).toBeInTheDocument();
    await expect(await screen.findByText("Select a project")).toBeInTheDocument();

    await userEvent.click(await screen.findByRole("button", { name: "More properties" }));
    await userEvent.hover(await body.findByRole("menuitem", { name: "Set locale" }));
    await expect(
      await body.findByRole("menuitemradio", { name: /French \(France\)/i }),
    ).toBeInTheDocument();
    await expect(
      await body.findByRole("menuitemradio", { name: /German \(Germany\)/i }),
    ).toBeInTheDocument();
    await expect(
      await body.findByRole("menuitemradio", { name: /Spanish \(Spain\)/i }),
    ).toBeInTheDocument();
    await expect(
      await body.findByRole("menuitemradio", { name: /Japanese \(Japan\)/i }),
    ).toBeInTheDocument();
  },
};

export const WithStringLink: Story = {
  parameters: {
    a11y: {
      // Known problem: these submenus hold text fields, and a menu may only hold menu items. The
      // fields need to move out of the menu (HL-1963).
      config: { rules: [{ id: "aria-required-children", enabled: false }] },
    },
  },
  args: {
    stringLink: {
      translationKeyId: "key_1",
      segmentId: "segment_1",
      sourcePath: "marketing/home.json",
      targetLocale: "de-DE",
      defaultTitle: "Needs context for CTA",
      defaultDescription: "Ambiguous source string",
      linkUrl: "https://app.test/cat",
      linkLabel: "Open in Content Editor",
    },
    // Every real caller that passes a segment-linked stringLink (CAT) also passes this, so it
    // belongs in the story too — otherwise this demos a state production never reaches.
    initialTemplateKey: "tpl_context_request",
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(await screen.findByLabelText("Title")).toHaveValue("Needs context for CTA");
    await userEvent.click(await screen.findByRole("button", { name: "More properties" }));
    await expect(await body.findByRole("menuitem", { name: "Set locale" })).toBeInTheDocument();
    await userEvent.hover(await body.findByRole("menuitem", { name: "Set locale" }));
    await expect(
      await body.findByRole("menuitemradio", { name: /German \(Germany\)/i }),
    ).toBeChecked();
    (await body.findByRole("menuitem", { name: "Set source path" })).focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(await body.findByLabelText("Source path")).toHaveValue("marketing/home.json");
    (await body.findByRole("menuitem", { name: "Add link…" })).focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(await body.findByLabelText("Link label")).toHaveValue("Open in Content Editor");
  },
};

export const CreateMoreEnabled: Story = {
  args: {
    defaultCreateMore: true,
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(body.getByLabelText("Create more")).toBeChecked();
  },
};

export const WithCustomColumns: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(await screen.findByLabelText("Priority")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "More properties" }));
    await expect(await body.findByRole("menuitem", { name: "Set type" })).toBeInTheDocument();
    await expect(await body.findByRole("menuitem", { name: "Set Sprint" })).toBeInTheDocument();
    await expect(await body.findByRole("menuitem", { name: "Set Component" })).toBeInTheDocument();
    await expect(await body.findByRole("menuitem", { name: "Set Reviewer" })).toBeInTheDocument();
    await expect(body.queryByRole("menuitem", { name: /Owner note/i })).not.toBeInTheDocument();
  },
};
