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
import { expect } from "storybook/test";

import type { LivePreviewLayoutCounts } from "@/lib/visual-context/live-preview-protocol";

import { ContentEditorLivePreview } from "./content-editor-live-preview";
import { LivePreviewStore } from "./store/live-preview-store";

const ONE_SITE = ["https://staging.example.com/{locale}"];
const NO_COUNTS: LivePreviewLayoutCounts = {
  fits: 0,
  clipped: 0,
  ellipsis: 0,
  overflow: 0,
  existing: 0,
  unknown: 0,
  unsupported: 0,
};

/** A live preview in one state. Its buttons open no window here. */
function Preview({
  sites = ONE_SITE,
  hasSavedPreview = false,
  setUp,
}: {
  sites?: string[];
  hasSavedPreview?: boolean;
  setUp?: (store: LivePreviewStore) => void;
}) {
  const [livePreview] = useState(() => {
    const store = new LivePreviewStore();
    setUp?.(store);
    const controller = {
      open: () => store.waitForPage(),
      focus: () => {},
      close: () => store.end(null),
      changeLocale: () => {},
      show: () => {},
    };
    return { sites, store, controller };
  });
  return (
    <ContentEditorLivePreview
      livePreview={livePreview}
      targetLocale="fr-FR"
      hasSavedPreview={hasSavedPreview}
    />
  );
}

/** A page that shows the string in some places, with what it measured there. */
function connected(count: number, counts?: Partial<LivePreviewLayoutCounts>) {
  return (store: LivePreviewStore) => {
    store.finishConnecting();
    store.showStrings([{ id: "s1", key: "checkout.cta", count }]);
    store.sendDraft("s1");
    if (!counts) return;
    store.showLayout({
      type: "layout",
      revision: 1,
      id: "s1",
      viewportWidth: 390,
      counts: { ...NO_COUNTS, ...counts },
    });
  };
}

const meta = {
  title: "Content Editor/Live website preview",
  component: Preview,
  decorators: [
    (Story) => (
      <div className="w-80 bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Preview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotOpened: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Open live preview" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("Waiting for the website");
    await userEvent.click(canvas.getByRole("button", { name: "Disconnect" }));
    await expect(canvas.getByRole("button", { name: "Open live preview" })).toBeVisible();
  },
};

export const SeveralWebsites: Story = {
  args: { sites: [...ONE_SITE, "https://checkout.staging.example.com", "http://localhost:3000"] },
};

export const Fits: Story = { args: { setUp: connected(2, { fits: 2 }) } };

export const LayoutWarnings: Story = {
  args: { setUp: connected(4, { clipped: 1, overflow: 2, unsupported: 1 }) },
};

export const NotOnThisPage: Story = {
  args: {
    setUp: (store) => {
      connected(1)(store);
      store.sendDraft(null);
    },
  },
};

/** Saved previews keep working when the website is gone. */
export const Disconnected: Story = {
  args: { hasSavedPreview: true, setUp: (store) => store.end("windowClosed") },
};

export const WebsiteNotAllowed: Story = {
  args: { setUp: (store) => store.refusePage("notAuthorized") },
};

/** A long address and a narrow panel. */
export const WorstCase: Story = {
  args: {
    sites: [
      "https://a-very-long-branch-name-for-the-new-checkout.preview.staging.example.com/{locale}/checkout/payment",
      "http://localhost:3000",
    ],
    hasSavedPreview: true,
    setUp: (store) => store.end("windowLost"),
  },
  decorators: [
    (Story) => (
      <div className="w-52">
        <Story />
      </div>
    ),
  ],
};
