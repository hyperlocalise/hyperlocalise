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
import { PlugIcon } from "@phosphor-icons/react";
import { expect, fn, waitFor, within } from "storybook/test";

import { Button } from "@/components/ui/button";

import {
  createEmptyGlossaryFormFixture,
  createGlossaryListRow,
  glossariesFixture,
  glossaryLinksFixture,
} from "./glossaries.fixture";
import { expectToLoadInPlace, LoadsInPlace } from "@/lib/primitives/loads-in-place/loads-in-place";
import { GlossariesPageView } from "./glossaries-page-view";

const nativeGlossaries = glossariesFixture.filter((glossary) => glossary.source === "native");
const externalGlossaries = glossariesFixture.filter(
  (glossary) => glossary.source === "external_tms",
);

const meta = {
  title: "Packages/Glossaries/Browsing glossaries/Page",
  component: GlossariesPageView,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    links: glossaryLinksFixture,
    nativeGlossaries,
    externalGlossaries,
    nativeTotal: nativeGlossaries.length,
    externalTotal: externalGlossaries.length,
    nativeQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    allowCreateGlossaries: true,
    hasConnectedProvider: true,
    connectedProviderKinds: ["phrase", "crowdin"],
    useLiveProviderGlossaries: false,
    useLiveCrowdinGlossaries: false,
    isProviderProjectChosen: false,
    renderProviderIcon: () => <PlugIcon className="size-4 text-muted-foreground" />,
    searchQuery: "",
    onSearchQueryChange: fn(),
    hasActiveFilters: false,
    onClearFilters: fn(),
    nativeHasMore: false,
    nativeIsLoadingMore: false,
    onNativeLoadMore: fn(),
    externalHasMore: false,
    externalIsLoadingMore: false,
    onExternalLoadMore: fn(),
    filters: { projectId: null, locale: null, source: null },
    onFilterChange: fn(),
    sort: "updated_desc",
    onSortChange: fn(),
    unfilteredTotal: glossariesFixture.length,
    filterProjects: [
      { id: "project-1", name: "Mobile app" },
      { id: "project-2", name: "Marketing site" },
    ],
    createDialogOpen: false,
    onCreateDialogOpenChange: fn(),
    createForm: createEmptyGlossaryFormFixture(),
    onCreateFormChange: fn(),
    projects: [],
    createErrors: {},
    isCreating: false,
    onSubmitCreateGlossary: fn(),
  },
} satisfies Meta<typeof GlossariesPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Glossaries" })).toBeInTheDocument();
    await expect(canvas.getAllByRole("columnheader", { name: "Name" })).toHaveLength(1);
    await expect(canvas.getAllByRole("columnheader", { name: "Terms" })).toHaveLength(1);
    await expect(canvas.getAllByRole("columnheader", { name: "Languages" })).toHaveLength(1);
    await expect(canvas.getAllByRole("columnheader", { name: "Projects" })).toHaveLength(1);
    await expect(canvas.getByRole("columnheader", { name: "Updated" })).toBeInTheDocument();
    await expect(canvas.getAllByText("Workspace")).toHaveLength(2);
    await expect(canvas.getByText("Phrase")).toBeInTheDocument();
    await expect(canvas.getByText("Crowdin")).toBeInTheDocument();
    await expect(canvas.getAllByRole("img", { name: /^View only\./ })).toHaveLength(2);
    await expect(canvas.getByText("Product UI")).toBeInTheDocument();
    await expect(canvas.getByText("Product team terms")).toBeInTheDocument();
    await expect(canvas.getByText("Phrase Term Base")).toBeInTheDocument();
    await expect(canvas.getByText("Crowdin Glossary")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Phrase Term Base" })).toHaveAttribute(
      "href",
      "/org/acme/glossaries/22222222-2222-4222-8222-222222222222",
    );
    await expect(canvas.queryByRole("link", { name: "Open in provider" })).not.toBeInTheDocument();
  },
};

export const LiveProviderGlossary: Story = {
  args: {
    nativeGlossaries: [],
    externalGlossaries: [
      createGlossaryListRow({
        id: "crowdin:glossary:99",
        detailId: "crowdin:glossary:99",
        name: "Live Crowdin Glossary",
        source: "external_tms",
        externalProviderKind: "crowdin",
        externalProjectId: "crowdin-project-1",
        externalUrl: null,
        projectLinkId: "crowdin-project-link-1",
      }),
    ],
    nativeTotal: 0,
    externalTotal: 1,
    nativeQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    allowCreateGlossaries: true,
    useLiveProviderGlossaries: true,
    providerProjectPicker: (
      <Button variant="outline" size="sm">
        TMS project
      </Button>
    ),
    useLiveCrowdinGlossaries: true,
    connectedProviderKinds: ["crowdin"],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Live Crowdin Glossary")).toBeInTheDocument();
    await expect(canvas.getByText("Crowdin")).toBeInTheDocument();
    await expect(canvas.getByRole("img", { name: /^View only\./ })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Live Crowdin Glossary" })).toHaveAttribute(
      "href",
      "/org/acme/glossaries/crowdin:glossary:99",
    );
    await expect(canvas.queryByText("Live API")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("link", { name: "Open in provider" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Create glossary" })).toBeInTheDocument();
    await expect(canvas.getByText("TMS project")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Display options" })).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: {
    nativeGlossaries: [],
    externalGlossaries: [],
    nativeTotal: 0,
    externalTotal: 0,
    nativeQuery: { isLoading: true, isError: false, isSuccess: false, error: null },
    externalQuery: { isLoading: true, isError: false, isSuccess: false, error: null },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("table", { name: "Glossaries" })).toBeInTheDocument();
    // One list from the start, as it is once it has loaded.
    await expect(canvas.getAllByRole("table")).toHaveLength(1);
  },
};

export const Empty: Story = {
  args: {
    nativeGlossaries: [],
    externalGlossaries: [],
    nativeTotal: 0,
    externalTotal: 0,
    nativeQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Keep your brand terms the same in every language" }),
    ).toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: "Create glossary" })).toHaveLength(1);
    await expect(canvas.queryByText("No Phrase glossaries")).not.toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Glossaries" })).toBeInTheDocument();
  },
};

export const NoProviderConnected: Story = {
  args: {
    nativeGlossaries: [],
    externalGlossaries: [],
    nativeTotal: 0,
    externalTotal: 0,
    nativeQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    allowCreateGlossaries: false,
    hasConnectedProvider: false,
    connectedProviderKinds: [],
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Hyperlocalise")).toBeInTheDocument();
    await expect(await canvas.findByText("TMS")).toBeInTheDocument();
    await expect(await canvas.findByText("No Hyperlocalise glossaries")).toBeInTheDocument();
    await expect(await canvas.findByText("Connect a TMS provider")).toBeInTheDocument();
    await expect(
      (await canvas.findAllByRole("link", { name: "Connect a provider" })).length,
    ).toBeGreaterThan(0);
  },
};

export const CanCreateWithoutProvider: Story = {
  args: {
    nativeGlossaries: [],
    externalGlossaries: [],
    nativeTotal: 0,
    externalTotal: 0,
    nativeQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    allowCreateGlossaries: true,
    hasConnectedProvider: false,
    connectedProviderKinds: [],
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", {
        name: "Keep your brand terms the same in every language",
      }),
    ).toBeInTheDocument();
    await expect(await canvas.findByRole("link", { name: "Connect a provider" })).toHaveAttribute(
      "href",
      "/org/acme/integrations",
    );
  },
};

export const ReadOnly: Story = {
  args: {
    allowCreateGlossaries: false,
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "Create glossary" })).not.toBeInTheDocument();
  },
};

const createDialogProjects = [
  { id: "project-native-1", name: "Product app", sourceLocale: "en-US" },
  { id: "project-native-2", name: "Marketing site", sourceLocale: "en-US" },
];

/** Keeps what is chosen, as the page does. */
const withCreateForm: Story["render"] = function CreateForm(args) {
  const [form, setForm] = useState(args.createForm);
  return <GlossariesPageView {...args} createForm={form} onCreateFormChange={setForm} />;
};

export const CreateDialogOpen: Story = {
  args: {
    createDialogOpen: true,
    projects: createDialogProjects,
  },
  render: withCreateForm,
  play: async ({ args, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = within(await body.findByRole("dialog", { name: "Create glossary" }));
    const name = dialog.getByRole("textbox", { name: "Name" });
    await waitFor(() => expect(name).toHaveFocus());

    await userEvent.click(dialog.getByRole("button", { name: "Projects: Assign to projects" }));
    await userEvent.click(await body.findByRole("option", { name: "Product app" }));
    // The list stays open, so several can be chosen.
    await userEvent.click(body.getByRole("option", { name: "Marketing site" }));
    await userEvent.keyboard("{Escape}");
    await expect(
      dialog.getByRole("button", { name: "Projects: Product app, Marketing site" }),
    ).toBeInTheDocument();

    // No project is written in German, so both go.
    await userEvent.click(dialog.getByRole("button", { name: /^Source language:/ }));
    await userEvent.type(await body.findByPlaceholderText("Search languages"), "de-DE{Enter}");
    await userEvent.click(
      await dialog.findByRole("button", { name: "Projects: Assign to projects" }),
    );
    await expect(
      await body.findByText("No projects use this source language."),
    ).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    await userEvent.type(name, "Product terms{Enter}");
    await expect(args.onSubmitCreateGlossary).toHaveBeenCalledOnce();
  },
};

/** Long names, many projects and a name that is taken. */
export const CreateDialogWorstCase: Story = {
  args: {
    createDialogOpen: true,
    projects: Array.from({ length: 41 }, (_, index) => ({
      id: `project-${index}`,
      name: index === 0 ? "Benachrichtigungseinstellungen und Datenschutz" : `Campaign ${index}`,
      sourceLocale: "zh-Hant-HK",
    })),
    createErrors: { name: "A glossary with this name already exists." },
    createForm: {
      name: "Approved regulatory and medical device terminology for all European markets, 2026 revision (legal signed off)",
      description:
        "Terms agreed with the regulatory team in Munich. Use these before any other glossary.\nAsk Aleksandra Wiśniewska-Kowalczyk before you change an approved term, because the printed leaflets use the same list.",
      sourceLocale: "zh-Hant-HK",
      projectIds: Array.from({ length: 41 }, (_, index) => `project-${index}`),
    },
  },
  render: withCreateForm,
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = within(await body.findByRole("dialog", { name: "Create glossary" }));
    const name = dialog.getByRole("textbox", { name: "Name" });
    await expect(name).toHaveAccessibleDescription("A glossary with this name already exists.");
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(dialog.getByText("+39")).toBeVisible());
  },
};

export const LoadError: Story = {
  args: {
    nativeGlossaries: [],
    externalGlossaries: [],
    nativeTotal: 0,
    externalTotal: 0,
    nativeQuery: {
      isLoading: false,
      isError: true,
      isSuccess: false,
      error: new Error("The native glossaries API returned a 500."),
    },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Couldn't load this group.")).toBeInTheDocument();
    await expect(canvas.getByText("The native glossaries API returned a 500.")).toBeInTheDocument();
  },
};

export const LiveAllProjects: Story = {
  args: {
    nativeGlossaries: [],
    externalGlossaries: [],
    nativeTotal: 0,
    externalTotal: 0,
    nativeQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    useLiveProviderGlossaries: false,
    useLiveCrowdinGlossaries: true,
    connectedProviderKinds: ["crowdin"],
    allowCreateGlossaries: false,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Hyperlocalise")).toBeInTheDocument();
    await expect(canvas.getByText("Crowdin")).toBeInTheDocument();
  },
};

export const NoSearchMatches: Story = {
  args: {
    nativeGlossaries: [],
    externalGlossaries: [],
    nativeTotal: 0,
    externalTotal: 0,
    nativeQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    externalQuery: { isLoading: false, isError: false, isSuccess: true, error: null },
    hasActiveFilters: true,
    searchQuery: "missing glossary",
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText((content) =>
        content.includes("No glossaries match your search and filters."),
      ),
    ).toBeInTheDocument();
  },
};

export const Filtered: Story = {
  args: {
    nativeGlossaries: nativeGlossaries.slice(0, 1),
    externalGlossaries: [],
    nativeTotal: 1,
    externalTotal: 0,
    hasActiveFilters: true,
    filters: { projectId: "project-1", locale: "vi-VN", source: "native" },
  },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByText("1 of 4 glossaries")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Remove Language filter" }));
    await expect(args.onFilterChange).toHaveBeenCalledWith("locale", null);
    await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
    await expect(args.onClearFilters).toHaveBeenCalledOnce();
  },
};

export const LoadMore: Story = {
  args: {
    nativeHasMore: true,
    externalHasMore: true,
  },
  play: async ({ canvas, args, userEvent }) => {
    // The TMS rows wait: Workspace glossaries that have not loaded could come before them.
    await expect(canvas.queryByText("Phrase Term Base")).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Load more" }));
    await expect(args.onNativeLoadMore).toHaveBeenCalledTimes(1);
    await expect(args.onExternalLoadMore).not.toHaveBeenCalled();
  },
};

/** What shows while the page loads stays where it is once the data is there. */
export const LoadsWithoutJumps: Story = {
  render: (args) => (
    <LoadsInPlace>
      {(isLoading) => <GlossariesPageView {...args} {...(isLoading ? Loading.args : null)} />}
    </LoadsInPlace>
  ),
  play: async ({ canvasElement }) => {
    await expectToLoadInPlace(canvasElement, {
      selectors: ["h1", "[data-slot=page-header]", "thead", "tbody tr:nth-child(2)"],
      loadedText: "Phrase",
    });
  },
};
