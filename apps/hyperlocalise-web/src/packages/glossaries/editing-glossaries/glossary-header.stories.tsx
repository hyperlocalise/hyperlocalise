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
import { expect, fn, screen, waitFor } from "storybook/test";

import { Button } from "@/components/ui/button";
import { PageShell } from "@/components/ui/page-shell";

import { GlossaryHeader } from "./glossary-header";
import { GlossaryMenu } from "./glossary-menu";
import { GlossaryTabs } from "./glossary-tabs";

const meta = {
  title: "Packages/Glossaries/Editing glossaries/Header",
  component: GlossaryHeader,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  decorators: [
    (Story) => (
      <PageShell>
        <Story />
      </PageShell>
    ),
  ],
  args: {
    glossary: {
      name: "Product terminology",
      icon: { type: "icon", name: "book-open", color: "sky" },
      hasCustomIcon: false,
      description: "Shared terminology for product and support content.",
      sourceLocale: "en-US",
      targetLanguageCount: 3,
      team: null,
    },
    canManage: true,
    canContribute: true,
    backLink: <a href="/org/acme/glossaries" />,
    menu: (
      <GlossaryMenu
        historyLink={<a href="/org/acme/glossaries/glossary-1/imports" />}
        exporting={false}
        deleting={false}
        onImport={fn()}
        onExport={fn()}
        onDelete={fn()}
      />
    ),
    onAddTerm: fn(),
    tabs: (
      <GlossaryTabs
        active="concepts"
        conceptCount={240}
        proposalCount={3}
        canFindTerms
        renderTabLink={(tab, props) => (
          <a href={`/org/acme/glossaries/glossary-1?tab=${tab}`} {...props} />
        )}
      />
    ),
    projects: [
      { projectId: "project-1", projectName: "Marketing site", externalUrl: null },
      { projectId: "project-2", projectName: "Help center", externalUrl: null },
    ],
    renderProjectLink: (project, content) => (
      <a href={`/org/acme/projects/${project.projectId}`} {...content} />
    ),
    onRename: fn(async () => {}),
    onIconChange: fn(async () => {}),
    onManageProjects: fn(),
  },
} satisfies Meta<typeof GlossaryHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const name = canvas.getByRole("textbox", { name: "Edit glossary name" });
    await userEvent.clear(name);
    await userEvent.type(name, "Something else{Escape}");
    await expect(name).toHaveValue("Product terminology");
    await expect(args.onRename).not.toHaveBeenCalled();
    await userEvent.type(name, " and support{Enter}");
    await waitFor(() =>
      expect(args.onRename).toHaveBeenCalledWith("Product terminology and support"),
    );
  },
};

/** Each pick saves at once, and a picked icon can go back to the automatic one. */
export const PickIcon: Story = {
  args: {
    glossary: {
      name: "Legal terms",
      icon: { type: "icon", name: "briefcase", color: "lavender" },
      hasCustomIcon: true,
      description: "Terms checked by the legal team.",
      sourceLocale: "en-US",
      targetLanguageCount: 3,
      team: null,
    },
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Change glossary icon" }));
    await userEvent.click(await screen.findByRole("radio", { name: "Peach" }));
    await expect(args.onIconChange).toHaveBeenLastCalledWith({
      type: "icon",
      name: "briefcase",
      color: "peach",
    });
    await userEvent.click(screen.getByRole("button", { name: "Reset to default" }));
    await expect(args.onIconChange).toHaveBeenLastCalledWith(null);
  },
};

/** The reason stands under the name when the icon can't be saved. */
export const IconNotSaved: Story = {
  args: {
    onIconChange: fn(async () => {
      throw new Error("The glossary service is not responding");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Change glossary icon" }));
    await userEvent.click(await screen.findByRole("radio", { name: "Peach" }));
    await userEvent.keyboard("{Escape}");
    await expect(await canvas.findByText("Couldn't save the glossary icon")).toBeVisible();
  },
};

/** For a translator on the team that owns the glossary, who can propose terms. */
export const Team: Story = {
  args: {
    glossary: {
      name: "Product team terms",
      icon: { type: "emoji", emoji: "🚀", color: "mint" },
      hasCustomIcon: true,
      description: "",
      sourceLocale: "en-US",
      targetLanguageCount: 1,
      team: "Product",
    },
    canManage: false,
    menu: undefined,
    onAddTerm: undefined,
    action: <Button size="sm">Propose term</Button>,
  },
};

/** For people who can only read it. No project uses it yet. */
export const ViewOnly: Story = {
  args: {
    canManage: false,
    canContribute: false,
    menu: undefined,
    onAddTerm: undefined,
    projects: [],
  },
};
