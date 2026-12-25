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
import { FailureNotice } from "@/components/ui/failure-notice";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw";
import { useState } from "react";
import { DoneMark } from "@/components/ui/done-mark";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import {
  projectScreenshotFilesFixture,
  projectScreenshotUploadsFixture,
  projectScreenshotsFixture,
} from "./project-screenshots.fixture";
import {
  DEFAULT_PROJECT_SCREENSHOTS_QUERY,
  ProjectScreenshotsPageContentView,
} from "./project-screenshots-page-content-view";
import { ProjectScreenshotsSavedViews } from "./project-screenshots-saved-views";

const meta = {
  title: "App/Project/Screenshots/Page",
  component: ProjectScreenshotsPageContentView,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    canManage: true,
    isProviderProject: false,
    isLoading: false,
    isError: false,
    onRetry: fn(),
    screenshots: projectScreenshotsFixture,
    total: projectScreenshotsFixture.length,
    offset: 0,
    pageSize: 48,
    onOffsetChange: fn(),
    query: DEFAULT_PROJECT_SCREENSHOTS_QUERY,
    onQueryChange: fn(),
    files: projectScreenshotFilesFixture,
    matchStatusById: {},
    selectedIds: new Set<string>(),
    onSelectedIdsChange: fn(),
    uploads: [],
    onUploadFiles: fn(),
    onClearUploads: fn(),
    matchAfterUpload: false,
    onMatchAfterUploadChange: fn(),
    matchAfterUploadScope: { kind: "project" },
    onMatchAfterUploadScopeChange: fn(),
    onSearchKeys: fn(async () => [
      { id: "key-1", key: "checkout.title", sourceText: "Checkout" },
      { id: "key-2", key: "checkout.pay", sourceText: "Pay now" },
    ]),
    onMatch: fn(async () => undefined),
    bulkRun: null,
    onDownload: fn(),
    downloadingCount: 0,
    onRename: fn(async () => {}),
    isRenaming: false,
    onDelete: fn(async () => undefined),
  },
} satisfies Meta<typeof ProjectScreenshotsPageContentView>;

export default meta;
type Story = StoryObj<typeof meta>;

const LOADING_ARGS = {
  isLoading: true,
  // The page does not know what the viewer may do until the list arrives.
  canManage: false,
  screenshots: [],
  total: 0,
};

/** Starts loading and shows the story's args once "Finish loading" is pressed. */
const loadTransition: Story["render"] = (args) => {
  const [isLoaded, setIsLoaded] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsLoaded(true)}>
        Finish loading
      </button>
      <ProjectScreenshotsPageContentView {...args} {...(isLoaded ? {} : LOADING_ARGS)} />
    </>
  );
};

function cardBoxes(grid: Element | null) {
  return [...(grid?.children ?? [])].map((card) => {
    const { x, y, width, height } = card.getBoundingClientRect();
    return [x, y, width, height].map(Math.round);
  });
}

const expectCardsToStayInPlace: Story["play"] = async ({ canvas, canvasElement }) => {
  const placeholders = cardBoxes(canvasElement.querySelector("[aria-busy='true']"));
  await userEvent.click(canvas.getByRole("button", { name: "Finish loading" }));
  const firstCard = (await canvas.findByText("Checkout")).closest("li");
  const cards = cardBoxes(firstCard?.parentElement ?? null);
  await expect(cards).toHaveLength(projectScreenshotsFixture.length);
  // The fixtures fill more than one row, so this covers the second row too.
  await expect(cards).toEqual(placeholders.slice(0, cards.length));
};

export const Populated: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Screenshots" })).toBeInTheDocument();
    await expect(canvas.getByText("Checkout")).toBeInTheDocument();
    await expect(canvas.getByText("12 strings")).toBeInTheDocument();
    await expect(canvas.getByText("4 automatic")).toBeInTheDocument();
    await expect(canvas.getByText("Matching strings")).toBeInTheDocument();
    await expect(canvas.getByText("Added by Ada Lovelace Dec 1, 2026")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Upload screenshots" })).toBeInTheDocument();
  },
};

export const FilterBySource: Story = {
  play: async ({ canvas, canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    await userEvent.click(await body.findByRole("menuitem", { name: "Source" }));
    await userEvent.click(await body.findByRole("menuitemradio", { name: "Figma" }));
    await expect(args.onQueryChange).toHaveBeenCalledWith({ source: "figma" });
  },
};

const savedView = {
  list: "screenshots",
  projectId: null,
  description: "",
  createdAt: "2026-12-24T00:00:00Z",
  updatedAt: "2026-12-24T00:00:00Z",
};

/** The person's views sit above the search. A view of a file shows only in the file's project. */
export const SavedViews: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/saved-views", () =>
          HttpResponse.json({
            savedViews: [
              {
                ...savedView,
                id: "view_unbound",
                name: "Figma without strings",
                icon: { type: "icon", name: "warning", color: "butter" },
                state: { filter: "unbound", source: "figma" },
              },
              {
                ...savedView,
                id: "view_file",
                name: "Checkout file",
                icon: null,
                state: { sourcePath: "locales/en/checkout.json", projectId: "project_other" },
              },
            ],
          }),
        ),
      ],
    },
  },
  render: function SavedViewsStory(args) {
    const [query, setQuery] = useState(args.query);
    return (
      <ProjectScreenshotsPageContentView
        {...args}
        query={query}
        onQueryChange={(change) => setQuery((current) => ({ ...current, ...change }))}
        savedViews={
          <ProjectScreenshotsSavedViews
            organizationSlug="acme"
            projectId="project_web"
            state={query}
            onOpen={setQuery}
          />
        }
      />
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Figma without strings" }));
    await expect(
      await canvas.findByRole("button", { name: "Figma without strings", pressed: true }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Source: Figma. Change" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Checkout file" })).toBeNull();
  },
};

export const Empty: Story = {
  args: {
    screenshots: [],
    total: 0,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No screenshots yet")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Upload screenshots" })).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: {
    ...LOADING_ARGS,
    query: { ...DEFAULT_PROJECT_SCREENSHOTS_QUERY, search: "check" },
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvasElement.querySelector("[aria-busy='true']")).not.toBeNull();
    await expect(canvas.queryByRole("button", { name: "Upload screenshots" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "View only" })).toBeNull();
  },
};

export const LoadingToPopulated: Story = {
  render: loadTransition,
  play: expectCardsToStayInPlace,
};

export const LoadingToReadOnly: Story = {
  args: { canManage: false },
  render: loadTransition,
  play: expectCardsToStayInPlace,
};

export const NoResults: Story = {
  args: {
    screenshots: [],
    total: 0,
    query: { ...DEFAULT_PROJECT_SCREENSHOTS_QUERY, filter: "unbound" },
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText("No screenshots match")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /^Strings.*No strings/ })).toBeInTheDocument();
    // The empty list's own, below the one in the row of active filters.
    await userEvent.click(canvas.getAllByRole("button", { name: "Clear filters" }).at(-1)!);
    await expect(args.onQueryChange).toHaveBeenCalledWith({
      search: "",
      filter: "all",
      source: "all",
      sourcePath: null,
    });
  },
};

export const LoadError: Story = {
  args: {
    isError: true,
    screenshots: [],
    total: 0,
    query: { ...DEFAULT_PROJECT_SCREENSHOTS_QUERY, search: "x" },
  },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.onRetry).toHaveBeenCalled();
  },
};

export const ReadOnly: Story = {
  args: {
    canManage: false,
    selectedIds: new Set(["shot-checkout"]),
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "Upload screenshots" })).toBeNull();
    await expect(canvas.getByRole("button", { name: "Download .zip" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Delete" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Match strings" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "View only" }));
    await expect(
      await within(document.body).findByText(
        "You can view screenshots. Ask a project manager to upload or change them.",
      ),
    ).toBeInTheDocument();
  },
};

export const Uploading: Story = {
  args: {
    uploads: projectScreenshotUploadsFixture,
    matchAfterUpload: true,
    matchAfterUploadScope: { kind: "file", sourcePath: "locales/en/checkout.json" },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("1 of 4 uploaded")).toBeInTheDocument();
    await expect(canvas.getByText(/1 failed/)).toBeInTheDocument();
    await expect(canvas.getByText("Not a PNG, JPEG or WebP image")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Upload screenshots" }));
    const dialog = await within(document.body).findByRole("dialog", { name: "Upload screenshots" });
    await expect(
      within(dialog).getByText(/Strings in locales\/en\/checkout\.json/),
    ).toBeInTheDocument();
  },
};

export const BulkDelete: Story = {
  args: {
    selectedIds: new Set(["shot-checkout", "shot-settings"]),
  },
  play: async ({ canvas, canvasElement, args }) => {
    await expect(canvas.getByText("2 selected")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Delete" }));
    const dialog = within(canvasElement.ownerDocument.body);
    await expect(await dialog.findByText("Delete 2 screenshots?")).toBeInTheDocument();
    await expect(
      dialog.getByText("19 links to strings go with them. The strings themselves stay."),
    ).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Delete 2 screenshots" }));
    await expect(args.onDelete).toHaveBeenCalledWith(["shot-checkout", "shot-settings"]);
  },
};

export const ProviderProject: Story = {
  args: {
    isProviderProject: true,
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Screenshots are only available in Hyperlocalise projects."),
    ).toBeInTheDocument();
  },
};

export const UploadWithMatchScope: Story = {
  args: { matchAfterUpload: true, branch: "release" },
  play: async ({ canvas, args }) => {
    const body = within(document.body);
    await userEvent.click(canvas.getByRole("button", { name: "Upload screenshots" }));
    const upload = await body.findByRole("dialog", { name: "Upload screenshots" });
    await waitFor(() => expect(within(upload).getByText("release")).toBeVisible());

    await userEvent.click(within(upload).getByRole("button", { name: "Change" }));
    const scope = await body.findByRole("dialog", { name: "Match strings after upload" });
    await userEvent.click(within(scope).getByRole("radio", { name: "Strings I pick" }));
    await userEvent.click(await within(scope).findByRole("checkbox", { name: "checkout.title" }));
    await userEvent.click(within(scope).getByRole("button", { name: "Use these strings" }));
    await expect(args.onMatchAfterUploadScopeChange).toHaveBeenCalledWith({
      kind: "keys",
      keys: [{ id: "key-1", key: "checkout.title", sourceText: "Checkout" }],
    });

    const returned = await body.findByRole("dialog", { name: "Upload screenshots" });
    const file = new File(["example"], "checkout.png", { type: "image/png" });
    const input = returned.querySelector<HTMLInputElement>('input[type="file"]')!;
    // The file input is hidden behind its button.
    await userEvent.upload(input, file, { pointerEventsCheck: 0 });
    await expect(args.onUploadFiles).toHaveBeenCalledWith([file]);
  },
};

export const DownloadFailed: Story = {
  args: {
    selectedIds: new Set(["shot-checkout", "shot-settings"]),
    downloadFailure: (
      <FailureNotice
        title="Couldn't download the screenshots"
        reason="One of them was deleted. Select the others and try again."
        onDismiss={fn()}
      />
    ),
  },
  play: async ({ canvas }) => {
    const bar = within(canvas.getByRole("toolbar", { name: "Actions for selected rows" }));
    await expect(bar.getByRole("alert")).toHaveTextContent("Couldn't download the screenshots");
  },
};

/** What matching found stays on each card until it is matched again. */
export const Results: Story = {
  args: {
    selectedIds: new Set([projectScreenshotsFixture[1]!.id]),
    matchOutcomes: {
      [projectScreenshotsFixture[0]!.id]: { status: "matched", count: 12 },
      [projectScreenshotsFixture[1]!.id]: { status: "failed" },
    },
    deletedMarkAt: (id) =>
      id === projectScreenshotsFixture[3]!.id ? <DoneMark>Deleted</DoneMark> : null,
    bulkResult: {
      shown: {
        reasons: ["Matching started for 3 of 4 screenshots. The rest are still selected."],
        action: { label: "Try again", onClick: fn() },
      },
      show: fn(),
      clear: fn(),
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Matched 12 strings")).toBeInTheDocument();
    await expect(canvas.getByText("Couldn't match strings")).toBeInTheDocument();
    const deleted = canvas.getByText("Deleted").closest("li")!;
    await expect(within(deleted).queryByRole("button", { name: /Actions/ })).toBeNull();
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  },
};
