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
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { Button } from "@/components/ui/button";
import { DoneMark } from "@/components/ui/done-mark";
import { FailureNotice } from "@/components/ui/failure-notice";
import type { ProjectCapture } from "@/packages/screenshots/describing-screenshots/capture";
import {
  DEFAULT_GALLERY_QUERY,
  galleryItemId,
  type GalleryItem,
} from "@/packages/screenshots/describing-screenshots/gallery";

import { GalleryPanel } from "./gallery-panel";
import {
  checkoutCapturesFixture,
  filterGalleryItems,
  galleryCoverageFixture,
  galleryFactsFixture,
  galleryFilesFixture,
  galleryHtmlStringsFixture,
  galleryItemsFixture,
  galleryStringsFixture,
  galleryUploadsFixture,
  galleryVideoStringsFixture,
} from "./gallery.fixture";
import { ScreenshotsPage, type OpenGalleryItem } from "./screenshots-page";

const STRINGS = {
  image: galleryStringsFixture,
  html: galleryHtmlStringsFixture,
  video: galleryVideoStringsFixture,
};

function StoryPanel({ item, open }: { item: GalleryItem; open: OpenGalleryItem }) {
  const cover = item.type === "capture" ? item.capture.cover : null;
  const [capture, setCapture] = useState<ProjectCapture | null>(cover);
  return (
    <GalleryPanel
      {...open}
      item={item}
      captures={
        cover?.id === checkoutCapturesFixture[0]!.id
          ? checkoutCapturesFixture
          : cover
            ? [cover]
            : []
      }
      capture={capture}
      onCaptureChange={setCapture}
      strings={{ items: STRINGS[item.kind], isError: false, onRetry: fn() }}
      canChange
      onOpenFull={fn()}
      onChooseStrings={item.kind === "html" ? fn() : undefined}
      onReplace={cover ? fn() : undefined}
      menu={open.menu()}
    />
  );
}

const meta = {
  title: "Packages/Screenshots/Managing screenshots/Screenshots Page",
  component: ScreenshotsPage,
  tags: ["autodocs"],
  parameters: {
    layout: "fullscreen",
  },
  args: {
    canManage: true,
    isProviderProject: false,
    isLoading: false,
    isError: false,
    onRetry: fn(),
    items: galleryItemsFixture,
    ...galleryFactsFixture,
    coverage: galleryCoverageFixture,
    editorLink: <a href="#editor" />,
    pageSize: 48,
    onShowMore: fn(),
    query: DEFAULT_GALLERY_QUERY,
    onQueryChange: fn(),
    files: galleryFilesFixture,
    openId: null,
    onOpenItem: fn(),
    renderPanel: (item, open) => <StoryPanel key={galleryItemId(item)} item={item} open={open} />,
    onTagStrings: fn(),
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
  // Works like the page: tabs filter, and a card opens its details.
  render: function ScreenshotsPageStory(args) {
    const [query, setQuery] = useState(args.query);
    const [openId, setOpenId] = useState(args.openId);
    return (
      <ScreenshotsPage
        {...args}
        items={filterGalleryItems(args.items, query)}
        query={query}
        onQueryChange={(change) => {
          args.onQueryChange(change);
          setQuery((current) => ({ ...current, ...change }));
        }}
        openId={openId}
        onOpenItem={(id) => {
          args.onOpenItem(id);
          setOpenId(id);
        }}
      />
    );
  },
} satisfies Meta<typeof ScreenshotsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const NOTHING_KNOWN = {
  // The page does not know what the viewer may do until the list arrives.
  canManage: false,
  items: [],
  total: 0,
  libraryTotal: 0,
  counts: null,
  attention: null,
  coverage: null,
};

/** Every kind in one grid, each with its strings and what it needs. */
export const Populated: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Screenshots" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Open Product tour" })).toBeInTheDocument();
    await expect(canvas.getByText("1:24")).toBeInTheDocument();
    await expect(canvas.getByText("2 sizes · 2 themes")).toBeInTheDocument();
    await expect(canvas.getByText("4 to review")).toBeInTheDocument();
    await expect(canvas.getByText("2 need a string")).toBeInTheDocument();
    await expect(canvas.getByText("Upload refused")).toBeInTheDocument();
    await expect(canvas.getByText("Matching strings")).toBeInTheDocument();
    await expect(canvas.getAllByText(/^Uploaded by Ada Lovelace · /)).toHaveLength(2);
  },
};

export const OnlyVideos: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Videos 8" }));
    await expect(canvas.getAllByTestId("project-screenshot")).toHaveLength(2);
  },
};

/** The details of a page: its sizes, themes and languages, then its strings. */
export const OpenHtml: Story = {
  args: { openId: "checkout-page" },
  play: async ({ canvas }) => {
    const panel = within(await canvas.findByRole("complementary", { name: "Checkout / Page" }));
    await expect(panel.getByRole("radio", { name: "1280×800" })).toBeChecked();
    await userEvent.click(panel.getByRole("radio", { name: "dark" }));
    await expect(panel.getByRole("radio", { name: "dark" })).toBeChecked();
    await expect(panel.getByText("2 strings have this key")).toBeInTheDocument();
  },
};

export const OpenVideo: Story = {
  args: { openId: "product-tour" },
  play: async ({ canvas }) => {
    const panel = within(await canvas.findByRole("complementary", { name: "Product tour" }));
    await expect(panel.getByRole("button", { name: "Play and time strings" })).toBeInTheDocument();
    await expect(panel.getByText("Create your first list")).toBeInTheDocument();
  },
};

export const OpenRefused: Story = {
  args: { openId: "pricing-page" },
  play: async ({ canvas }) => {
    const panel = within(await canvas.findByRole("complementary", { name: "Pricing page" }));
    await expect(panel.getByText("Last upload was refused")).toBeInTheDocument();
    await expect(panel.getByText("and 1 more problem")).toBeInTheDocument();
  },
};

/** A card opens its details, J goes to the next one and Escape closes them. */
export const OpenAndStep: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Open Checkout" }));
    await expect(
      await canvas.findByRole("complementary", { name: "Checkout" }),
    ).toBeInTheDocument();
    await userEvent.keyboard("j");
    await expect(
      await canvas.findByRole("complementary", { name: "Product tour" }),
    ).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(canvas.queryByRole("complementary")).toBeNull());
    await expect(canvas.getByRole("button", { name: "Open Product tour" })).toHaveFocus();
  },
};

/** A figure leads to the items behind it. */
export const FilterByFigure: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "On 14 screenshots" }));
    await expect(args.onQueryChange).toHaveBeenCalledWith({
      kind: "all",
      filter: "auto_matches",
      source: "all",
      sourcePath: null,
      search: "",
    });
  },
};

export const FilterBySource: Story = {
  play: async ({ canvas, canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    await userEvent.click(await body.findByRole("menuitem", { name: "Source" }));
    await userEvent.click(await body.findByRole("menuitemradio", { name: "Storybook" }));
    await expect(args.onQueryChange).toHaveBeenCalledWith({ source: "storybook" });
  },
};

export const Empty: Story = {
  args: { ...NOTHING_KNOWN, canManage: true, onShowMore: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Nothing here yet")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Upload" })).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: { ...NOTHING_KNOWN, isLoading: true },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvasElement.querySelector("[aria-busy='true']")).not.toBeNull();
    await expect(canvas.queryByRole("button", { name: "Upload" })).toBeNull();
  },
};

/** The cards take the places of their placeholders. */
export const LoadingToPopulated: Story = {
  render: (args) => {
    const [isLoaded, setIsLoaded] = useState(false);
    return (
      <>
        <Button variant="outline" onClick={() => setIsLoaded(true)}>
          Finish loading
        </Button>
        <ScreenshotsPage {...args} {...(isLoaded ? {} : { ...NOTHING_KNOWN, isLoading: true })} />
      </>
    );
  },
  play: async ({ canvas, canvasElement }) => {
    const firstPicture = () => {
      const { x, y, width, height } = canvasElement
        .querySelector("[data-slot='picture-grid'] > li > :first-child")!
        .getBoundingClientRect();
      return [x, y, width, height].map(Math.round);
    };
    const placeholder = firstPicture();
    await userEvent.click(canvas.getByRole("button", { name: "Finish loading" }));
    await canvas.findByRole("button", { name: "Open Checkout" });
    await expect(firstPicture()).toEqual(placeholder);
  },
};

export const NoResults: Story = {
  args: {
    items: [],
    total: 0,
    onShowMore: undefined,
    query: { ...DEFAULT_GALLERY_QUERY, filter: "unbound" },
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText("No screenshots match your filters")).toBeInTheDocument();
    // The empty list's own, below the one in the row of active filters.
    await userEvent.click(canvas.getAllByRole("button", { name: "Clear filters" }).at(-1)!);
    // What was typed stays.
    await expect(args.onQueryChange).toHaveBeenCalledWith({
      kind: "all",
      filter: "all",
      source: "all",
      sourcePath: null,
    });
  },
};

export const LoadError: Story = {
  args: { ...NOTHING_KNOWN, isError: true },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.onRetry).toHaveBeenCalled();
  },
};

export const ReadOnly: Story = {
  args: { canManage: false, selectedIds: new Set(["shot-checkout"]) },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "Upload" })).toBeNull();
    await expect(canvas.getByRole("button", { name: "Download .zip" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Delete" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Match strings" })).toBeNull();
    await expect(
      canvas.getByText("Ask an admin or localization manager to upload or change screenshots."),
    ).toBeVisible();
  },
};

/** All kinds in one list, with the reason beside each file that was refused. */
export const Uploading: Story = {
  args: {
    uploads: galleryUploadsFixture,
    matchAfterUpload: true,
    matchAfterUploadScope: { kind: "file", sourcePath: "locales/en/checkout.json" },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("2 of 5 uploaded")).toBeInTheDocument();
    await expect(canvas.getByText(/1 failed/)).toBeInTheDocument();
    await expect(canvas.getByText(/is not in the bundle/)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Upload" }));
    const dialog = await within(document.body).findByRole("dialog", { name: "Upload" });
    await expect(
      within(dialog).getByText(/Strings in locales\/en\/checkout\.json/),
    ).toBeInTheDocument();
  },
};

/** Matching and downloading are only for the images among them. */
export const BulkDelete: Story = {
  args: { selectedIds: new Set(["shot-checkout", "shot-settings", "product-tour"]) },
  play: async ({ canvas, canvasElement, args }) => {
    await expect(canvas.getByText("3 selected")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Match 2 images" })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Delete" }));
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByText("Delete 3 screenshots?")).toBeInTheDocument();
    await userEvent.click(body.getByRole("button", { name: "Delete 3 screenshots" }));
    await expect(args.onDelete).toHaveBeenCalled();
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
    await userEvent.click(canvas.getByRole("button", { name: "Upload" }));
    const upload = await body.findByRole("dialog", { name: "Upload" });
    await waitFor(() => expect(within(upload).getByText("release")).toBeVisible());

    await userEvent.click(within(upload).getByRole("button", { name: /^Change which/ }));
    const scope = await body.findByRole("dialog", { name: "Match strings after upload" });
    await userEvent.click(within(scope).getByRole("combobox", { name: "Look for" }));
    await userEvent.click(await body.findByRole("option", { name: "Strings I choose" }));
    await userEvent.click(await within(scope).findByRole("checkbox", { name: /checkout\.title/ }));
    await userEvent.click(within(scope).getByRole("button", { name: "Use these strings" }));
    await expect(args.onMatchAfterUploadScopeChange).toHaveBeenCalledWith({
      kind: "keys",
      keys: [{ id: "key-1", key: "checkout.title", sourceText: "Checkout" }],
    });

    const returned = await body.findByRole("dialog", { name: "Upload" });
    const file = new File(["example"], "checkout.png", { type: "image/png" });
    const input = returned.querySelector<HTMLInputElement>('input[type="file"]')!;
    // The file input is hidden behind its button.
    await userEvent.upload(input, file, { pointerEventsCheck: 0 });
    await expect(args.onUploadFiles).toHaveBeenCalledWith([file]);
  },
};

/** The next ones did not load. The ones already here stay. */
export const MoreFailed: Story = {
  args: {
    moreFailure: (
      <FailureNotice title="Couldn't load more screenshots" reason="The service is busy." />
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Couldn't load more screenshots")).toBeVisible();
    await expect(canvas.getAllByTestId("project-screenshot").length).toBeGreaterThan(0);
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
    selectedIds: new Set(["shot-settings"]),
    matchOutcomes: {
      "shot-checkout": { status: "matched", count: 12 },
      "shot-settings": { status: "failed" },
    },
    deletedMarkAt: (id) => (id === "shot-empty" ? <DoneMark>Deleted</DoneMark> : null),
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

/** The old name is selected, so typing replaces it. An empty name says so once people save. */
export const Rename: Story = {
  play: async ({ canvas, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Actions for Checkout" }));
    await userEvent.click(await body.findByRole("menuitem", { name: "Rename" }));
    const dialog = await body.findByRole("dialog", { name: "Rename screenshot" });
    const name = within(dialog).getByRole<HTMLTextAreaElement>("textbox");
    await waitFor(() => expect(name.selectionEnd).toBe(name.value.length));
    await expect(name.selectionStart).toBe(0);
    await userEvent.clear(name);
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(within(dialog).getByText("Enter a name.")).toBeVisible());
  },
};
